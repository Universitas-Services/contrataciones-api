import * as fs from 'fs';
import * as path from 'path';
import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import { InternalServerErrorException } from '@nestjs/common';

/** Línea que sale en el documento cuando falta un dato, para que se note y se llene a mano. */
export const SIN_DATO = '________';

/**
 * Carpeta de las plantillas de Contratación Directa. Vive junto a las de Concurso
 * Abierto y nest-cli copia los `.docx` a `dist` con la misma estructura.
 */
const CARPETA = path.join(__dirname, '..', '..', 'generador-documentos', 'templates', 'directa');

const RE_FILA = /<w:tr[ >][\s\S]*?<\/w:tr>/g;
const textoDe = (xml: string) =>
  (xml.match(/<w:t[^>]*>[^<]*<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join('');

/**
 * Quita las filas que quedaron sin texto. En las plantillas donde cada dato vive en
 * su propia fila de una sola celda, docxtemplater no puede quitar la fila cuando el
 * bloque no aplica: se vacía la celda y aquí se elimina la fila completa, como pide
 * la documentación. A una celda que quede sin párrafos se le deja uno vacío.
 */
function quitarFilasVacias(zip: PizZip) {
  const archivo = zip.file('word/document.xml');
  if (!archivo) return;
  const xml = archivo
    .asText()
    .replace(RE_FILA, (fila) => (textoDe(fila).trim() || /<w:drawing/.test(fila) ? fila : ''))
    .replace(/(<w:tc>|<w:tc [^>]*>)((?:(?!<w:p[ >])[\s\S])*?)<\/w:tc>/g, '$1$2<w:p/></w:tc>');
  zip.file('word/document.xml', xml);
}

/**
 * Llena una plantilla `.docx` de documentación con docxtemplater, con las mismas
 * opciones que Concurso Abierto: los bloques que ocupan un párrafo propio
 * desaparecen completos y los `\n` del dato se vuelven saltos de línea.
 */
export function renderizarPlantillaDirecta(
  plantilla: string,
  datos: Record<string, unknown>,
  opciones: { quitarFilasVacias?: boolean } = {},
): Buffer {
  const ruta = path.join(CARPETA, plantilla);
  if (!fs.existsSync(ruta)) {
    throw new InternalServerErrorException(`No se encontró la plantilla ${plantilla}`);
  }
  const doc = new Docxtemplater(new PizZip(fs.readFileSync(ruta, 'binary')), {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: '{', end: '}' },
    nullGetter: () => SIN_DATO,
  });
  doc.render(datos);
  const zip = doc.getZip();
  if (opciones.quitarFilasVacias) quitarFilasVacias(zip);
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}
