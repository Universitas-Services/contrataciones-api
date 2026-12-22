import {
  ANTICIPO,
  garantiaLaboral,
  POLIZA,
  RETENCION_FIANZA,
  RETENCION_FIEL,
} from '../formalizacion-fase4/bloques-contrato';
import { enteroALetras } from '../common/utils/numero-a-letras.util';
import type { Fase1Data } from './fase1';

/** «MIL CON 50/100», sin la moneda: los textos legales ya la escriben después. */
export function cifraME(monto: number) {
  const centimos = Math.round(Math.abs(monto) * 100);
  return (
    enteroALetras(Math.floor(centimos / 100)) +
    (centimos % 100 ? ' CON ' + String(centimos % 100).padStart(2, '0') + '/100' : '')
  );
}
const numero = (n: number) =>
  n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sinPunto = (texto: string) => texto.trim().replace(/\.+$/, '');

const FIEL =
  'A los efectos de asegurar el fiel, cabal y oportuno cumplimiento de todas las obligaciones contractuales derivadas de {objeto}, “LA CONTRATISTA” deberá constituir fianza emitida por una Institución de Seguros o Bancaria debidamente autorizada por el órgano rector nacional. Esta garantía deberá constituirse por la cantidad equivalente al {porcentaje}% del monto contractual incluyendo el Impuesto al Valor Agregado, ascendiendo a la cantidad de [MONTO GARANTIA FIEL CUMPLIMIENTO LETRAS] Bolívares (Bs. [MONTO GARANTIA FIEL CUMPLIMIENTO NUMEROS]), Artículo 123 de la LCP';

/**
 * Cláusula 8 del modelo de ME: los mismos párrafos de garantías de CA y CD, con letra según las
 * marcadas en el micromódulo 4, o la justificación de no exigirlas.
 */
export function parrafoGarantias(d: Fase1Data, exigidas: boolean, objeto: string) {
  if (!exigidas) {
    if (d.exigeGarantias === null) return '';
    const motivo = sinPunto(d.justificacionGarantias);
    return (
      'En virtud de la naturaleza y régimen legal de la presente contratación excluida del Artículo 5 de la Ley de Contrataciones Públicas, no se exige la constitución de garantías contractuales' +
      (motivo
        ? ', de conformidad con la siguiente justificación documentada en el expediente: ' + motivo
        : '') +
      '.'
    );
  }
  const bloques = [
    d.fiel && [
      'GARANTÍA DE FIEL CUMPLIMIENTO',
      FIEL.replace('{porcentaje}', String(d.pctFiel)) +
        (d.retencionFiel ? ', ' + RETENCION_FIEL : '') +
        '.',
    ],
    d.anticipo && ['GARANTÍA DE ANTICIPO', ANTICIPO],
    d.laboral && [
      'GARANTÍA LABORAL',
      garantiaLaboral(d.retencionLaboral ? RETENCION_FIANZA : '').replace(
        '{porcentaje_garantia_laboral_au_au}',
        String(d.pctLaboral),
      ),
    ],
    d.civil && [
      'PÓLIZA DE RESPONSABILIDAD CIVIL',
      POLIZA.replace('[MONTO RESPONSABILIDAD CIVIL LETRAS]', cifraME(d.montoCivil).toLowerCase())
        .replace('{monto_responsabilidad_civil_bs_au_au}). o', numero(d.montoCivil) + ') o')
        .replace('{porcentaje_responsabilidad_civil_au_au}', String(d.pctCivil)),
    ],
  ].filter((b): b is string[] => !!b);
  // Solo se exigió el mantenimiento de la oferta, que no es una garantía del contrato.
  if (!bloques.length) return '';
  const texto = [
    '“LA CONTRATISTA” se obliga a constituir, presentar y mantener vigentes a favor de “EL CONTRATANTE” las siguientes garantías contractuales:',
    ...bloques.map(([titulo, t], i) => String.fromCharCode(97 + i) + ') ' + titulo + ': ' + t),
  ]
    .join('\n')
    .replace(/<br>/g, '\n')
    .replace(/\{objeto\}|\{desc_objeto_contratacion_au_au\}/g, () => objeto);
  return d.moneda === 'USD' || d.moneda === 'EUR'
    ? texto.replace(
        /Bolívares \(Bs\. /g,
        d.moneda === 'USD' ? 'Dólares estadounidenses (USD ' : 'Euros (EUR ',
      )
    : texto;
}

const MODALIDADES_CRS = {
  FONDO: 'Aporte en dinero al Fondo de Responsabilidad Social',
  PROYECTO: 'Ejecución de Proyecto Social',
  MIXTO: 'Modalidad Mixta',
};
/** Cláusula 9: el compromiso de responsabilidad social o el motivo de su exención. */
export function parrafoCrs(d: Fase1Data) {
  const detalle = sinPunto(d.detalleCrs);
  if (d.aplicaCrs === null) return '';
  if (!d.aplicaCrs)
    return (
      'De conformidad con el Artículo 31 de la Ley de Contrataciones Públicas y el Artículo 3 de su Reglamento, la presente contratación se encuentra exenta de la exigencia del Compromiso de Responsabilidad Social' +
      (detalle ? ', conforme a lo siguiente: ' + detalle : '') +
      '.'
    );
  if (!d.modalidadCrs) return '';
  return (
    '“LA CONTRATISTA” se compromete a cumplir formalmente con el Compromiso de Responsabilidad Social determinado por “EL CONTRATANTE”, equivalente al ' +
    d.crs +
    '% del monto total de su propuesta económica (sin incluir el IVA). El mencionado compromiso social consistirá en ' +
    MODALIDADES_CRS[d.modalidadCrs] +
    (detalle ? ' (' + detalle + ')' : '') +
    ', debiendo ejecutarse, culminarse e informarse de manera conforme antes del cierre administrativo del contrato.'
  );
}
