/**
 * Lee el HTML de los editores de cláusulas como párrafos con formato: negrita, cursiva,
 * subrayado y viñetas. Cualquier otra etiqueta se descarta y queda solo su texto.
 */
export interface TramoRico {
  texto: string;
  negrita?: boolean;
  cursiva?: boolean;
  subrayado?: boolean;
}
export interface ParrafoRico {
  /** «•» o «1.» cuando es un elemento de lista. */
  vineta?: string;
  tramos: TramoRico[];
}

const ENTIDADES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};
export const escaparHtml = (texto: string) =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function decodificar(texto: string) {
  return texto.replace(/&(#x?[\da-f]+|[a-z]+);/gi, (original: string, e: string) => {
    if (!e.startsWith('#')) return ENTIDADES[e.toLowerCase()] ?? original;
    const codigo = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : '';
  });
}

const ESTILOS: Record<string, 'negrita' | 'cursiva' | 'subrayado'> = {
  b: 'negrita',
  strong: 'negrita',
  i: 'cursiva',
  em: 'cursiva',
  u: 'subrayado',
};

export function leerTextoRico(html: string): ParrafoRico[] {
  const parrafos: ParrafoRico[] = [];
  const listas: { ordenada: boolean; n: number }[] = [];
  const activos = { negrita: 0, cursiva: 0, subrayado: 0 };
  let actual: ParrafoRico = { tramos: [] };
  const cerrar = () => {
    if (actual.tramos.some((t) => t.texto.trim())) parrafos.push(actual);
    actual = { tramos: [] };
  };
  for (const [parte] of html.matchAll(/<[^>]*>|[^<]+/g)) {
    const etiqueta = parte.match(/^<(\/?)([a-z][a-z0-9]*)/i);
    if (!etiqueta) {
      if (parte.startsWith('<')) continue;
      const texto = decodificar(parte).replace(/\s+/g, ' ');
      if (!texto || (!actual.tramos.length && !texto.trim())) continue;
      actual.tramos.push({
        texto,
        ...(activos.negrita > 0 && { negrita: true }),
        ...(activos.cursiva > 0 && { cursiva: true }),
        ...(activos.subrayado > 0 && { subrayado: true }),
      });
      continue;
    }
    const cierra = etiqueta[1] === '/';
    const nombre = etiqueta[2].toLowerCase();
    const estilo = ESTILOS[nombre];
    if (estilo) activos[estilo] = Math.max(0, activos[estilo] + (cierra ? -1 : 1));
    else if (nombre === 'br') cerrar();
    else if (nombre === 'ul' || nombre === 'ol') {
      cerrar();
      if (cierra) listas.pop();
      else {
        const inicio = Number(parte.match(/\bstart=["']?(\d+)/i)?.[1] ?? 1);
        listas.push({ ordenada: nombre === 'ol', n: inicio - 1 });
      }
    } else if (nombre === 'li') {
      cerrar();
      const lista = listas.at(-1);
      if (!cierra) actual.vineta = lista?.ordenada ? ++lista.n + '.' : '•';
    } else if (/^(p|div|h[1-6]|blockquote|tr)$/.test(nombre)) {
      // El editor envuelve el texto de cada viñeta en su propio párrafo.
      if (cierra || actual.tramos.length) cerrar();
    }
  }
  cerrar();
  return parrafos;
}

export const textoDeRico = (html: string) =>
  leerTextoRico(html)
    .map(
      (p) =>
        (p.vineta ? p.vineta + ' ' : '') +
        p.tramos
          .map((t) => t.texto)
          .join('')
          .trim(),
    )
    .join('\n');

/** Un cuerpo del catálogo, en HTML o en texto con saltos y guiones, como HTML. */
export function comoTextoRico(cuerpo: string) {
  if (/<\/?[a-z][^>]*>/i.test(cuerpo)) return limpiarTextoRico(cuerpo);
  return limpiarTextoRico(
    cuerpo
      .split(/\r?\n/)
      .map((l) => {
        const vineta = l.match(/^\s*[-•]\s+(.*)$/);
        return vineta ? `<ul><li>${escaparHtml(vineta[1])}</li></ul>` : `<p>${escaparHtml(l)}</p>`;
      })
      .join('')
      .replace(/<\/ul><ul>/g, ''),
  );
}

/** El mismo contenido con solo las etiquetas que se imprimen: es lo que se guarda. */
export function limpiarTextoRico(html: string) {
  let salida = '',
    lista = '';
  for (const p of leerTextoRico(html)) {
    const tipo = p.vineta ? (p.vineta === '•' ? 'ul' : 'ol') : '';
    if (lista && (lista !== tipo || p.vineta === '1.')) {
      salida += `</${lista}>`;
      lista = '';
    }
    if (tipo && !lista) {
      const inicio = parseInt(p.vineta!, 10);
      salida += inicio > 1 ? `<ol start="${inicio}">` : `<${tipo}>`;
      lista = tipo;
    }
    const cuerpo = p.tramos
      .map((t) => {
        let texto = escaparHtml(t.texto);
        if (t.subrayado) texto = `<u>${texto}</u>`;
        if (t.cursiva) texto = `<em>${texto}</em>`;
        return t.negrita ? `<strong>${texto}</strong>` : texto;
      })
      .join('');
    salida += tipo ? `<li>${cuerpo}</li>` : `<p>${cuerpo}</p>`;
  }
  return lista ? salida + `</${lista}>` : salida;
}
