import { registrarProveedorInvitado } from './proveedor-invitado';

describe('registro rápido del oferente invitado (QA 14-12)', () => {
  const datos = {
    enteId: 'ente-1',
    rif: 'J-12345678-9',
    nombre: 'Hidrosistemas, C.A.',
    representante: 'Ana Pérez',
    correo: 'compras@hidro.com',
    userId: 'u1',
  };

  function db(existente: { id: string } | null) {
    return {
      proveedor: {
        findFirst: jest.fn().mockResolvedValue(existente),
        create: jest.fn().mockResolvedValue({ id: 'nuevo' }),
      },
    };
  }

  it('reutiliza el proveedor del ente con el mismo RIF, con o sin guiones', async () => {
    const cliente = db({ id: 'p1' });
    expect(await registrarProveedorInvitado(cliente as never, datos)).toEqual({
      id: 'p1',
      yaExistia: true,
    });
    const filtro = cliente.proveedor.findFirst.mock.calls[0][0].where;
    expect(filtro.enteId).toBe('ente-1');
    expect(filtro.OR.map((o: { rif: { equals: string } }) => o.rif.equals)).toEqual([
      'J-12345678-9',
      'J123456789',
    ]);
    expect(cliente.proveedor.create).not.toHaveBeenCalled();
  });

  it('si no existe lo crea con el correo real y el representante', async () => {
    const cliente = db(null);
    expect(await registrarProveedorInvitado(cliente as never, datos)).toEqual({
      id: 'nuevo',
      yaExistia: false,
    });
    expect(cliente.proveedor.create.mock.calls[0][0].data).toMatchObject({
      enteId: 'ente-1',
      rif: 'J-12345678-9',
      nombre: 'Hidrosistemas, C.A.',
      correo: 'compras@hidro.com',
      nombreRepLegal: 'Ana Pérez',
      tipoPersona: 'JURIDICA',
      estatusValidacion: 'PENDIENTE',
    });
  });

  it('una persona natural o un órgano público no quedan como jurídicos', async () => {
    const natural = db(null);
    await registrarProveedorInvitado(natural as never, { ...datos, rif: 'V-12345678-9' });
    expect(natural.proveedor.create.mock.calls[0][0].data.tipoPersona).toBe('NATURAL');
    const organo = db(null);
    await registrarProveedorInvitado(organo as never, { ...datos, rif: 'G-20000000-1' });
    expect(organo.proveedor.create.mock.calls[0][0].data.tipoPersona).toBe('ORGANO_ENTE_PUBLICO');
  });
});
