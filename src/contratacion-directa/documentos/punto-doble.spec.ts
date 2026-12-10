import PizZip from 'pizzip';
import { renderizarPlantillaDirecta } from './plantilla-directa';
import * as f1 from './fase1-documentos.mapper';
import * as f2 from './fase2-documentos.mapper';
import * as f3 from './fase3-documentos.mapper';
import type { TipoDocumentoFase3Directa } from '../fase3.dto';
import { contextoFase1 } from './fase1-documentos.fixture';
import { contextoDirecta } from './fases-documentos.fixture';

/** Nombres y valores de lista: el usuario no los cierra con punto. */
const NO_LIBRES = new Set([
  'nombre',
  'moneda',
  'descripcionObjeto',
  'razonSocial',
  'responsable',
  'cargo',
]);

/** Termina en punto cada texto libre (con espacios, sin HTML ni fechas). */
function conPunto<T>(valor: T): T {
  if (typeof valor === 'string')
    return (
      /\s/.test(valor) && valor.length > 8 && !/[.:;]$/.test(valor) && !valor.startsWith('<')
        ? `${valor}.`
        : valor
    ) as T;
  if (Array.isArray(valor)) return valor.map(conPunto) as T;
  if (valor && typeof valor === 'object' && !(valor instanceof Date))
    return Object.fromEntries(
      Object.entries(valor).map(([k, v]) => [k, NO_LIBRES.has(k) ? v : conPunto(v)]),
    ) as T;
  return valor;
}

function lineas(plantilla: string, datos: Record<string, unknown>) {
  const xml = new PizZip(renderizarPlantillaDirecta(plantilla, datos))
    .file('word/document.xml')!
    .asText();
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((p) =>
    (p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join(''),
  );
}

const c1 = conPunto(contextoFase1('obras'));
const cd = conPunto(contextoDirecta('obras'));
cd.fase3.dictamenes = conPunto({
  '10000000-0000-4000-8000-000000000001': {
    adjudicado: true,
    itemIds: ['item-1'],
    partidas: ['4.04.01'],
    montoBs: 3300,
    plazoDias: 30,
    plazoTipo: 'HABILES',
    manoObraBs: 1000,
    cumplimientoTecnico: 'Cumple las fichas técnicas',
    capacidadOperativa: 'Taller propio y 4 técnicos',
    validacionGarantia: 'Vigente por 90 días',
  },
});
const docs = conPunto([
  {
    tipo: 'informe',
    numero: 'INF-3',
    fecha: '2026-11-25',
    datos: {
      analisisPrecios: 'La oferta es la más económica',
      justificacionEmergencia: 'Solo lo indispensable de la sala',
      motivoDesiertoParcial: 'ninguna oferta incluyó reactivos',
    },
  },
  { tipo: 'remision', numero: 'MEM-3', fecha: '2026-11-26' },
  { tipo: 'opinion', numero: 'OP-3', fecha: '2026-11-27', sentido: 'FAVORABLE' },
  {
    tipo: 'resolucion',
    numero: 'RES-3',
    fecha: '2026-11-28',
    datos: { motivacion: 'Prima la economía del gasto' },
  },
  {
    tipo: 'notificacion',
    numero: 'NOT-3',
    fecha: '2026-11-29',
    evaluacionId: '10000000-0000-4000-8000-000000000001',
  },
]) as f3.DocumentoFase3Doc[];
const desierto = (causal: number) =>
  conPunto({
    causal,
    justificacion: 'Ninguno presentó oferta dentro del lapso establecido',
    informe: { numero: 'I-1', fecha: '2026-11-12' },
    resolucion: { numero: 'R-1', fecha: '2026-11-13' },
    notificacion: causal === 1 ? null : { numero: 'N-1', fecha: '2026-11-14' },
  }) as never;

const casos: [string, Record<string, unknown>][] = [
  ['cd-actividades-previas.docx', f1.datosActividadesPrevias(c1)],
  ['cd-punto-cuenta.docx', f1.datosPuntoCuenta(c1)],
  ['cd-remision-comision.docx', f1.datosRemisionComision(c1)],
  ['cd-opinion-comision.docx', f1.datosOpinionComision(c1)],
  ['cd-condiciones.docx', f1.datosCondiciones(c1)],
  ['cd-acta-inicio.docx', f1.datosActaInicio(c1)],
  ['cd-invitacion.docx', f1.datosInvitacion(c1, c1.invitados[0] as never)],
  ['cd-f2-informe-desierto.docx', f2.datosInformeDesierto(cd, desierto(1))],
  ['cd-f2-resolucion-desierto.docx', f2.datosResolucionDesierto(cd, desierto(2))],
  ...(Object.keys(f3.PLANTILLAS_FASE3_DIRECTA) as TipoDocumentoFase3Directa[]).map(
    (tipo) =>
      [
        f3.PLANTILLAS_FASE3_DIRECTA[tipo],
        f3.datosDocumentoFase3(cd, tipo, docs, '10000000-0000-4000-8000-000000000001'),
      ] as [string, Record<string, unknown>],
  ),
];
/** MAN-33: un texto libre que ya termina en punto no deja «..» en ningún documento de CD. */
describe('Puntuación de los textos libres en los documentos de CD', () => {
  it('ninguna plantilla repite el punto final', () => {
    const dobles = casos.flatMap(([plantilla, datos]) =>
      lineas(plantilla, datos)
        .filter((l) => /(?<!\.)\.\.(?!\.)|\.\s+\./.test(l))
        .map((l) => `${plantilla}: ${l}`),
    );
    expect(dobles).toEqual([]);
  });
});
