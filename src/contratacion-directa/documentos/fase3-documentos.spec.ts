import PizZip from 'pizzip';
import type { DictamenDirectaDto, TipoDocumentoFase3Directa } from '../fase3.dto';
import type { ContextoDirecta } from './contexto-directa';
import {
  datosDocumentoFase3,
  PLANTILLAS_FASE3_DIRECTA,
  type DocumentoFase3Doc,
} from './fase3-documentos.mapper';
import { contextoDirecta } from './fases-documentos.fixture';
import { renderizarPlantillaDirecta, SIN_DATO } from './plantilla-directa';

const ev = (n: number) => `10000000-0000-4000-8000-00000000000${n}`;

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

const ganador = (datos: Partial<DictamenDirectaDto> = {}): DictamenDirectaDto => ({
  adjudicado: true,
  itemIds: ['item-1', 'item-2', 'item-3'],
  partidas: ['4.04.01', '4.02.06'],
  montoBs: 3300,
  plazoDias: 30,
  plazoTipo: 'HABILES',
  manoObraBs: 1000,
  cumplimientoTecnico: 'Cumple las fichas técnicas',
  capacidadOperativa: 'Taller propio y 4 técnicos',
  validacionGarantia: 'Vigente por 90 días',
  ...datos,
});

const documentos: DocumentoFase3Doc[] = [
  {
    tipo: 'informe',
    numero: 'INF-3',
    fecha: '2026-11-25',
    datos: {
      numero: 'INF-3',
      fecha: '2026-11-25',
      analisisPrecios: 'La oferta es la más económica.',
      justificacionEmergencia: 'Solo se adquieren los equipos de la sala de urgencias.',
      motivoDesiertoParcial: 'ninguna oferta incluyó reactivos certificados.',
    },
  },
  { tipo: 'remision', numero: 'MEM-3', fecha: '2026-11-26' },
  { tipo: 'opinion', numero: 'OP-3', fecha: '2026-11-27', sentido: 'FAVORABLE' },
  {
    tipo: 'resolucion',
    numero: 'RES-3',
    fecha: '2026-11-28',
    datos: { numero: 'RES-3', fecha: '2026-11-28', motivacion: 'Prima la economía.' },
  },
  { tipo: 'notificacion', numero: 'NOT-3', fecha: '2026-11-29', evaluacionId: ev(1) },
];

function generar(ctx: ContextoDirecta, tipo: TipoDocumentoFase3Directa, docs = documentos) {
  return texto(PLANTILLAS_FASE3_DIRECTA[tipo], datosDocumentoFase3(ctx, tipo, docs, ev(1)));
}

/** Ningún dato faltante exacto (las líneas de firma también son de guiones bajos). */
const sinFaltantes = (t: string) => expect(t).not.toMatch(new RegExp(`(?<!_)${SIN_DATO}(?!_)`));
const limpio = (t: string) => {
  expect(t).not.toMatch(/\{[#/^]?[\w.]+\}|\[object Object\]|undefined|V-\s*V-/);
};

function total() {
  const ctx = contextoDirecta('obras');
  ctx.fase3.dictamenes = { [ev(1)]: ganador() };
  return ctx;
}

function parcial() {
  const ctx = contextoDirecta('obras');
  ctx.caracterAdjudicacion = 'PARCIAL';
  ctx.fase3.dictamenes = {
    [ev(1)]: ganador({
      itemIds: ['item-1'],
      partidas: ['4.04.01'],
      montoBs: 2000,
      reservas: [ev(2), ev(3)],
    }),
    [ev(2)]: ganador({ itemIds: ['item-2'], partidas: ['4.04.01'], montoBs: 500, manoObraBs: 100 }),
    [ev(3)]: { adjudicado: false, causaNoAdjudicacion: 'Precio fuera de mercado' },
  };
  return ctx;
}

describe('Documentos de la Fase 3 de Contratación Directa', () => {
  it('todas las plantillas quedan llenas en adjudicación total y parcial', () => {
    for (const ctx of [total(), parcial()]) {
      for (const tipo of Object.keys(PLANTILLAS_FASE3_DIRECTA) as TipoDocumentoFase3Directa[]) {
        const t = generar(ctx, tipo);
        limpio(t);
        if (tipo !== 'remision') expect(t.length).toBeGreaterThan(500);
      }
    }
  });

  it('el informe en total recomienda a la primera opción con su prelación', () => {
    const t = generar(total(), 'informe');
    expect(t).toContain('PARA: María Gómez (Alcaldesa)');
    expect(t).toContain('Opinión Técnica Favorable según Acta N° OP-3');
    expect(t).toContain('pluralidad de oferentes');
    expect(t).not.toContain('un (1) solo proveedor');
    expect(t).toContain('ADJUDICACIÓN TOTAL');
    expect(t).not.toContain('ADJUDICACIÓN PARCIAL');
    expect(t).toContain('Monto Total Adjudicado (Con IVA): Bs. 3.300,00');
    expect(t).toContain('Lapso de Ejecución/Entrega: 30 días hábiles');
    expect(t).toContain('Segunda Opción: Proveedor 2 C.A.');
    expect(t).toContain('Tercera Opción: Proveedor 3 C.A.');
    expect(t).toContain('Estatus RNC: Inscrito y Habilitado');
    expect(t).toContain('Tasa BCV: 36,5000');
    expect(t).toContain('Comparativa frente al Presupuesto Base: Su oferta resulta ÓPTIMO');
    // Fiel cumplimiento del 20 % sobre 3.300 y laboral del 5 % sobre 1.000.
    expect(t).toContain('equivalente a SEISCIENTOS SESENTA Bolívares (Bs. 660,00)');
    expect(t).toContain('equivalente a CINCUENTA Bolívares (Bs. 50,00)');
    expect(t).toContain('(Proveedor 1 C.A. - RIF: J-00000001-0; Proveedor 2 C.A.');
    expect(t).not.toMatch(/RIF: J-00000003-0; \)/);
    sinFaltantes(t);
  });

  it('el informe 3.1 solo verifica a los calificados: la descalificada queda en la sección III', () => {
    const ctx = total();
    ctx.participantes[2] = {
      ...ctx.participantes[2],
      resultado: 'DESCALIFICADO',
      evaluacion: { LEGAL: { resultado: 'NO_CUMPLE', rnc: 'HABILITADO' } },
    };
    ctx.fase3.dictamenes = {
      [ev(1)]: ganador({
        cumplimientoTecnico: 'Cumple las fichas.',
        capacidadOperativa: 'Taller.',
      }),
    };
    const t = generar(ctx, 'informe');
    const [, iii, resto] = t.split(/^(?:III|IV)\. .*$/m);
    expect(iii).toContain('Razón Social: Proveedor 3 C.A.');
    expect(resto.split(/^VI\. /m)[0]).not.toContain('Proveedor 3 C.A.');
    expect(t).toContain(
      '(Proveedor 1 C.A. - RIF: J-00000001-0; Proveedor 2 C.A. - RIF: J-00000002-0)',
    );
    expect(t).toContain('Cumplimiento de Especificaciones y TDR: Cumple las fichas.');
    expect(t).toContain('Capacidad Operativa y Metodología Verificada: Taller.');
    expect(t).not.toContain('..');
    expect(t.match(/^V\. /gm)).toHaveLength(1);
    expect(t).not.toContain('aceptó formalmente');
    sinFaltantes(t);
  });

  it('la resolución concuerda en número y solo afirma la disponibilidad certificada (OBS-58)', () => {
    const uno = total();
    uno.participantes = [uno.participantes[0]];
    let r = generar(uno, 'resolucion');
    expect(r).toContain('idoneidad técnica y legal de la propuesta evaluada.');
    expect(r).toContain('Estructura de Costos de la oferta,');
    expect(r).toContain('INSTAR al adjudicatario a consignar');
    expect(r).toContain('El adjudicatario deberá dar fiel cumplimiento');
    expect(r).toContain('disponibilidad presupuestaria según Certificación N° CDP-045-2026');
    expect(r).not.toMatch(/\(s\)|\/los|o las propuestas/);

    const p = parcial();
    r = generar(p, 'resolucion');
    expect(r).toContain('de las propuestas evaluadas.');
    expect(r).toContain('INSTAR a los adjudicatarios a consignar');

    delete p.modulos['actividades-previas']!.datos.certificacionPresupuestaria;
    r = generar(p, 'resolucion');
    expect(r).not.toContain('disponibilidad');

    const i = generar(total(), 'informe');
    expect(i).toContain('DE: Dirección de Compras de');
    expect(i).not.toContain('UNIDAD CONTRATANTE');
  });

  it('el informe deja la opinión en trámite si aún no se emitió', () => {
    const t = generar(total(), 'informe', [documentos[0]]);
    expect(t).toContain(`Opinión Técnica según Acta N° EN TRÁMITE DE EMISIÓN PREVIA`);
  });

  it('con un solo oferente usa el bloque del oferente único', () => {
    const ctx = total();
    ctx.participantes = [ctx.participantes[0]];
    const t = generar(ctx, 'informe');
    expect(t).toContain('un (1) solo proveedor invitado');
    expect(t).toContain('1. Razón Social: Proveedor 1 C.A.');
    expect(t).toContain(
      'certificando que satisface el 100% de las especificaciones y TDR exigidos: Cumple las fichas técnicas',
    );
    expect(t).not.toContain('pluralidad de oferentes');
    expect(t).not.toContain('Segunda Opción');
    const r = generar(ctx, 'resolucion');
    expect(r).not.toContain('ORDEN DE PRELACIÓN');
    expect(r).toContain('SEGUNDO: EXIGIR EL COMPROMISO');
    expect(r).toContain('TERCERO: INSTAR');
    expect(r).toContain('CUARTO: SE ORDENA');
  });

  it('la forma y la modalidad del CRS no duplican el punto final', () => {
    const ctx = total();
    ctx.modulos['aspectos-generales']!.datos = {
      ...(ctx.modulos['aspectos-generales']?.datos ?? {}),
      modalidadCrs: 'Aporte social.',
      formaCrs: 'Dotación de equipos médicos. ',
    };
    const r = generar(ctx, 'resolucion');
    expect(r).toContain('términos: Dotación de equipos médicos.');
    expect(r).not.toContain('..');
    const i = generar(ctx, 'informe');
    expect(i).toContain('bajo la modalidad de Aporte social, sometiéndose');
    expect(i).not.toContain('..');
  });

  it('la resolución numera el RESUELVE según las reservas y el desierto parcial', () => {
    const r = generar(total(), 'resolucion');
    expect(r).toContain('a los 28 días del mes de noviembre del año 2026');
    expect(r).toContain('Pedro Díaz');
    expect(r).toContain('SEGUNDO: ESTABLECER EL ORDEN DE PRELACIÓN');
    expect(r).toContain('TERCERO: EXIGIR EL COMPROMISO');
    expect(r).toContain('QUINTO: SE ORDENA');
    expect(r).toContain('toda vez que: Prima la economía.');
    sinFaltantes(r);

    const p = generar(parcial(), 'resolucion');
    expect(p).toContain('ADJUDICACIÓN PARCIAL');
    expect(p).toContain('Renglones / Ítems Asignados N° 1 que se desglosan: Microscopio');
    expect(p).toContain('Para el lote correspondiente a los ítems N° 1:');
    expect(p).toContain('Segunda Opción de Lote: Proveedor 2 C.A.');
    expect(p).toContain('TERCERO: DECLARAR DESIERTOS PARCIALMENTE los renglones o ítems N° 3');
    expect(p).toContain('en virtud de que ninguna oferta incluyó reactivos certificados, quedando');
    expect(p).toContain('CUARTO: EXIGIR EL COMPROMISO');
    expect(p).toContain('SEXTO: SE ORDENA');
  });

  it('en parcial cada lote muestra sus reservas solo si existen', () => {
    const t = generar(parcial(), 'informe');
    expect(t).toContain('Adjudicatario: Proveedor 1 C.A.');
    expect(t).toContain('Adjudicatario: Proveedor 2 C.A.');
    expect(t.match(/Segunda Opción de Lote/g)).toHaveLength(1);
    expect(t).toContain('ítems N° 3 no recibieron ofertas válidas');
    expect(t).toContain(
      'Cumplimiento de Especificaciones y TDR: No adjudicado: Precio fuera de mercado',
    );
  });

  it('la opinión de la comisión imprime números de renglón y el RNC del dictamen', () => {
    const ctx = parcial();
    (ctx.fase3.dictamenes[ev(2)] as DictamenDirectaDto).rnc = 'EN_TRAMITE';
    const t = generar(ctx, 'opinion');
    expect(t).toContain('correspondiente a los ítems N° 1, afectando las partidas N° 4.04.01.');
    expect(t).toContain('Verificada en fecha 15/11/2026 como HABILITADO.');
    expect(t).toContain('como EN TRÁMITE (declaración jurada, Art. 48 LCP).');
    expect(t).toContain('designada mediante Resolución 45');
    expect(t).toContain('emite OPINIÓN FAVORABLE');
    expect(t).not.toContain('{#partidas_cd}');
  });

  it('la notificación va dirigida al adjudicatario con sus garantías', () => {
    const t = generar(total(), 'notificacion');
    expect(t).toContain('Representante 1');
    expect(t).toContain('Barquisimeto, 29/11/2026');
    expect(t).toContain('E-mail: p1@correo.test');
    expect(t).toContain('Resolución de Adjudicación N° RES-3');
    expect(t).toContain('por un monto total de: Bs. 3.300,00');
    expect(t).toContain('Por el 20%, equivalente a SEISCIENTOS SESENTA Bolívares (Bs. 660,00)');
    sinFaltantes(t);
  });
  it('la opinión cierra el paréntesis y lleva número y fecha en el encabezado (N1, N2)', () => {
    const t = generar(total(), 'opinion');
    expect(t).toContain('(UCAU), esta Comisión');
    expect(t).toContain('ACTA N°: OP-3');
    expect(t).toMatch(/FECHA: \S/);
    const informe = generar(total(), 'informe');
    expect(informe).toContain('INFORME N°: INF-3');
    expect(informe).toMatch(/FECHA: \S/);
  });

  it('con opinión NO FAVORABLE la Comisión no pide adjudicar y la resolución se aparta (N1, N3)', () => {
    const docs = documentos.map((d) =>
      d.tipo === 'opinion'
        ? {
            ...d,
            sentido: 'NO_FAVORABLE' as const,
            datos: { motivacion: 'El precio supera el mercado.' },
          }
        : d.tipo === 'resolucion'
          ? { ...d, datos: { ...d.datos, justificacionApartamiento: 'La urgencia lo exige.' } }
          : d,
    ) as DocumentoFase3Doc[];
    const ctx = total();
    const opinion = generar(ctx, 'opinion', docs);
    expect(opinion).toContain('emite OPINIÓN NO FAVORABLE');
    expect(opinion).toContain('por las siguientes razones: El precio supera el mercado.');
    expect(opinion).not.toContain('proceda con la formalización');
    limpio(opinion);
    const resolucion = generar(ctx, 'resolucion', docs);
    expect(resolucion).not.toContain('y amparado bajo el Informe de Opinión Técnica');
    expect(resolucion).toContain('Opinión Técnica No Favorable N° OP-3');
    expect(resolucion).toContain('se aparta motivadamente de dicha opinión');
    expect(resolucion).toContain('las siguientes razones: La urgencia lo exige.');
    limpio(resolucion);
    expect(generar(total(), 'resolucion')).not.toContain('se aparta motivadamente');
  });

  it('el informe 3.1 une el análisis de costos en un párrafo y concuerda en número (N6)', () => {
    const t = generar(total(), 'informe');
    expect(t).toMatch(
      /Gastos Administrativos \(Ofertó: [^)]*% – Dictamen: [^)]*\) y Margen de Utilidad \(Ofertó: [^)]*% – Dictamen: [^)]*\)\./,
    );
    expect(t).not.toMatch(/^- Dictamen:/m);
    expect(t).not.toContain('la(s) Estructura(s)');
    expect(t).toContain('análisis exhaustivo de las Estructuras de Costos');
  });

  it('en parcial la notificación detalla renglones, partida, cantidad, plazo y monto (N4)', () => {
    const t = generar(parcial(), 'notificacion');
    expect(t).toContain('La presente adjudicación es PARCIAL y comprende los renglones N° 1');
    expect(t).toContain(
      'por un monto de Bs. 2.000,00 (Con IVA) y un plazo de ejecución de 30 días hábiles',
    );
    expect(t).toMatch(/- Renglón N° 1: .+\. Cantidad: .+\. Partida: .+\./);
    limpio(t);
    expect(generar(total(), 'notificacion')).not.toContain('adjudicación es PARCIAL');
  });
});
