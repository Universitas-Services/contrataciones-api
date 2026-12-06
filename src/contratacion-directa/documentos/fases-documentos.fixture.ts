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
  const evaluacion = (gastos: number, desviacion: number) => ({
    LEGAL: { resultado: 'CUMPLE', rnc: 'HABILITADO', fechaVigenciaRnc: '2027-01-31' },
    FINANCIERA: { resultado: 'CUMPLE' },
    TECNICA: { resultado: 'CUMPLE' },
    ECONOMICA: { resultado: 'CUMPLE', gastosAdministrativos: gastos, utilidadNeta: 20, desviacion },
  });
  const participantes = [
    invitadoFixture(1, {
      recepcion: { monto: 3300, fecha: '2026-11-21' },
      evaluacion: evaluacion(10, -5.33),
    }),
    invitadoFixture(2, {
      recepcion: { monto: 3500, fecha: '2026-11-21' },
      evaluacion: evaluacion(12, 0.41),
    }),
    invitadoFixture(3, {
      recepcion: { monto: 3600, fecha: '2026-11-21' },
      evaluacion: evaluacion(11, 3.28),
    }),
  ];
  return {
    ...base,
    presupuesto: base.presupuesto.map((item, i) => ({ ...item, id: `item-${i + 1}` })),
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
