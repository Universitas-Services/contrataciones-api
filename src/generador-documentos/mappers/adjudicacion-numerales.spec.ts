import * as fs from 'fs';
import * as path from 'path';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import {
  calcularNumerales,
  mapInformeAdjudicacion,
  type DictamenInforme,
  type EvaluacionInforme,
} from './informe-adjudicacion.mapper';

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
const RE_NUMERAL = new RegExp(`^(${ORDINALES.join('|')}):`);

const evaluacion = (
  id: string,
  nombre: string,
  posicion: string,
  total: number,
): EvaluacionInforme => ({
  id,
  nombreProveedorEvaluado: nombre,
  rifProveedorEvaluado: `J-${id}`,
  oferenteCalificado: true,
  posicionPrelacion: posicion,
  totalEvaluacion: total,
  hubPromocion: null,
});

const dictamen = (
  evaluacionId: string,
  tipoDictamen: 'TOTAL' | 'PARCIAL',
  adjudicado: boolean,
  orden = 0,
): DictamenInforme => ({
  evaluacionId,
  tipoDictamen,
  partidasAdjudicadasTotal: '4.02.01',
  montoAdjudicadoTotal: 1000,
  plazoEjecucionOfertaGanadora: 30,
  oferenteAdjudicadoProcedimiento: adjudicado,
  cantidadRenglones: 2,
  alcanceAdjudicacionParcial: 'Renglones 1 y 2',
  partidasAdjudicadasParcial: '4.02.01',
  montoAdjudicadoParcial: 500,
  plazoEjecucionOfertaParcial: 30,
  montoManoObraOfertado: 100,
  createdAt: new Date(2026, 10, 1 + orden),
});

function mapear(opciones: {
  caracter: 'TOTAL' | 'PARCIAL';
  evaluaciones: EvaluacionInforme[];
  dictamenes: DictamenInforme[];
  desierto?: boolean;
  laboral?: boolean;
}) {
  return mapInformeAdjudicacion({
    caracter: opciones.caracter,
    fase: {
      porcentajeFielCumplimiento: 10,
      retencionFielCumplimiento: false,
      requiereGarantiaLaboral: opciones.laboral ?? false,
      porcentajeGarantiaLaboral: 5,
      retencionFianzaLaboral: false,
      calificacionLegalData: {},
    },
    informe: {
      existeItemsSinOfertas: opciones.desierto ?? false,
      itemsSinOfertas: '3',
      motivoItemsSinOfertas: 'falta de ofertas',
      actualizacionPresupuesto: false,
      montoNuevoPresupuesto: null,
      justificacionActualizacionPresup: null,
      observacionFormalidades: false,
      omisionFormalidades: null,
      subsanacionActo: null,
      datosActoSubsanacion: null,
    },
    evaluaciones: opciones.evaluaciones,
    dictamenes: opciones.dictamenes,
  });
}

/** Renderiza una plantilla real y devuelve sus párrafos en texto. */
function render(plantilla: string, datos: Record<string, unknown>): string[] {
  const ruta = path.join(__dirname, `../templates/${plantilla}-template.docx`);
  const doc = new Docxtemplater(new PizZip(fs.readFileSync(ruta, 'binary')), {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: '{', end: '}' },
    nullGetter: () => '',
  });
  doc.render(datos);
  const xml = doc.getZip().file('word/document.xml')!.asText();
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((p) =>
    (p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) ?? [])
      .map((t) => t.replace(/<[^>]+>/g, ''))
      .join('')
      .trim(),
  );
}

/** Los numerales con que abren las secciones de la recomendación, en orden. */
const numerales = (lineas: string[]) =>
  lineas.map((l) => RE_NUMERAL.exec(l)?.[1]).filter((n): n is string => !!n);

const ALFA = evaluacion('1', 'Droguería Alfa', 'Primera Opción', 90);
const BETA = evaluacion('2', 'Droguería Beta', 'Segunda Opción', 80);
const GAMMA = evaluacion('3', 'Droguería Gamma', 'Tercera Opción', 70);

describe('calcularNumerales', () => {
  it('no reserva número para las secciones que no salen', () => {
    expect(
      calcularNumerales({
        caracter: 'PARCIAL',
        hayReserva: true,
        adjudicados: 2,
        hayDesierto: false,
        hayGarantiaLaboral: false,
      }),
    ).toEqual({
      advertencia: 3,
      prelacion: 4,
      potestad: 5,
      desierto: 0,
      crs: 6,
      cumplimiento: 7,
      laboral: 0,
      notificar: 8,
      consultoria: 9,
    });

    expect(
      calcularNumerales({
        caracter: 'TOTAL',
        hayReserva: false,
        adjudicados: 0,
        hayDesierto: false,
        hayGarantiaLaboral: true,
      }),
    ).toEqual({ desierto: 0, crs: 3, cumplimiento: 4, laboral: 5, notificar: 6, consultoria: 7 });
  });
});

describe.each(['acta-adjudicacion', 'informe-recomendacion'])(
  '%s — numeración y prelación',
  (plantilla) => {
    it('PARCIAL con todos adjudicados: sin reserva y numeración seguida', () => {
      const lineas = render(
        plantilla,
        mapear({
          caracter: 'PARCIAL',
          evaluaciones: [ALFA, BETA],
          dictamenes: [dictamen('1', 'PARCIAL', true, 0), dictamen('2', 'PARCIAL', true, 1)],
        }),
      );
      const texto = lineas.join('\n');
      expect(texto).not.toMatch(/Segunda Opción: /);
      expect(texto).not.toMatch(/ORDEN DE PRELACIÓN/);
      expect(numerales(lineas)).toEqual(ORDINALES.slice(0, 7));
    });

    it('PARCIAL con reserva: la segunda opción es el que no se adjudicó', () => {
      const lineas = render(
        plantilla,
        mapear({
          caracter: 'PARCIAL',
          evaluaciones: [ALFA, BETA, GAMMA],
          dictamenes: [
            dictamen('1', 'PARCIAL', true, 0),
            dictamen('2', 'PARCIAL', true, 1),
            dictamen('3', 'PARCIAL', false, 2),
          ],
          desierto: true,
          laboral: true,
        }),
      );
      const texto = lineas.join('\n');
      expect(texto).toMatch(/Segunda Opción: Droguería Gamma/);
      expect(texto).not.toMatch(/Segunda Opción: Droguería Beta/);
      expect(numerales(lineas)).toEqual(ORDINALES.slice(0, 10));
    });

    it('TOTAL con segunda opción y sin desierto: no salta del CUARTO al SEXTO', () => {
      const lineas = render(
        plantilla,
        mapear({
          caracter: 'TOTAL',
          evaluaciones: [ALFA, BETA],
          dictamenes: [dictamen('1', 'TOTAL', true), dictamen('2', 'TOTAL', false)],
          laboral: true,
        }),
      );
      expect(lineas.join('\n')).toMatch(/Segunda Opción: Droguería Beta/);
      expect(numerales(lineas)).toEqual(ORDINALES.slice(0, 9));
    });

    it('TOTAL sin reserva ni fianza laboral', () => {
      const lineas = render(
        plantilla,
        mapear({
          caracter: 'TOTAL',
          evaluaciones: [ALFA],
          dictamenes: [dictamen('1', 'TOTAL', true)],
        }),
      );
      expect(numerales(lineas)).toEqual(ORDINALES.slice(0, 6));
    });
  },
);
