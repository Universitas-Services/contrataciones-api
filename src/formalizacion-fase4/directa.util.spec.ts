import PizZip from 'pizzip';
import {
  exigirContratoDirectaCompleto,
  fechaDirecta,
  notificacionEfectivaDirecta,
  reservasDirectaParcial,
  tokensContratoDirecta,
  variablesContratoDirecta,
} from './directa.util';
import { crearContratoDirectaDocx } from './documentos-directa';
import { contextoDirecta } from '../contratacion-directa/documentos/fases-documentos.fixture';
import { FormalizacionFase4Service } from './formalizacion-fase4.service';
import type { OferenteFase4 } from './types/fase4.types';
import { condicionesDe } from './bloques-contrato';
import { montoFielCumplimiento } from './tokens-contrato.resolver';
import { textoCausalDecaimiento } from './dto/decaimiento.dto';

const notificacion = fechaDirecta('2026-11-16');
const datos = {
  numeroContrato: 'CONT-CD-01',
  fechaFirma: '2026-11-20',
  rncHabilitado: true,
  fechaConsultaRnc: '2026-11-20',
  nombreRepresentante: 'Ana Pérez',
  cedulaRepresentante: 'V-1234567',
  cargoRepresentante: 'Presidenta',
  registroMercantil: 'Registro 33 & 34',
};

describe('Formalización de Contratación Directa', () => {
  it('no duplica el IVA del monto adjudicado al calcular fiel cumplimiento', () => {
    expect(montoFielCumplimiento(116, 10, true)).toBeCloseTo(11.6);
    expect(montoFielCumplimiento(116, 10)).toBeCloseTo(13.456);
  });
  it('exige fecha efectiva con acuse, orden cronológico y habilitación RNC', () => {
    expect(() => exigirContratoDirectaCompleto(datos, null, [])).toThrow('acuse');
    expect(() =>
      exigirContratoDirectaCompleto({ ...datos, rncHabilitado: false }, notificacion, []),
    ).toThrow('RNC');
    expect(() =>
      exigirContratoDirectaCompleto({ ...datos, fechaFirma: '2026-11-12' }, notificacion, []),
    ).toThrow('no puede ser anterior a la notificación (16/11/2026)');
    expect(() => exigirContratoDirectaCompleto(datos, notificacion, [])).not.toThrow();
    // MAN-37: suscripción hasta el límite de firma; consulta SNC entre notificación y firma.
    const limite = fechaDirecta('2026-11-26');
    expect(() =>
      exigirContratoDirectaCompleto(
        { ...datos, fechaFirma: '2026-11-27' },
        notificacion,
        [],
        limite,
      ),
    ).toThrow('posterior al límite de firma (26/11/2026)');
    expect(() =>
      exigirContratoDirectaCompleto(
        { ...datos, fechaFirma: '2026-11-26' },
        notificacion,
        [],
        limite,
      ),
    ).not.toThrow();
    expect(() =>
      exigirContratoDirectaCompleto(
        { ...datos, fechaConsultaRnc: '2026-11-15' },
        notificacion,
        [],
        limite,
      ),
    ).toThrow('entre la notificación de la adjudicación y la suscripción');
    expect(() =>
      exigirContratoDirectaCompleto(
        { ...datos, fechaConsultaRnc: '2026-11-21' },
        notificacion,
        [],
        limite,
      ),
    ).toThrow('entre la notificación');
    expect(fechaDirecta('2026-02-30')).toBeNull();
  });

  it('la readjudicación requiere su propio acuse y fecha efectiva', () => {
    const documentos = [
      { tipo: 'notificacion', evaluacionId: 'A', acuseId: 'acuse-a', fechaEfectiva: '2026-11-16' },
    ];
    expect(notificacionEfectivaDirecta(documentos, 'A', [])).toEqual(notificacion);
    expect(
      notificacionEfectivaDirecta(documentos, 'A', [
        {
          subsiguienteEvaluacionId: 'A',
          acuseSubsiguienteDirectaId: null,
          fechaEfectivaSubsiguienteDirecta: fechaDirecta('2026-11-19'),
        },
      ]),
    ).toBeNull();
    expect(
      notificacionEfectivaDirecta(documentos, 'A', [
        {
          subsiguienteEvaluacionId: 'A',
          acuseSubsiguienteDirectaId: 'acuse-re',
          fechaEfectivaSubsiguienteDirecta: fechaDirecta('2026-11-19'),
        },
      ]),
    ).toEqual(fechaDirecta('2026-11-19'));
  });

  it('solo admite una reserva que pueda asumir todos los lotes afectados', () => {
    const dictamenes = {
      A: { adjudicado: true, reservas: ['B', 'C'] },
      B: { adjudicado: true, reservas: ['C', 'D'] },
    };
    const ciclos = [
      { infractorEvaluacionId: 'A', decision: 'SUBSIGUIENTE', subsiguienteEvaluacionId: 'B' },
    ];
    expect(reservasDirectaParcial(dictamenes, 'B', ciclos)).toEqual(new Set(['C']));
  });

  it('corta la adjudicación total después de la tercera opción', () => {
    const service = new FormalizacionFase4Service({} as never, {} as never);
    const oferentes = [
      ['A', 'Primera Opción', 'DECAIDO'],
      ['B', 'Segunda Opción', 'DECAIDO'],
      ['C', 'Tercera Opción', 'EN_DECAIMIENTO'],
      ['D', 'Cuarta Opción', 'RESERVA'],
    ].map(([evaluacionId, posicionPrelacion, estatus]) => ({
      evaluacionId,
      posicionPrelacion,
      estatus,
    })) as OferenteFase4[];
    expect(service.candidatos(oferentes, 'TOTAL', 'C', { reservas: new Set() })).toEqual([]);
  });

  it('resuelve alias y genera un Word con el correlativo y todas las píldoras llenas', () => {
    const clauses = [
      {
        titulo: 'Ejecución',
        cuerpoHtml:
          '<p><span class="contract-pill" data-token-id="evento_inicio_plazo_cd">[EVENTO]</span></p>',
      },
    ];
    const base = { monto_garantia_fiel_cumplimiento_numeros_au_au: '100,00' };
    const tokens = tokensContratoDirecta(base, datos);
    expect(tokens.monto_fiel_cumplimiento_numeros_cd).toBe('100,00');
    expect(variablesContratoDirecta(clauses, tokens)).toEqual(['evento_inicio_plazo_cd']);
    const completos = tokensContratoDirecta(base, {
      ...datos,
      variables: {
        evento_inicio_plazo_cd: 'Desde la firma',
      },
    });
    expect(variablesContratoDirecta(clauses, completos)).toEqual([]);
    const documento = crearContratoDirectaDocx(
      contextoDirecta(),
      completos,
      [...clauses, { titulo: '', cuerpoHtml: '<p></p>' }],
      condicionesDe(null),
    );
    const xml = new PizZip(documento).file('word/document.xml')?.asText();
    const plano = xml?.replace(/<[^>]+>/g, '');
    expect(plano).toContain('CLÁUSULA PRIMERA: EJECUCIÓN');
    expect(plano).not.toContain('CLÁUSULA SEGUNDA');
    expect(xml).toContain('CONT-CD-01');
    expect(xml).toContain('Desde la firma');
    expect(xml).toContain('Registro 33 &amp; 34');
    expect(xml).not.toContain('[EVENTO]');
  });

  it('la cláusula de ejecución cita el número del contrato y la cédula lleva miles', () => {
    const { CLAUSULAS_GENERICAS_SEED } = jest.requireActual<{
      CLAUSULAS_GENERICAS_SEED: Array<{ titulo: string; cuerpo: string }>;
    }>('../../prisma/data/clausulas-genericas.data');
    const ejecucion = CLAUSULAS_GENERICAS_SEED.find((c) => c.titulo === 'EJECUCIÓN DEL CONTRATO')!;
    const tokens: Record<string, string | null> = {
      ...tokensContratoDirecta({}, datos),
      nomenclatura_proceso_au_au: 'CD-2026-001',
    };
    expect(tokens.cedula_rep_legal_adjudicado_cd).toBe('V-1.234.567');
    const documento = crearContratoDirectaDocx(
      contextoDirecta(),
      tokens,
      [{ titulo: ejecucion.titulo, cuerpoHtml: `<p>${ejecucion.cuerpo}</p>` }],
      condicionesDe(null),
    );
    const plano = new PizZip(documento)
      .file('word/document.xml')
      ?.asText()
      .replace(/<[^>]+>/g, '');
    expect(plano).toContain('referencia inequívoca a este Contrato N° CONT-CD-01');
    expect(plano).not.toContain('este Contrato N° CD-2026-001');
  });

  it('en adjudicación parcial el contrato detalla renglones, partidas, plazo y monto (N4)', () => {
    const ctx = contextoDirecta();
    ctx.caracterAdjudicacion = 'PARCIAL';
    ctx.fase3.dictamenes = {
      ev1: { adjudicado: true, itemIds: ['item-2'], partidas: ['4.04.01'] },
    };
    const tokens = {
      ...tokensContratoDirecta({}, datos),
      plazo_ejecucion_dias_au_au: '20',
      tipo_plazo_cd: 'continuos',
      monto_contrato_numeros_au_au: '1.500,00',
    };
    const plano = (evaluacionId?: string) =>
      new PizZip(crearContratoDirectaDocx(ctx, tokens, [], condicionesDe(null), evaluacionId))
        .file('word/document.xml')
        ?.asText()
        .replace(/<\/w:p>/g, '\n')
        .replace(/<[^>]+>/g, '');
    const t = plano('ev1')!;
    expect(t).toContain('ADJUDICACIÓN PARCIAL y comprende únicamente los renglones N° 2');
    expect(t).toContain('partida(s) N° 4.04.01, por un monto de Bs. 1.500,00 (Con IVA)');
    expect(t).toContain('plazo de ejecución de 20 días continuos');
    expect(t).toMatch(/- Renglón N° 2: .+\. Cantidad: .+\. Partida: .+\./);
    expect(t).not.toMatch(/\{[#/^]?\w+\}/);
    ctx.caracterAdjudicacion = 'TOTAL';
    expect(plano('ev1')).not.toContain('ADJUDICACIÓN PARCIAL');
  });

  it('la cláusula de plazo lleva el tipo de días del plazo adjudicado', () => {
    const { CLAUSULAS_GENERICAS_SEED } = jest.requireActual<{
      CLAUSULAS_GENERICAS_SEED: Array<{ titulo: string; cuerpo: string }>;
    }>('../../prisma/data/clausulas-genericas.data');
    const plazo = CLAUSULAS_GENERICAS_SEED.find((c) => c.cuerpo.includes('(hábiles/continuos)'))!;
    const documento = crearContratoDirectaDocx(
      contextoDirecta(),
      {
        ...tokensContratoDirecta({}, datos),
        plazo_ejecucion_dias_au_au: '15',
        tipo_plazo_cd: 'hábiles',
        // El front guarda el evento con sufijo _cd; la cláusula genérica lo marca _au_au (N7).
        evento_inicio_plazo_cd: 'la suscripción del Acta de Inicio correspondiente',
      },
      [{ titulo: plazo.titulo, cuerpoHtml: `<p>${plazo.cuerpo}</p>` }],
      condicionesDe(null),
    );
    const plano = new PizZip(documento)
      .file('word/document.xml')
      ?.asText()
      .replace(/<[^>]+>/g, '');
    expect(plano).toContain('un plazo de: 15 días hábiles.');
    expect(plano).toContain('a partir de la suscripción del Acta de Inicio correspondiente');
    expect(plano).not.toMatch(/hábiles\/continuos|\[EVENTO/);
  });
});

describe('Contratación Directa — causal del decaimiento', () => {
  it('imprime el texto del documento y no el valor interno', () => {
    expect(textoCausalDecaimiento('RNC NO HABILITADO')).toContain(
      'Registro Nacional de Contratistas (RNC) para el momento de la firma',
    );
    expect(textoCausalDecaimiento('INFORMACIÓN FALSA')).toBe(
      textoCausalDecaimiento('RNC NO HABILITADO'),
    );
    expect(textoCausalDecaimiento('RECHAZO EXPRESO')).toMatch(/^la manifestación expresa/);
    expect(textoCausalDecaimiento(null)).toBeNull();
  });
});

describe('Variables del contrato de CD con sufijo _cd o _au_au', () => {
  it('el evento guardado como _cd satisface la píldora _au_au de la cláusula (N7)', () => {
    const clausula = {
      titulo: 'PLAZO',
      cuerpoHtml:
        '<p>Desde <span class="contract-pill" data-token-id="evento_inicio_plazo_au_au">[EVENTO INICIO PLAZO]</span></p>',
    };
    expect(variablesContratoDirecta([clausula], {})).toContain('evento_inicio_plazo_au_au');
    expect(
      variablesContratoDirecta([clausula], { evento_inicio_plazo_cd: 'la firma del contrato' }),
    ).not.toContain('evento_inicio_plazo_au_au');
  });
});
