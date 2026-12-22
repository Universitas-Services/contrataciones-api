import { DecaimientoService } from './decaimiento.service';

/** QA 17-12: en CD el decaimiento procede también con el contrato ya generado, como en CA. */
describe('Declarar el decaimiento con el contrato generado', () => {
  const contrato = { estado: 'GENERADO', documentoId: 'd' };

  function servicio(estatus: string) {
    const create = jest.fn().mockResolvedValue({});
    const prisma = { decaimientoFase4: { findFirst: jest.fn().mockResolvedValue(null), create } };
    const fase4 = {
      cargarExpediente: jest.fn().mockResolvedValue({ esDirecta: true }),
      assertNoSellado: jest.fn(),
      sincronizarEstatus: jest.fn(),
      getEstado: jest.fn().mockResolvedValue({
        caracterAdjudicacion: 'TOTAL',
        gates: { faseHabilitada: true },
        cicloActivo: null,
        oferentes: [{ evaluacionId: 'e1', estatus, contrato }],
      }),
    };
    const s = new DecaimientoService(prisma as never, fase4 as never, {} as never);
    return {
      declarar: () => s.declarar('x', { infractorEvaluacionId: 'e1' }, { id: 'u' } as never),
      create,
    };
  }

  it('abre el ciclo para un adjudicado con contrato', async () => {
    const { declarar, create } = servicio('ADJUDICADO');
    await declarar();
    expect(create.mock.calls[0][0].data).toMatchObject({
      infractorEvaluacionId: 'e1',
      numeroCiclo: 1,
      caracterSnapshot: 'TOTAL',
    });
  });

  it.each(['DECAIDO', 'RESERVA'])('no procede si el oferente está %s', async (estatus) => {
    const { declarar, create } = servicio(estatus);
    await expect(declarar()).rejects.toThrow('adjudicación vigente');
    expect(create).not.toHaveBeenCalled();
  });
});
