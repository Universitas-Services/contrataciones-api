import { avanceDirecta } from './avance-directa.util';

describe('avance de CD en el Panel de Expedientes (QA 14-12)', () => {
  const fecha = new Date('2026-12-10T00:00:00Z');

  it('la fase en curso sale de lo que ya se cerró', () => {
    expect(avanceDirecta(false, null, null, false).fase).toBe(0);
    expect(avanceDirecta(true, null, null, false).fase).toBe(1);
    expect(
      avanceDirecta(true, { fase1CerradaAt: fecha, fase2CerradaAt: null }, null, false).fase,
    ).toBe(2);
    expect(
      avanceDirecta(true, { fase1CerradaAt: fecha, fase2CerradaAt: fecha }, null, false).fase,
    ).toBe(3);
  });

  it('con la Fase 3 cerrada va en la Fase 4 e informa si hay contrato', () => {
    expect(
      avanceDirecta(true, { fase1CerradaAt: fecha, fase2CerradaAt: fecha }, fecha, true),
    ).toEqual({
      fase: 4,
      fase1CerradaAt: fecha,
      fase2CerradaAt: fecha,
      fase3CerradaAt: fecha,
      contratoGenerado: true,
    });
  });
});
