import type { Request, Response } from 'express';
import { texto } from '../../contratacion-directa/contratacion-directa.reglas';
import { limpiarCuerpo, limpiarTextoLibre, limpiarTextos } from './texto-libre.util';

describe('limpiarTextoLibre', () => {
  it.each([
    ['quita los de ancho cero', 'a\u200bb\u200cc\u200dd\ufeffe', 'abcde'],
    ['el espacio duro pasa a espacio', 'Bs.\u00a0100', 'Bs. 100'],
    ['quita los de control', 'a\u0002b\u0000c\u0085d\u007fe', 'abcde'],
    ['conserva saltos y tabuladores', 'uno\n\tdos', 'uno\n\tdos'],
    ['el salto manual de Word no pega las palabras', 'uno\u000bdos', 'uno\ndos'],
    ['unifica los saltos de Windows', 'uno\r\ndos\rtres', 'uno\ndos\ntres'],
    ['recorta los extremos', ' \u200b\u00a0hola \u200b', 'hola'],
    ['solo invisibles queda vacío', '\u200b\u200b', ''],
    ['no toca acentos ni signos', 'Ñandú «50 %» — Nº 1', 'Ñandú «50 %» — Nº 1'],
  ])('%s', (_caso, entrada, salida) => {
    expect(limpiarTextoLibre(entrada)).toBe(salida);
  });
});

describe('limpiarTextos', () => {
  it('recorre objetos y listas sin cambiar los demás valores', () => {
    const cuerpo = {
      estado: 'BORRADOR',
      datos: { hechos: 'a\u200bb', monto: 10, activo: false, nada: null, lista: ['x\u00a0y', 1] },
    };
    expect(limpiarTextos(cuerpo)).toEqual({
      estado: 'BORRADOR',
      datos: { hechos: 'ab', monto: 10, activo: false, nada: null, lista: ['x y', 1] },
    });
  });

  it('el tope se mide con el texto limpio y lo invisible no cuenta como lleno', () => {
    const medir = (hechos: string) =>
      texto(limpiarTextos({ hechos }) as Record<string, unknown>, 'hechos');
    expect(medir('a'.repeat(2990) + '\u200b'.repeat(5) + 'b'.repeat(10))).toHaveLength(3000);
    expect(() => medir('\u200b')).toThrow('hechos es obligatorio');
    expect(() => medir('a'.repeat(3001))).toThrow('admite hasta 3000');
  });
});

it('limpiarCuerpo deja pasar una petición sin cuerpo', () => {
  const req = {} as Request;
  const next = jest.fn();
  limpiarCuerpo(req, {} as Response, next);
  expect(req.body).toBeUndefined();
  expect(next).toHaveBeenCalledTimes(1);
});
