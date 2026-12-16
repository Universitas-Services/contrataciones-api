import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import {
  AlmacenamientoBiblioteca,
  CARPETA_POR_TIPO,
  carpetaDe,
  diasOcultos,
  fechaBorradoOcultos,
  rutaEnCarpeta,
} from './almacenamiento';
import { AlmacenamientoLocal } from './almacenamiento-local';
import { EnlacesFirmados } from './enlaces-firmados';

describe('Biblioteca Legal · almacenamiento', () => {
  const entorno = { ...process.env };
  let raiz: string;

  beforeEach(() => {
    raiz = mkdtempSync(path.join(tmpdir(), 'biblioteca-'));
    process.env.BIBLIOTECA_DIRECTORIO_LOCAL = raiz;
    process.env.BIBLIOTECA_SECRETO_ENLACES = 'secreto-de-prueba';
    process.env.BIBLIOTECA_URL_PUBLICA_API = 'http://api.prueba';
  });

  afterEach(() => {
    process.env = { ...entorno };
    rmSync(raiz, { recursive: true, force: true });
  });

  it('hay una carpeta por cada uno de los 9 tipos, todas distintas', () => {
    const carpetas = Object.values(CARPETA_POR_TIPO);
    expect(carpetas).toHaveLength(9);
    expect(new Set(carpetas).size).toBe(9);
    expect(carpetas).not.toContain('pendiente');
    expect(carpetas).not.toContain('ocultos');
  });

  it('cambia solo la carpeta de una ruta', () => {
    expect(rutaEnCarpeta('legislacion', 'pendiente/abc/principal-1.pdf')).toBe(
      'legislacion/abc/principal-1.pdf',
    );
    expect(carpetaDe('ocultos/abc/ocr-2.pdf')).toBe('ocultos');
  });

  it('el plazo de «ocultos» es 30 días salvo que BIBLIOTECA_DIAS_OCULTOS diga otra cosa', () => {
    delete process.env.BIBLIOTECA_DIAS_OCULTOS;
    expect(diasOcultos()).toBe(30);
    process.env.BIBLIOTECA_DIAS_OCULTOS = '15';
    expect(diasOcultos()).toBe(15);
    process.env.BIBLIOTECA_DIAS_OCULTOS = 'abc';
    expect(diasOcultos()).toBe(30);
    process.env.BIBLIOTECA_DIAS_OCULTOS = '';
    expect(diasOcultos()).toBe(30);
    process.env.BIBLIOTECA_DIAS_OCULTOS = '0';
    expect(diasOcultos()).toBe(0);
  });

  it('con BIBLIOTECA_DIAS_OCULTOS=nunca los PDF de «ocultos» no tienen fecha de borrado', () => {
    const despublicado = new Date('2026-12-01T00:00:00Z');
    process.env.BIBLIOTECA_DIAS_OCULTOS = 'Nunca';
    expect(diasOcultos()).toBeNull();
    expect(fechaBorradoOcultos(despublicado)).toBeNull();
    process.env.BIBLIOTECA_DIAS_OCULTOS = '30';
    expect(fechaBorradoOcultos(despublicado)?.toISOString()).toBe('2026-12-31T00:00:00.000Z');
  });

  it('local: sube, copia, lee y borra sin salir de la carpeta raíz', async () => {
    const local: AlmacenamientoBiblioteca = new AlmacenamientoLocal(new EnlacesFirmados());
    await local.subir('pendiente/doc/principal.pdf', Buffer.from('%PDF-1.4'), 'application/pdf');
    await local.copiar('pendiente/doc/principal.pdf', 'legislacion/doc/principal.pdf');
    expect(readFileSync(path.join(raiz, 'legislacion/doc/principal.pdf'), 'utf8')).toBe('%PDF-1.4');
    const { tamano, flujo } = await local.leer('legislacion/doc/principal.pdf');
    flujo.destroy();
    expect(tamano).toBe(8);
    await local.borrar('pendiente/doc/principal.pdf');
    await local.borrar('pendiente/doc/principal.pdf'); // no falla si ya no existe
    await expect(local.leer('pendiente/doc/principal.pdf')).rejects.toThrow();
    await expect(local.subir('../fuera.pdf', Buffer.from('x'), 'application/pdf')).rejects.toThrow(
      'fuera del almacenamiento',
    );
  });

  it('enlaces firmados: válidos hasta vencer y no se pueden alterar', () => {
    const enlaces = new EnlacesFirmados();
    const url = enlaces.crear('legislacion/doc/principal.pdf', true, 'Ley ñ.pdf', 10);
    expect(url.startsWith('http://api.prueba/biblioteca-contrataciones/archivos/firmado?t=')).toBe(
      true,
    );
    const token = new URL(url).searchParams.get('t')!;
    expect(enlaces.verificar(token)).toMatchObject({
      r: 'legislacion/doc/principal.pdf',
      d: 1,
      n: 'Ley ñ.pdf',
    });

    const [datos, firma] = token.split('.');
    const otraRuta = Buffer.from(
      JSON.stringify({ r: 'ocultos/otro/principal.pdf', d: 1, n: 'x.pdf', e: 9999999999 }),
    ).toString('base64url');
    expect(() => enlaces.verificar(`${otraRuta}.${firma}`)).toThrow('Enlace inválido');
    expect(() => enlaces.verificar(`${datos}.${firma}x`)).toThrow('Enlace inválido');

    const vencido = enlaces.crear('legislacion/doc/principal.pdf', false, 'x.pdf', -1);
    expect(() => enlaces.verificar(new URL(vencido).searchParams.get('t')!)).toThrow('venció');
  });
});
