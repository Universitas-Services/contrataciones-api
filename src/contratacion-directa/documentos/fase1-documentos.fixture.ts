import type { ContextoFase1 } from './fase1-documentos.mapper';

/**
 * Expediente de Contratación Directa con todos los datos de la Fase 1, para las
 * pruebas de los documentos. `variante` cambia lo que decide los bloques.
 */
export function contextoFase1(variante: 'bienes' | 'obras' = 'bienes'): ContextoFase1 {
  const obras = variante === 'obras';
  return {
    expediente: {
      codigoNomenclatura: 'CD-ALC-001-2026',
      descripcionObjeto: 'Adquisición de equipos de laboratorio',
      numeralCausal: obras ? '4' : '2',
      tipoContratacion: obras ? 'OBRAS' : 'BIENES',
      valorUcauBase: obras ? 25_000 : 3_000,
      valorUcau: 40,
      montoEstimadoBs: 120_000,
      firmaComoDelegado: obras,
    },
    ente: {
      nombre: 'Alcaldía de Prueba',
      rif: 'G-20000000-1',
      ciudad: 'Barquisimeto',
      organoAdscripcion: 'Gobernación',
    },
    autoridad: {
      nombreCompletoAutoridad: 'María Gómez',
      cedulaAutoridad: 'V-9.876.543',
      cargoOficialAutoridad: 'Alcaldesa',
      datosDesignacionAutoridad: 'Acta de proclamación 1',
      nombreCompletoDelegado: 'Pedro Díaz',
      cedulaDelegado: 'V-1.234.567',
      cargoOficialDelegado: 'Director General',
      datosDesignacionDelegado: 'Resolución delegatoria 7',
    },
    unidadUsuaria: { nombre: 'Dirección de Salud', responsable: 'Ana Ruiz', cargo: 'Directora' },
    unidadContratante: {
      nombre: 'Dirección de Compras',
      responsable: 'Luis Mora',
      cedula: 'V-5.555.555',
      cargo: 'Director de Compras',
      designacion: 'Resolución 12',
    },
    miembrosComision: [
      { nombre: 'Abg. Jurídica', cedula: 'V-1', tipo: 'MIEMBRO_PRINCIPAL', area: 'AREA_JURIDICA' },
      {
        nombre: 'Lcda. Económica',
        cedula: 'V-2',
        tipo: 'MIEMBRO_PRINCIPAL',
        area: 'AREA_ECONOMICA_FINANCIERA',
      },
      { nombre: 'Ing. Técnica', cedula: 'V-3', tipo: 'MIEMBRO_PRINCIPAL', area: 'AREA_TECNICA' },
      { nombre: 'Secretaria', cedula: 'V-4', tipo: 'SECRETARIO', area: 'SECRETARIO_A' },
    ],
    modulos: {
      'actividades-previas': {
        estado: 'COMPLETADO',
        datos: {
          situacionPac: obras ? 'REPROGRAMADA' : 'CONTEMPLADA',
          justificacionFueraPac: 'Se reprogramó por la emergencia sanitaria.',
          justificacionNoFraccionamiento: 'La contratación abarca la totalidad de la necesidad.',
          certificaNoFraccionamiento: true,
          necesidad: 'El laboratorio no cuenta con equipos operativos.',
          ventajas: 'Reduce el tiempo de diagnóstico.',
          caracteristicas: 'Equipos certificados ISO.',
          certificacionPresupuestaria: 'CDP-045-2026',
          hechos: 'Único distribuidor autorizado en la región.',
          analisisJuridico: 'Se subsume en el numeral invocado.',
          imposibilidadCompetitiva: 'No existen otros oferentes.',
          supervision: 'Unidad de Mantenimiento.',
          numeroPuntoCuenta: 'PC-010-2026',
          fechaPuntoCuenta: '2026-11-10',
          fechaEstudioMercado: '2026-11-01',
          instrumentoInventario: 'INV-77',
          proyectoIngenieria: 'PI-2026-5',
          justificacionExclusividad: 'Carta de exclusividad del fabricante.',
        },
      },
      'intervencion-comision': {
        estado: 'COMPLETADO',
        datos: {
          numeroRemision: 'MEM-20-2026',
          fechaRemision: '2026-11-12',
          anexos: ['Requerimiento técnico', 'Estudio de mercado'],
          numeroOpinion: 'OP-03-2026',
          fechaOpinion: '2026-11-14',
          sentido: 'FAVORABLE',
        },
      },
      'acta-inicio-invitacion': {
        estado: 'COMPLETADO',
        datos: {
          fechaActa: '2026-11-15',
          fechaVerificacionRnc: '2026-11-15',
          funcionario: 'Luis Mora',
          inicioAclaratorias: '2026-11-16',
          finAclaratorias: '2026-11-18',
          fechaLimiteModificaciones: '2026-11-19',
          fechaCierreOfertas: '2026-11-21',
          horaCierreOfertas: '10:00',
          lugarRecepcion: 'Sede de la Dirección de Compras',
          diasValidezOferta: 30,
          diasEvaluacion: 5,
        },
      },
      'aspectos-generales': {
        estado: 'COMPLETADO',
        datos: {
          plazoEjecucion: '30 días',
          autoridadAclaratorias: 'Dirección de Compras',
          normativas: ['Constitución.', 'Ley de Contrataciones Públicas.'],
          normativaComplementaria: obras ? 'Ordenanza municipal de obras.' : '',
          monedaDiferente: obras,
          moneda: 'Dólar estadounidense',
          idiomaDiferente: false,
          porcentajeCrs: 3,
          unidadCrs: 'Desarrollo Social',
          modalidadCrs: 'Aporte social',
          formaCrs: 'Dotación de equipos',
          porcentajeFielCumplimiento: 20,
          retencionFielCumplimiento: obras,
          requiereGarantiaLaboral: obras,
          porcentajeGarantiaLaboral: 5,
          retencionFianzaLaboral: obras,
          polizaResponsabilidadCivil: obras,
          porcentajeResponsabilidadCivil: 10,
          montoResponsabilidadCivilBs: 50_000,
          anticipoContrato: obras,
          porcentajeAnticipo: 30,
        },
      },
      'calificacion-legal': {
        estado: 'COMPLETADO',
        datos: {
          permiteDeclaracionRif: obras,
          permiteDeclaracionRnc: !obras,
          criterios: [
            {
              id: 'carta_manifestacion',
              nombre: 'Carta de Manifestación de Voluntad',
              activo: true,
            },
            { id: 'rif', nombre: 'RIF', activo: true },
            { id: 'rnc', nombre: 'RNC', activo: true },
            { id: 'solvencia', nombre: 'Solvencia laboral', activo: !obras },
            { id: 'otro-1', nombre: 'Constancia municipal', activo: true, modeloEjemploId: 'm1' },
          ],
        },
      },
      'calificacion-financiera': {
        estado: 'COMPLETADO',
        datos: {
          criterios: [
            { id: 'capital', nombre: 'Integridad del capital', activo: true },
            { id: 'suficiencia', nombre: 'Suficiencia', activo: obras },
            {
              id: 'liquidez',
              nombre: 'Liquidez',
              descripcion: 'Activo / pasivo',
              pregunta: 'Mayor a 1',
              activo: true,
            },
          ],
        },
      },
      'calificacion-tecnica': {
        estado: 'COMPLETADO',
        datos: {
          criterios: [
            { id: 'tdr', nombre: 'Correspondencia técnica', activo: true },
            { id: 'experiencia', nombre: 'Experiencia comprobada', activo: true },
            { id: 'capacidad', nombre: 'Capacidad operativa', activo: !obras },
          ],
        },
      },
      'razonabilidad-economica': {
        estado: 'COMPLETADO',
        datos: {
          margenDesviacion: 10,
          criterios: obras
            ? [
                {
                  id: 'flete',
                  nombre: 'Flete',
                  nivel: 'Logística',
                  criterio: 'Costo de flete',
                  parametro: 'Menor a 5 %',
                  dictamen: 'Pasa',
                  activo: true,
                },
              ]
            : [],
        },
      },
      'modelo-contrato': {
        estado: 'COMPLETADO',
        datos: {
          clauses: [
            {
              order: 1,
              titulo: 'Objeto',
              cuerpoHtml: '<p>El objeto es {desc_objeto_contratacion_au_au}.</p>',
            },
            { order: 2, titulo: 'Monto', cuerpoHtml: '<p>Por [MONTO CONTRATO EN LETRAS].</p>' },
          ],
        },
      },
    },
    invitados: [
      {
        razonSocial: 'Equipos Alfa, C.A.',
        rif: 'J-11111111-1',
        representante: 'Carla Pérez',
        correo: 'alfa@correo.com',
        capacidadEspecial: 'Distribuidor exclusivo',
        justificacion: 'Único con soporte técnico local',
      },
      {
        razonSocial: 'Suministros Beta, S.A.',
        rif: 'J-22222222-2',
        representante: 'Jorge León',
        correo: 'beta@correo.com',
        capacidadEspecial: 'Taller certificado',
        justificacion: 'Entrega inmediata',
      },
    ],
    presupuesto: [
      {
        descripcion: 'Microscopio',
        unidad: 'Unidad',
        cantidad: 2,
        precioUnitario: 1000,
        partida: '4.04.01',
      },
      {
        descripcion: 'Centrífuga',
        unidad: 'Unidad',
        cantidad: 1,
        precioUnitario: 500,
        partida: '4.04.01',
      },
      {
        descripcion: 'Reactivos',
        unidad: 'Caja',
        cantidad: 10,
        precioUnitario: 50.5,
        partida: '4.02.06',
      },
    ],
    requiereComision: obras,
    aplicaCrs: obras,
    requiereExclusividad: !obras,
    fasePreparatoria: {
      porcentajeFielCumplimiento: 20,
      requiereGarantiaLaboral: obras,
    },
  };
}
