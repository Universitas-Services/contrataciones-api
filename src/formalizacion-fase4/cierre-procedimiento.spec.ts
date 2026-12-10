import { FormalizacionFase4Service } from './formalizacion-fase4.service';

/** Mariana (09/12): el usuario cierra el procedimiento de CD cuando pasa a ejecución. */
describe('Cierre manual del procedimiento de Contratación Directa', () => {
  const generado = { estado: 'GENERADO', documentoId: 'd' };
  const adj = (contrato: object | null = null) => ({ estatus: 'ADJUDICADO', contrato });

  function servicio(
    oferentes: object[],
    {
      esDirecta = true,
      cicloActivo = null as object | null,
      faseHabilitada = true,
      sellado = false,
    } = {},
  ) {
    const update = jest.fn().mockResolvedValue({});
    const s = new FormalizacionFase4Service(
      { expedienteContratacion: { update } } as never,
      {} as never,
    );
    jest.spyOn(s, 'cargarExpediente').mockResolvedValue({
      esDirecta,
      estatusProceso: sellado ? 'CERRADO' : 'CONTRATADO',
      selladoFase4At: sellado ? new Date() : null,
    } as never);
    jest
      .spyOn(s, 'getEstado')
      .mockResolvedValue({ oferentes, cicloActivo, gates: { faseHabilitada } } as never);
    return { cerrar: () => s.cerrarProcedimiento('x', { id: 'u' } as never), update };
  }

  it('con un contrato generado y activo deja el expediente CERRADO y sellado', async () => {
    const { cerrar, update } = servicio([adj(generado), adj({ estado: 'BORRADOR' })]);
    await cerrar();
    const data = update.mock.calls[0][0].data;
    expect(data.estatusProceso).toBe('CERRADO');
    expect(data.selladoFase4At).toBeInstanceOf(Date);
  });

  it.each([
    ['sin contrato generado', [adj({ estado: 'BORRADOR' })], {}, 'al menos un contrato'],
    ['contrato sin Word', [adj({ estado: 'GENERADO', documentoId: null })], {}, 'al menos un'],
    [
      'contrato de un decaído',
      [{ estatus: 'DECAIDO', contrato: generado }],
      {},
      'al menos un contrato',
    ],
    ['decaimiento en curso', [adj(generado)], { cicloActivo: {} }, 'decaimiento en curso'],
    ['Concurso Abierto', [adj(generado)], { esDirecta: false }, 'solo a Contratación Directa'],
    ['fase no habilitada', [adj(generado)], { faseHabilitada: false }, 'no está habilitada'],
  ])('%s: 400', async (_caso, oferentes, opciones, mensaje) => {
    const { cerrar, update } = servicio(oferentes, opciones);
    await expect(cerrar()).rejects.toThrow(mensaje);
    expect(update).not.toHaveBeenCalled();
  });

  it('un expediente ya cerrado responde 409', async () => {
    const { cerrar } = servicio([adj(generado)], { sellado: true });
    await expect(cerrar()).rejects.toThrow('Expediente cerrado');
  });
});
