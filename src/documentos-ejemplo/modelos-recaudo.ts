import * as path from 'path';

/**
 * Formatos en blanco de los recaudos legales de Contratación Directa (documentación de CD,
 * Calificación legal, p. 85-90). Son los documentos de Mariana enlazados en el PDF; viven en
 * el repositorio para que todos los entornos sirvan los mismos y no dependan del storage.
 * La migración 20261207120000_modelos_recaudo_cd los registra en el catálogo de ejemplos.
 */
export const MODELOS_RECAUDO_CD = [
  {
    criterio: 'carta',
    codigo: 'cd-mod-carta',
    nombre: 'Modelo de Carta de Manifestación de Voluntad',
  },
  {
    criterio: 'rif',
    codigo: 'cd-mod-dj-rif',
    nombre: 'Modelo de Declaración Jurada de RIF',
    declaracion: 'permiteDeclaracionRif',
  },
  {
    criterio: 'rnc',
    codigo: 'cd-mod-dj-rnc',
    nombre: 'Modelo de Declaración Jurada de Registro en Trámite (RNC)',
    declaracion: 'permiteDeclaracionRnc',
  },
  {
    criterio: 'solvencia',
    codigo: 'cd-mod-solvencia',
    nombre: 'Modelo de Declaración Jurada de Solvencia Laboral',
  },
  {
    criterio: 'socios',
    codigo: 'cd-mod-socios',
    nombre: 'Modelo de Declaración Jurada de socios no inhabilitados',
  },
  {
    criterio: 'deudas',
    codigo: 'cd-mod-deudas',
    nombre: 'Modelo de Declaración Jurada de no poseer obligaciones exigibles',
  },
  {
    criterio: 'impedimentos',
    codigo: 'cd-mod-impedimentos',
    nombre: 'Modelo de Declaración Jurada de no tener impedimentos (LCP)',
  },
  {
    criterio: 'lugar',
    codigo: 'cd-mod-lugar',
    nombre: 'Modelo de Declaración Jurada de conocimiento del lugar',
  },
] as const satisfies readonly {
  criterio: string;
  codigo: string;
  nombre: string;
  /** El RIF y el RNC solo llevan modelo si las Condiciones permiten la declaración jurada. */
  declaracion?: 'permiteDeclaracionRif' | 'permiteDeclaracionRnc';
}[];

export type CodigoModeloRecaudo = (typeof MODELOS_RECAUDO_CD)[number]['codigo'];

export const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Ruta pública que sirve cada formato; el catálogo guarda esta ruta relativa como su url. */
export const RUTA_MODELOS_RECAUDO = 'modelos-recaudo';

export function esModeloRecaudo(codigo: string): codigo is CodigoModeloRecaudo {
  return MODELOS_RECAUDO_CD.some((modelo) => modelo.codigo === codigo);
}

export function archivoModeloRecaudo(codigo: CodigoModeloRecaudo): string {
  return path.join(__dirname, 'modelos-cd', `${codigo}.docx`);
}

const primero = (valor: string | string[] | undefined) =>
  (Array.isArray(valor) ? valor[0] : valor)?.split(',')[0]?.trim();

/** Origen público del API según la solicitud (Cloud Run lo informa en x-forwarded-*). */
export function origenSolicitud(req: {
  protocol: string;
  headers: Record<string, string | string[] | undefined>;
}): string | null {
  const host = primero(req.headers['x-forwarded-host']) ?? primero(req.headers.host);
  if (!host) return null;
  return `${primero(req.headers['x-forwarded-proto']) ?? req.protocol}://${host}`;
}

/**
 * El front abre la url del catálogo tal cual. Las rutas propias del API (los modelos de
 * recaudo, o /uploads sin Cloudinary) se guardan relativas porque cada entorno tiene su
 * dominio; aquí se completan con el origen de la solicitud.
 */
export function conUrlPublica<T extends { url: string }>(documento: T, origen: string | null): T {
  return origen && documento.url.startsWith('/')
    ? { ...documento, url: `${origen}${documento.url}` }
    : documento;
}
