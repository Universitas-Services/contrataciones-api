import type { ContratacionDirectaInvitado, Prisma } from '@prisma/client';
import { formatDateToSpanishLong } from '../../common/utils/date-formatter.util';
import { cifraEnLetras } from '../../common/utils/numero-a-letras.util';
import { valorUnitarioUcau } from '../../common/utils/valor-ucau.util';
import {
  aplicaCrs,
  esExclusividad,
  objeto,
  requiereComision,
  type ModulosDirecta,
} from '../contratacion-directa.reglas';
import { documentosFase3Directa, type DocumentoEmitidoFase3Directa } from '../fase3.documentos';
import { bs, type ContextoFase1 } from './fase1-documentos.mapper';
import { SIN_DATO } from './plantilla-directa';

/**
 * Contexto de los documentos de las Fases 2 a 4 de Contratación Directa: lo mismo
 * que lee la Fase 1 (encabezado, actores, presupuesto) más lo que se fue sumando
 * en la recepción, el dictamen y la formalización.
 */
export interface ContextoDirecta extends ContextoFase1 {
  expedienteId: string;
  enteFiscal: {
    direccionFiscal: string | null;
    estado: string | null;
    unidadAdminFinanciera: string | null;
  };
  tasaReferencialBcv: number | null;
  caracterAdjudicacion: string | null;
  comision: { denominacion: string | null; designacion: string | null };
  /** Invitados con su recepción y evaluación de la Fase 2. */
  participantes: ContratacionDirectaInvitado[];
  desiertoFase2: Record<string, unknown> | null;
  fase3: { dictamenes: Record<string, unknown>; documentos: DocumentoEmitidoFase3Directa[] };
}

/** Todo lo que leen las plantillas de las Fases 2 a 4, en una sola consulta por tabla. */
export async function contextoDocumentosDirecta(
  db: Prisma.TransactionClient,
  expedienteId: string,
): Promise<ContextoDirecta> {
  const [expediente, config, participantes, presupuesto, fase3] = await Promise.all([
    db.expedienteContratacion.findUniqueOrThrow({
      where: { id: expedienteId },
      include: {
        modalidad: true,
        cronograma: true,
        ente: true,
        autoridad: true,
        unidadUsuaria: true,
        unidadContratante: true,
        comision: { include: { miembros: { where: { deletedAt: null } } } },
        fasePreparatoria: true,
      },
    }),
    db.contratacionDirecta.findUnique({ where: { expedienteId } }),
    db.contratacionDirectaInvitado.findMany({
      where: { expedienteId, deletedAt: null },
      orderBy: [{ prelacion: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    }),
    db.presupuestoItem.findMany({
      where: { expedienteId, deletedAt: null },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    db.contratacionDirectaFase3.findUnique({ where: { expedienteId } }),
  ]);
  const uu = expediente.unidadUsuaria;
  const uc = expediente.unidadContratante;
  const ente = expediente.ente;
  // Los invitados en el orden de la Fase 1 (alta), como los listan sus documentos.
  const invitados = [...participantes].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
  );
  return {
    expedienteId,
    expediente: {
      codigoNomenclatura: expediente.codigoNomenclatura,
      descripcionObjeto: expediente.descripcionObjeto,
      numeralCausal: expediente.numeralCausalProcedenciaCd,
      tipoContratacion: expediente.modalidad.tipoContratacion,
      valorUcauBase: Number(expediente.modalidad.valorUcauBase),
      valorUcau: valorUnitarioUcau(expediente.modalidad) || null,
      montoEstimadoBs: Number(expediente.modalidad.montoEstimadoBs),
      firmaComoDelegado: Boolean(expediente.autoridadFirmaComoDelegado),
    },
    ente: {
      nombre: ente.nombre,
      rif: ente.rif,
      ciudad: ente.ciudad,
      organoAdscripcion: ente.organoAdscripcion,
      siglas: ente.siglas,
    },
    enteFiscal: {
      direccionFiscal: ente.direccionFiscal,
      estado: ente.estado,
      unidadAdminFinanciera: ente.nombreUnidadAdminFinanciera,
    },
    autoridad: expediente.autoridad ?? null,
    unidadUsuaria: uu
      ? {
          nombre: uu.nombreUnidadUsuaria,
          responsable: uu.nombreResponsableUnidadUsuaria,
          cargo: uu.cargoResponsableUnidadUsuaria,
        }
      : null,
    unidadContratante: uc
      ? {
          nombre: uc.nombreUnidadContratante,
          responsable: uc.nombreResponsableUnidadContratante || uc.nombreResponsableUnidad,
          cedula: uc.cedulaResponsableUnidadContratante,
          cargo: uc.cargoResponsable,
          designacion: uc.datosDesignacionUnidadContratante,
        }
      : null,
    miembrosComision: (expediente.comision?.miembros ?? []).map((m) => ({
      nombre: m.nombreCompletoMiembro,
      cedula: m.cedulaMiembro,
      tipo: m.tipoMiembro,
      area: m.areaRepresentacion,
    })),
    comision: {
      denominacion: expediente.comision?.denominacionComision ?? null,
      designacion: expediente.comision?.datosDesignacionComision ?? null,
    },
    modulos: objeto(config?.modulos) as ModulosDirecta,
    invitados,
    participantes,
    presupuesto: presupuesto.map((item) => ({
      id: item.id,
      descripcion: item.descripcionItem,
      unidad: item.unidadMedida,
      cantidad: Number(item.cantidadRequerida),
      precioUnitario: Number(item.precioUnitarioEstimado),
      partida: item.codigoPartida,
    })),
    requiereComision: requiereComision(expediente),
    aplicaCrs: aplicaCrs(expediente),
    requiereExclusividad: esExclusividad(expediente),
    fasePreparatoria: (expediente.fasePreparatoria as Record<string, unknown> | null) ?? null,
    tasaReferencialBcv:
      expediente.tasaReferencialBcv == null ? null : Number(expediente.tasaReferencialBcv),
    caracterAdjudicacion: expediente.caracterAdjudicacion,
    desiertoFase2: config?.desiertoFase2 ? objeto(config.desiertoFase2) : null,
    fase3: {
      dictamenes: objeto(fase3?.dictamenes),
      documentos: documentosFase3Directa(fase3?.documentos),
    },
  };
}

// ── Ayudantes de las Fases 2 a 4 ──────────────────────────────────────────

const ORDINALES = [
  'PRIMERO',
  'SEGUNDO',
  'TERCERO',
  'CUARTO',
  'QUINTO',
  'SEXTO',
  'SÉPTIMO',
  'OCTAVO',
  'NOVENO',
  'DÉCIMO',
];

/** Ordinal masculino de un resolutivo: 1 → "PRIMERO". */
export function ordinal(posicion: number): string {
  return ORDINALES[posicion - 1] ?? String(posicion);
}

/** Fecha para "a los …": "05 días del mes de octubre del año 2026". */
export function fechaTexto(valor: unknown): string {
  return typeof valor === 'string' && valor ? formatDateToSpanishLong(valor) : SIN_DATO;
}

/** Monto en cifras ("1.234,56") y en letras sin la moneda, porque la plantilla la escribe. */
export function montoDoble(monto: number | null | undefined) {
  if (monto == null || !Number.isFinite(monto)) return { bs: SIN_DATO, letras: SIN_DATO };
  const redondeado = Math.round(monto * 100) / 100;
  return { bs: bs(redondeado), letras: cifraEnLetras(redondeado) };
}

export type TipoPlazo = 'HABILES' | 'CONTINUOS';

/** "30 días continuos"; sin tipo guardado se asume continuos, como lo muestra el front. */
export function plazoTexto(dias: unknown, tipo?: unknown): string {
  const n = typeof dias === 'number' ? dias : Number(dias);
  if (!dias || !Number.isFinite(n) || n <= 0) return SIN_DATO;
  return `${n} días ${tipo === 'HABILES' ? 'hábiles' : 'continuos'}`;
}

/** Número decimal guardado como Decimal, texto o número. */
export function decimal(valor: unknown): number | null {
  if (valor == null || valor === '') return null;
  const n = Number(valor);
  return Number.isFinite(n) ? n : null;
}
