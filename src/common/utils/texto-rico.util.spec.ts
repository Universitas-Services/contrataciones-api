import { comoTextoRico, leerTextoRico, limpiarTextoRico, textoDeRico } from './texto-rico.util';

describe('texto con formato de las cláusulas', () => {
  const html =
    '<h2 class="x">Título</h2><p style="a">Uno <strong>dos <em>tres</em></strong>&nbsp; &amp; <u>4 &lt; 5</u></p>' +
    '<ol><li><p>a</p><p>sigue</p></li><li>b</li></ol><ul><li><p>c</p></li></ul><script>x</script>';
  it('lee negrita, cursiva, subrayado y viñetas', () => {
    const p = leerTextoRico(html);
    expect(p[1].tramos).toEqual([
      { texto: 'Uno ' },
      { texto: 'dos ', negrita: true },
      { texto: 'tres', negrita: true, cursiva: true },
      { texto: ' & ' },
      { texto: '4 < 5', subrayado: true },
    ]);
    expect(p.map((x) => x.vineta)).toEqual([
      undefined,
      undefined,
      '1.',
      undefined,
      '2.',
      '•',
      undefined,
    ]);
    expect(textoDeRico('<p>a</p><ul><li>b</li></ul>')).toBe('a\n• b');
  });
  it('limpia sin perder contenido, y limpiar dos veces no cambia nada', () => {
    const limpio = limpiarTextoRico(html);
    expect(limpio).not.toMatch(/class|style|script/);
    expect(limpiarTextoRico(limpio)).toBe(limpio);
    expect(textoDeRico(limpio)).toBe(textoDeRico(html));
  });
  it('convierte el texto con guiones del catálogo en párrafos y viñetas', () => {
    expect(comoTextoRico('Uno:\n- a & b\n- c\nFin')).toBe(
      '<p>Uno:</p><ul><li>a &amp; b</li><li>c</li></ul><p>Fin</p>',
    );
  });
});
