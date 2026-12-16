import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { exigirNoPosteriorAHoy } from '../common/utils/fecha-no-futura.util';
import { PrismaService } from '../database/prisma.service';
import { compararPrelacion } from '../formalizacion-fase4/prelacion-fase4.util';
import { ContratacionDirectaAcceso } from './contratacion-directa.acceso';
import {
  crearDocxDirecta,
  guardarDocumentoDirecta,
  MIME_DOCX,
} from './contratacion-directa.documento';
import { requiereComision as aplicaComision, objeto } from './contratacion-directa.reglas';
import { contextoDocumentosDirecta } from './documentos/contexto-directa';
import {
  datosDocumentoFase3,
  PLANTILLAS_FASE3_DIRECTA,
} from './documentos/fase3-documentos.mapper';
import { renderizarPlantillaDirecta } from './documentos/plantilla-directa';
import { CAUSAS_DESIERTO_DIRECTA } from './fase2-directa.service';
import { datosContratoDirecta } from '../formalizacion-fase4/directa.util';
import { esTerminalCd } from './avance-fases';
import type {
  CaracterDirectaDto,
  DesiertoFase3DirectaDto,
  DictamenDirectaDto,
  DocumentoFase3DirectaDto,
  TipoDocumentoFase3Directa,
} from './fase3.dto';
import {
  avisoAdjudicacionDirecta,
  documentosFase3Directa,
  formatoAcuse,
  mismosDatosDocumento,
  PREFIJO_DOCUMENTO_FASE3_DIRECTA,
  type DocumentoEmitidoFase3Directa,
  type SeccionDocumentoDirecta,
  type UltimosDatosDocumento,
  ultimosDatosDe,
} from './fase3.documentos';

type Dictamenes = Record<string, DictamenDirectaDto>;
type Rnc = 'HABILITADO' | 'EN_TRAMITE';
type Db = Prisma.TransactionClient;
type ExpedienteDirecta = Awaited<ReturnType<ContratacionDirectaAcceso['assert']>>;

function fechaValida(fecha: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const d = new Date(`${fecha}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(fecha);
}

function textoObligatorio(value: string | undefined, mensaje: string) {
  const texto = value?.trim();
  if (!texto) throw new BadRequestException(mensaje);
  return texto;
}

/** 'AAAA-MM-DD' → 'DD/MM/AAAA'. */
function ddmmaaaa(fecha: string) {
  return fecha.split('-').reverse().join('/');
}

function importeBs(value?: number) {
  return value == null
    ? 'No aplica'
    : `Bs. ${value.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

@Injectable()
export class Fase3DirectaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acceso: ContratacionDirectaAcceso,
  ) {}

  private async estado(db: Db, expediente: ExpedienteDirecta) {
    const expedienteId = expediente.id;
    const [fases, fase3, participantes, evaluaciones, items, fase1, ciclos, contratos] =
      await Promise.all([
        db.contratacionDirecta.findUnique({ where: { expedienteId } }),
        db.contratacionDirectaFase3.findUnique({ where: { expedienteId } }),
        db.contratacionDirectaInvitado.findMany({ where: { expedienteId, deletedAt: null } }),
        db.evaluacionResultados.findMany({
          where: {
            deletedAt: null,
            oferenteCalificado: true,
            oferta: { expedienteId, deletedAt: null },
          },
          include: { oferta: true },
        }),
        db.presupuestoItem.findMany({
          where: { expedienteId, deletedAt: null },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        }),
        db.fasePreparatoria.findUnique({
          where: { expedienteId },
          select: {
            requiereGarantiaLaboral: true,
            porcentajeGarantiaLaboral: true,
            porcentajeFielCumplimiento: true,
            porcentajeMantenimientoOferta: true,
          },
        }),
        db.decaimientoFase4.findMany({
          where: { expedienteId, deletedAt: null },
          orderBy: { numeroCiclo: 'asc' },
          select: {
            numeroCiclo: true,
            estado: true,
            decision: true,
            infractorEvaluacionId: true,
            subsiguienteEvaluacionId: true,
          },
        }),
        db.contratoFase4.count({ where: { expedienteId, estado: 'GENERADO', deletedAt: null } }),
      ]);

    const dictamenes = (fase3?.dictamenes ?? {}) as unknown as Dictamenes;
    const porcentaje = (valor: Prisma.Decimal | null | undefined) =>
      valor == null ? null : Number(valor);
    const aspectos = objeto(objeto(fases?.modulos)['aspectos-generales']);
    const plazoFase1 = objeto(aspectos.datos).plazoEjecucion;
    const documentos = documentosFase3Directa(fase3?.documentos);
    const participantesPorEvaluacion = new Map(
      participantes
        .filter((p) => p.evaluacionId && p.resultado === 'CALIFICADO')
        .map((p) => [p.evaluacionId, p]),
    );
    const oferentes = evaluaciones
      .filter((e) => participantesPorEvaluacion.has(e.id))
      .map((e) => {
        const participante = participantesPorEvaluacion.get(e.id)!;
        const evaluacion = participante.evaluacion as unknown as {
          LEGAL?: { rnc?: Rnc };
          ECONOMICA?: {
            justificacion?: string;
            gastosAdministrativos?: number;
            utilidadNeta?: number;
          };
        };
        const dictamen = (dictamenes[e.id] as DictamenDirectaDto | undefined) ?? null;
        const rncFase2 = evaluacion?.LEGAL?.rnc ?? null;
        const decaido = ciclos.find((c) => c.infractorEvaluacionId === e.id);
        const readjudicado = ciclos.find(
          (c) => c.decision === 'SUBSIGUIENTE' && c.subsiguienteEvaluacionId === e.id,
        );
        return {
          evaluacionId: e.id,
          nombre: e.nombreProveedorEvaluado,
          rif: e.rifProveedorEvaluado,
          montoOfertaBs: Number(e.oferta.montoOfertaBs),
          posicionPrelacion: e.posicionPrelacion,
          puntuacionFinal: null,
          rnc: dictamen?.rnc ?? rncFase2,
          rncFase2,
          justificacionPrecio: evaluacion?.ECONOMICA?.justificacion ?? null,
          gastosAdministrativos: evaluacion?.ECONOMICA?.gastosAdministrativos ?? null,
          utilidadNeta: evaluacion?.ECONOMICA?.utilidadNeta ?? null,
          dictamen,
          decaimiento: {
            decaido: !!decaido,
            cicloDecaimiento: decaido?.numeroCiclo ?? null,
            estadoDecaimiento: decaido?.estado ?? null,
            readjudicado: !!readjudicado,
            cicloReadjudicacion: readjudicado?.numeroCiclo ?? null,
          },
        };
      })
      .sort(
        (a, b) =>
          a.montoOfertaBs - b.montoOfertaBs ||
          compararPrelacion(a, b) ||
          participantesPorEvaluacion
            .get(a.evaluacionId)!
            .id.localeCompare(participantesPorEvaluacion.get(b.evaluacionId)!.id),
      );

    const caracter = expediente.caracterAdjudicacion as 'TOTAL' | 'PARCIAL' | null;
    const cerradaAt = fase3?.cerradaAt ?? null;
    const requiereComision = aplicaComision(expediente);
    const faseHabilitada =
      !!fases?.fase2CerradaAt &&
      !fases.desiertoFase2 &&
      expediente.estatusProceso !== 'DESIERTO' &&
      expediente.estatusProceso !== 'ANULADO';
    const ganadores = oferentes.filter((o) => o.dictamen?.adjudicado);
    const dictamenesCompletos =
      ganadores.length > 0 &&
      (caracter === 'TOTAL'
        ? !!oferentes[0]?.dictamen?.adjudicado && ganadores.length === 1
        : caracter === 'PARCIAL' && oferentes.every((o) => !!o.dictamen));
    const documento = (tipo: TipoDocumentoFase3Directa) => documentos.find((d) => d.tipo === tipo);
    // Cerrar la Fase 3 marca el avance, pero sigue editable (QA 14-12) hasta que la Fase 4
    // genere un contrato o abra un decaimiento: ahí la adjudicación queda fija.
    const formalizada = contratos > 0 || ciclos.length > 0;
    const disponible = faseHabilitada && !formalizada && !esTerminalCd(expediente.estatusProceso);
    const puedeEmitirInforme = disponible && dictamenesCompletos;
    const puedeEmitirRemision = puedeEmitirInforme && requiereComision && !!documento('informe');
    const puedeEmitirOpinion = puedeEmitirRemision && !!documento('remision');
    const puedeEmitirResolucion =
      puedeEmitirInforme && !!documento('informe') && (!requiereComision || !!documento('opinion'));
    const puedeNotificar = puedeEmitirResolucion && !!documento('resolucion');
    // El acuse firmado no es requisito para pasar a la Fase 4: el oficio queda en blanco para
    // la firma física y el acuse se carga cuando la empresa lo devuelva (QA 14-12).
    const listaParaCerrar =
      puedeNotificar &&
      ganadores.every((o) => !!avisoAdjudicacionDirecta(documentos, o.evaluacionId));
    const puedeCerrar = listaParaCerrar && !cerradaAt;
    const puedeCargarAcuse =
      faseHabilitada && !!documento('resolucion') && expediente.estatusProceso !== 'CERRADO';
    const acuseDe = (evaluacionId: string) => {
      const aviso = avisoAdjudicacionDirecta(documentos, evaluacionId);
      return {
        notificacionEmitida: !!aviso,
        pendiente: !!aviso && !aviso.acuseId,
        fechaNotificacion: aviso?.fecha ?? null,
        fechaEfectiva: aviso?.acuseId ? (aviso.fechaEfectiva ?? null) : null,
      };
    };
    const puedeDeclararDesierto =
      disponible &&
      caracter === 'PARCIAL' &&
      oferentes.length > 0 &&
      oferentes.every((o) => o.dictamen?.adjudicado === false) &&
      !documentos.length;

    return {
      expedienteId,
      caracter,
      requiereComision,
      requiereJustificacionEmergencia: expediente.numeralCausalProcedenciaCd === '4',
      fase2CerradaAt: fases?.fase2CerradaAt ?? null,
      fase1: {
        plazoEjecucion: typeof plazoFase1 === 'string' ? plazoFase1 : null,
        requiereGarantiaLaboral: fase1?.requiereGarantiaLaboral ?? false,
        porcentajeGarantiaLaboral: porcentaje(fase1?.porcentajeGarantiaLaboral),
        porcentajeFielCumplimiento: porcentaje(fase1?.porcentajeFielCumplimiento),
        porcentajeMantenimientoOferta: porcentaje(fase1?.porcentajeMantenimientoOferta),
      },
      requiereGarantiaLaboral: fase1?.requiereGarantiaLaboral ?? false,
      cerradaAt,
      oferentes: oferentes.map((o) =>
        o.dictamen?.adjudicado ? { ...o, acuse: acuseDe(o.evaluacionId) } : o,
      ),
      items: items.map((i) => ({
        id: i.id,
        descripcion: i.descripcionItem,
        codigoPartida: i.codigoPartida,
      })),
      documentos,
      /** Lo escrito en documentos ya invalidados, para precargar (OBS-56). */
      ultimosDatos: objeto(fase3?.ultimosDatos) as Record<string, UltimosDatosDocumento>,
      gates: {
        faseHabilitada,
        /** Se puede dictaminar y emitir: también con la fase cerrada, salvo contrato o decaimiento. */
        puedeModificar: disponible,
        /** Resolución y notificaciones emitidas: lo que exige pasar a la Fase 4. */
        listaParaCerrar,
        puedeCambiarCaracter: disponible && !Object.keys(dictamenes).length,
        dictamenesCompletos,
        puedeEmitirInforme,
        puedeEmitirRemision,
        puedeEmitirOpinion,
        puedeEmitirResolucion,
        puedeNotificar,
        puedeCargarAcuse,
        puedeCerrar,
        puedeDeclararDesierto,
      },
    };
  }

  async getEstado(expedienteId: string, user: UsuarioActual) {
    return this.estado(this.prisma, await this.acceso.assert(expedienteId, user));
  }

  async setCaracter(expedienteId: string, dto: CaracterDirectaDto, user: UsuarioActual) {
    await this.acceso.transaccion(expedienteId, user, async (tx, expediente) => {
      const actual = await this.estado(tx, expediente);
      if (!actual.gates.puedeCambiarCaracter || !actual.oferentes.length) {
        throw new ConflictException('Cierre la Fase 2 y confirme el carácter antes de dictaminar.');
      }
      await tx.expedienteContratacion.update({
        where: { id: expedienteId },
        data: { caracterAdjudicacion: dto.caracter, updatedBy: user.id },
      });
    });
    return this.getEstado(expedienteId, user);
  }

  async guardarDictamen(
    expedienteId: string,
    evaluacionId: string,
    dto: DictamenDirectaDto,
    user: UsuarioActual,
  ) {
    await this.acceso.transaccion(expedienteId, user, async (tx, expediente) => {
      const actual = await this.estado(tx, expediente);
      if (!actual.gates.puedeModificar || !actual.caracter) {
        throw new ConflictException('La adjudicación no está habilitada para modificación.');
      }
      const oferente = actual.oferentes.find((o) => o.evaluacionId === evaluacionId);
      if (!oferente)
        throw new NotFoundException('El oferente no está calificado en este expediente.');
      const total = actual.caracter === 'TOTAL';
      if (total && (actual.oferentes[0].evaluacionId === evaluacionId) !== dto.adjudicado) {
        throw new BadRequestException(
          'En adjudicación total se adjudica únicamente a la primera opción.',
        );
      }

      const datos: DictamenDirectaDto = dto.adjudicado
        ? await this.validarGanador(tx, actual, oferente, dto)
        : {
            adjudicado: false,
            causaNoAdjudicacion: textoObligatorio(
              dto.causaNoAdjudicacion,
              'Indique el motivo de no adjudicación.',
            ),
          };
      const porId = new Map(actual.items.map((i) => [i.id, i]));
      const partidas = datos.partidas?.join(', ') ?? null;
      const alcance = datos.itemIds?.map((id) => porId.get(id)!.descripcion).join('; ') ?? null;
      const native = {
        tipoDictamen: actual.caracter,
        oferenteAdjudicadoProcedimiento: datos.adjudicado,
        causaNoAdjudicado: datos.causaNoAdjudicacion ?? null,
        montoAdjudicadoTotal: total ? (datos.montoBs ?? null) : null,
        montoAdjudicadoParcial: !total ? (datos.montoBs ?? null) : null,
        plazoEjecucionOfertaGanadora: total ? (datos.plazoDias ?? null) : null,
        plazoEjecucionOfertaParcial: !total ? (datos.plazoDias ?? null) : null,
        partidasAdjudicadasTotal: total ? partidas : null,
        partidasAdjudicadasParcial: total ? null : partidas,
        alcanceAdjudicacionParcial: total ? null : alcance,
        cantidadRenglones: total ? null : (datos.itemIds?.length ?? null),
        montoManoObraOfertado: datos.manoObraBs ?? null,
        notificacionGenerada: false,
        updatedBy: user.id,
      };
      await tx.dictamenAdjudicacion.upsert({
        where: { evaluacionId },
        create: { expedienteId, evaluacionId, ...native, createdBy: user.id },
        update: native,
      });
      await tx.evaluacionResultados.update({
        where: { id: evaluacionId },
        data: {
          posicionPrelacionAdjudicacion: datos.adjudicado && !total ? 'Primera Opción' : null,
        },
      });
      const dictamenes: Dictamenes = Object.fromEntries(
        actual.oferentes.filter((o) => o.dictamen).map((o) => [o.evaluacionId, o.dictamen!]),
      );
      dictamenes[evaluacionId] = datos;
      await this.invalidar(tx, expedienteId, actual.documentos);
      // Los documentos se vuelven a emitir, pero lo escrito en ellos se conserva (OBS-56).
      const ultimosDatos = {
        ...actual.ultimosDatos,
        ...ultimosDatosDe(actual.documentos),
      } as unknown as Prisma.InputJsonObject;
      await tx.contratacionDirectaFase3.upsert({
        where: { expedienteId },
        create: {
          expedienteId,
          dictamenes: dictamenes as unknown as Prisma.InputJsonObject,
          ultimosDatos,
        },
        update: {
          dictamenes: dictamenes as unknown as Prisma.InputJsonObject,
          documentos: [],
          ultimosDatos,
        },
      });
      await this.reabrirSiNoCumple(tx, expediente, user.id);
    });
    return this.getEstado(expedienteId, user);
  }

  private async validarGanador(
    tx: Db,
    actual: Awaited<ReturnType<Fase3DirectaService['estado']>>,
    oferente: { evaluacionId: string; montoOfertaBs: number },
    dto: DictamenDirectaDto,
  ): Promise<DictamenDirectaDto> {
    if (dto.montoBs == null || dto.plazoDias == null) {
      throw new BadRequestException('Complete el monto adjudicado y el plazo ofertado.');
    }
    const total = actual.caracter === 'TOTAL';
    if (!total && dto.montoBs > oferente.montoOfertaBs) {
      throw new BadRequestException('El monto parcial no puede exceder el ofertado.');
    }
    if (total && dto.montoBs !== oferente.montoOfertaBs) {
      textoObligatorio(
        dto.justificacionMonto,
        'Justifique la diferencia frente al monto ofertado.',
      );
    }
    const fase1 = await tx.fasePreparatoria.findUnique({
      where: { expedienteId: actual.expedienteId },
      select: { requiereGarantiaLaboral: true, porcentajeMantenimientoOferta: true },
    });
    if (fase1?.requiereGarantiaLaboral && dto.manoObraBs == null) {
      throw new BadRequestException('Indique el monto de mano de obra para la fianza laboral.');
    }
    if (dto.manoObraBs != null && dto.manoObraBs > dto.montoBs) {
      throw new BadRequestException('La mano de obra no puede exceder el monto adjudicado.');
    }
    if (Number(fase1?.porcentajeMantenimientoOferta ?? 0) > 0) {
      textoObligatorio(dto.validacionGarantia, 'Valide la garantía de mantenimiento exigida.');
    }
    textoObligatorio(dto.cumplimientoTecnico, 'Certifique el cumplimiento técnico de la oferta.');
    textoObligatorio(dto.capacidadOperativa, 'Indique la capacidad operativa verificada.');
    const itemIds = total ? actual.items.map((i) => i.id) : (dto.itemIds ?? []);
    const disponibles = new Map(actual.items.map((i) => [i.id, i.codigoPartida]));
    if (!itemIds.length || itemIds.some((id) => !disponibles.has(id))) {
      throw new BadRequestException('Seleccione renglones del presupuesto de este expediente.');
    }
    const asignados = new Set(
      actual.oferentes
        .filter((o) => o.evaluacionId !== oferente.evaluacionId && o.dictamen?.adjudicado)
        .flatMap((o) => o.dictamen?.itemIds ?? []),
    );
    if (itemIds.some((id) => asignados.has(id))) {
      throw new ConflictException('Uno o más renglones ya están adjudicados a otro oferente.');
    }
    const posibles = new Map(
      actual.oferentes
        .filter((o) => o.evaluacionId !== oferente.evaluacionId)
        .map((o, i) => [o.evaluacionId, i]),
    );
    const reservas = total ? [] : (dto.reservas ?? []);
    if (
      reservas.some(
        (id, index) =>
          !posibles.has(id) ||
          (index > 0 && posibles.get(reservas[index - 1])! >= posibles.get(id)!),
      )
    ) {
      throw new BadRequestException(
        'Las reservas deben ser oferentes calificados en orden de prelación.',
      );
    }
    const partidasValidas = new Set(itemIds.map((id) => disponibles.get(id)!));
    const partidas = dto.partidas?.length ? dto.partidas : [...partidasValidas];
    if (partidas.some((p) => !partidasValidas.has(p))) {
      throw new BadRequestException('Las partidas deben provenir de los renglones adjudicados.');
    }
    return { ...dto, itemIds, reservas, partidas };
  }

  private async invalidar(
    tx: Db,
    expedienteId: string,
    documentos: DocumentoEmitidoFase3Directa[],
  ) {
    const ids = documentos.flatMap((d) => (d.acuseId ? [d.id, d.acuseId] : [d.id]));
    if (!ids.length) return;
    await tx.contratacionDirectaDocumento.updateMany({
      where: { expedienteId, id: { in: ids } },
      data: { estaDesactualizado: true },
    });
    const evaluaciones = documentos.flatMap((d) => (d.evaluacionId ? [d.evaluacionId] : []));
    if (evaluaciones.length) {
      await tx.dictamenAdjudicacion.updateMany({
        where: { expedienteId, evaluacionId: { in: evaluaciones } },
        data: { notificacionGenerada: false },
      });
    }
  }

  async emitir(
    expedienteId: string,
    tipo: TipoDocumentoFase3Directa,
    dto: DocumentoFase3DirectaDto,
    user: UsuarioActual,
  ) {
    await this.acceso.transaccion(expedienteId, user, async (tx, expediente) => {
      const actual = await this.estado(tx, expediente);
      const gates = actual.gates;
      const permitido = {
        informe: gates.puedeEmitirInforme,
        remision: gates.puedeEmitirRemision,
        opinion: gates.puedeEmitirOpinion,
        resolucion: gates.puedeEmitirResolucion,
        notificacion: gates.puedeNotificar,
      }[tipo];
      if (!permitido) throw new ConflictException('Complete el documento o fase anterior primero.');
      if (!fechaValida(dto.fecha))
        throw new BadRequestException('Indique una fecha de emisión válida.');
      const documentoPrevio: Partial<Record<TipoDocumentoFase3Directa, TipoDocumentoFase3Directa>> =
        {
          remision: 'informe',
          opinion: 'remision',
          resolucion: actual.requiereComision ? 'opinion' : 'informe',
          notificacion: 'resolucion',
        };
      const previo = actual.documentos.find((d) => d.tipo === documentoPrevio[tipo]);
      if (previo && dto.fecha < previo.fecha) {
        throw new BadRequestException(
          'La fecha de emisión no puede ser anterior al documento precedente.',
        );
      }
      const ganador = actual.oferentes.find(
        (o) => o.evaluacionId === dto.evaluacionId && o.dictamen?.adjudicado,
      );
      if (tipo === 'notificacion' && !ganador) {
        throw new BadRequestException('Solo se notifica a oferentes adjudicados.');
      }
      if (tipo === 'opinion' && !dto.sentido) {
        throw new BadRequestException('Indique el sentido de la opinión técnica.');
      }
      if (tipo === 'resolucion') {
        // La justificación del apartamiento se integra en la motivación (p. 200).
        textoObligatorio(dto.motivacion, 'Complete la motivación de la Máxima Autoridad.');
        if (dto.fechaNotificacion != null) {
          if (!fechaValida(dto.fechaNotificacion))
            throw new BadRequestException('fechaNotificacion: indique una fecha válida.');
          if (dto.fechaNotificacion < dto.fecha)
            throw new BadRequestException(
              'fechaNotificacion: no puede ser anterior a la fecha de la resolución.',
            );
        }
      } else if (dto.fechaNotificacion != null) {
        throw new BadRequestException('fechaNotificacion solo se registra con la resolución.');
      }
      const secciones = this.seccionesDocumento(expediente, actual, tipo, dto);
      const orden = ['informe', 'remision', 'opinion', 'resolucion', 'notificacion'];
      const anterior = actual.documentos.find(
        (d) => d.tipo === tipo && (tipo !== 'notificacion' || d.evaluacionId === dto.evaluacionId),
      );
      // Sin cambios en los datos solo se rehace este documento, con los vigentes (Misael 14-12):
      // los siguientes y el acuse siguen valiendo, y el Informe toma el N° de la Opinión.
      const sinCambios = mismosDatosDocumento(anterior, dto);
      const obsoletos = sinCambios
        ? [anterior!]
        : actual.documentos.filter((d) =>
            tipo === 'notificacion'
              ? d.tipo === tipo && d.evaluacionId === dto.evaluacionId
              : orden.indexOf(d.tipo) >= orden.indexOf(tipo),
          );
      await this.invalidar(
        tx,
        expedienteId,
        sinCambios ? [{ ...anterior!, acuseId: undefined }] : obsoletos,
      );
      // El Word sale de su plantilla, con los documentos vigentes más el que se emite.
      const ctx = await contextoDocumentosDirecta(tx, expedienteId);
      const vigentes = actual.documentos.filter((d) => !obsoletos.includes(d));
      const binario = renderizarPlantillaDirecta(
        PLANTILLAS_FASE3_DIRECTA[tipo],
        datosDocumentoFase3(
          ctx,
          tipo,
          [
            ...vigentes,
            {
              tipo,
              numero: dto.numero.trim(),
              fecha: dto.fecha,
              datos: dto,
              sentido: dto.sentido,
              evaluacionId: ganador?.evaluacionId,
            },
          ],
          ganador?.evaluacionId,
        ),
      );
      const invitado = ganador
        ? await tx.contratacionDirectaInvitado.findFirst({
            where: { expedienteId, evaluacionId: ganador.evaluacionId },
            select: { id: true },
          })
        : null;
      const id = await this.registrar(tx, {
        expedienteId,
        tipo: tipo.toUpperCase(),
        creadoPor: user.id,
        invitadoId: invitado?.id,
        nombre: `${tipo}-cd-${expediente.codigoNomenclatura}.docx`,
        mimeType: MIME_DOCX,
        contenido: binario,
      });
      const emitido: DocumentoEmitidoFase3Directa = {
        id,
        tipo,
        numero: dto.numero.trim(),
        fecha: dto.fecha,
        ...(tipo === 'resolucion' &&
          dto.fechaNotificacion && { fechaNotificacion: dto.fechaNotificacion }),
        secciones,
        datos: { ...dto },
        ...(ganador && { evaluacionId: ganador.evaluacionId }),
        ...(tipo === 'opinion' && dto.sentido && { sentido: dto.sentido }),
        ...(sinCambios &&
          anterior?.acuseId && {
            acuseId: anterior.acuseId,
            acuseMime: anterior.acuseMime,
            fechaEfectiva: anterior.fechaEfectiva,
          }),
      };
      const documentos = [...actual.documentos.filter((d) => !obsoletos.includes(d)), emitido];
      await tx.contratacionDirectaFase3.update({
        where: { expedienteId },
        data: { documentos: documentos as unknown as Prisma.InputJsonArray },
      });
      if (ganador && tipo === 'notificacion') {
        await tx.dictamenAdjudicacion.update({
          where: { evaluacionId: ganador.evaluacionId },
          data: { notificacionGenerada: true },
        });
      }
      await this.reabrirSiNoCumple(tx, expediente, user.id);
    });
    return this.getEstado(expedienteId, user);
  }

  private seccionesDocumento(
    expediente: ExpedienteDirecta,
    actual: Awaited<ReturnType<Fase3DirectaService['estado']>>,
    tipo: TipoDocumentoFase3Directa,
    dto: DocumentoFase3DirectaDto,
  ): SeccionDocumentoDirecta[] {
    const secciones: SeccionDocumentoDirecta[] = [
      {
        titulo: 'Identificación del procedimiento',
        lineas: [
          `Contratación Directa · ${expediente.codigoNomenclatura}`,
          `Objeto: ${expediente.descripcionObjeto}`,
          `Correlativo: ${dto.numero.trim()}`,
          `Fecha: ${ddmmaaaa(dto.fecha)}`,
        ],
      },
    ];
    if (tipo === 'informe' || tipo === 'resolucion' || tipo === 'notificacion') {
      const ganadores = actual.oferentes.filter(
        (o) =>
          o.dictamen?.adjudicado &&
          (tipo !== 'notificacion' || o.evaluacionId === dto.evaluacionId),
      );
      for (const ganador of ganadores) {
        const d = ganador.dictamen!;
        const renglones = actual.items
          .filter((i) => d.itemIds?.includes(i.id))
          .map((i) => i.descripcion)
          .join('; ');
        secciones.push({
          titulo: `${ganador.nombre} · ${ganador.rif}`,
          lineas: [
            `Carácter: ${actual.caracter}`,
            `Oferta recibida: ${importeBs(ganador.montoOfertaBs)}`,
            `Monto adjudicado: ${importeBs(d.montoBs)}`,
            `Plazo: ${d.plazoDias} días`,
            `Partidas: ${d.partidas?.join(', ')}`,
            `Renglones: ${renglones}`,
            `Estado RNC: ${ganador.rnc ?? 'Sin dato'}`,
            `Cumplimiento técnico: ${d.cumplimientoTecnico}`,
            `Capacidad operativa: ${d.capacidadOperativa}`,
            // La mano de obra y la validación de garantía son datos internos: no van al oficio.
            ...(tipo !== 'notificacion' && d.manoObraBs != null
              ? [`Mano de obra: ${importeBs(d.manoObraBs)}`]
              : []),
            ...(tipo !== 'notificacion' && d.validacionGarantia
              ? [`Validación de garantía: ${d.validacionGarantia}`]
              : []),
            ...(d.justificacionMonto ? [`Ajuste del monto: ${d.justificacionMonto}`] : []),
          ],
        });
      }
    }
    if (tipo === 'informe') {
      const analisis = textoObligatorio(
        dto.analisisPrecios,
        'Incluya la conclusión del análisis comparativo de precios.',
      );
      const emergencia = actual.requiereJustificacionEmergencia;
      const justificacion = emergencia
        ? textoObligatorio(
            dto.justificacionEmergencia,
            'Justifique las cantidades indispensables para atender la emergencia.',
          )
        : dto.justificacionEmergencia?.trim();
      secciones.push({
        titulo: 'Análisis comparativo y recomendación',
        lineas: [
          analisis,
          ...(justificacion ? [`Justificación de cantidades: ${justificacion}`] : []),
        ],
      });
      const asignados = new Set(actual.oferentes.flatMap((o) => o.dictamen?.itemIds ?? []));
      const desiertos = actual.items.filter((item) => !asignados.has(item.id));
      if (actual.caracter === 'PARCIAL' && desiertos.length) {
        secciones.push({
          titulo: 'Renglones sin adjudicar',
          lineas: [
            ...desiertos.map((i) => i.descripcion),
            textoObligatorio(
              dto.motivoDesiertoParcial,
              'Indique el motivo de los renglones sin adjudicar.',
            ),
          ],
        });
      }
    }
    if (tipo === 'remision')
      secciones.push({
        titulo: 'Remisión',
        lineas: [
          'Se remite el expediente y su Informe de Verificación y Recomendación a la Comisión de Contrataciones para opinión técnica.',
        ],
      });
    if (tipo === 'opinion')
      secciones.push({
        titulo: 'Opinión técnica',
        lineas: [
          `Sentido de la opinión consultiva: ${dto.sentido}`,
          ...(dto.motivacion?.trim() ? [dto.motivacion.trim()] : []),
        ],
      });
    if (tipo === 'resolucion')
      secciones.push({
        titulo: 'Motivación y decisión',
        lineas: [
          dto.motivacion!.trim(),
          ...(dto.justificacionApartamiento?.trim() &&
          dto.justificacionApartamiento.trim() !== dto.motivacion!.trim()
            ? [
                `Razones del apartamiento de la opinión técnica: ${dto.justificacionApartamiento.trim()}`,
              ]
            : []),
          ...(dto.fechaNotificacion
            ? [`Fecha de notificación de la adjudicación: ${ddmmaaaa(dto.fechaNotificacion)}`]
            : []),
        ],
      });
    if (tipo === 'notificacion')
      secciones.push({
        titulo: 'Notificación y constancia',
        lineas: [
          `Se comunica la adjudicación acordada mediante Resolución ${actual.documentos.find((d) => d.tipo === 'resolucion')!.numero}.`,
          'Fecha de recepción efectiva: ____________________',
          'Nombre, cédula y firma de quien recibe: ____________________',
        ],
      });
    return secciones;
  }

  async cargarAcuse(
    expedienteId: string,
    evaluacionId: string,
    fecha: string,
    archivo: Express.Multer.File | undefined,
    user: UsuarioActual,
  ) {
    if (!archivo?.buffer?.length) throw new BadRequestException('Adjunte el acuse firmado.');
    if (!fechaValida(fecha))
      throw new BadRequestException('Indique la fecha efectiva de la notificación.');
    exigirNoPosteriorAHoy(fecha, 'La fecha del acuse');
    const { mimeType, extension } = formatoAcuse(archivo);
    await this.acceso.transaccion(expedienteId, user, async (tx, expediente) => {
      const actual = await this.estado(tx, expediente);
      const aviso = avisoAdjudicacionDirecta(actual.documentos, evaluacionId);
      // Se puede cargar con la Fase 3 cerrada, ya en la Fase 4 (QA 14-12).
      if (!actual.gates.puedeCargarAcuse || !aviso) {
        throw new ConflictException('Emita la notificación antes de registrar el acuse.');
      }
      if (fecha < aviso.fecha)
        throw new BadRequestException('El acuse no puede preceder al oficio.');
      const contrato = await tx.contratoFase4.findFirst({
        where: { expedienteId, evaluacionId, estado: 'GENERADO', deletedAt: null },
        select: { datosDirecta: true },
      });
      const firma = contrato && datosContratoDirecta(contrato.datosDirecta).fechaFirma;
      if (firma && fecha > firma) {
        throw new BadRequestException(
          `El acuse no puede ser posterior a la firma del contrato (${firma.split('-').reverse().join('/')}).`,
        );
      }
      const invitado = await tx.contratacionDirectaInvitado.findFirst({
        where: { expedienteId, evaluacionId },
        select: { id: true },
      });
      if (aviso.acuseId) {
        await tx.contratacionDirectaDocumento.update({
          where: { id: aviso.acuseId },
          data: { estaDesactualizado: true },
        });
      }
      const acuseId = await this.registrar(tx, {
        expedienteId,
        tipo: 'ACUSE',
        creadoPor: user.id,
        invitadoId: invitado?.id,
        nombre: `acuse-notificacion-cd-${expediente.codigoNomenclatura}.${extension}`,
        mimeType,
        contenido: archivo.buffer,
      });
      const documentos = actual.documentos.map((doc) =>
        doc.id === aviso.id ? { ...doc, acuseId, acuseMime: mimeType, fechaEfectiva: fecha } : doc,
      );
      await tx.contratacionDirectaFase3.update({
        where: { expedienteId },
        data: { documentos: documentos as unknown as Prisma.InputJsonArray },
      });
    });
    return this.getEstado(expedienteId, user);
  }

  private async registrar(
    tx: Db,
    datos: {
      expedienteId: string;
      tipo: string;
      creadoPor: string;
      invitadoId?: string;
      nombre: string;
      mimeType: string;
      contenido: Buffer;
    },
  ) {
    const { creadoPor, ...doc } = datos;
    const tipo = `${PREFIJO_DOCUMENTO_FASE3_DIRECTA}${doc.tipo}`;
    const creado = await guardarDocumentoDirecta(tx, { ...doc, tipo, createdBy: creadoPor });
    return creado.id;
  }

  async descargar(expedienteId: string, documentoId: string, user: UsuarioActual) {
    await this.acceso.assert(expedienteId, user);
    const doc = await this.prisma.contratacionDirectaDocumento.findFirst({
      where: {
        id: documentoId,
        expedienteId,
        tipo: { startsWith: PREFIJO_DOCUMENTO_FASE3_DIRECTA },
      },
      select: { nombre: true, mimeType: true, contenido: true },
    });
    if (!doc) throw new NotFoundException('No existe ese documento de adjudicación.');
    return doc;
  }

  async declararDesierto(expedienteId: string, dto: DesiertoFase3DirectaDto, user: UsuarioActual) {
    if (
      ![dto.fechaInforme, dto.fechaResolucion, dto.fechaNotificacion].every(fechaValida) ||
      dto.fechaInforme > dto.fechaResolucion ||
      dto.fechaResolucion > dto.fechaNotificacion
    ) {
      throw new BadRequestException(
        'Verifique el orden y validez de las fechas de informe, resolución y notificación.',
      );
    }
    await this.acceso.transaccion(expedienteId, user, async (tx, expediente) => {
      const actual = await this.estado(tx, expediente);
      if (!actual.gates.puedeDeclararDesierto) {
        throw new ConflictException(
          'Solo procede el cierre desierto si todos los calificados tienen dictamen no adjudicado.',
        );
      }
      const base = [
        {
          titulo: 'Procedimiento',
          lineas: [
            `Contratación Directa ${expediente.codigoNomenclatura}`,
            `Objeto: ${expediente.descripcionObjeto}`,
          ],
        },
        ...(dto.causal
          ? [
              {
                titulo: 'Causal',
                lineas: [`Causal ${dto.causal}: ${CAUSAS_DESIERTO_DIRECTA[dto.causal - 1]}`],
              },
            ]
          : []),
        { titulo: 'Motivación', lineas: [dto.motivacion.trim()] },
        {
          titulo: 'Dictámenes',
          lineas: actual.oferentes.map(
            (o) => `${o.nombre} · ${o.rif} — ${o.dictamen?.causaNoAdjudicacion}`,
          ),
        },
      ];
      const entradas = [
        {
          tipo: 'informe-desierto',
          titulo: 'Informe de Recomendación de Declaratoria de Desierto',
          numero: dto.numeroInforme,
          fecha: dto.fechaInforme,
        },
        {
          tipo: 'resolucion-desierto',
          titulo: 'Acto Motivado de Resolución de Declaratoria de Desierto',
          numero: dto.numeroResolucion,
          fecha: dto.fechaResolucion,
        },
        {
          tipo: 'notificacion-fin',
          titulo: 'Oficio de Notificación de Fin de Procedimiento',
          numero: dto.numeroNotificacion,
          fecha: dto.fechaNotificacion,
        },
      ] as const;
      const documentos: DocumentoEmitidoFase3Directa[] = [];
      for (const entrada of entradas) {
        const secciones = [
          ...base,
          {
            titulo: 'Emisión',
            lineas: [`Correlativo: ${entrada.numero.trim()}`, `Fecha: ${ddmmaaaa(entrada.fecha)}`],
          },
        ];
        const id = await this.registrar(tx, {
          expedienteId,
          tipo: entrada.tipo.toUpperCase().replaceAll('-', '_'),
          creadoPor: user.id,
          nombre: `${entrada.tipo}-cd-${expediente.codigoNomenclatura}.docx`,
          mimeType: MIME_DOCX,
          contenido: crearDocxDirecta(entrada.titulo, secciones),
        });
        documentos.push({
          id,
          tipo: entrada.tipo,
          numero: entrada.numero.trim(),
          fecha: entrada.fecha,
          ...(dto.causal && { causal: dto.causal }),
          secciones,
        });
      }
      await tx.contratacionDirectaFase3.update({
        where: { expedienteId },
        data: {
          documentos: documentos as unknown as Prisma.InputJsonArray,
          cerradaAt: new Date(),
        },
      });
      await tx.expedienteContratacion.update({
        where: { id: expedienteId },
        data: {
          estatusProceso: 'DESIERTO',
          declaratoriaDesierto: true,
          causalDeclaratoriaDesierto: dto.causal
            ? `${dto.causal}. ${CAUSAS_DESIERTO_DIRECTA[dto.causal - 1]}`
            : 'Ningún oferente calificado fue adjudicado',
          justificacionDeclaratoriaDesierto: dto.motivacion.trim(),
          updatedBy: user.id,
        },
      });
    });
    return this.getEstado(expedienteId, user);
  }

  /**
   * Un cambio hecho con la Fase 3 ya cerrada que la deja sin resolución o notificaciones
   * (por ejemplo, un dictamen nuevo invalida los documentos) la devuelve a «en curso».
   */
  private async reabrirSiNoCumple(tx: Db, expediente: ExpedienteDirecta, userId: string) {
    const actual = await this.estado(tx, expediente);
    if (!actual.cerradaAt || actual.gates.listaParaCerrar) return;
    await tx.contratacionDirectaFase3.update({
      where: { expedienteId: expediente.id },
      data: { cerradaAt: null },
    });
    await tx.expedienteContratacion.update({
      where: { id: expediente.id },
      data: { estatusProceso: 'EN_EVALUACION', updatedBy: userId },
    });
  }

  async cerrar(expedienteId: string, user: UsuarioActual) {
    await this.acceso.transaccion(expedienteId, user, async (tx, expediente) => {
      const actual = await this.estado(tx, expediente);
      if (actual.cerradaAt) return;
      if (!actual.gates.puedeCerrar) {
        throw new ConflictException(
          'Emita la resolución y la notificación de todos los adjudicados.',
        );
      }
      await tx.contratacionDirectaFase3.update({
        where: { expedienteId },
        data: { cerradaAt: new Date() },
      });
      await tx.expedienteContratacion.update({
        where: { id: expedienteId },
        data: { estatusProceso: 'ADJUDICADO', updatedBy: user.id },
      });
    });
    return this.getEstado(expedienteId, user);
  }
}
