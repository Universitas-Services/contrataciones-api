import type { ContratacionDirectaInvitado } from '@prisma/client';
import type { ContextoDirecta } from './contexto-directa';
import { contextoFase1 } from './fase1-documentos.fixture';

/** Invitado de la Fase 2 con lo mínimo; `datos` cambia la recepción y la evaluación. */
export function invitadoFixture(
  n: number,
  datos: Partial<ContratacionDirectaInvitado> = {},
): ContratacionDirectaInvitado {
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    expedienteId: 'exp-1',
    proveedorId: null,
    rif: `J-0000000${n}-0`,
    razonSocial: `Proveedor ${n} C.A.`,
    representante: `Representante ${n}`,
    correo: `p${n}@correo.test`,
    capacidadEspecial: '',
    justificacion: 'Experiencia previa con el ente',
    sinConflicto: true,
    soporteId: 'soporte',
    ofertaId: null,
    evaluacionId: `10000000-0000-4000-8000-00000000000${n}`,
    estadoRecepcion: 'RECIBIDA',
    recepcion: { monto: 3000, fecha: '2026-11-21' },
    evaluacion: {},
    resultado: 'CALIFICADO',
    prelacion: n,
    createdAt: new Date(`2026-11-0${n}T00:00:00Z`),
    updatedAt: new Date('2026-11-01T00:00:00Z'),
    updatedBy: null,
    deletedAt: null,
    ...datos,
  };
}

/** Expediente de Contratación Directa con las Fases 1 y 2 completas. */
export function contextoDirecta(variante: 'bienes' | 'obras' = 'bienes'): ContextoDirecta {
  const base = contextoFase1(variante);
  const participantes = [invitadoFixture(1), invitadoFixture(2, { recepcion: { monto: 3200 } })];
  return {
    ...base,
    expedienteId: 'exp-1',
    enteFiscal: {
      direccionFiscal: 'Av. Principal, Edificio Municipal',
      estado: 'Lara',
      unidadAdminFinanciera: 'Dirección de Administración',
    },
    tasaReferencialBcv: 36.5,
    caracterAdjudicacion: 'TOTAL',
    comision: { denominacion: 'Comisión de Contrataciones', designacion: 'Resolución 45' },
    participantes,
    desiertoFase2: null,
    fase3: { dictamenes: {}, documentos: [] },
  };
}
