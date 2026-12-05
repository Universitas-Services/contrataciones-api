import type { TipoDocumento } from '@prisma/client';
import { crearDocxDirecta } from '../contratacion-directa/contratacion-directa.documento';
import { mapDatosCiclo, mapDatosContrato } from './documentos-fase4.mapper';

const TITULOS: Partial<Record<TipoDocumento, string>> = {
  CERTIFICADO_INCUMPLIMIENTO:
    'Certificación Administrativa de Incumplimiento y Definición de Sucesión',
  RESOLUCION_DECAIMIENTO: 'Acto Motivado de Resolución de Decaimiento',
  NOTIFICACION_DECAIMIENTO: 'Oficio de Notificación de Decaimiento',
  NOTIFICACION_ADJUDICACION_SUBSIGUIENTE: 'Notificación de Adjudicación Subsiguiente',
  NOTIFICACION_FIN_PROCEDIMIENTO: 'Notificación de Finalización por Declaratoria de Desierto',
};

function firma(datos: Record<string, unknown>) {
  const titular = datos.nom_completo_autoridad || datos.nom_completo_delegado;
  const cargo = datos.cargo_oficial_autoridad || datos.cargo_oficial_delegado;
  const linea = (valor: unknown) =>
    typeof valor === 'string' && valor ? valor : '____________________';
  return [linea(titular), linea(cargo)];
}

export function crearCicloDirectaDocx(
  tipo: TipoDocumento,
  entrada: Parameters<typeof mapDatosCiclo>[0],
  sellado: boolean,
) {
  const { ciclo } = entrada;
  const m = mapDatosCiclo({ ...entrada, montoIncluyeIva: true });
  const secciones = [
    {
      titulo: 'Identificación',
      lineas: [
        `Ente: ${m.nombre_ente_contratante_au_au}`,
        `Procedimiento: Contratación Directa ${m.nomenclatura_proceso_au_au}`,
        `Objeto: ${m.objeto_contratacion_au_au}`,
        `Ciclo: ${ciclo.numeroCiclo} · Adjudicación ${ciclo.caracterSnapshot.toLowerCase()}`,
      ],
    },
    {
      titulo: 'Adjudicatario incumplidor',
      lineas: [
        `${m.nombre_infractor_au_au} · RIF ${m.rif_infractor_au_au}`,
        `Notificación efectiva: ${m.fecha_notificacion_adjudicacion_incumplidor_au_au}`,
        `Causal: ${m.causal_especifica_decaimiento_cd}`,
      ],
    },
  ];
  const certificado = {
    titulo: 'Verificación por la Unidad Contratante',
    lineas: [
      `Certificación N° ${m.num_certificacion_incumplimiento_cd} de fecha ${m.fecha_certificacion_incumplimiento_au_au}.`,
      `Vencimiento de garantías: ${m.fecha_vencimiento_garantias_au_au}`,
      `Vencimiento de firma: ${m.fecha_vencimiento_firma_contrato_au_au}`,
    ],
  };
  const resolucion = {
    titulo: 'Motivación y resolución de la Máxima Autoridad',
    lineas: [
      `Resolución ${m.num_resolucion_decaimiento_au_au} de fecha ${m.fecha_resolucion_decaimiento_au_au}.`,
      'Visto el incumplimiento certificado por la Unidad Contratante, se declara el decaimiento de la adjudicación para el proveedor identificado.',
    ],
  };
  const notificacionInfractor = {
    titulo: 'Notificación de decaimiento',
    lineas: [
      `Oficio ${m.num_oficio_notificacion_decaimiento_au_au} de fecha ${m.fecha_oficio_notificacion_decaimiento_au_au}.`,
      'Se comunica al adjudicatario incumplidor lo resuelto por la Máxima Autoridad.',
    ],
  };
  const notificacionSubsiguiente = {
    titulo: 'Notificación de adjudicación subsiguiente',
    lineas: [
      `Oficio ${m.num_notificacion_adjudicacion_subsiguiente_au_au} de fecha ${m.fecha_notificacion_adjudicacion_subsiguiente_au_au}.`,
      'El cómputo de los lapsos comienza el día hábil siguiente a la notificación efectiva.',
    ],
  };
  const notificacionFin = {
    titulo: 'Notificación de cierre',
    lineas: [
      `Oficio ${m.num_notificacion_fin_proceso_au_au} de fecha ${m.fecha_notificacion_fin_proceso_au_au}.`,
      sellado
        ? 'Se deja cerrado el expediente de Contratación Directa.'
        : 'Se declaran desiertos los renglones afectados. Las adjudicaciones vigentes de los demás adjudicatarios se mantienen.',
    ],
  };
  switch (tipo) {
    case 'CERTIFICADO_INCUMPLIMIENTO':
      secciones.push(certificado);
      break;
    case 'RESOLUCION_DECAIMIENTO':
      secciones.push(certificado, resolucion);
      break;
    case 'NOTIFICACION_DECAIMIENTO':
      secciones.push(resolucion, notificacionInfractor);
      break;
    case 'NOTIFICACION_ADJUDICACION_SUBSIGUIENTE':
      secciones.push(resolucion, notificacionSubsiguiente);
      break;
    case 'NOTIFICACION_FIN_PROCEDIMIENTO':
      secciones.push(resolucion, notificacionFin);
      break;
  }
  if (ciclo.decision === 'SUBSIGUIENTE') {
    secciones.push({
      titulo: 'Readjudicación',
      lineas: [
        `Proveedor: ${m.nombre_subsiguiente_au_au} · RIF ${m.rif_subsiguiente_au_au}`,
        `Monto adjudicado: ${m.monto_readjudicado_numeros_au_au} (${m.monto_readjudicado_letras_au_au})`,
        `Plazo: ${m.plazo_ejecucion_subsiguiente_au_au} días`,
        `Partidas: ${m.partidas_adjudicadas_subsiguiente_au_au}`,
        ...(m.monto_fiel_cumplimiento_subsiguiente_bs_au_au !== '________'
          ? [`Fiel cumplimiento: Bs. ${m.monto_fiel_cumplimiento_subsiguiente_bs_au_au}`]
          : []),
        ...(ciclo.alcanceReadjudicacionParcial
          ? [`Renglones: ${ciclo.alcanceReadjudicacionParcial}`]
          : []),
      ],
    });
  } else {
    secciones.push({
      titulo: 'Declaratoria de desierto',
      lineas: [
        'No queda una opción válida disponible para los renglones afectados.',
        ...(ciclo.renglonesAfectadosDecaimiento ? [ciclo.renglonesAfectadosDecaimiento] : []),
      ],
    });
  }
  if (tipo === 'NOTIFICACION_ADJUDICACION_SUBSIGUIENTE' || tipo === 'NOTIFICACION_DECAIMIENTO') {
    secciones.push({
      titulo: 'Constancia de recepción',
      lineas: [
        'Fecha efectiva: ____________________',
        'Nombre, cédula y firma de quien recibe: ____________________',
      ],
    });
  }
  secciones.push({ titulo: 'Firma', lineas: firma(m) });
  return crearDocxDirecta(TITULOS[tipo] ?? 'Contratación Directa', secciones);
}

export function crearContratoDirectaDocx(
  tokens: Record<string, string | null>,
  clausulas: Parameters<typeof mapDatosContrato>[1],
  datos: Parameters<typeof mapDatosContrato>[2],
) {
  const m = mapDatosContrato(tokens, clausulas, datos);
  return crearDocxDirecta(`Contrato Definitivo N.º ${tokens.num_contrato_cd}`, [
    {
      titulo: 'Procedimiento y partes',
      lineas: [
        `Contratación Directa ${m.cod_nomenclatura_proceso_au_au}`,
        `Objeto: ${m.desc_objeto_contratacion_au_au}`,
        ...(tokens.num_resolucion_adjudicacion_cd
          ? [
              `Resolución de adjudicación: ${tokens.num_resolucion_adjudicacion_cd} de fecha ${tokens.fec_resolucion_adjudicacion_cd}`,
            ]
          : []),
        `Ente contratante: ${m.nom_ente_contratante} · RIF ${m.rif_ente}`,
        `Contratista: ${m.oferente_primera_opción_au_au} · RIF ${m.rif_proveedor_evaluado_au_au}`,
        `Representación: ${m.nombre_rep_legal_evaluado_au_au} · C.I. ${m.cedula_rep_legal_evaluado_au_au}`,
        `Cargo: ${tokens.cargo_rep_legal_adjudicado_cd}`,
        `Registro mercantil: ${m.datos_registro_mercantil_proveedor_evaluado_au_au}`,
        `RNC habilitado, consultado el ${tokens.fec_consulta_rnc_firma_cd}`,
        `Monto: ${tokens.monto_contrato_numeros_au_au ?? '________'}`,
      ],
    },
    ...m.clausulas_custom_au_au.map((c) => ({
      titulo: `Cláusula ${c.num_clausula_custom_au_au}: ${c.titulo_clausula_custom_au_au}`,
      lineas: [c.cuerpo_clausula_custom_au_au],
    })),
    {
      titulo: 'Suscripción',
      lineas: [
        `Fecha de firma: ${m.fec_limite_firma_contrato_au_au}`,
        'Por el Ente Contratante: ____________________',
        ...firma(m),
        'Por la Contratista: ____________________',
        m.nombre_rep_legal_evaluado_au_au,
      ],
    },
  ]);
}
