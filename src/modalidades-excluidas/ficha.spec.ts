import { validarFechasME } from './ficha';
import { CAUSALES_ME } from './causales';
import { numeral1 } from './fase1';
import type { ContextoME } from './tipos';
import type { UpdateCronogramaExpedienteDto } from '../expediente-contratacion/dto/update-cronograma.dto';

const fechas = {
  fechaLlamadoParticipar: '2026-12-14',
  fechaActoRecepcionAperturaSobres: '2026-12-16',
  fechaLimiteAdjudicacion: '2026-12-17',
  fechaLimiteGarantias: '2026-12-23',
  fechaLimiteFirmaContrato: '2026-12-30',
} as UpdateCronogramaExpedienteDto;
describe('Ficha del artículo 5', () => {
  it('reconoce las catorce causales en el orden del formulario', () => {
    expect(CAUSALES_ME).toHaveLength(14);
    CAUSALES_ME.forEach((causal, i) => expect(numeral1({ causal } as ContextoME)).toBe(i + 1));
  });
  it('admite fines de semana y feriados intermedios y respeta las fechas seleccionadas', () => {
    expect(() => validarFechasME(fechas, [])).not.toThrow();
    expect(() =>
      validarFechasME({ ...fechas, fechaLlamadoParticipar: '2026-12-11' }, ['12-15']),
    ).not.toThrow();
  });
  it.each([
    ['fechaLlamadoParticipar', '2026-12-13'],
    ['fechaActoRecepcionAperturaSobres', '2026-12-17'],
    ['fechaLimiteAdjudicacion', '2026-12-16'],
    ['fechaLimiteGarantias', '2026-12-30'],
    ['fechaLimiteFirmaContrato', '2027-01-05'],
  ])('rechaza %s fuera del intervalo', (campo, valor) => {
    expect(() => validarFechasME({ ...fechas, [campo]: valor }, [])).toThrow();
  });
});
