/**
 * Feriados nacionales de Venezuela (Art. 184 LOTTT y Ley de Fiestas Nacionales).
 *
 * Valen para todo ente aunque no los haya cargado: un ente nuevo no arranca sin feriados.
 * Los días no laborables que registre el ente se suman a estos.
 */

/** Fechas fijas, en formato MM-DD. */
export const FERIADOS_NACIONALES_FIJOS = [
  '01-01', // Año Nuevo
  '04-19', // Declaración de la Independencia
  '05-01', // Día del Trabajador
  '06-24', // Batalla de Carabobo
  '07-05', // Día de la Independencia
  '07-24', // Natalicio del Libertador
  '10-12', // Día de la Resistencia Indígena
  '12-24', // Víspera de Navidad
  '12-25', // Navidad
  '12-31', // Fin de año
] as const;

/** Domingo de Pascua (algoritmo gregoriano anónimo), a medianoche UTC. */
export function domingoDePascua(anio: number): Date {
  const a = anio % 19;
  const b = Math.floor(anio / 100);
  const c = anio % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(anio, mes - 1, dia));
}

const moviles = new Map<number, Set<string>>();

/** Lunes y martes de Carnaval, Jueves y Viernes Santo del año, en formato YYYY-MM-DD. */
export function feriadosNacionalesMoviles(anio: number): Set<string> {
  let fechas = moviles.get(anio);
  if (!fechas) {
    const pascua = domingoDePascua(anio).getTime();
    const dia = 24 * 60 * 60 * 1000;
    fechas = new Set(
      [-48, -47, -3, -2].map((n) => new Date(pascua + n * dia).toISOString().slice(0, 10)),
    );
    moviles.set(anio, fechas);
  }
  return fechas;
}

/** Si la fecha (tomada en UTC) es feriado nacional. */
export function esFeriadoNacional(fecha: Date): boolean {
  const iso = fecha.toISOString().slice(0, 10);
  return (
    (FERIADOS_NACIONALES_FIJOS as readonly string[]).includes(iso.slice(5)) ||
    feriadosNacionalesMoviles(fecha.getUTCFullYear()).has(iso)
  );
}
