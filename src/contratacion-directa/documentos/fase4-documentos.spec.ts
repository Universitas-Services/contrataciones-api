import { Prisma } from '@prisma/client';
import PizZip from 'pizzip';
import type { DictamenDirectaDto } from '../fase3.dto';
import type { ContextoDirecta } from './contexto-directa';
import {
  datosCicloDirecta,
  datosContratoDirecta,
  PLANTILLAS_FASE4_DIRECTA,
  type CicloDirectaDoc,
  type TipoDocumentoCicloDirecta,
} from './fase4-documentos.mapper';
import { contextoDirecta } from './fases-documentos.fixture';
import { renderizarPlantillaDirecta, SIN_DATO } from './plantilla-directa';

const ev = (n: number) => `10000000-0000-4000-8000-00000000000${n}`;
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

function texto(plantilla: string, datos: Record<string, unknown>) {
  const xml = new PizZip(renderizarPlantillaDirecta(plantilla, datos))
    .file('word/document.xml')!
    .asText();
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [])
    .map((p) =>
      (p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join(''),
    )
    .join('\n');
}

const sinFaltantes = (t: string) => expect(t).not.toMatch(new RegExp(`(?<!_)${SIN_DATO}(?!_)`));
const limpio = (t: string) => {
  expect(t).not.toMatch(/\{[#/^]?[\w.]+\}|\[object Object\]|undefined|V-\s*V-/);
};

const TIPOS = Object.keys(PLANTILLAS_FASE4_DIRECTA).filter(
  (t) => t !== 'CONTRATO',
) as TipoDocumentoCicloDirecta[];

function ciclo(datos: Partial<CicloDirectaDoc> = {}): CicloDirectaDoc {
  return {
    id: 'ciclo-1',
    expedienteId: 'exp-1',
    numeroCiclo: 1,
    estado: 'EN_CURSO',
    infractorEvaluacionId: ev(1),
    caracterSnapshot: 'TOTAL',
    decision: 'SUBSIGUIENTE',
    subsiguienteEvaluacionId: ev(2),
    numCertificacionIncumplimiento: 'CERT-1',
    causalDecaimiento: 'NO FIRMÓ CONTRATO',
    aplicaEjecucionGarantiaMantenimiento: false,
    fechaNotificacionAdjudicacionIncumplidor: dia('2026-11-16'),
    fechaCertificacionIncumplimiento: dia('2026-11-27'),
    fechaVencimientoGarantias: dia('2026-11-23'),
    fechaVencimientoFirmaContrato: dia('2026-11-26'),
    alcanceReadjudicacionParcial: null,
    montoReadjudicadoParcialBs: null,
    montoReadjudicadoBs: new Prisma.Decimal(3500),
    plazoEjecucionSubsiguiente: 45,
    plazoTipoSubsiguiente: 'HABILES',
    montoManoObraSubsiguiente: new Prisma.Decimal(1200),
    modalidadDegradadaSugerida: null,
    renglonesAfectadosDecaimiento: null,
    numResolucionDecaimiento: 'RES-DEC-1',
    fechaResolucionDecaimiento: dia('2026-11-30'),
    numOficioNotificacionDecaimiento: 'OF-DEC-1',
    fechaOficioNotificacionDecaimiento: dia('2026-12-01'),
    numNotificacionAdjudicacionSubsiguiente: 'NOT-R-1',
    fechaNotificacionAdjudicacionSubsiguiente: dia('2026-12-02'),
    acuseSubsiguienteDirectaId: null,
    fechaEfectivaSubsiguienteDirecta: null,
    numNotificacionFinProceso: 'FIN-1',
    fechaNotificacionFinProceso: dia('2026-12-02'),
    fecNotificacionDecaimiento: null,
    fecNotificacionReadjudicacion: null,
    fecNotificacionDesierto: null,
    certificadoGeneradoAt: null,
    resolucionGeneradaAt: null,
    ...datos,
  };
}

function expediente(mantenimiento = true): ContextoDirecta {
  const ctx = contextoDirecta('obras');
  ctx.fasePreparatoria = {
    ...ctx.fasePreparatoria,
    porcentajeMantenimientoOferta: mantenimiento ? 2 : null,
  };
  ctx.modulos['aspectos-generales'] = {
    ...ctx.modulos['aspectos-generales'],
    datos: {
      ...(ctx.modulos['aspectos-generales']?.datos ?? {}),
      porcentajeFielCumplimiento: 20,
      requiereGarantiaLaboral: true,
      porcentajeGarantiaLaboral: 5,
      porcentajeMantenimiento: mantenimiento ? 2 : null,
    },
  } as never;
  ctx.fase3 = {
    dictamenes: {
      [ev(1)]: {
        adjudicado: true,
        itemIds: ['item-1', 'item-3'],
        partidas: ['4.04.01'],
        montoBs: 3300,
        plazoDias: 30,
      } satisfies DictamenDirectaDto,
    },
    documentos: [
      { id: 'd1', tipo: 'informe', numero: 'INF-3', fecha: '2026-11-25', secciones: [] },
      { id: 'd2', tipo: 'resolucion', numero: 'RES-3', fecha: '2026-11-28', secciones: [] },
    ],
  };
  return ctx;
}

const generar = (
  tipo: TipoDocumentoCicloDirecta,
  c: CicloDirectaDoc,
  ctx = expediente(),
  ciclos: CicloDirectaDoc[] = [],
) => texto(PLANTILLAS_FASE4_DIRECTA[tipo], datosCicloDirecta(ctx, tipo, c, ciclos));

describe('Documentos de la Fase 4 de Contratación Directa', () => {
  it('todas las plantillas del ciclo quedan llenas en total, parcial, subsiguiente y desierto', () => {
    const variantes = [
      ciclo(),
      ciclo({ decision: 'DESIERTO', subsiguienteEvaluacionId: null }),
      ciclo({
        caracterSnapshot: 'PARCIAL',
        alcanceReadjudicacionParcial: '1, 3',
        montoReadjudicadoParcialBs: new Prisma.Decimal(2000),
      }),
      ciclo({ caracterSnapshot: 'PARCIAL', decision: 'DESIERTO', subsiguienteEvaluacionId: null }),
    ];
    for (const c of variantes) {
      for (const tipo of TIPOS) {
        const t = generar(tipo, c);
        limpio(t);
        expect(t.length).toBeGreaterThan(500);
      }
    }
  });

  it('el certificado lo firma la Unidad Contratante y toma la resolución de la Fase 3', () => {
    const t = generar('CERTIFICADO_INCUMPLIMIENTO', ciclo());
    expect(t).toContain('MEMORANDO / CERTIFICACIÓN N°: CERT-1');
    expect(t).toContain(
      'En fecha 28/11/2026, mediante Acto Motivado de Resolución de Adjudicación N° RES-3',
    );
    expect(t).toContain('venció en fecha 23/11/2026');
    expect(t).toContain('la negativa o incomparecencia injustificada');
    expect(t).toContain('Informe de Recomendación de fecha 25/11/2026');
    expect(t).toContain('Proveedor 2 C.A.');
    expect(t).not.toContain('Garantía de Mantenimiento');
    sinFaltantes(t);
  });

  it('el certificado solo afirma lapsos vencidos con las causales de plazo', () => {
    const plazo = generar('CERTIFICADO_INCUMPLIMIENTO', ciclo());
    expect(plazo).toContain('CERTIFICACIÓN ADMINISTRATIVA DE VENCIMIENTO DE LAPSOS Y HECHOS');
    expect(plazo).toContain('II. CERTIFICACIÓN DE VENCIMIENTO DE LAPSOS PERENTORIOS');
    expect(plazo).toContain('3. HECHOS RELACIONADOS CON VENCIMIENTO DE LAPSOS Y HECHOS');
    expect(plazo).toContain('Habiendo transcurrido íntegramente los plazos legales señalados, la');

    for (const causal of ['NO FIRMÓ CONTRATO', 'RECHAZO EXPRESO', 'INFORMACIÓN FALSA']) {
      // La recomendación es la misma con todas las causales (texto de Misael).
      const t = generar('CERTIFICADO_INCUMPLIMIENTO', ciclo({ causalDecaimiento: causal }));
      expect(t).toContain(
        'por incumplimiento de las obligaciones y requisitos de formalización contractual, dejando',
      );
      expect(t).not.toContain('plazos perentorios de formalización');
    }

    for (const causal of ['RECHAZO EXPRESO', 'INFORMACIÓN FALSA', 'RNC NO HABILITADO']) {
      const t = generar('CERTIFICADO_INCUMPLIMIENTO', ciclo({ causalDecaimiento: causal }));
      limpio(t);
      sinFaltantes(t);
      expect(t).toContain(
        'CERTIFICACIÓN ADMINISTRATIVA DE HECHOS RELACIONADOS CON LA FALTA DE FORMALIZACIÓN',
      );
      expect(t).toContain('ASUNTO: Certificación de Incumplimiento de Formalización Contractual.');
      expect(t).toContain('II. HECHOS RELACIONADOS CON LA FALTA DE FORMALIZACIÓN CONTRACTUAL');
      expect(t).toContain('La empresa adjudicataria Proveedor');
      expect(t).not.toMatch(/venció|Habiendo transcurrido|CERTIFICACIÓN DE VENCIMIENTO/);
    }
  });

  it('la resolución y los oficios solo afirman lapsos vencidos con las causales de plazo', () => {
    const desistimiento =
      'la manifestación expresa de desistimiento o no sostenimiento de la oferta';
    const rechazo = { causalDecaimiento: 'RECHAZO EXPRESO' };
    const desierto = { decision: 'DESIERTO', subsiguienteEvaluacionId: null } as const;

    const resolucion = generar('RESOLUCION_DECAIMIENTO', ciclo());
    expect(resolucion).toContain(
      'VISTO: La Certificación Administrativa de Vencimiento de Lapsos y Hechos Relacionados',
    );
    expect(resolucion).toContain(
      'del vencimiento de pleno derecho de los lapsos perentorios de ley (',
    );
    const resolucionRechazo = generar('RESOLUCION_DECAIMIENTO', ciclo(rechazo));
    limpio(resolucionRechazo);
    expect(resolucionRechazo).toContain(
      'VISTO: La Certificación Administrativa de Hechos Relacionados con la Falta de Formalización Contractual N° CERT-1',
    );
    expect(resolucionRechazo).toContain(
      `que impiden el perfeccionamiento del contrato, habiéndose comprobado que el referido adjudicatario incurrió en: ${desistimiento}`,
    );
    expect(resolucionRechazo).not.toMatch(/Vencimiento de Lapsos|pleno derecho de los lapsos/);
    for (const t of [resolucion, resolucionRechazo]) {
      expect(t).toContain('en concordancia con los Artículos 48 y 110 de la Ley');
      expect(t).toContain('desista o no sostenga su oferta, suministre información falsa');
      expect(t).toContain(
        'incumplimiento de las obligaciones y requisitos de formalización contractual (',
      );
    }

    expect(generar('NOTIFICACION_DECAIMIENTO', ciclo())).toContain(
      'han VENCIDO DE PLENO DERECHO, según se certificó en la Certificación Administrativa de Vencimiento de Lapsos y Hechos Relacionados con la Falta de Formalización Contractual N° CERT-1 de fecha ',
    );
    const oficioRechazo = generar('NOTIFICACION_DECAIMIENTO', ciclo(rechazo));
    limpio(oficioRechazo);
    expect(oficioRechazo).toContain(
      `se le informa formalmente que ha quedado debidamente comprobado en el expediente administrativo que su representada incurrió en la causal de incumplimiento consistente en: ${desistimiento}`,
    );
    expect(oficioRechazo).toContain(
      'conforme a lo asentado en la Certificación Administrativa de Hechos Relacionados con la Falta de Formalización Contractual N° CERT-1 de fecha ',
    );
    expect(oficioRechazo).not.toMatch(/VENCIDO|Vencimiento de Lapsos/);

    expect(generar('NOTIFICACION_ADJUDICACION_SUBSIGUIENTE', ciclo(rechazo))).toContain(
      'contra el adjudicatario inicial por incumplimiento de las obligaciones y requisitos de formalización contractual,',
    );

    for (const caracterSnapshot of ['TOTAL', 'PARCIAL'] as const) {
      const fin = generar(
        'NOTIFICACION_FIN_PROCEDIMIENTO',
        ciclo({ ...desierto, caracterSnapshot }),
      );
      expect(fin).toContain(
        'No obstante, habiendo transcurrido íntegramente los lapsos perentorios',
      );
      const finRechazo = generar(
        'NOTIFICACION_FIN_PROCEDIMIENTO',
        ciclo({ ...desierto, ...rechazo, caracterSnapshot }),
      );
      limpio(finRechazo);
      expect(finRechazo).toContain(
        `No obstante, habiéndose verificado en el expediente administrativo que el referido beneficiario incurrió en un supuesto legal que impide la formalización del contrato (${desistimiento}`,
      );
      expect(finRechazo).toContain(
        '), conforme a los Artículos 48, 109 y 110 de la LCP, la Máxima',
      );
      expect(finRechazo).not.toMatch(/habiendo transcurrido|lapsos perentorios de ley/);
      for (const t of [fin, finRechazo]) {
        expect(t).toContain('Declarado el decaimiento de la adjudicación');
        expect(t).not.toContain('pleno derecho');
      }
    }
  });

  it('la modalidad del CRS no duplica el punto final', () => {
    const ctx = expediente();
    ctx.modulos['aspectos-generales']!.datos = {
      ...(ctx.modulos['aspectos-generales']?.datos ?? {}),
      modalidadCrs: 'Aporte en especie. ',
    };
    const t = generar('RESOLUCION_DECAIMIENTO', ciclo(), ctx);
    expect(t).toContain('bajo la modalidad de Aporte en especie.');
    expect(t).not.toContain('..');
  });

  it('la resolución numera el RESUELVE según la garantía de mantenimiento', () => {
    const sin = generar('RESOLUCION_DECAIMIENTO', ciclo());
    expect(sin).toContain('a los 30 días del mes de noviembre del año 2026');
    expect(sin).not.toContain('ORDENAR LA EJECUCIÓN INMEDIATA');
    expect(sin).toContain('SEGUNDO: OTORGAR LA ADJUDICACIÓN SUBSIGUIENTE TOTAL');
    expect(sin).toContain('TERCERO: INSTAR al nuevo adjudicatario');
    expect(sin).toContain('CUARTO: ORDENAR a la');
    expect(sin).toContain('QUINTO: INSTRUIR a la');
    expect(sin).toContain('Lapso de Ejecución / Entrega: 45 días hábiles');
    // Fiel cumplimiento del 20 % sobre 3.500 y laboral del 5 % sobre la mano de obra.
    expect(sin).toContain('SETECIENTOS Bolívares (Bs. 700,00)');
    expect(sin).toContain('SESENTA Bolívares (Bs. 60,00)');
    expect(sin).toContain(
      'Informe de Verificación de Razonabilidad de Precios y Recomendación N° INF-3',
    );
    sinFaltantes(sin);

    const con = generar(
      'RESOLUCION_DECAIMIENTO',
      ciclo({ aplicaEjecucionGarantiaMantenimiento: true }),
    );
    expect(con).toContain('SEGUNDO: ORDENAR LA EJECUCIÓN INMEDIATA');
    expect(con).toContain('TERCERO: OTORGAR LA ADJUDICACIÓN SUBSIGUIENTE TOTAL');
    expect(con).toContain('SEXTO: INSTRUIR a la');
  });

  it('sin garantía de mantenimiento en la Fase 1 no se ordena su ejecución', () => {
    const c = ciclo({ aplicaEjecucionGarantiaMantenimiento: true });
    const t = generar('NOTIFICACION_DECAIMIENTO', c, expediente(false));
    expect(t).not.toContain('EJECUCIÓN DE GARANTÍA');
    expect(t).toContain('1. REPORTE SANCIONATORIO');
    const con = generar('NOTIFICACION_DECAIMIENTO', c);
    expect(con).toContain('1. EJECUCIÓN DE GARANTÍA');
    expect(con).toContain('2. REPORTE SANCIONATORIO');
    expect(con).toContain('Representante 1');
    expect(con).toContain('de fecha 30/11/2026');
  });

  it('el oficio 4.4 concuerda el número de medidas y cita el Acto Motivado (OBS-64)', () => {
    const c = ciclo({ aplicaEjecucionGarantiaMantenimiento: true });
    const una = generar('NOTIFICACION_DECAIMIENTO', c, expediente(false));
    expect(una).toContain('la ejecución de la siguiente medida y consecuencia legal:');
    const dos = generar('NOTIFICACION_DECAIMIENTO', c);
    expect(dos).toContain('la ejecución de las siguientes medidas y consecuencias legales:');
    expect(dos).toContain('ha dictado el Acto Motivado de Resolución de Decaimiento N°');
    expect(dos).not.toContain('Resolución Motivada');
    expect(dos).not.toContain('202_');
  });

  it('la notificación al subsiguiente solo pide la laboral si se exige (OBS-65)', () => {
    const sinLaboral = expediente();
    const ag = sinLaboral.modulos['aspectos-generales']!.datos;
    ag.requiereGarantiaLaboral = false;
    sinLaboral.fasePreparatoria = {
      ...sinLaboral.fasePreparatoria,
      requiereGarantiaLaboral: false,
    };
    const t = generar('NOTIFICACION_ADJUDICACION_SUBSIGUIENTE', ciclo(), sinLaboral);
    expect(t).toContain('Garantías Contractuales (Fiel Cumplimiento) ante');
    expect(t).toContain('(Art. 168.5 LCP)');
    expect(t).not.toContain('202_');
    expect(t).toContain('a las ______:______');
    const con = generar('NOTIFICACION_ADJUDICACION_SUBSIGUIENTE', ciclo());
    expect(con).toContain('Garantías Contractuales (Fiel Cumplimiento y Laboral) ante');
  });

  it('en parcial los renglones afectados son los del infractor en números', () => {
    const c = ciclo({ caracterSnapshot: 'PARCIAL', decision: 'DESIERTO' });
    const t = generar('NOTIFICACION_FIN_PROCEDIMIENTO', c);
    expect(t).toContain('renglones o ítems N° 1, 3');
    expect(t).toContain('DECLARATORIA DE DESIERTO PARCIAL');
    expect(t).not.toContain('DESIERTO TOTAL');
    sinFaltantes(t);
  });

  it('un infractor que venía de una readjudicación cita la resolución que lo promovió', () => {
    const anterior = ciclo({
      id: 'ciclo-0',
      numeroCiclo: 1,
      estado: 'CERRADO',
      infractorEvaluacionId: ev(3),
      subsiguienteEvaluacionId: ev(1),
      numResolucionDecaimiento: 'RES-DEC-0',
      fechaResolucionDecaimiento: dia('2026-11-20'),
    });
    const t = generar('NOTIFICACION_DECAIMIENTO', ciclo({ numeroCiclo: 2 }), expediente(), [
      anterior,
    ]);
    expect(t).toContain('N° RES-DEC-0 de fecha 20/11/2026');
  });

  it('la notificación al subsiguiente lleva sus condiciones parciales', () => {
    const t = generar(
      'NOTIFICACION_ADJUDICACION_SUBSIGUIENTE',
      ciclo({
        caracterSnapshot: 'PARCIAL',
        alcanceReadjudicacionParcial: '1, 3',
        montoReadjudicadoParcialBs: new Prisma.Decimal(2000),
      }),
    );
    expect(t).toContain('Adjudicación Parcial correspondiente a los renglones o ítems N° 1, 3');
    expect(t).toContain('Monto Parcial Adjudicado (Con IVA): Bs. 2.000,00');
    expect(t).toContain('Partida(s) Presupuestaria(s): 4.04.01');
    expect(t).not.toContain('Adjudicación Total');
    sinFaltantes(t);
  });

  it('el contrato numera solo las cláusulas con contenido', () => {
    const tokens = {
      num_contrato_cd: 'CONT-1',
      nombre_contratista_au_au: 'Proveedor 1 C.A.',
      rif_contratista_au_au: 'J-00000001-0',
      datos_registro_mercantil_adjudicado_cd: 'Registro Mercantil Primero',
      nombre_rep_legal_adjudicado_cd: 'Representante 1',
      cedula_rep_legal_adjudicado_cd: 'V-12345678',
      cargo_rep_legal_adjudicado_cd: 'Presidente',
      fec_consulta_rnc_firma_cd: '20 de noviembre de 2026',
      num_resolucion_adjudicacion_cd: 'RES-3',
      fec_resolucion_adjudicacion_cd: '28 de noviembre de 2026',
      fec_suscripcion_contrato_texto_cd: '04 días del mes de diciembre del año 2026',
    };
    const datos = datosContratoDirecta(
      expediente(),
      tokens,
      [
        { titulo: 'Objeto', cuerpo: 'El objeto del contrato.' },
        { titulo: '', cuerpo: '' },
        { titulo: 'Plazo', cuerpo: '45 días hábiles.' },
      ],
      (n) => ['PRIMERA', 'SEGUNDA', 'TERCERA'][n - 1],
    );
    const t = texto(PLANTILLAS_FASE4_DIRECTA.CONTRATO, datos);
    limpio(t);
    expect(t).toContain('CLÁUSULA PRIMERA: OBJETO');
    expect(t).toContain('CLÁUSULA SEGUNDA: PLAZO');
    expect(t).not.toContain('CLÁUSULA TERCERA');
    expect(t).toContain('presente CONTRATO PARA');
    expect(t).not.toContain('CONTRATO MARCO');
    expect(t).toContain('Se hacen dos (02) ejemplares');
    expect(t).toContain('Estado Lara, a los 04 días del mes de diciembre del año 2026');
    expect(t).toContain('domicilio fiscal en Av. Principal, Edificio Municipal');
    sinFaltantes(t);
  });
});

describe('Fase 4 · reporte QA del 10/12', () => {
  it('OBS-131: la notificación de fin dice si fue oferta única o prelación agotada', () => {
    const c = ciclo({ decision: 'DESIERTO', subsiguienteEvaluacionId: null });
    const varios = generar('NOTIFICACION_FIN_PROCEDIMIENTO', c);
    expect(varios).toContain('(por agotamiento de las opciones de reserva)');
    expect(varios).not.toContain('oferta única');

    const unico = expediente();
    unico.participantes = unico.participantes.map((p, n) => ({
      ...p,
      prelacion: n === 0 ? 1 : null,
    }));
    const t = generar('NOTIFICACION_FIN_PROCEDIMIENTO', c, unico);
    expect(t).toContain('(por tratarse de oferta única)');
    expect(t).not.toContain('agotamiento de las opciones de reserva');
  });
});
