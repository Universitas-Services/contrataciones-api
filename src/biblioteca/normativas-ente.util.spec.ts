import { normativasPorLinea, registrarNormativasEnte } from './normativas-ente.util';

describe('normativas sectoriales a la biblioteca del ente (QA 14-12)', () => {
  it('CD las escribe una por línea, con o sin viñetas', () => {
    expect(
      normativasPorLinea('- Código Eléctrico Nacional\r\n\n• Ley de Salud\n2) Norma COVENIN 200 '),
    ).toEqual(['Código Eléctrico Nacional', 'Ley de Salud', 'Norma COVENIN 200']);
    expect(normativasPorLinea(undefined)).toEqual([]);
  });

  it('solo crea las que el ente no tiene, sin repetir ni distinguir tildes o el punto final', async () => {
    const createMany = jest.fn();
    const db = {
      normativaEnte: {
        findMany: jest.fn().mockResolvedValue([{ textoNormativaCompleto: 'Ley de Salud.' }]),
        createMany,
      },
    };
    const creadas = await registrarNormativasEnte(
      db as never,
      'ente-1',
      ['LEY DE SALUD', 'Código  Eléctrico Nacional', 'Codigo Electrico Nacional.'],
      'u1',
    );
    expect(creadas).toBe(1);
    expect(createMany.mock.calls[0][0].data).toEqual([
      {
        enteId: 'ente-1',
        textoNormativaCompleto: 'Código Eléctrico Nacional',
        createdBy: 'u1',
        updatedBy: 'u1',
      },
    ]);
  });

  it('sin normativas nuevas no escribe nada', async () => {
    const db = { normativaEnte: { findMany: jest.fn(), createMany: jest.fn() } };
    expect(await registrarNormativasEnte(db as never, 'ente-1', ['  '], 'u1')).toBe(0);
    expect(db.normativaEnte.findMany).not.toHaveBeenCalled();
  });
});
