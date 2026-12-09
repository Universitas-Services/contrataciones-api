/**
 * Convierte una cantidad a su expresión en palabras, en español.
 *
 * Existe porque la base guarda el monto adjudicado sólo como cifra
 * (`tb_adjudicacion.montoAdjudicadoBs`) y los contratos deben expresarlo
 * también en letras.
 */

const UNIDADES = [
  '',
  'UNO',
  'DOS',
  'TRES',
  'CUATRO',
  'CINCO',
  'SEIS',
  'SIETE',
  'OCHO',
  'NUEVE',
  'DIEZ',
  'ONCE',
  'DOCE',
  'TRECE',
  'CATORCE',
  'QUINCE',
  'DIECISEIS',
  'DIECISIETE',
  'DIECIOCHO',
  'DIECINUEVE',
  'VEINTE',
];

const DECENAS = [
  '',
  '',
  'VEINTI',
  'TREINTA',
  'CUARENTA',
  'CINCUENTA',
  'SESENTA',
  'SETENTA',
  'OCHENTA',
  'NOVENTA',
];

const CENTENAS = [
  '',
  'CIENTO',
  'DOSCIENTOS',
  'TRESCIENTOS',
  'CUATROCIENTOS',
  'QUINIENTOS',
  'SEISCIENTOS',
  'SETECIENTOS',
  'OCHOCIENTOS',
  'NOVECIENTOS',
];

/** Convierte un entero de 0 a 999 a palabras. */
function centenasALetras(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';

  const c = Math.floor(n / 100);
  const resto = n % 100;

  const partes: string[] = [];
  if (c > 0) partes.push(CENTENAS[c]);

  if (resto > 0) {
    if (resto <= 20) {
      partes.push(UNIDADES[resto]);
    } else {
      const d = Math.floor(resto / 10);
      const u = resto % 10;
      if (d === 2) {
        // 21-29 se escriben juntos: VEINTIUNO, VEINTIDOS...
        partes.push(u > 0 ? `VEINTI${UNIDADES[u]}` : 'VEINTE');
      } else {
        partes.push(u > 0 ? `${DECENAS[d]} Y ${UNIDADES[u]}` : DECENAS[d]);
      }
    }
  }

  return partes.join(' ');
}

/** Convierte un entero no negativo a palabras. */
export function enteroALetras(n: number): string {
  if (n === 0) return 'CERO';

  const millones = Math.floor(n / 1_000_000);
  const miles = Math.floor((n % 1_000_000) / 1000);
  const resto = n % 1000;

  const partes: string[] = [];

  if (millones > 0) {
    partes.push(millones === 1 ? 'UN MILLON' : `${enteroALetras(millones)} MILLONES`);
  }
  if (miles > 0) {
    partes.push(miles === 1 ? 'MIL' : `${centenasALetras(miles)} MIL`);
  }
  if (resto > 0) {
    partes.push(centenasALetras(resto));
  }

  return partes.join(' ');
}

/**
 * Expresa un monto en palabras con el formato usado en contratos.
 *
 * @example numeroALetras(1250.50) // "MIL DOSCIENTOS CINCUENTA BOLÍVARES CON CINCUENTA CÉNTIMOS"
 */
export function numeroALetras(monto: number, moneda = 'BOLÍVARES', fraccion = 'CÉNTIMOS'): string {
  if (!Number.isFinite(monto)) return '';

  const negativo = monto < 0;
  const absoluto = Math.abs(monto);

  const entero = Math.floor(absoluto);
  // Se redondea para evitar arrastres binarios como 0.29999999
  const centimos = Math.round((absoluto - entero) * 100);

  let texto = `${enteroALetras(entero)} ${moneda}`;
  if (centimos > 0) {
    texto += ` CON ${enteroALetras(centimos)} ${fraccion}`;
  }

  return negativo ? `MENOS ${texto}` : texto;
}

/**
 * La cifra en palabras sin la moneda, para los textos que ya escriben
 * "Bolívares" después: `cifraEnLetras(1250.5)` → "MIL DOSCIENTOS CINCUENTA CON 50/100".
 */
export function cifraEnLetras(monto: number): string {
  const entero = Math.floor(Math.abs(monto));
  const centimos = Math.round((Math.abs(monto) - entero) * 100);
  const texto = enteroALetras(entero);
  return centimos > 0 ? `${texto} CON ${String(centimos).padStart(2, '0')}/100` : texto;
}

/**
 * Un porcentaje en letras minúsculas, para "retención del diez por ciento (10%)".
 * Los decimales se leen como número: 12,5 → "doce coma cinco"; 12,50 → "doce coma cincuenta".
 */
export function porcentajeEnLetras(valor: number | string | null | undefined): string | null {
  const texto = String(valor ?? '')
    .trim()
    .replace(',', '.');
  if (!texto || !Number.isFinite(Number(texto)) || Number(texto) < 0) return null;
  const [entero, decimales] = texto.split('.');
  const letras = enteroALetras(Number(entero)).toLowerCase();
  const sinCeros = decimales?.replace(/0+$/, '');
  return sinCeros ? `${letras} coma ${enteroALetras(Number(decimales)).toLowerCase()}` : letras;
}
