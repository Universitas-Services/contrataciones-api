import { DOCUMENTOS_CRONOGRAMA_CD, desactualizarDocumentosDirecta } from './avance-fases';

/**
 * QA 15-12 (Misael): cambiar el cronograma de la Fase 0 no ofrecía regenerar los documentos de
 * la Fase 1 de CD. Ahora se marcan los que imprimen fechas y se devuelven sus tipos.
 */
describe('documentos de CD desactualizados por el cronograma (QA 15-12)', () => {
  function db(tipos: string[]) {
    return {
      contratacionDirectaDocumento: {
        findMany: jest.fn().mockResolvedValue(tipos.map((tipo) => ({ tipo }))),
        updateMany: jest.fn(),
      },
    };
  }

  it('marca solo los tipos pedidos y los devuelve sin repetir', async () => {
    const cliente = db(['INVITACION', 'INVITACION', 'ACTA_INICIO']);
    const tipos = await desactualizarDocumentosDirecta(
      cliente as never,
      'exp-1',
      DOCUMENTOS_CRONOGRAMA_CD,
    );
    expect(tipos).toEqual(['INVITACION', 'ACTA_INICIO']);
    expect(cliente.contratacionDirectaDocumento.updateMany).toHaveBeenCalledWith({
      where: {
        expedienteId: 'exp-1',
        estaDesactualizado: false,
        tipo: { in: ['CONDICIONES', 'ACTA_INICIO', 'INVITACION'] },
      },
      data: { estaDesactualizado: true },
    });
  });

  it('sin tipos marca todos; sin documentos no escribe', async () => {
    const todos = db(['PUNTO_CUENTA']);
    await desactualizarDocumentosDirecta(todos as never, 'exp-1');
    expect(todos.contratacionDirectaDocumento.updateMany.mock.calls[0][0].where).toEqual({
      expedienteId: 'exp-1',
      estaDesactualizado: false,
    });
    const vacio = db([]);
    expect(await desactualizarDocumentosDirecta(vacio as never, 'exp-1')).toEqual([]);
    expect(vacio.contratacionDirectaDocumento.updateMany).not.toHaveBeenCalled();
  });
});
