import type { NextFunction, Request, Response } from 'express';

/**
 * Quita de un texto lo que no se ve y llega al copiar desde Word o un PDF. Los caracteres
 * de control hacen fallar la generación del Word, y los de ancho cero gastan el tope del
 * campo. El salto manual de Word (U+000B) y el de página pasan a ser saltos de línea para
 * no pegar las palabras.
 */
export function limpiarTextoLibre(valor: string) {
  return (
    valor
      .replace(/\r\n?|[\v\f]/g, '\n')
      .replace(/\u00a0/g, ' ')
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000e-\u001f\u007f-\u009f]|\u200b|\u200c|\u200d|\ufeff/g, '')
      .trim()
  );
}

/** Limpia todos los textos de un cuerpo JSON; las claves y los demás valores no cambian. */
export function limpiarTextos(valor: unknown): unknown {
  if (typeof valor === 'string') return limpiarTextoLibre(valor);
  if (Array.isArray(valor)) return valor.map(limpiarTextos);
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, limpiarTextos(v)]));
  }
  return valor;
}

/** Rutas donde se escriben los datos del expediente. Ninguna recibe contraseñas. */
export const RUTAS_TEXTO_LIBRE = [
  '/expedientes',
  '/contratacion-directa',
  '/modalidades-excluidas',
  '/fase-preparatoria',
  '/adquiriente-pliego',
  '/ofertas-presentadas',
  '/evaluacion-fase3',
  '/formalizacion-fase4',
];

/** Se registra después del lector de JSON y antes de validar, para medir ya el texto limpio. */
export function limpiarCuerpo(req: Request, _res: Response, next: NextFunction) {
  req.body = limpiarTextos(req.body);
  next();
}
