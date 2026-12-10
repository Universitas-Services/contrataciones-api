import {
  cierreRecepcion,
  exigirDesiertoTrasRecepcion,
  recepcionVencida,
} from './contratacion-directa.reglas';

/** MAN-41 (Mariana, 09/12): el desierto por la causal 1 espera a que venza la recepción. */
describe('Desierto por la causal 1 y el vencimiento de la recepción', () => {
  const cierre = cierreRecepcion({ fechaCierreOfertas: '2026-12-15', horaCierreOfertas: '16:00' });
  // 15/12 a las 16:30 en Caracas (UTC-4).
  const despues = new Date('2026-12-15T20:30:00Z');
  const antes = new Date('2026-12-15T19:30:00Z');
  const fechas = { informe: '2026-12-15', resolucion: '2026-12-16' };

  it('lee la fecha y la hora de cierre del Acta de Inicio', () => {
    expect(cierre).toEqual({ fecha: '2026-12-15', hora: '16:00' });
    expect(cierreRecepcion({ fechaCierreOfertas: '2026-12-15' })).toEqual({
      fecha: '2026-12-15',
      hora: null,
    });
    expect(cierreRecepcion({})).toBeNull();
  });

  it('la recepción vence pasada la hora de cierre; sin hora, al terminar el día', () => {
    expect(recepcionVencida(cierre, antes)).toBe(false);
    expect(recepcionVencida(cierre, despues)).toBe(true);
    const sinHora = { fecha: '2026-12-15', hora: null };
    expect(recepcionVencida(sinHora, despues)).toBe(false);
    expect(recepcionVencida(sinHora, new Date('2026-12-16T04:30:00Z'))).toBe(true);
  });

  it('rechaza declarar antes del vencimiento (el caso de CD-2026-QA-003)', () => {
    expect(() =>
      exigirDesiertoTrasRecepcion(
        cierre,
        { informe: '2026-12-06', resolucion: '2026-12-09' },
        new Date('2026-12-09T15:00:00Z'),
      ),
    ).toThrow('vence el 15/12/2026 16:00');
  });

  it('rechaza un informe o una resolución fechados antes del vencimiento', () => {
    expect(() =>
      exigirDesiertoTrasRecepcion(cierre, { ...fechas, informe: '2026-12-14' }, despues),
    ).toThrow('no pueden ser anteriores al vencimiento');
    expect(() =>
      exigirDesiertoTrasRecepcion(cierre, { ...fechas, resolucion: '2026-12-14' }, despues),
    ).toThrow('no pueden ser anteriores al vencimiento');
  });

  it('acepta la declaratoria vencido el lapso y con fechas desde el cierre', () => {
    expect(() => exigirDesiertoTrasRecepcion(cierre, fechas, despues)).not.toThrow();
  });
});
