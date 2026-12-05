export const fechasDirecta = {
  estudio: '2026-11-02',
  puntoCuenta: '2026-11-03',
  acta: '2026-11-04',
  aclaratoriasInicio: '2026-11-05',
  aclaratoriasFin: '2026-11-06',
  modificaciones: '2026-11-07',
  recepcion: '2026-11-08',
  limiteRecepcion: '2026-11-10',
};

const {
  estudio,
  puntoCuenta,
  acta,
  aclaratoriasInicio,
  aclaratoriasFin,
  modificaciones,
  limiteRecepcion,
} = fechasDirecta;

export function modulosFase1Directa(archivoId: string) {
  return {
    'actividades-previas': {
      situacionPac: 'CONTEMPLADA',
      justificacionNoFraccionamiento: 'Una necesidad indivisible',
      certificaNoFraccionamiento: true,
      instrumentoInventario: 'MEM Inventario 2026-001',
      necesidad: 'Continuidad del servicio de atención primaria',
      ventajas: 'Abastecimiento oportuno',
      caracteristicas: 'Entregas verificadas por la unidad usuaria',
      fechaEstudioMercado: estudio,
      certificacionPresupuestaria: 'CDP-2026-001',
      hechos: 'Situación documentada en la ficha del expediente',
      analisisJuridico: 'Supuesto y acreditación registrados para la prueba',
      imposibilidadCompetitiva: 'El calendario de la necesidad está documentado',
      supervision: 'Verificación contra inventario y orden de servicio',
      numeroPuntoCuenta: 'PC-2026-001',
      fechaPuntoCuenta: puntoCuenta,
    },
    'especificaciones-tecnicas': { archivoId },
    'acta-inicio-invitacion': {
      fechaActa: acta,
      fechaVerificacionRnc: acta,
      funcionario: 'Responsable de compras',
      fechaCierreOfertas: limiteRecepcion,
      horaCierreOfertas: '16:00',
      fechaLimiteModificaciones: modificaciones,
      lugarRecepcion: 'Oficina de Compras',
      inicioAclaratorias: aclaratoriasInicio,
      finAclaratorias: aclaratoriasFin,
      diasValidezOferta: 60,
      diasEvaluacion: 10,
    },
    'aspectos-generales': {
      plazoEjecucion: '30 días continuos',
      autoridadAclaratorias: 'Unidad Contratante',
      normativas: ['Ley de Contrataciones Públicas'],
      monedaDiferente: false,
      idiomaDiferente: false,
      porcentajeCrs: 3,
      unidadCrs: 'Unidad de seguimiento',
      modalidadCrs: 'Proyecto social',
      formaCrs: 'Elabora y ejecuta actividades comunitarias',
      porcentajeFielCumplimiento: 20,
      retencionFielCumplimiento: false,
      requiereMantenimiento: false,
      requiereGarantiaLaboral: false,
      polizaResponsabilidadCivil: false,
      anticipoContrato: false,
    },
    'modelo-contrato': {
      clauses: [
        {
          instanceId: 'cd-1',
          titulo: 'Objeto',
          cuerpoHtml: '<p>Suministro de materiales.</p>',
          order: 1,
          kind: 'preceptiva',
          origen: 'custom',
        },
      ],
    },
    'calificacion-legal': {
      permiteDeclaracionRnc: true,
      criterios: [{ id: 'rif', nombre: 'RIF', activo: true }],
    },
    'calificacion-financiera': {
      criterios: [{ id: 'capital', nombre: 'Integridad del capital', activo: true }],
    },
    'calificacion-tecnica': {
      criterios: [{ id: 'tdr', nombre: 'Correspondencia técnica', activo: true }],
    },
    'razonabilidad-economica': { margenDesviacion: 10, criterios: [] },
  } as const;
}

export const presupuestoDirecta = {
  descripcion: 'Suministro de materiales',
  unidad: 'unidad',
  cantidad: 1,
  precioUnitario: 1000,
  partida: '4.02.01.01.00',
};

export function datosInvitadoDirecta(soporteId: string, numero: number) {
  return {
    rif: `J-10000000-${numero}`,
    razonSocial: `Proveedor CD ${numero}`,
    representante: `Representante CD ${numero}`,
    correo: `proveedor${numero}@example.invalid`,
    capacidadEspecial: 'Existencias y disponibilidad inmediata',
    justificacion: 'Atiende la necesidad técnica y logística del expediente',
    sinConflicto: true,
    soporteId,
  };
}

export function recepcionDirecta(monto: number) {
  return {
    estado: 'RECIBIDA',
    fecha: fechasDirecta.recepcion,
    hora: '10:00',
    entregadoPor: 'Representante',
    monto,
    cedulaRepresentante: 'V-12345678',
    registroMercantil: 'RM tomo 1',
  };
}

export const dictamenesDirecta = {
  LEGAL: { respuestas: { rif: true }, rnc: 'HABILITADO', fechaVigenciaRnc: '2026-12-31' },
  FINANCIERA: { respuestas: { capital: true } },
  TECNICA: { respuestas: { tdr: true } },
  ECONOMICA: {
    respuestas: {},
    gastosAdministrativos: 10,
    utilidadNeta: 25,
    justificacion: 'Precio comparado con el presupuesto base',
  },
} as const;
