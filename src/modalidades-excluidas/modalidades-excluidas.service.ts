import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type EstatusProceso } from '@prisma/client';
import { isDeepStrictEqual } from 'node:util';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { PrismaService } from '../database/prisma.service';
import { CronogramaEnteService } from '../cronograma-ente/cronograma-ente.service';
import {
  FERIADOS_NACIONALES_FIJOS,
  feriadosNacionalesMoviles,
} from '../common/utils/feriados-nacionales.util';
import { filtroModalidad, sinGeneralesRepetidas } from '../biblioteca/modalidad-catalogo.util';
import { comoTextoRico, escaparHtml, textoDeRico } from '../common/utils/texto-rico.util';
import { nombreArchivoUtf8 } from '../compliance/compliance.util';
import { MIME_DOCX } from '../contratacion-directa/contratacion-directa.documento';
import { tipoArchivo } from '../contratacion-directa/contratacion-directa.archivos';
import { CAUSALES_ME } from './causales';
import type { Fase1Data } from './fase1';
import { bloquearFilaME, ESTATUS_CERRADOS_ME } from './ficha';
import { marcasDeExcluida } from './marcas';
import { analizar, faseValida, solicitudME, validar, type Analisis } from './reglas';
import type { ArchivoME, ClausulaME, ContextoME, DocumentoME, ResultadoME } from './tipos';

type DB = Prisma.TransactionClient;
const incluir = {
  modalidad: true,
  cronograma: true,
  ente: { select: { nombre: true } },
  unidadUsuaria: { select: { nombreUnidadUsuaria: true, enteId: true } },
  unidadContratante: true,
  autoridad: {
    select: { nombreCompletoAutoridad: true, nombreCompletoDelegado: true, enteId: true },
  },
  flujoMe: { include: { fases: { orderBy: { fase: 'asc' } } } },
} satisfies Prisma.ExpedienteContratacionInclude;
type Expediente = Prisma.ExpedienteContratacionGetPayload<{ include: typeof incluir }>;
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const dia = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? '';
/** Todo es editable hasta cerrar el expediente; las fases no se sellan. */
const editable = (exp: Expediente) =>
  !exp.flujoMe?.bloqueo &&
  !exp.flujoMe?.finalizado &&
  !ESTATUS_CERRADOS_ME.includes(exp.estatusProceso);
/** Cada fase con el contexto que recibe de las anteriores. */
type Pasos = Map<number, { ctx: ContextoME; analisis: Analisis }>;
const incompletas = (pasos: Pasos, hasta: number) =>
  [...pasos]
    .filter(([fase, p]) => fase < hasta && p.analisis.resultado.errores.length > 0)
    .map(([fase]) => fase);
function exigirCompletas(fases: number[]) {
  if (fases.length)
    throw new ConflictException(
      'Complete la fase ' +
        fases.join(' y la fase ') +
        ': se editó y le faltan datos. Sus documentos no se emiten hasta corregirla.',
    );
}
function motivoCierre(fase: number, r: ResultadoME) {
  if (r.bloqueo) return r.bloqueo;
  if (fase === 2) return 'CERRADO_FALLIDO_FASE2';
  return r.decaimiento ? 'CERRADO_DECAIMIENTO_FASE4' : 'EXPEDIENTE_EN_EJECUCION';
}
function estatusME(cerrado: boolean, faseActual: number, formalizado?: boolean): EstatusProceso {
  if (cerrado) return 'CERRADO';
  if (faseActual === 4) return formalizado ? 'CONTRATADO' : 'ADJUDICADO';
  return faseActual >= 2 ? 'EN_EVALUACION' : 'EN_PREPARACION';
}

function conEncabezado(ctx: ContextoME, documentos: DocumentoME[]): DocumentoME[] {
  const numeral = CAUSALES_ME.findIndex((c) => c === ctx.causal) + 1;
  const encabezado = {
    titulo: ctx.ente,
    lineas: [
      `Expediente ${ctx.codigo} · Modalidades Excluidas · Artículo 5, numeral ${numeral}`,
      ctx.objeto,
    ],
  };
  return documentos.map((d) => ({ ...d, secciones: [encabezado, ...d.secciones] }));
}

@Injectable()
export class ModalidadesExcluidasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly calendario: CronogramaEnteService,
  ) {}

  private async expediente(
    db: DB,
    id: string,
    fase: number,
    user: UsuarioActual,
    escribir = false,
  ) {
    faseValida(fase);
    if (escribir) {
      if (!['ADMIN_ENTE', 'EJECUTOR', 'UNIVERSITAS'].includes(user.rol))
        throw new ForbiddenException('Acceso de consulta');
      await bloquearFilaME(db, id);
    }
    const exp = await db.expedienteContratacion.findFirst({
      where: { id, deletedAt: null },
      include: incluir,
    });
    if (!exp || exp.modalidad.modalidadSeleccion !== 'MODALIDADES_EXCLUIDAS')
      throw new NotFoundException('Expediente de Modalidades Excluidas no encontrado');
    if (user.rol !== 'UNIVERSITAS' && user.enteId !== exp.enteId) {
      if (
        user.rol !== 'SUPERVISOR' ||
        !(await db.supervisorAsignacion.findUnique({
          where: { supervisorId_enteId: { supervisorId: user.id, enteId: exp.enteId } },
        }))
      )
        throw new ForbiddenException('No tiene acceso al expediente');
    }
    if (fase > (exp.flujoMe?.faseActual ?? 1))
      throw new ConflictException('Complete las fases anteriores antes de continuar.');
    if (escribir && !editable(exp))
      throw new ConflictException('El expediente está cerrado. Solo puede consultar esta fase.');
    return exp;
  }

  /** Lo que la ficha aporta a la primera fase. */
  private async contextoFicha(exp: Expediente): Promise<ContextoME> {
    const c = exp.cronograma;
    const uc = exp.unidadContratante;
    const anio = c?.fechaLlamadoParticipar?.getUTCFullYear() ?? new Date().getUTCFullYear();
    const feriados = await this.calendario.getDiasNoLaborablesParaCalculo(exp.enteId);
    const autoridad = exp.autoridadFirmaComoDelegado
      ? exp.autoridad?.nombreCompletoDelegado
      : exp.autoridad?.nombreCompletoAutoridad;
    return {
      expedienteId: exp.id,
      enteId: exp.enteId,
      codigo: exp.codigoNomenclatura,
      objeto: exp.descripcionObjeto,
      causal: exp.causalProcedenciaMe ?? '',
      tipo: exp.modalidad.tipoContratacion,
      montoEstimadoBs: Number(exp.modalidad.montoEstimadoBs),
      valorUcau: Number(exp.modalidad.valorUcau),
      valorUcauBase: Number(exp.modalidad.valorUcauBase),
      tasaReferencialBcv: Number(exp.tasaReferencialBcv) || undefined,
      ente: exp.ente.nombre,
      autoridad: autoridad ?? '',
      unidad: exp.unidadUsuaria?.nombreUnidadUsuaria ?? '',
      ...(uc && {
        unidadContratante: {
          nombre: uc.nombreUnidadContratante,
          responsable: uc.nombreResponsableUnidadContratante || uc.nombreResponsableUnidad,
          cargo: uc.cargoResponsable,
          cedula: uc.cedulaResponsableUnidadContratante ?? '',
        },
      }),
      fechas: {
        fecInicioProcedimientoMe: dia(c?.fechaLlamadoParticipar),
        fecVerificacionRecaudosMe: dia(c?.fechaActoRecepcionAperturaSobres),
        fecLimiteAdjudicacionMe: dia(c?.fechaLimiteAdjudicacion),
        fecLimiteGarantiasMe: dia(c?.fechaLimiteGarantias),
        fecLimiteFirmaContratoMe: dia(c?.fechaLimiteFirmaContrato),
      },
      feriados: [
        ...feriados,
        ...FERIADOS_NACIONALES_FIJOS,
        ...[anio - 1, anio, anio + 1, anio + 2].flatMap((y) => [...feriadosNacionalesMoviles(y)]),
      ],
      instrumento: 'CONTRATO',
      proveedores: [],
      renglones: [],
      recaudos: [],
      criterios: [],
      rnc: false,
      garantias: [],
      clausulas: [],
      ofertas: [],
      adjudicaciones: [],
    };
  }

  /** Recorre las fases guardadas: cada una recibe el resumen de las anteriores. */
  private recorrer(ficha: ContextoME, datos: Map<number, unknown>): Pasos {
    const pasos: Pasos = new Map();
    let ctx = ficha;
    for (let i = 1; i <= 4 && datos.has(i); i++) {
      const analisis = analizar(i, datos.get(i), ctx);
      pasos.set(i, { ctx, analisis });
      ctx = { ...ctx, ...analisis.resumen };
    }
    return pasos;
  }

  private async pasos(exp: Expediente) {
    const ficha = await this.contextoFicha(exp);
    const datos = new Map<number, unknown>(
      exp.flujoMe?.fases.map((f) => [f.fase, f.datos] as const),
    );
    return { ficha, datos, pasos: this.recorrer(ficha, datos) };
  }

  /** El contexto de una fase, con las anteriores tal como están guardadas hoy. */
  private contexto(exp: Expediente, fase: number, ficha: ContextoME, pasos: Pasos): ContextoME {
    // Solo un expediente cerrado conserva el contexto con el que se cerró.
    const estado = exp.flujoMe?.fases.find((f) => f.fase === fase);
    if ((exp.flujoMe?.finalizado || exp.flujoMe?.bloqueo) && estado?.contexto)
      return estado.contexto as unknown as ContextoME;
    for (let i = 1; i < fase; i++)
      if (!exp.flujoMe?.fases.find((f) => f.fase === i)?.cerradaAt)
        throw new ConflictException('Complete y cierre la fase ' + i + ' antes de continuar.');
    const previa = pasos.get(fase - 1);
    return previa ? { ...previa.ctx, ...previa.analisis.resumen } : ficha;
  }

  private async biblioteca(enteId: string): Promise<ClausulaME[]> {
    const [genericas, propias] = await Promise.all([
      this.prisma.clausulaGenerica.findMany({
        where: {
          deletedAt: null,
          ...filtroModalidad('MODALIDADES_EXCLUIDAS'),
          ...(await sinGeneralesRepetidas(this.prisma, 'MODALIDADES_EXCLUIDAS')),
        },
        orderBy: [{ orden: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.clausulaBibliotecaEnte.findMany({
        where: { enteId, deletedAt: null, modalidad: { in: ['GENERAL', 'MODALIDADES_EXCLUIDAS'] } },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);
    const clausula = (titulo: string, cuerpo: string): ClausulaME => {
      const html = comoTextoRico(marcasDeExcluida(cuerpo));
      return { titulo, texto: textoDeRico(html), html, alcance: 'EXPEDIENTE' };
    };
    return [
      ...genericas.map((x) => clausula(x.tituloClausulaGenerica, x.cuerpoClausulaGenerica)),
      ...propias.map((x) => clausula(x.tituloClausulaBib, x.cuerpoClausulaBib)),
    ];
  }

  private async guardarClausulas(db: DB, enteId: string, lista: ClausulaME[], createdBy: string) {
    for (const c of lista) {
      if (c.alcance === 'EXPEDIENTE' || !c.titulo.trim() || !c.texto.trim()) continue;
      const modalidad =
        c.alcance === 'TODAS' ? ('GENERAL' as const) : ('MODALIDADES_EXCLUIDAS' as const);
      const cuerpo = c.html ?? escaparHtml(c.texto).replace(/\n/g, '<br>');
      const datos = { enteId, tituloClausulaBib: c.titulo, cuerpoClausulaBib: cuerpo, modalidad };
      if (
        !(await db.clausulaBibliotecaEnte.findFirst({
          where: { ...datos, deletedAt: null },
          select: { id: true },
        }))
      )
        await db.clausulaBibliotecaEnte.create({ data: { ...datos, createdBy } });
    }
  }

  async leer(id: string, fase: number, user: UsuarioActual) {
    const exp = await this.expediente(this.prisma, id, fase, user);
    const fila = exp.flujoMe?.fases.find((f) => f.fase === fase);
    const { ficha, pasos } = await this.pasos(exp);
    const ctx = this.contexto(exp, fase, ficha, pasos);
    const incompleta =
      !exp.cronograma ||
      !ctx.autoridad ||
      !ctx.unidad ||
      !CAUSALES_ME.some((c) => c === ctx.causal);
    return {
      ctx,
      datos: fila?.datos ?? {},
      revision: exp.flujoMe?.revision ?? 0,
      faseActual: exp.flujoMe?.faseActual ?? 1,
      bloqueo: exp.flujoMe?.bloqueo,
      cerrada: !!fila?.cerradaAt,
      finalizado: !!exp.flujoMe?.finalizado,
      motivoCierre: exp.flujoMe?.motivoCierre ?? null,
      documentosDesactualizados: fila?.documentosDesactualizados ?? [],
      // Fases ya cerradas que se editaron y hay que completar para volver a emitir.
      fasesIncompletas: editable(exp) ? incompletas(pasos, fila?.cerradaAt ? fase + 1 : fase) : [],
      readOnly: !editable(exp) || ['VISUALIZADOR', 'SUPERVISOR'].includes(user.rol),
      incompleta,
      biblioteca: fase === 1 || fase === 4 ? await this.biblioteca(exp.enteId) : [],
    };
  }

  private async comprobarAdjuntos(
    db: DB,
    expedienteId: string,
    fase: number,
    refs: (ArchivoME | null | undefined)[],
  ) {
    const archivos = refs.filter((x): x is ArchivoME => !!x);
    if (!archivos.length) return;
    const filas = await db.archivoExcluida.findMany({
      where: { expedienteId, fase, id: { in: archivos.map((x) => x.id) } },
      select: { id: true, nombre: true },
    });
    if (archivos.some((x) => !filas.some((y) => y.id === x.id && y.nombre === x.nombre)))
      throw new BadRequestException('Hay archivos que no corresponden a esta fase del expediente.');
  }

  async guardar(id: string, fase: number, body: unknown, user: UsuarioActual) {
    const solicitud = validar(solicitudME, body);
    return this.prisma.$transaction(
      async (db) => {
        const exp = await this.expediente(db, id, fase, user, true);
        const flujo = exp.flujoMe;
        if (solicitud.revision !== (flujo?.revision ?? 0))
          throw new ConflictException(
            'Hay una versión más reciente. Vuelva a cargar la fase antes de guardar.',
          );
        const { ficha, datos: guardados, pasos: antes } = await this.pasos(exp);
        const ctx = this.contexto(exp, fase, ficha, antes);
        if (
          !exp.cronograma ||
          !ctx.autoridad ||
          !ctx.unidad ||
          !CAUSALES_ME.some((c) => c === ctx.causal) ||
          exp.unidadUsuaria?.enteId !== exp.enteId ||
          exp.autoridad?.enteId !== exp.enteId
        )
          throw new ConflictException(
            'Complete la ficha técnica con su causal del artículo 5, actores y fechas.',
          );
        const previa = flujo?.fases.find((f) => f.fase === fase);
        const { datos, resultado, resumen, archivos, emite, caracter } = analizar(
          fase,
          solicitud.datos,
          ctx,
          previa?.datos ?? {},
        );
        const total = Math.round((resumen.presupuesto?.total ?? 0) * 100);
        if (!Number.isSafeInteger(total) || total > 999999999999999)
          throw new BadRequestException(
            'El presupuesto supera el máximo admitido para el expediente.',
          );
        // El procedimiento fallido y el último decaimiento cierran al confirmarse.
        const cerrar =
          !resultado.bloqueo &&
          (solicitud.cerrar || !!resultado.desierto || !!resultado.decaimiento);
        if (cerrar && resultado.errores.length)
          throw new BadRequestException(resultado.errores.join(' · '));
        if (cerrar || emite || resultado.bloqueo) exigirCompletas(incompletas(antes, fase));
        const iguales = !!previa && isDeepStrictEqual(previa.datos, json(datos));
        const regenerar =
          (cerrar || fase === 4) && !!previa && previa.documentosDesactualizados.length > 0;
        if (iguales && !regenerar && (previa.cerradaAt || !cerrar))
          return {
            revision: solicitud.revision,
            faseActual: flujo!.faseActual,
            finalizado: flujo!.finalizado,
            bloqueo: flujo!.bloqueo,
            sinCambios: true,
          };
        await this.comprobarAdjuntos(db, id, fase, archivos);
        // A la biblioteca va la cláusula con sus marcas, no con los datos de este expediente.
        if (fase === 1 && (datos as Fase1Data).instrumento === 'CONTRATO')
          await this.guardarClausulas(db, exp.enteId, (datos as Fase1Data).clausulas, user.id);
        const finalizado = cerrar && (fase === 4 || !!resultado.desierto);
        const cerrado = finalizado || !!resultado.bloqueo;
        const revision = solicitud.revision + 1;
        // Editar una fase anterior no hace retroceder el avance ni reabre las siguientes.
        const estado = {
          revision,
          faseActual: Math.max(
            flujo?.faseActual ?? 1,
            cerrar && !finalizado ? Math.min(fase + 1, 4) : fase,
          ),
          finalizado,
          bloqueo: resultado.bloqueo ?? null,
          sellada: finalizado,
          motivoCierre: cerrado ? motivoCierre(fase, resultado) : null,
          updatedBy: user.id,
        };
        const despues = this.recorrer(ficha, new Map(guardados).set(fase, json(datos)));
        await db.modalidadExcluida.upsert({
          where: { expedienteId: id },
          create: { expedienteId: id, ...estado },
          update: estado,
        });
        const documentosDe = (pasos: Pasos, i: number) => {
          const p = pasos.get(i);
          return new Map(
            p &&
              conEncabezado(p.ctx, p.analisis.resultado.documentos).map(
                (d) => [d.clave, d] as const,
              ),
          );
        };
        const emision = [...documentosDe(despues, fase).values()];
        const emitir = cerrar || !!resultado.bloqueo;
        // Los emitidos que ya no salen igual quedan por regenerar, aquí y en las fases siguientes.
        const desactualizados = (i: number) => {
          const fila = flujo?.fases.find((f) => f.fase === i);
          if (!fila?.documentosEmitidos.length) return [];
          const [viejos, nuevos] = [documentosDe(antes, i), documentosDe(despues, i)];
          return fila.documentosEmitidos.filter(
            (clave) =>
              fila.documentosDesactualizados.includes(clave) ||
              !isDeepStrictEqual(viejos.get(clave), nuevos.get(clave)),
          );
        };
        const cambios = {
          datos: json(datos),
          contexto: json(ctx),
          cerradaAt: cerrar ? new Date() : (previa?.cerradaAt ?? null),
          updatedBy: user.id,
          // La Fase 4 emite por lote al guardar; las demás, al cerrar.
          ...(emitir || fase === 4
            ? {
                documentosEmitidos: emision.map((d) => d.clave),
                documentosDesactualizados: [],
              }
            : { documentosDesactualizados: desactualizados(fase) }),
        };
        await db.faseExcluida.upsert({
          where: { expedienteId_fase: { expedienteId: id, fase } },
          create: { expedienteId: id, fase, ...cambios },
          update: cambios,
        });
        for (const f of flujo?.fases ?? []) {
          const claves = desactualizados(f.fase);
          if (f.fase > fase && !isDeepStrictEqual(claves, f.documentosDesactualizados))
            await db.faseExcluida.update({
              where: { expedienteId_fase: { expedienteId: id, fase: f.fase } },
              data: { documentosDesactualizados: claves },
            });
          // Al cerrar el expediente, cada fase conserva el contexto con el que queda.
          if (cerrado && f.fase !== fase && despues.has(f.fase))
            await db.faseExcluida.update({
              where: { expedienteId_fase: { expedienteId: id, fase: f.fase } },
              data: { contexto: json(despues.get(f.fase)!.ctx) },
            });
        }
        if (emitir)
          await db.emisionExcluida.create({
            data: {
              expedienteId: id,
              fase,
              revision,
              documentos: json(emision),
              createdBy: user.id,
            },
          });
        const estatusProceso = estatusME(
          cerrado,
          estado.faseActual,
          despues.get(4)?.analisis.resultado.formalizado,
        );
        await db.expedienteContratacion.update({
          where: { id },
          data: {
            estatusProceso,
            updatedBy: user.id,
            version: { increment: 1 },
            selladoFase4At: finalizado && fase === 4 ? new Date() : null,
            ...(fase === 3 &&
              (cerrar || previa?.cerradaAt) && { caracterAdjudicacion: caracter ?? null }),
            ...(fase === 1 && {
              totalPresupuesto: total / 100,
            }),
          },
        });
        return { ...estado, sinCambios: false };
      },
      { timeout: 15000 },
    );
  }

  private async documentosBorrador(exp: Expediente, fase: number, datos: unknown) {
    const { ficha, pasos } = await this.pasos(exp);
    if (editable(exp)) exigirCompletas(incompletas(pasos, fase));
    const ctx = this.contexto(exp, fase, ficha, pasos);
    return conEncabezado(ctx, analizar(fase, datos, ctx).resultado.documentos);
  }

  async documento(id: string, fase: number, clave: string, user: UsuarioActual) {
    const exp = await this.expediente(this.prisma, id, fase, user);
    const previa = exp.flujoMe?.fases.find((f) => f.fase === fase);
    if (!previa) throw new NotFoundException('Primero guarde la fase.');
    const emision =
      previa.cerradaAt || exp.flujoMe?.bloqueo
        ? await this.prisma.emisionExcluida.findFirst({
            where: { expedienteId: id, fase, revision: { lte: exp.flujoMe!.revision } },
            orderBy: { revision: 'desc' },
          })
        : null;
    const documentos = emision
      ? (emision.documentos as unknown as DocumentoME[])
      : await this.documentosBorrador(exp, fase, previa.datos);
    const documento = documentos.find((d) => d.clave === clave);
    if (!documento) throw new NotFoundException('Este documento todavía no está disponible.');
    return documento;
  }

  async subir(
    id: string,
    fase: number,
    archivo: Express.Multer.File | undefined,
    user: UsuarioActual,
  ) {
    if (!archivo?.buffer.length || archivo.size > 25 * 1024 * 1024)
      throw new BadRequestException('Adjunte un documento de hasta 25 MB.');
    const mime = tipoArchivo(archivo.buffer);
    const nombre = nombreArchivoUtf8(archivo.originalname).replace(/[\p{Cc}/\\]/gu, '_');
    if (
      nombre.length > 255 ||
      !mime ||
      !(
        (mime === MIME_DOCX && /\.docx$/i.test(nombre)) ||
        (mime === 'application/pdf' && /\.pdf$/i.test(nombre))
      )
    )
      throw new BadRequestException('Adjunte un PDF o DOCX válido con su extensión original.');
    return this.prisma.$transaction(
      async (db) => {
        await this.expediente(db, id, fase, user, true);
        return db.archivoExcluida.create({
          data: {
            expedienteId: id,
            fase,
            nombre,
            mime,
            contenido: archivo.buffer,
            createdBy: user.id,
          },
          select: { id: true, nombre: true },
        });
      },
      { timeout: 15000 },
    );
  }
  async archivo(id: string, fase: number, archivoId: string, user: UsuarioActual) {
    await this.expediente(this.prisma, id, fase, user);
    const archivo = await this.prisma.archivoExcluida.findFirst({
      where: { expedienteId: id, fase, id: archivoId },
    });
    if (!archivo) throw new NotFoundException('No se encontró el archivo en esta fase.');
    return archivo;
  }
}
