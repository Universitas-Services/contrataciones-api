import { NotFoundException, StreamableFile } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import PizZip from 'pizzip';
import {
  archivoModeloRecaudo,
  conUrlPublica,
  MODELOS_RECAUDO_CD,
  origenSolicitud,
} from '../documentos-ejemplo/modelos-recaudo';
import { ModelosRecaudoController } from '../documentos-ejemplo/modelos-recaudo.controller';
import { asignarModelosRecaudo } from './modelos-recaudo-directa';

const catalogo = new Map(MODELOS_RECAUDO_CD.map((m) => [m.codigo, `id-${m.codigo}`]));
const criterio = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  nombre: id,
  activo: true,
  ...extra,
});
const modelos = (datos: Record<string, unknown>) =>
  Object.fromEntries(
    (asignarModelosRecaudo(datos, catalogo).criterios as Record<string, unknown>[]).map((c) => [
      c.id,
      c.modeloEjemploId,
    ]),
  );

describe('Modelos de recaudo de Contratación Directa', () => {
  const base = [
    'ci',
    'carta',
    'rif',
    'rnc',
    'solvencia',
    'socios',
    'deudas',
    'impedimentos',
    'lugar',
  ];

  it('asigna su formato a cada recaudo que lo tiene, sin elección del usuario', () => {
    expect(modelos({ criterios: base.map((id) => criterio(id)) })).toEqual({
      ci: undefined,
      carta: 'id-cd-mod-carta',
      rif: undefined,
      rnc: undefined,
      solvencia: 'id-cd-mod-solvencia',
      socios: 'id-cd-mod-socios',
      deudas: 'id-cd-mod-deudas',
      impedimentos: 'id-cd-mod-impedimentos',
      lugar: 'id-cd-mod-lugar',
    });
  });

  it('el RIF y el RNC solo llevan modelo si se permite la declaración jurada', () => {
    const datos = {
      criterios: [criterio('rif'), criterio('rnc')],
      permiteDeclaracionRif: true,
      permiteDeclaracionRnc: false,
    };
    expect(modelos(datos)).toEqual({ rif: 'id-cd-mod-dj-rif', rnc: undefined });

    // Si la declaración se desactiva, se quita el modelo automático guardado antes.
    const guardado = asignarModelosRecaudo(datos, catalogo);
    expect(modelos({ ...guardado, permiteDeclaracionRif: false })).toEqual({
      rif: undefined,
      rnc: undefined,
    });
  });

  it('respeta el modelo que el usuario eligió o subió', () => {
    const datos = {
      criterios: [
        criterio('carta', { modeloEjemploId: 'elegido' }),
        criterio('solvencia', { soporteId: 'archivo-propio' }),
        criterio('rif', { modeloEjemploId: 'elegido-rif' }),
      ],
      permiteDeclaracionRif: false,
    };
    expect(modelos(datos)).toEqual({
      carta: 'elegido',
      solvencia: undefined,
      rif: 'elegido-rif',
    });
  });

  it('sin catálogo o sin criterios deja los datos como estaban', () => {
    const datos = { criterios: [criterio('carta')] };
    expect(asignarModelosRecaudo(datos, new Map())).toBe(datos);
    expect(asignarModelosRecaudo({}, catalogo)).toEqual({});
  });

  it('cada formato existe, es un Word válido y la migración trae su tamaño real', () => {
    const migracion = fs.readFileSync(
      path.join(
        __dirname,
        '../../prisma/migrations/20261207120000_modelos_recaudo_cd/migration.sql',
      ),
      'utf8',
    );
    for (const modelo of MODELOS_RECAUDO_CD) {
      const archivo = fs.readFileSync(archivoModeloRecaudo(modelo.codigo));
      const xml = new PizZip(archivo).file('word/document.xml')!.asText();
      const texto = (xml.match(/<w:t[^>]*>[^<]*<\/w:t>/g) ?? [])
        .map((t) => t.replace(/<[^>]+>/g, ''))
        .join('');
      expect(texto).toContain('MODELO');
      expect(texto).toContain('UNIDAD CONTRATANTE');
      expect(texto).not.toMatch(/Concurso|Comisión de\s+Contrataciones|\{/);
      expect(migracion).toContain(`('${modelo.codigo}', '${modelo.nombre}', ${archivo.length},`);
    }
  });

  it('el endpoint público entrega el formato y rechaza códigos desconocidos', () => {
    const controller = new ModelosRecaudoController();
    expect(controller.descargar('cd-mod-carta')).toBeInstanceOf(StreamableFile);
    expect(() => controller.descargar('../../.env')).toThrow(NotFoundException);
  });

  it('la url relativa del catálogo se completa con el dominio del API', () => {
    const req = {
      protocol: 'http',
      headers: { host: 'interno:8080', 'x-forwarded-proto': 'https', 'x-forwarded-host': 'api.x' },
    };
    const origen = origenSolicitud(req);
    expect(origen).toBe('https://api.x');
    expect(conUrlPublica({ url: '/modelos-recaudo/cd-mod-carta' }, origen).url).toBe(
      'https://api.x/modelos-recaudo/cd-mod-carta',
    );
    expect(conUrlPublica({ url: 'https://res.cloudinary.com/a.docx' }, origen).url).toBe(
      'https://res.cloudinary.com/a.docx',
    );
    expect(origenSolicitud({ protocol: 'http', headers: { host: 'localhost:4320' } })).toBe(
      'http://localhost:4320',
    );
  });
});
