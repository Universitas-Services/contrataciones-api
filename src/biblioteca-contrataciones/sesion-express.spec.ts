import { ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { ConsultaBibliotecaGuard, type RequestBiblioteca } from './consulta.guard';
import { SesionExpress } from './sesion-express';

const URL_EXPRESS = 'https://express.example.test';
const CLAVE = 'clave-de-prueba';

function respuesta(status: number, cuerpo?: unknown): Response {
  return new Response(cuerpo === undefined ? null : JSON.stringify(cuerpo), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const comun = { email: 'comun@correo.test', is_staff: false, is_superuser: false };
const admin = { email: 'admin@correo.test', is_staff: true, is_superuser: true };

describe('SesionExpress', () => {
  const entorno = { ...process.env };
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    process.env.EXPRESS_API_URL = `${URL_EXPRESS}/`;
    fetchMock = jest.spyOn(global, 'fetch');
  });
  afterEach(() => {
    process.env = { ...entorno };
    fetchMock.mockRestore();
  });

  it('pregunta a /api/me con el token y reconoce al usuario común', async () => {
    fetchMock.mockResolvedValue(respuesta(200, comun));
    const usuario = await new SesionExpress().verificar('tok');
    expect(usuario).toEqual({ email: comun.email, admin: false });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${URL_EXPRESS}/api/me`);
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('admin solo con is_staff e is_superuser a la vez', async () => {
    fetchMock.mockResolvedValueOnce(respuesta(200, admin));
    fetchMock.mockResolvedValueOnce(respuesta(200, { ...admin, is_superuser: false }));
    const sesion = new SesionExpress();
    expect((await sesion.verificar('a')).admin).toBe(true);
    expect((await sesion.verificar('b')).admin).toBe(false);
  });

  it('token rechazado por Express → 401', async () => {
    fetchMock.mockResolvedValue(respuesta(401, { detail: 'invalid' }));
    await expect(new SesionExpress().verificar('x')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('Express caído o sin responder → 503, nunca se da por buena la sesión', async () => {
    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    fetchMock.mockResolvedValueOnce(respuesta(500));
    fetchMock.mockResolvedValueOnce(respuesta(200, { sin: 'correo' }));
    const sesion = new SesionExpress();
    for (const token of ['1', '2', '3']) {
      await expect(sesion.verificar(token)).rejects.toBeInstanceOf(ServiceUnavailableException);
    }
  });

  it('sin EXPRESS_API_URL la consulta queda cerrada', async () => {
    delete process.env.EXPRESS_API_URL;
    await expect(new SesionExpress().verificar('x')).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('recuerda la sesión válida un rato, pero no los rechazos', async () => {
    fetchMock.mockResolvedValue(respuesta(200, comun));
    const sesion = new SesionExpress();
    await sesion.verificar('tok');
    await sesion.verificar('tok');
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValue(respuesta(401));
    await expect(sesion.verificar('otro')).rejects.toThrow();
    await expect(sesion.verificar('otro')).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('ConsultaBibliotecaGuard (Express)', () => {
  const entorno = { ...process.env };
  afterEach(() => {
    process.env = { ...entorno };
  });

  function contexto(headers: Record<string, string>) {
    const req = { headers } as unknown as RequestBiblioteca;
    const ctx = {
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
    return { req, ctx };
  }

  function guardCon(verificar: jest.Mock) {
    return new ConsultaBibliotecaGuard({ verificar } as unknown as SesionExpress);
  }

  it('clave correcta + sesión de admin → puede descargar', async () => {
    process.env.BIBLIOTECA_CLAVE_EXPRESS = CLAVE;
    const verificar = jest.fn().mockResolvedValue({ email: admin.email, admin: true });
    const { req, ctx } = contexto({ 'x-api-key': CLAVE, 'x-sesion-express': 'tok' });
    await expect(guardCon(verificar).canActivate(ctx)).resolves.toBe(true);
    expect(verificar).toHaveBeenCalledWith('tok');
    expect(req.consumidorBiblioteca).toEqual({
      tipo: 'express',
      puedeDescargar: true,
      email: admin.email,
    });
  });

  it('clave correcta + usuario común → solo ver', async () => {
    process.env.BIBLIOTECA_CLAVE_EXPRESS = CLAVE;
    const verificar = jest.fn().mockResolvedValue({ email: comun.email, admin: false });
    const { req, ctx } = contexto({ 'x-api-key': CLAVE, 'x-sesion-express': 'tok' });
    await guardCon(verificar).canActivate(ctx);
    expect(req.consumidorBiblioteca?.puedeDescargar).toBe(false);
  });

  it('la clave sola ya no basta: falta la sesión → 401', async () => {
    process.env.BIBLIOTECA_CLAVE_EXPRESS = CLAVE;
    const verificar = jest.fn();
    const { ctx } = contexto({ 'x-api-key': CLAVE });
    await expect(guardCon(verificar).canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(verificar).not.toHaveBeenCalled();
  });

  it('clave equivocada o sin configurar → 401 sin consultar a Express', async () => {
    const verificar = jest.fn();
    process.env.BIBLIOTECA_CLAVE_EXPRESS = CLAVE;
    const mala = contexto({ 'x-api-key': 'otra', 'x-sesion-express': 'tok' });
    await expect(guardCon(verificar).canActivate(mala.ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    delete process.env.BIBLIOTECA_CLAVE_EXPRESS;
    const sinClave = contexto({ 'x-api-key': CLAVE, 'x-sesion-express': 'tok' });
    await expect(guardCon(verificar).canActivate(sinClave.ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(verificar).not.toHaveBeenCalled();
  });
});
