import { exigirNoExcluido } from '../common/utils/flujo-expediente.util';
import { condicionesDirecta } from '../contratacion-directa/documentos/fase1-documentos.mapper';
import type { ModulosDirecta } from '../contratacion-directa/contratacion-directa.reglas';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { EstatusProceso, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { alcanceDe, partidasDe } from './alcance-oferente.util';
import { GuardarContratoDto } from './dto/contrato.dto';
import { textoCausalDecaimiento } from './dto/decaimiento.dto';
import { prelacionEfectiva } from '../evaluacion-fase3/gestion-adjudicacion/prelacion.util';
import { compararPrelacion } from './prelacion-fase4.util';
import {
  type CondicionesBloques,
  SELECT_CONDICIONES,
  condicionesDe,
  expandirBloques,
} from './bloques-contrato';
import { fechaLarga, resolverTokens, unirPartidas } from './tokens-contrato.resolver';
import { DocumentosFase4Service } from './documentos-fase4.service';
import { aTextoPlano, renderizarPildoras } from './pildoras.util';
import { calcularVencimientos } from './dias-habiles.util';
import { documentosFase3Directa } from '../contratacion-directa/fase3.documentos';
import {
  datosContratoDirecta,
  enPrelacionDirecta,
  exigirContratoDirectaCompleto,
  fechaDirecta,
  notificacionEfectivaDirecta,
  acusePendienteDirecta,
  prepararDatosContratoDirecta,
  reservasDirectaParcial,
  tokensContratoDirecta,
  variablesContratoDirecta,
} from './directa.util';
import type {
  CaracterAdjudicacion,
  ClausulaContrato,
  EstatusOferenteFase4,
  OferenteFase4,
} from './types/fase4.types';

/** Estatus que la adjudicación puede mover. Los demás (anulado, desierto…) no se tocan. */
const ESTATUS_POR_ADJUDICACION = new Set<EstatusProceso>([
  'EN_EVALUACION',
  'ADJUDICADO',
  'CONTRATADO',
]);

/** Adjudicado vigente con su contrato generado: lo que permite cerrar el procedimiento en CD. */
function tieneContratoActivo(o: Pick<OferenteFase4, 'estatus' | 'contrato'>) {
  return (
    o.estatus === 'ADJUDICADO' && o.contrato?.estado === 'GENERADO' && !!o.contrato.documentoId
  );
}

/** Número decimal o null, sin arrastrar el `Decimal` de Prisma a la respuesta. */
function num(valor: unknown): number | null {
  return valor == null ? null : Number(valor);
}

@Injectable()
export class FormalizacionFase4Service {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documentos: DocumentosFase4Service,
  ) {}

  // ════════════════════════════════════════════════════════════════════
  //  Carga y control de acceso
  // ════════════════════════════════════════════════════════════════════

  async cargarExpediente(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.prisma.expedienteContratacion.findFirst({
      where: { id: expedienteId, deletedAt: null },
      select: {
        id: true,
        enteId: true,
        caracterAdjudicacion: true,
        estatusProceso: true,
        selladoFase4At: true,
        descripcionObjeto: true,
        codigoNomenclatura: true,
        modalidad: { select: { modalidadSeleccion: true } },
        contratacionDirectaFase3: {
          select: { cerradaAt: true, documentos: true, dictamenes: true },
        },
      },
    });
    if (!expediente) throw new NotFoundException(`Expediente ${expedienteId} no encontrado`);

    const accesoGlobal = user.rol === 'UNIVERSITAS' || user.rol === 'SUPERVISOR';
    if (!accesoGlobal && expediente.enteId !== user.enteId) {
      throw new ForbiddenException('No tiene acceso a este expediente');
    }
    exigirNoExcluido(expediente);
    const esDirecta = expediente.modalidad?.modalidadSeleccion === 'ADJUDICACION_DIRECTA';
    if (esDirecta && user.rol === 'SUPERVISOR' && expediente.enteId !== user.enteId) {
      const asignado = await this.prisma.supervisorAsignacion.findUnique({
        where: { supervisorId_enteId: { supervisorId: user.id, enteId: expediente.enteId } },
      });
      if (!asignado) throw new ForbiddenException('No tiene acceso a este expediente');
    }
    return { ...expediente, esDirecta };
  }

  /** Tras el cierre (por desierto o manual en CD) el expediente no admite más escrituras. */
  assertNoSellado(expediente: { selladoFase4At: Date | null; estatusProceso?: EstatusProceso }) {
    if (expediente.selladoFase4At) {
      throw new ConflictException(
        expediente.estatusProceso === 'CERRADO'
          ? 'Expediente cerrado: el procedimiento ya pasó a ejecución.'
          : 'Expediente sellado: la Fase 4 se cerró por declaratoria de desierto.',
      );
    }
  }

  /**
   * Contratación Directa: el usuario cierra el procedimiento cuando considera que pasó a
   * ejecución. Exige al menos un contrato generado de un adjudicado vigente y ningún
   * decaimiento en curso; el expediente queda CERRADO y sellado (Mariana, 09/12).
   */
  async cerrarProcedimiento(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    if (!expediente.esDirecta) {
      throw new BadRequestException(
        'El cierre manual del procedimiento aplica solo a Contratación Directa.',
      );
    }
    this.assertNoSellado(expediente);
    const estado = await this.getEstado(expedienteId, user);
    const motivo = !estado.gates.faseHabilitada
      ? 'La Fase 4 no está habilitada para este expediente.'
      : estado.cicloActivo
        ? 'Hay un decaimiento en curso: ciérrelo antes de cerrar el procedimiento.'
        : !estado.oferentes.some(tieneContratoActivo)
          ? 'Para cerrar el procedimiento debe haber al menos un contrato generado y activo.'
          : null;
    if (motivo) throw new BadRequestException(motivo);
    await this.prisma.expedienteContratacion.update({
      where: { id: expedienteId },
      data: { estatusProceso: 'CERRADO', selladoFase4At: new Date(), updatedBy: user.id },
    });
    return this.getEstado(expedienteId, user);
  }

  private listarCalificados(expedienteId: string) {
    return this.prisma.evaluacionResultados.findMany({
      where: {
        deletedAt: null,
        oferenteCalificado: true,
        oferta: { expedienteId, deletedAt: null },
      },
      include: {
        oferta: {
          select: {
            id: true,
            nombreProveedorOferente: true,
            rifProveedorOferente: true,
            nombreRepLegalOferente: true,
            cedulaRepLegalOferente: true,
            datosRegistroMercantilProveedorOferente: true,
            montoOfertaBs: true,
          },
        },
        dictamenAdjudicacion: true,
        contratoFase4: { include: { documento: true } },
      },
    });
  }

  private listarCiclos(expedienteId: string) {
    return this.prisma.decaimientoFase4.findMany({
      where: { expedienteId, deletedAt: null },
      include: {
        infractor: {
          select: { id: true, nombreProveedorEvaluado: true, rifProveedorEvaluado: true },
        },
        subsiguiente: {
          select: {
            id: true,
            nombreProveedorEvaluado: true,
            rifProveedorEvaluado: true,
            posicionPrelacion: true,
          },
        },
        documentos: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
      },
      orderBy: { numeroCiclo: 'asc' },
    });
  }

  /**
   * Pone el estatus del expediente según la adjudicación: ADJUDICADO si hay adjudicados
   * (o un decaimiento en curso), CONTRATADO si todos tienen su contrato generado, y
   * EN_EVALUACION si ya no queda ninguno. No toca un expediente sellado, desierto o anulado.
   */
  async sincronizarEstatus(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    if (expediente.selladoFase4At || !ESTATUS_POR_ADJUDICACION.has(expediente.estatusProceso)) {
      return;
    }
    const estado = await this.getEstado(expedienteId, user);
    // Sin dictamen de la Fase 3 no es el flujo nuevo: se deja como está.
    if (!estado.gates.faseHabilitada) return;

    const adjudicados = estado.oferentes.filter((o) => o.estatus === 'ADJUDICADO');
    let estatus: EstatusProceso;
    if (estado.cicloActivo) estatus = 'ADJUDICADO';
    else if (!adjudicados.length) estatus = 'EN_EVALUACION';
    else if (
      adjudicados.every((o) => o.contrato?.estado === 'GENERADO' && o.contrato.documentoId)
    ) {
      estatus = 'CONTRATADO';
    } else estatus = 'ADJUDICADO';

    if (estatus !== expediente.estatusProceso) {
      await this.prisma.expedienteContratacion.update({
        where: { id: expedienteId },
        data: { estatusProceso: estatus, updatedBy: user.id },
      });
    }
  }

  // ════════════════════════════════════════════════════════════════════
  //  Estado completo (§4.1 del brief)
  // ════════════════════════════════════════════════════════════════════

  async getEstado(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    const [calificados, ciclos] = await Promise.all([
      this.listarCalificados(expedienteId),
      this.listarCiclos(expedienteId),
    ]);

    const caracter = expediente.caracterAdjudicacion as CaracterAdjudicacion | null;
    const feriados = expediente.esDirecta
      ? await this.prisma.diaNoLaborableEnte.findMany({
          where: { enteId: expediente.enteId, activo: true, deletedAt: null },
          select: { fecha: true, fechaRecurrente: true, esRecurrente: true },
        })
      : [];
    const invitadosDirecta = expediente.esDirecta
      ? await this.prisma.contratacionDirectaInvitado.findMany({
          where: { expedienteId, resultado: 'CALIFICADO', deletedAt: null },
          select: { id: true, evaluacionId: true },
        })
      : [];
    const ordenDirecta = new Map(
      invitadosDirecta.map((invitado) => [invitado.evaluacionId, invitado.id]),
    );
    // Directa PARCIAL: número de renglón (lote) según el orden del presupuesto.
    const renglonDe = new Map(
      (expediente.esDirecta
        ? await this.prisma.presupuestoItem.findMany({
            where: { expedienteId, deletedAt: null },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            select: { id: true },
          })
        : []
      ).map((item, indice) => [item.id, indice + 1]),
    );
    const dictamenesDirecta = (expediente.contratacionDirectaFase3?.dictamenes ?? {}) as Record<
      string,
      { adjudicado?: boolean; itemIds?: string[] } | undefined
    >;
    const cicloActivo = ciclos.find((c) => c.estado === 'EN_CURSO') ?? null;
    const ciclosCerrados = ciclos.filter((c) => c.estado === 'CERRADO');

    const decaidos = new Set(ciclosCerrados.map((c) => c.infractorEvaluacionId));
    const sellado = !!expediente.selladoFase4At;

    const oferentes: OferenteFase4[] = calificados
      .filter((e) => !expediente.esDirecta || ordenDirecta.has(e.id))
      .map((e) => {
        const estatus = this.estatusDe(
          e.id,
          e.dictamenAdjudicacion,
          caracter,
          cicloActivo,
          ciclosCerrados,
          decaidos,
        );
        const fechaNotificacion = expediente.esDirecta
          ? notificacionEfectivaDirecta(
              expediente.contratacionDirectaFase3?.documentos,
              e.id,
              ciclosCerrados,
            )
          : null;
        return {
          evaluacionId: e.id,
          nombre: e.nombreProveedorEvaluado,
          rif: e.rifProveedorEvaluado,
          representanteLegal: e.nombreRepLegalEvaluado ?? null,
          posicionPrelacion: e.posicionPrelacion,
          posicionPrelacionAdjudicacion: e.posicionPrelacionAdjudicacion,
          puntuacionFinal: num(e.totalEvaluacion),
          montoOfertaBs: num(e.oferta.montoOfertaBs),
          estatus,
          montoContratoBs: this.montoContrato(
            e.id,
            e.dictamenAdjudicacion,
            caracter,
            ciclosCerrados,
          ),
          alcance: alcanceDe(e.id, e.dictamenAdjudicacion, ciclosCerrados),
          ...(expediente.esDirecta && {
            fechaNotificacion,
            acusePendiente: acusePendienteDirecta(
              expediente.contratacionDirectaFase3?.documentos,
              e.id,
            ),
            ...(fechaNotificacion
              ? calcularVencimientos(fechaNotificacion, feriados)
              : { fechaVencimientoGarantias: null, fechaVencimientoFirmaContrato: null }),
          }),
          contrato: e.contratoFase4
            ? {
                estado: e.contratoFase4.estado,
                generadoAt: e.contratoFase4.generadoAt,
                documentoId: e.contratoFase4.documentoId,
                estaDesactualizado: e.contratoFase4.documento?.estaDesactualizado ?? false,
              }
            : null,
          // En Directa, con el contrato generado ya no procede el decaimiento sino la rescisión.
          puedeDeclararDecaimiento:
            estatus === 'ADJUDICADO' &&
            !(expediente.esDirecta && e.contratoFase4?.estado === 'GENERADO'),
          ...(expediente.esDirecta && {
            renglones: (dictamenesDirecta[e.id]?.adjudicado
              ? (dictamenesDirecta[e.id]?.itemIds ?? [])
              : []
            )
              .map((id) => renglonDe.get(id))
              .filter((n): n is number => n != null)
              .sort((a, b) => a - b),
          }),
        };
      })
      .sort(
        (a, b) =>
          compararPrelacion(a, b) ||
          (expediente.esDirecta
            ? ordenDirecta.get(a.evaluacionId)!.localeCompare(ordenDirecta.get(b.evaluacionId)!)
            : 0),
      )
      // Se ordena por la evaluación; a la vista, el adjudicado lleva la opción de la Fase 3.
      .map(({ posicionPrelacionAdjudicacion, ...o }) => ({
        ...o,
        posicionPrelacion:
          caracter === 'PARCIAL'
            ? prelacionEfectiva(o.posicionPrelacion, posicionPrelacionAdjudicacion)
            : o.posicionPrelacion,
      }));

    const estadoDirectaTerminal =
      expediente.esDirecta &&
      (expediente.estatusProceso === 'ANULADO' ||
        (expediente.estatusProceso === 'DESIERTO' && !sellado));
    const faseHabilitada =
      !!caracter &&
      calificados.some(
        (e) => e.dictamenAdjudicacion && (!expediente.esDirecta || ordenDirecta.has(e.id)),
      ) &&
      (!expediente.esDirecta ||
        (!!expediente.contratacionDirectaFase3?.cerradaAt && !estadoDirectaTerminal));
    const hayAdjudicados = oferentes.some((o) => o.puedeDeclararDecaimiento);
    const candidatosSubsiguientes = this.candidatos(
      oferentes,
      caracter,
      cicloActivo?.infractorEvaluacionId,
      expediente.esDirecta
        ? {
            reservas: cicloActivo
              ? reservasDirectaParcial(
                  expediente.contratacionDirectaFase3?.dictamenes,
                  cicloActivo.infractorEvaluacionId,
                  ciclosCerrados,
                )
              : new Set<string>(),
          }
        : undefined,
    );

    return {
      expedienteId,
      caracterAdjudicacion: caracter,
      sellado,
      ...(expediente.esDirecta && {
        motivoBloqueoDirecta: !faseHabilitada
          ? estadoDirectaTerminal
            ? 'El expediente de Contratación Directa está cerrado sin pasar a formalización.'
            : 'Cierre la adjudicación de Contratación Directa con los acuses firmados de todos los adjudicados.'
          : null,
      }),
      gates: {
        faseHabilitada,
        decaimientoHabilitado: faseHabilitada && !sellado,
        contratosBloqueados: !!cicloActivo && caracter === 'TOTAL',
        puedeDeclararDecaimiento: faseHabilitada && !sellado && !cicloActivo && hayAdjudicados,
        // Solo CD: el botón «Cerrar procedimiento» (ver cerrarProcedimiento).
        puedeCerrarProcedimiento:
          expediente.esDirecta &&
          faseHabilitada &&
          !sellado &&
          !cicloActivo &&
          oferentes.some(tieneContratoActivo),
      },
      oferentes,
      cicloActivo: cicloActivo
        ? this.formatearCiclo(
            cicloActivo,
            oferentes,
            caracter,
            expediente.esDirecta ? candidatosSubsiguientes.length > 0 : undefined,
          )
        : null,
      ciclosCerrados: ciclosCerrados.map((c) =>
        this.formatearCiclo(
          c,
          oferentes,
          caracter,
          expediente.esDirecta ? c.decision === 'SUBSIGUIENTE' : undefined,
        ),
      ),
      candidatosSubsiguientes,
      participantesCierre: await this.participantesCierre(expedienteId),
    };
  }

  /** §5.1 — el orden importa: decaído y en decaimiento mandan sobre adjudicado. */
  private estatusDe(
    evaluacionId: string,
    dictamen: { tipoDictamen: string; oferenteAdjudicadoProcedimiento: boolean | null } | null,
    caracter: CaracterAdjudicacion | null,
    cicloActivo: { infractorEvaluacionId: string } | null,
    ciclosCerrados: { subsiguienteEvaluacionId: string | null; decision: string | null }[],
    decaidos: Set<string>,
  ): EstatusOferenteFase4 {
    if (decaidos.has(evaluacionId)) return 'DECAIDO';
    if (cicloActivo?.infractorEvaluacionId === evaluacionId) return 'EN_DECAIMIENTO';

    const asumioReadjudicacion = ciclosCerrados.some(
      (c) => c.decision === 'SUBSIGUIENTE' && c.subsiguienteEvaluacionId === evaluacionId,
    );
    if (asumioReadjudicacion) return 'ADJUDICADO';

    if (dictamen) {
      if (caracter === 'TOTAL' && dictamen.oferenteAdjudicadoProcedimiento !== false) {
        return 'ADJUDICADO';
      }
      if (caracter === 'PARCIAL' && dictamen.oferenteAdjudicadoProcedimiento === true) {
        return 'ADJUDICADO';
      }
    }
    return 'RESERVA';
  }

  /** §5.4 — base del dictamen más lo que haya asumido en readjudicaciones. */
  private montoContrato(
    evaluacionId: string,
    dictamen: {
      montoAdjudicadoTotal: unknown;
      montoAdjudicadoParcial: unknown;
    } | null,
    caracter: CaracterAdjudicacion | null,
    ciclosCerrados: {
      decision: string | null;
      subsiguienteEvaluacionId: string | null;
      montoReadjudicadoParcialBs: unknown;
      montoReadjudicadoBs: unknown;
    }[],
  ): number | null {
    const base =
      caracter === 'PARCIAL'
        ? num(dictamen?.montoAdjudicadoParcial)
        : num(dictamen?.montoAdjudicadoTotal);

    const readjudicado = ciclosCerrados
      .filter((c) => c.decision === 'SUBSIGUIENTE' && c.subsiguienteEvaluacionId === evaluacionId)
      .reduce((total, c) => {
        const monto =
          caracter === 'PARCIAL' ? num(c.montoReadjudicadoParcialBs) : num(c.montoReadjudicadoBs);
        return total + (monto ?? 0);
      }, 0);

    if (base == null && readjudicado === 0) return null;
    return (base ?? 0) + readjudicado;
  }

  /**
   * §5.3 — en TOTAL el subsiguiente es uno solo y lo elige el backend; en
   * PARCIAL se ofrecen todos y el usuario escoge.
   */
  candidatos(
    oferentes: OferenteFase4[],
    caracter: CaracterAdjudicacion | null,
    infractorId?: string,
    directa?: { reservas: Set<string> },
  ) {
    const elegibles = oferentes.filter(
      (o) =>
        o.evaluacionId !== infractorId && o.estatus !== 'DECAIDO' && o.estatus !== 'EN_DECAIMIENTO',
    );

    const lista = directa
      ? caracter === 'TOTAL'
        ? oferentes
            .slice(0, 3)
            .filter(
              (o) =>
                elegibles.includes(o) &&
                o.estatus === 'RESERVA' &&
                enPrelacionDirecta(o.posicionPrelacion),
            )
            .slice(0, 1)
        : elegibles.filter((o) => directa.reservas.has(o.evaluacionId)).slice(0, 1)
      : caracter === 'TOTAL'
        ? elegibles.filter((o) => o.estatus === 'RESERVA').slice(0, 1)
        : [...elegibles].sort((a, b) => (b.puntuacionFinal ?? 0) - (a.puntuacionFinal ?? 0));

    return lista.map((o) => ({
      evaluacionId: o.evaluacionId,
      nombre: o.nombre,
      rif: o.rif,
      posicionPrelacion: o.posicionPrelacion,
      montoOfertaBs: o.montoOfertaBs,
    }));
  }

  /** Todos los que entregaron sobres, también los descalificados. */
  private async participantesCierre(expedienteId: string) {
    const [evaluaciones, aviso] = await Promise.all([
      this.prisma.evaluacionResultados.findMany({
        where: { deletedAt: null, oferta: { expedienteId, deletedAt: null } },
        select: { id: true, nombreProveedorEvaluado: true, rifProveedorEvaluado: true },
      }),
      // El aviso es público: todos los participantes comparten el mismo documento.
      this.prisma.documentoGenerado.findFirst({
        where: {
          expedienteId,
          tipoDocumento: 'NOTIFICACION_FIN_PROCEDIMIENTO',
          deletedAt: null,
          estaDesactualizado: false,
        },
        select: { id: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return evaluaciones.map((e) => ({
      evaluacionId: e.id,
      nombre: e.nombreProveedorEvaluado,
      rif: e.rifProveedorEvaluado,
      notificacionEmitidaAt: aviso?.createdAt ?? null,
      documentoId: aviso?.id ?? null,
    }));
  }

  /** §4.4 — forma del ciclo, igual para el activo y para el historial. */
  private formatearCiclo(
    ciclo: Awaited<ReturnType<FormalizacionFase4Service['listarCiclos']>>[number],
    oferentes: OferenteFase4[],
    caracter: CaracterAdjudicacion | null,
    existeOpcionDirecta?: boolean,
  ) {
    // Un documento desactualizado por rehacer un paso ya no representa al
    // ciclo: devolverlo haría que el frontend ofreciera descargar algo vencido.
    const docDe = (tipo: string) =>
      ciclo.documentos.find((d) => d.tipoDocumento === tipo && !d.estaDesactualizado)?.id ?? null;

    const infractorEnLista = oferentes.find((o) => o.evaluacionId === ciclo.infractorEvaluacionId);

    return {
      id: ciclo.id,
      numeroCiclo: ciclo.numeroCiclo,
      estado: ciclo.estado,
      infractor: {
        evaluacionId: ciclo.infractorEvaluacionId,
        nombre: ciclo.infractor.nombreProveedorEvaluado,
        rif: ciclo.infractor.rifProveedorEvaluado,
        alcance: infractorEnLista?.alcance ?? null,
      },
      decision: ciclo.decision,
      ...(existeOpcionDirecta != null && {
        acuseSubsiguienteId: ciclo.acuseSubsiguienteDirectaId,
        fechaEfectivaSubsiguiente: ciclo.fechaEfectivaSubsiguienteDirecta,
      }),
      existeOpcionSubsiguiente:
        existeOpcionDirecta ??
        this.candidatos(oferentes, caracter, ciclo.infractorEvaluacionId).length > 0,
      subsiguiente: ciclo.subsiguiente
        ? {
            evaluacionId: ciclo.subsiguiente.id,
            nombre: ciclo.subsiguiente.nombreProveedorEvaluado,
            rif: ciclo.subsiguiente.rifProveedorEvaluado,
            posicionPrelacion: ciclo.subsiguiente.posicionPrelacion,
            montoBs: num(ciclo.montoReadjudicadoBs) ?? num(ciclo.montoReadjudicadoParcialBs),
          }
        : null,
      certificado: ciclo.certificadoGeneradoAt
        ? {
            fechaNotificacionAdjudicacionIncumplidor:
              ciclo.fechaNotificacionAdjudicacionIncumplidor,
            fechaCertificacionIncumplimiento: ciclo.fechaCertificacionIncumplimiento,
            fechaVencimientoGarantias: ciclo.fechaVencimientoGarantias,
            fechaVencimientoFirmaContrato: ciclo.fechaVencimientoFirmaContrato,
            causalDecaimiento: ciclo.causalDecaimiento,
            causalDecaimientoTexto: textoCausalDecaimiento(ciclo.causalDecaimiento),
            numCertificacionIncumplimiento: ciclo.numCertificacionIncumplimiento,
            alcanceReadjudicacionParcial: ciclo.alcanceReadjudicacionParcial,
            montoReadjudicadoParcialBs: num(ciclo.montoReadjudicadoParcialBs),
            montoReadjudicadoBs: num(ciclo.montoReadjudicadoBs),
            plazoEjecucionSubsiguiente: ciclo.plazoEjecucionSubsiguiente,
            plazoTipoSubsiguiente: ciclo.plazoTipoSubsiguiente,
            montoManoObraSubsiguiente: num(ciclo.montoManoObraSubsiguiente),
            aplicaEjecucionGarantiaMantenimiento: ciclo.aplicaEjecucionGarantiaMantenimiento,
            modalidadDegradadaSugerida: ciclo.modalidadDegradadaSugerida,
            renglonesAfectadosDecaimiento: ciclo.renglonesAfectadosDecaimiento,
            documentoId: docDe('CERTIFICADO_INCUMPLIMIENTO'),
          }
        : null,
      resolucion: ciclo.resolucionGeneradaAt
        ? {
            numResolucionDecaimiento: ciclo.numResolucionDecaimiento,
            fechaResolucionDecaimiento: ciclo.fechaResolucionDecaimiento,
            documentoId: docDe('RESOLUCION_DECAIMIENTO'),
          }
        : null,
      notificacionInfractor: {
        emitidaAt: ciclo.fecNotificacionDecaimiento,
        numOficioNotificacionDecaimiento: ciclo.numOficioNotificacionDecaimiento,
        fechaOficioNotificacionDecaimiento: ciclo.fechaOficioNotificacionDecaimiento,
        documentoId: docDe('NOTIFICACION_DECAIMIENTO'),
      },
      notificacionSubsiguiente: {
        emitidaAt: ciclo.fecNotificacionReadjudicacion,
        numNotificacionAdjudicacionSubsiguiente: ciclo.numNotificacionAdjudicacionSubsiguiente,
        fechaNotificacionAdjudicacionSubsiguiente: ciclo.fechaNotificacionAdjudicacionSubsiguiente,
        documentoId: docDe('NOTIFICACION_ADJUDICACION_SUBSIGUIENTE'),
      },
      avisoFinProcedimiento: {
        emitidaAt: ciclo.fecNotificacionDesierto,
        numNotificacionFinProceso: ciclo.numNotificacionFinProceso,
        fechaNotificacionFinProceso: ciclo.fechaNotificacionFinProceso,
        documentoId: docDe('NOTIFICACION_FIN_PROCEDIMIENTO'),
      },
    };
  }

  // ════════════════════════════════════════════════════════════════════
  //  Contratos (§4.2)
  // ════════════════════════════════════════════════════════════════════

  /**
   * Precarga: si el contrato no existe todavía, se clona el modelo de la
   * Fase 1 y se resuelven las variables. Si ya existe, se devuelve tal cual
   * quedó, con los valores al día.
   */
  async getContrato(expedienteId: string, evaluacionId: string, user: UsuarioActual) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    const { evaluacion, estado } = await this.contextoContrato(expedienteId, evaluacionId, user);

    const existente = await this.prisma.contratoFase4.findFirst({
      where: { evaluacionId, deletedAt: null },
    });

    const clauses: ClausulaContrato[] = existente
      ? (existente.clauses as unknown as ClausulaContrato[])
      : await this.clonarModeloFase1(expedienteId);

    const base = await this.tokensDe(expedienteId, evaluacionId, estado);
    const bloques = await this.condicionesBloques(expedienteId);
    const datosDirecta = expediente.esDirecta
      ? {
          ...this.prefillContratoDirecta(base),
          ...datosContratoDirecta(existente?.datosDirecta),
        }
      : null;
    const tokens = datosDirecta ? tokensContratoDirecta(base, datosDirecta) : base;
    const clausesActivas = this.clausulasActivas(clauses, bloques);

    return {
      evaluacionId,
      estado: existente?.estado ?? 'BORRADOR',
      montoContratoBs: existente
        ? num(existente.montoContratoBs)
        : (estado?.montoContratoBs ?? null),
      generadoAt: existente?.generadoAt ?? null,
      documentoId: existente?.documentoId ?? null,
      nombreContratista: evaluacion.nombreProveedorEvaluado,
      tokens,
      ...(datosDirecta && {
        datosDirecta,
        variablesDirecta: variablesContratoDirecta(
          clausesActivas,
          tokensContratoDirecta(base, { ...datosDirecta, variables: {} }),
        ),
      }),
      clauses: clausesActivas.map((c) => ({
        ...c,
        cuerpoHtml: c.cuerpoHtml
          ? renderizarPildoras(c.cuerpoHtml, tokens, 'RESOLVER')
          : c.cuerpoHtml,
      })),
    };
  }

  async guardarBorrador(
    expedienteId: string,
    evaluacionId: string,
    dto: GuardarContratoDto,
    user: UsuarioActual,
  ) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    this.assertNoSellado(expediente);
    await this.assertContratoEditable(expedienteId, evaluacionId, user);

    const { estado } = await this.contextoContrato(expedienteId, evaluacionId, user);

    // Editar un contrato ya generado no lo devuelve a borrador: conserva
    // `GENERADO` y su `generadoAt`, que es lo que el frontend mira, pero el
    // .docx emitido deja de corresponder al texto y se marca desactualizado.
    const existente = await this.prisma.contratoFase4.findFirst({
      where: { evaluacionId, deletedAt: null },
      select: { estado: true, documentoId: true, datosDirecta: true },
    });
    const yaGenerado = existente?.estado === 'GENERADO';

    const datos = {
      clauses: dto.clauses as unknown as object,
      estado: yaGenerado ? ('GENERADO' as const) : ('BORRADOR' as const),
      montoContratoBs: estado?.montoContratoBs ?? null,
      ...(expediente.esDirecta && {
        datosDirecta: prepararDatosContratoDirecta({
          ...this.prefillContratoDirecta(await this.tokensDe(expedienteId, evaluacionId, estado)),
          ...datosContratoDirecta(existente?.datosDirecta),
          ...dto.datosDirecta,
        }) as unknown as Prisma.InputJsonObject,
      }),
      updatedBy: user.id,
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.contratoFase4.upsert({
        where: { evaluacionId },
        create: { expedienteId, evaluacionId, ...datos, createdBy: user.id },
        update: datos,
      });

      if (yaGenerado && existente?.documentoId) {
        await tx.documentoGenerado.update({
          where: { id: existente.documentoId },
          data: { estaDesactualizado: true },
        });
      }
    });

    return this.getContrato(expedienteId, evaluacionId, user);
  }

  /**
   * Genera el definitivo. El `.docx` lo arma el generador de documentos; aquí
   * se congela el contenido y se marca el estado.
   */
  async generarContrato(
    expedienteId: string,
    evaluacionId: string,
    dto: GuardarContratoDto,
    user: UsuarioActual,
  ) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    this.assertNoSellado(expediente);
    await this.assertContratoEditable(expedienteId, evaluacionId, user);

    const { estado } = await this.contextoContrato(expedienteId, evaluacionId, user);
    if (estado?.estatus !== 'ADJUDICADO') {
      throw new BadRequestException(
        'Solo se genera contrato para un oferente con adjudicación vigente.',
      );
    }

    const base = await this.tokensDe(expedienteId, evaluacionId, estado);
    const bloques = await this.condicionesBloques(expedienteId);
    let datosDirecta: ReturnType<typeof prepararDatosContratoDirecta> | undefined;
    let tokens = base;
    if (expediente.esDirecta) {
      const anterior = await this.prisma.contratoFase4.findFirst({
        where: { evaluacionId, deletedAt: null },
        select: { datosDirecta: true },
      });
      datosDirecta = prepararDatosContratoDirecta({
        ...this.prefillContratoDirecta(base),
        ...datosContratoDirecta(anterior?.datosDirecta),
        ...dto.datosDirecta,
      });
      const datos = datosContratoDirecta(datosDirecta);
      tokens = tokensContratoDirecta(base, datos);
      const clauses = this.clausulasActivas(dto.clauses, bloques);
      if (!clauses.some((c) => !!c.cuerpoHtml?.trim())) {
        throw new BadRequestException('El contrato requiere al menos una cláusula.');
      }
      exigirContratoDirectaCompleto(
        datos,
        estado.fechaNotificacion ?? null,
        variablesContratoDirecta(clauses, tokens),
        estado.fechaVencimientoFirmaContrato ?? null,
      );
    }

    const datos = {
      clauses: dto.clauses as unknown as object,
      estado: 'GENERADO' as const,
      montoContratoBs: estado.montoContratoBs,
      generadoAt: new Date(),
      updatedBy: user.id,
      ...(datosDirecta && { datosDirecta: datosDirecta as unknown as Prisma.InputJsonObject }),
    };

    const contrato = await this.prisma.contratoFase4.upsert({
      where: { evaluacionId },
      create: { expedienteId, evaluacionId, ...datos, createdBy: user.id },
      update: datos,
    });

    const documentoId = await this.documentos.emitirContrato({
      contratoId: contrato.id,
      expedienteId,
      evaluacionId,
      documentoAnteriorId: contrato.documentoId,
      clauses: dto.clauses,
      tokens,
      bloques,
      fechaFirma: await this.fechaFirma(
        expedienteId,
        evaluacionId,
        datos.generadoAt,
        datosDirecta?.fechaFirma,
      ),
      userId: user.id,
    });
    await this.sincronizarEstatus(expedienteId, user);

    // El contrato queda guardado; sin el Word el usuario debe saberlo para reintentar.
    if (!documentoId) {
      throw new ServiceUnavailableException(
        'El contrato se guardó, pero no se pudo generar el documento. Intente generarlo de nuevo.',
      );
    }

    return this.getContrato(expedienteId, evaluacionId, user);
  }

  /**
   * Reintenta lo que quedó sin archivo: documentos del ciclo y contratos
   * generados. No exige que el expediente esté sin sellar, porque las
   * notificaciones de cierre existen justamente en uno sellado.
   */
  async regenerarPendientes(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    const ciclo = await this.documentos.completarPendientes(expedienteId);

    const contratos = await this.prisma.contratoFase4.findMany({
      where: { expedienteId, estado: 'GENERADO', documentoId: null, deletedAt: null },
    });
    const { oferentes } = await this.getEstado(expedienteId, user);

    let contratosGenerados = 0;
    let contratosPendientes = 0;

    for (const contrato of contratos) {
      const estado = oferentes.find((o) => o.evaluacionId === contrato.evaluacionId) ?? null;
      if (estado?.estatus !== 'ADJUDICADO') continue;
      const datosDirecta = expediente.esDirecta
        ? datosContratoDirecta(contrato.datosDirecta)
        : null;
      if (expediente.esDirecta && (!datosDirecta?.fechaFirma || !estado.fechaNotificacion)) {
        contratosPendientes += 1;
        continue;
      }
      const base = await this.tokensDe(expedienteId, contrato.evaluacionId, estado);

      const documentoId = await this.documentos.emitirContrato({
        contratoId: contrato.id,
        expedienteId,
        evaluacionId: contrato.evaluacionId,
        documentoAnteriorId: null,
        clauses: contrato.clauses as unknown as ClausulaContrato[],
        tokens: datosDirecta ? tokensContratoDirecta(base, datosDirecta) : base,
        bloques: await this.condicionesBloques(expedienteId),
        fechaFirma: await this.fechaFirma(
          expedienteId,
          contrato.evaluacionId,
          contrato.generadoAt ?? new Date(),
          datosDirecta?.fechaFirma,
        ),
        userId: user.id,
      });

      if (documentoId) contratosGenerados += 1;
      else contratosPendientes += 1;
    }

    if (contratosGenerados) await this.sincronizarEstatus(expedienteId, user);
    return { ...ciclo, contratosGenerados, contratosPendientes };
  }

  /** TOTAL con ciclo abierto bloquea todo; PARCIAL solo al infractor. */
  private async assertContratoEditable(
    expedienteId: string,
    evaluacionId: string,
    user: UsuarioActual,
  ) {
    const estado = await this.getEstado(expedienteId, user);
    if (estado.motivoBloqueoDirecta) throw new ConflictException(estado.motivoBloqueoDirecta);
    if (estado.gates.contratosBloqueados) {
      throw new ConflictException(
        'Hay un decaimiento en curso sobre una adjudicación TOTAL: los contratos están bloqueados.',
      );
    }
    const oferente = estado.oferentes.find((o) => o.evaluacionId === evaluacionId);
    if (
      estado.motivoBloqueoDirecta === null &&
      (!oferente?.fechaNotificacion || oferente.estatus !== 'ADJUDICADO')
    ) {
      throw new ConflictException(
        'Solo se formalizan adjudicaciones vigentes y notificadas con acuse.',
      );
    }
    if (oferente?.estatus === 'EN_DECAIMIENTO' || oferente?.estatus === 'DECAIDO') {
      throw new ConflictException(
        'El contrato de un oferente en decaimiento o decaído no se puede modificar.',
      );
    }
  }

  private async contextoContrato(expedienteId: string, evaluacionId: string, user: UsuarioActual) {
    const evaluacion = await this.prisma.evaluacionResultados.findFirst({
      where: { id: evaluacionId, deletedAt: null, oferta: { expedienteId, deletedAt: null } },
      select: { id: true, nombreProveedorEvaluado: true },
    });
    if (!evaluacion) throw new NotFoundException('Evaluación no encontrada en este expediente');

    const estadoGeneral = await this.getEstado(expedienteId, user);
    const estado = estadoGeneral.oferentes.find((o) => o.evaluacionId === evaluacionId) ?? null;
    return { evaluacion, estado };
  }

  /** Las cláusulas de arranque salen del modelo de contrato de la Fase 1. */
  private async clonarModeloFase1(expedienteId: string): Promise<ClausulaContrato[]> {
    const fase = await this.prisma.fasePreparatoria.findUnique({
      where: { expedienteId },
      select: { modeloContratoData: true },
    });

    const modelo = fase?.modeloContratoData as { clauses?: ClausulaContrato[] } | null;
    return modelo?.clauses ?? [];
  }

  /** Lo marcado en Fase 1 que decide qué bloques de garantías lleva el contrato. */
  private async condicionesBloques(expedienteId: string): Promise<CondicionesBloques> {
    // En CD las casillas son de los Aspectos Generales de su Fase 1 (Misael y Nancy, 16-12).
    const directa = await this.prisma.contratacionDirecta.findUnique({
      where: { expedienteId },
      select: { modulos: true },
    });
    if (directa) {
      return condicionesDirecta({
        modulos: (directa.modulos ?? {}) as unknown as ModulosDirecta,
      });
    }
    const fase = await this.prisma.fasePreparatoria.findUnique({
      where: { expedienteId },
      select: SELECT_CONDICIONES,
    });
    return condicionesDe(fase);
  }

  /**
   * Fecha que lleva el contrato: la del cronograma. Quien asumió por decaimiento
   * firma fuera de ese calendario, así que el suyo lleva la fecha en que se genera.
   */
  private async fechaFirma(
    expedienteId: string,
    evaluacionId: string,
    generadoAt: Date,
    fechaFirmaDirecta?: string | null,
  ) {
    const efectiva = fechaDirecta(fechaFirmaDirecta ?? undefined);
    if (efectiva) return fechaLarga(efectiva);
    const readjudicaciones = await this.prisma.decaimientoFase4.count({
      where: {
        expedienteId,
        deletedAt: null,
        estado: 'CERRADO',
        decision: 'SUBSIGUIENTE',
        subsiguienteEvaluacionId: evaluacionId,
      },
    });
    if (readjudicaciones > 0) return fechaLarga(generadoAt);

    const cronograma = await this.prisma.cronogramaExpediente.findUnique({
      where: { expedienteId },
      select: { fechaLimiteFirmaContrato: true },
    });
    return cronograma?.fechaLimiteFirmaContrato
      ? fechaLarga(cronograma.fechaLimiteFirmaContrato)
      : null;
  }

  private prefillContratoDirecta(base: Record<string, string | null>) {
    return {
      nombreRepresentante: base.representante_contratista_au_au ?? undefined,
      cedulaRepresentante: base.cedula_representante_au_au ?? undefined,
      registroMercantil: base.registro_mercantil_au_au ?? undefined,
      // Con certificado habilitado en la Fase 2, el RNC viene preseleccionado en SÍ (p. 229).
      ...(base.tipo_soporte_rnc_presentado_cd === 'HABILITADO' && { rncHabilitado: true }),
    };
  }

  private clausulasActivas(clauses: ClausulaContrato[], bloques: CondicionesBloques) {
    return clauses.map((c) => ({
      ...c,
      cuerpoHtml: c.cuerpoHtml ? expandirBloques(c.cuerpoHtml, bloques) : c.cuerpoHtml,
    }));
  }

  /** Diccionario `data-token-id` → valor, ya formateado. */
  async tokensDe(
    expedienteId: string,
    evaluacionId: string,
    estado: OferenteFase4 | null,
  ): Promise<Record<string, string | null>> {
    const [expediente, evaluacion, fase1, readjudicaciones] = await Promise.all([
      this.prisma.expedienteContratacion.findUnique({
        where: { id: expedienteId },
        select: {
          descripcionObjeto: true,
          codigoNomenclatura: true,
          modalidad: { select: { modalidadSeleccion: true } },
          contratacionDirectaFase3: { select: { documentos: true, dictamenes: true } },
          ente: {
            select: { nombre: true, rif: true, organoAdscripcion: true, ciudad: true },
          },
          cronograma: { select: { fechaLimiteAdjudicacion: true } },
          unidadUsuaria: { select: { nombreUnidadUsuaria: true } },
          partidasPresupuestarias: {
            where: { deletedAt: null },
            select: { codigoPartida: true },
            orderBy: { codigoPartida: 'asc' },
          },
        },
      }),
      this.prisma.evaluacionResultados.findUnique({
        where: { id: evaluacionId },
        select: {
          oferta: {
            select: {
              nombreProveedorOferente: true,
              rifProveedorOferente: true,
              nombreRepLegalOferente: true,
              cedulaRepLegalOferente: true,
              datosRegistroMercantilProveedorOferente: true,
            },
          },
          dictamenAdjudicacion: {
            select: {
              partidasAdjudicadasTotal: true,
              partidasAdjudicadasParcial: true,
              plazoEjecucionOfertaGanadora: true,
              plazoEjecucionOfertaParcial: true,
              montoManoObraOfertado: true,
            },
          },
        },
      }),
      this.prisma.fasePreparatoria.findUnique({
        where: { expedienteId },
        select: {
          porcentajeFielCumplimiento: true,
          porcentajeGarantiaLaboral: true,
          porcentajeAnticipo: true,
          porcentajeResponsabilidadSocial: true,
          lugarLogisticaEjecucion: true,
          plazoEjecucionProcedimiento: true,
          porcentajeResponsabilidadCivil: true,
          montoResponsabilidadCivilBs: true,
          modalidadCrs: true,
          unidadRespCumplimientoCrs: true,
        },
      }),
      // Todo lo que este oferente asumió en readjudicaciones, del ciclo más
      // reciente al más antiguo. Es lo mismo que `montoContrato` suma al monto.
      this.prisma.decaimientoFase4.findMany({
        where: {
          expedienteId,
          deletedAt: null,
          estado: 'CERRADO',
          decision: 'SUBSIGUIENTE',
          subsiguienteEvaluacionId: evaluacionId,
        },
        orderBy: { numeroCiclo: 'desc' },
        select: {
          plazoEjecucionSubsiguiente: true,
          plazoTipoSubsiguiente: true,
          numResolucionDecaimiento: true,
          fechaResolucionDecaimiento: true,
          infractor: {
            select: {
              dictamenAdjudicacion: {
                select: {
                  partidasAdjudicadasTotal: true,
                  partidasAdjudicadasParcial: true,
                  plazoEjecucionOfertaGanadora: true,
                  plazoEjecucionOfertaParcial: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const dictamen = evaluacion?.dictamenAdjudicacion;
    const readjudicacion = readjudicaciones[0];

    const codigos = [
      ...new Set((expediente?.partidasPresupuestarias ?? []).map((p) => p.codigoPartida)),
    ];
    const partidasDelExpediente = codigos.length ? codigos.join(', ') : null;

    // Las partidas son del ente, no del oferente: el contrato lleva las de su
    // dictamen más las de cada infractor al que reemplazó, porque su monto
    // también las incluye. Sin ninguna, se usan las del expediente.
    const partidas =
      unirPartidas(
        partidasDe(dictamen),
        ...[...readjudicaciones]
          .reverse()
          .map((ciclo) => partidasDe(ciclo.infractor.dictamenAdjudicacion)),
      ) ?? partidasDelExpediente;

    // El plazo sí es propio de cada oferta: primero el que se pidió en el
    // certificado para el subsiguiente, luego el de su dictamen.
    const plazo =
      dictamen?.plazoEjecucionOfertaGanadora ??
      dictamen?.plazoEjecucionOfertaParcial ??
      readjudicacion?.plazoEjecucionSubsiguiente ??
      fase1?.plazoEjecucionProcedimiento ??
      null;

    const directa = expediente?.modalidad?.modalidadSeleccion === 'ADJUDICACION_DIRECTA';
    const resolucion = directa
      ? documentosFase3Directa(expediente?.contratacionDirectaFase3?.documentos).find(
          (d) => d.tipo === 'resolucion',
        )
      : undefined;
    const fechaAdjudicacionDirecta = directa
      ? (readjudicacion?.fechaResolucionDecaimiento ?? fechaDirecta(resolucion?.fecha))
      : null;
    const tokens = resolverTokens({
      ente: {
        nombre: expediente?.ente?.nombre ?? null,
        rif: expediente?.ente?.rif ?? null,
        organoAdscripcion: expediente?.ente?.organoAdscripcion ?? null,
        ciudad: expediente?.ente?.ciudad ?? null,
      },
      expediente: {
        descripcionObjeto: expediente?.descripcionObjeto ?? null,
        codigoNomenclatura: expediente?.codigoNomenclatura ?? null,
      },
      oferta: {
        nombreProveedorOferente: evaluacion?.oferta.nombreProveedorOferente ?? null,
        rifProveedorOferente: evaluacion?.oferta.rifProveedorOferente ?? null,
        nombreRepLegalOferente: evaluacion?.oferta.nombreRepLegalOferente ?? null,
        cedulaRepLegalOferente: evaluacion?.oferta.cedulaRepLegalOferente ?? null,
        datosRegistroMercantilProveedorOferente:
          evaluacion?.oferta.datosRegistroMercantilProveedorOferente ?? null,
      },
      montoContratoBs: estado?.montoContratoBs ?? null,
      montoContratoIncluyeIva: directa,
      partidasPresupuestarias: partidas,
      plazoEjecucionDias: plazo,
      fase1: {
        porcentajeFielCumplimiento: num(fase1?.porcentajeFielCumplimiento),
        porcentajeGarantiaLaboral: num(fase1?.porcentajeGarantiaLaboral),
        porcentajeAnticipo: num(fase1?.porcentajeAnticipo),
        porcentajeResponsabilidadSocial: num(fase1?.porcentajeResponsabilidadSocial),
        lugarLogisticaEjecucion: fase1?.lugarLogisticaEjecucion ?? null,
        porcentajeResponsabilidadCivil: num(fase1?.porcentajeResponsabilidadCivil),
        montoResponsabilidadCivilBs: num(fase1?.montoResponsabilidadCivilBs),
        modalidadCrs: fase1?.modalidadCrs ?? null,
        unidadRespCumplimientoCrs: fase1?.unidadRespCumplimientoCrs ?? null,
      },
      montoManoObraOfertado: num(dictamen?.montoManoObraOfertado),
      nombreUnidadUsuaria: expediente?.unidadUsuaria?.nombreUnidadUsuaria ?? null,
      fechaAdjudicacion: directa
        ? fechaAdjudicacionDirecta
        : (expediente?.cronograma?.fechaLimiteAdjudicacion ?? null),
    });
    if (!directa) return tokens;
    // RNC presentado en la Fase 2 (también para el subsiguiente) y supervisión de la Fase 1.
    const [invitado, preparacion] = await Promise.all([
      this.prisma.contratacionDirectaInvitado.findFirst({
        where: { expedienteId, evaluacionId, deletedAt: null },
        select: { evaluacion: true },
      }),
      this.prisma.contratacionDirecta.findUnique({
        where: { expedienteId },
        select: { modulos: true },
      }),
    ]);
    const legal = (invitado?.evaluacion as { LEGAL?: Record<string, unknown> } | null)?.LEGAL;
    // El tipo de días sigue al plazo: el del dictamen de la Fase 3 o el de la readjudicación.
    const dictamenCd = (
      expediente?.contratacionDirectaFase3?.dictamenes as Record<
        string,
        { plazoTipo?: string } | undefined
      > | null
    )?.[evaluacionId];
    const plazoDelDictamen =
      dictamen?.plazoEjecucionOfertaGanadora ?? dictamen?.plazoEjecucionOfertaParcial;
    const tipoPlazo =
      plazoDelDictamen != null ? dictamenCd?.plazoTipo : readjudicacion?.plazoTipoSubsiguiente;
    const rncFase2 = legal?.rnc === 'HABILITADO' || legal?.rnc === 'EN_TRAMITE' ? legal.rnc : null;
    const actividades = (preparacion?.modulos as Record<string, { datos?: unknown }> | null)?.[
      'actividades-previas'
    ]?.datos as { supervision?: unknown } | undefined;
    const supervision =
      typeof actividades?.supervision === 'string'
        ? aTextoPlano(actividades.supervision).trim()
        : '';
    return {
      ...tokens,
      tipo_soporte_rnc_presentado_cd: rncFase2,
      fec_vigencia_rnc_fase2_cd:
        typeof legal?.fechaVigenciaRnc === 'string' ? legal.fechaVigenciaRnc : null,
      supervision_contrato_cd: supervision || null,
      tipo_plazo_cd: tipoPlazo === 'HABILES' ? 'hábiles' : 'continuos',
      num_resolucion_adjudicacion_cd:
        readjudicacion?.numResolucionDecaimiento ?? resolucion?.numero ?? null,
      fec_resolucion_adjudicacion_cd: fechaAdjudicacionDirecta
        ? fechaLarga(fechaAdjudicacionDirecta)
        : null,
    };
  }
}
