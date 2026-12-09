import { BadRequestException } from '@nestjs/common';
import { exigirNoPosteriorAHoy } from './fecha-no-futura.util';

describe('exigirNoPosteriorAHoy', () => {
  // 9 de diciembre a las 02:00 UTC: en Caracas todavía es el 8.
  const ahora = new Date('2026-12-09T02:00:00Z');

  it('acepta hoy y fechas pasadas en hora de Caracas', () => {
    expect(() => exigirNoPosteriorAHoy('2026-12-08', 'La fecha del acuse', ahora)).not.toThrow();
    expect(() => exigirNoPosteriorAHoy(new Date('2026-11-30T00:00:00Z'), 'X', ahora)).not.toThrow();
  });

  it('rechaza mañana con un mensaje que dice hasta cuándo', () => {
    expect(() => exigirNoPosteriorAHoy('2026-12-09', 'La fecha del acuse', ahora)).toThrow(
      new BadRequestException('La fecha del acuse no puede ser posterior a hoy (08/12/2026).'),
    );
  });
});
