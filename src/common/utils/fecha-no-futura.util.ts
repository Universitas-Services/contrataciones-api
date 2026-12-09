import { BadRequestException } from '@nestjs/common';
import { hoyEnCaracas } from '../../cronograma-ente/feriados.util';
import { formatToDDMMYYYY } from './date-formatter.util';

/**
 * Un hecho consumado (acuse firmado, oferta recibida, certificación emitida) no puede
 * llevar una fecha posterior a hoy en Venezuela.
 */
export function exigirNoPosteriorAHoy(fecha: string | Date, mensaje: string, ahora = new Date()) {
  const dia = (typeof fecha === 'string' ? fecha : fecha.toISOString()).slice(0, 10);
  const hoy = hoyEnCaracas(ahora).toISOString().slice(0, 10);
  if (dia > hoy) {
    throw new BadRequestException(
      `${mensaje} no puede ser posterior a hoy (${formatToDDMMYYYY(hoy)}).`,
    );
  }
}
