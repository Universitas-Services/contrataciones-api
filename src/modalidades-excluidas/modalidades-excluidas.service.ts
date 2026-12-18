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
import { filtroModalidad } from '../biblioteca/modalidad-catalogo.util';
import { nombreArchivoUtf8 } from '../compliance/compliance.util';
import { MIME_DOCX } from '../contratacion-directa/contratacion-directa.documento';
import { tipoArchivo } from '../contratacion-directa/contratacion-directa.archivos';
import { CAUSALES_ME } from './causales';
import { bloquearFilaME } from './ficha';
import { analizar, faseValida, solicitudME, validar } from './reglas';
import type { ArchivoME, ClausulaME, ContextoME, DocumentoME } from './tipos';

type DB = Prisma.TransactionClient;
const incluir = {
  modalidad: true,
  cronograma: true,
  ente: { select: { nombre: true } },
  unidadUsuaria: { select: { nombreUnidadUsuaria: true, enteId: true } },
  autoridad: {
    select: { nombreCompletoAutoridad: true, nombreCompletoDelegado: true, enteId: true },
  },
  flujoMe: { include: { fases: { orderBy: { fase: 'asc' } } } },
} satisfies Prisma.ExpedienteContratacionInclude;
type Expediente = Prisma.ExpedienteContratacionGetPayload<{ include: typeof incluir }>;
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const dia = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? '';
const editable = (exp: Expediente, fase: number) =>
  !exp.flujoMe?.bloqueo &&
  !exp.flujoMe?.finalizado &&
  (!exp.flujoMe?.sellada || fase === 4) &&
  !['ANULADO', 'DESIERTO', 'CONTRATADO', 'CERRADO'].includes(exp.estatusProceso);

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
    if (escribir && !editable(exp, fase))
      throw new ConflictException('Solo puede consultar esta fase.');
    return exp;
  }

  private async contexto(exp: Expediente, fase: number): Promise<ContextoME> {
    const estado = exp.flujoMe?.fases.find((f) => f.fase === fase);
    if ((estado?.cerradaAt || (fase === 4 && exp.flujoMe?.sellada)) && estado?.contexto)
      return estado.contexto as unknown as ContextoME;
    const c = exp.cronograma;
    const anio = c?.fechaLlamadoParticipar?.getUTCFullYear() ?? new Date().getUTCFullYear();
    const feriados = await this.calendario.getDiasNoLaborablesParaCalculo(exp.enteId);
    const autoridad = exp.autoridadFirmaComoDelegado
      ? exp.autoridad?.nombreCompletoDelegado
      : exp.autoridad?.nombreCompletoAutoridad;
    const ctx: ContextoME = {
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
    for (let i = 1; i < fase; i++) {
      const previa = exp.flujoMe?.fases.find((f) => f.fase === i);
      if (!previa?.cerradaAt) throw new ConflictException('Debe volver a validar la fase ' + i);
      Object.assign(ctx, analizar(i, previa.datos, ctx).resumen);
    }
    return ctx;
  }

  private async biblioteca(enteId: string): Promise<ClausulaME[]> {
    const [genericas, propias] = await Promise.all([
      this.prisma.clausulaGenerica.findMany({
        where: { deletedAt: null, ...filtroModalidad('MODALIDADES_EXCLUIDAS') },
        orderBy: [{ orden: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.clausulaBibliotecaEnte.findMany({
        where: { enteId, deletedAt: null, modalidad: { in: ['GENERAL', 'MODALIDADES_EXCLUIDAS'] } },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);
    const texto = (html: string) =>
      html
        .replace(/<\/(p|li)>|<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .trim();
    return [
      ...genericas.map((x) => ({
        titulo: x.tituloClausulaGenerica,
        texto: texto(x.cuerpoClausulaGenerica),
        alcance: 'EXPEDIENTE' as const,
      })),
      ...propias.map((x) => ({
        titulo: x.tituloClausulaBib,
        texto: texto(x.cuerpoClausulaBib),
        alcance: 'EXPEDIENTE' as const,
      })),
    ];
  }

  private async guardarClausulas(db: DB, enteId: string, lista: ClausulaME[], createdBy: string) {
    for (const c of lista) {
      if (c.alcance === 'EXPEDIENTE' || !c.titulo.trim() || !c.texto.trim()) continue;
      const modalidad =
        c.alcance === 'TODAS' ? ('GENERAL' as const) : ('MODALIDADES_EXCLUIDAS' as const);
      const cuerpo = c.texto
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\n/g, '<br>');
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
    const ctx = await this.contexto(exp, fase);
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
      readOnly: !editable(exp, fase) || ['VISUALIZADOR', 'SUPERVISOR'].includes(user.rol),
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
        const ctx = await this.contexto(exp, fase);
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
        const { datos, resultado, resumen, archivos, sellada, caracter } = analizar(
          fase,
          solicitud.datos,
          ctx,
          previa?.datos ?? {},
        );
        const total =
          resumen.renglones?.reduce((t, r) => t + Math.round(r.precio * 100) * r.cantidad, 0) ?? 0;
        if (!Number.isSafeInteger(total) || total > 999999999999999)
          throw new BadRequestException(
            'El presupuesto supera el máximo admitido para el expediente.',
          );
        const cerrar = solicitud.cerrar;
        if (cerrar && resultado.errores.length)
          throw new BadRequestException(resultado.errores.join(' · '));
        if (previa && isDeepStrictEqual(previa.datos, json(datos)) && (previa.cerradaAt || !cerrar))
          return {
            revision: solicitud.revision,
            faseActual: flujo!.faseActual,
            finalizado: flujo!.finalizado,
            bloqueo: flujo!.bloqueo,
            sinCambios: true,
          };
        await this.comprobarAdjuntos(db, id, fase, archivos);
        if (fase === 1)
          await this.guardarClausulas(db, exp.enteId, resumen.clausulas ?? [], user.id);
        const finalizado = cerrar && (fase === 4 || !!resultado.desierto);
        const revision = solicitud.revision + 1;
        const estado = {
          revision,
          faseActual: cerrar && !finalizado ? fase + 1 : fase,
          finalizado,
          bloqueo: resultado.bloqueo ?? null,
          sellada: !!sellada,
          updatedBy: user.id,
        };
        await db.modalidadExcluida.upsert({
          where: { expedienteId: id },
          create: { expedienteId: id, ...estado },
          update: estado,
        });
        const cambios = {
          datos: json(datos),
          contexto: cerrar || sellada ? json(ctx) : Prisma.DbNull,
          cerradaAt: cerrar ? new Date() : null,
          updatedBy: user.id,
        };
        await db.faseExcluida.upsert({
          where: { expedienteId_fase: { expedienteId: id, fase } },
          create: { expedienteId: id, fase, ...cambios },
          update: cambios,
        });
        await db.faseExcluida.updateMany({
          where: { expedienteId: id, fase: { gt: fase } },
          data: { cerradaAt: null, updatedBy: user.id },
        });
        if (cerrar)
          await db.emisionExcluida.create({
            data: {
              expedienteId: id,
              fase,
              revision,
              documentos: json(conEncabezado(ctx, resultado.documentos)),
              createdBy: user.id,
            },
          });
        const estatusProceso: EstatusProceso = estado.bloqueo
          ? 'BORRADOR'
          : finalizado
            ? resultado.desierto
              ? 'DESIERTO'
              : 'CERRADO'
            : estado.faseActual === 4
              ? 'ADJUDICADO'
              : estado.faseActual >= 2
                ? 'EN_EVALUACION'
                : 'EN_PREPARACION';
        await db.expedienteContratacion.update({
          where: { id },
          data: {
            estatusProceso,
            updatedBy: user.id,
            version: { increment: 1 },
            declaratoriaDesierto: estatusProceso === 'DESIERTO',
            selladoFase4At: finalizado && fase === 4 ? new Date() : null,
            ...(fase <= 3 && { caracterAdjudicacion: cerrar && fase === 3 ? caracter : null }),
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
    const ctx = await this.contexto(exp, fase);
    return conEncabezado(ctx, analizar(fase, datos, ctx).resultado.documentos);
  }

  async documento(id: string, fase: number, clave: string, user: UsuarioActual) {
    const exp = await this.expediente(this.prisma, id, fase, user);
    const previa = exp.flujoMe?.fases.find((f) => f.fase === fase);
    if (!previa) throw new NotFoundException('Primero guarde la fase.');
    const emision = previa.cerradaAt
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
