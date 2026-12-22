import type { Prisma } from '@prisma/client';
import PDFDocument from 'pdfkit';
import PizZip from 'pizzip';
import type { ParrafoRico, TramoRico } from '../common/utils/texto-rico.util';

export const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

export interface SeccionDirecta {
  titulo: string;
  lineas: string[];
  /** Párrafos con negrita, cursiva, subrayado y viñetas; van después de las líneas. */
  ricas?: ParrafoRico[];
}

function xml(texto: string) {
  return (
    texto
      // XML 1.0 no admite los caracteres de control: se quitan a propósito.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
      .replace(
        /[&<>"']/g,
        (caracter) =>
          ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[caracter]!,
      )
  );
}

function parrafo(texto: string, negrita = false) {
  const runs = texto
    .split(/\r?\n/)
    .map(
      (linea) =>
        `<w:r>${negrita ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xml(linea)}</w:t></w:r>`,
    );
  return `<w:p>${runs.join('<w:r><w:br/></w:r>')}</w:p>`;
}

function parrafoRico({ vineta, tramos }: ParrafoRico) {
  const runs = tramos.map((t) => {
    const formato =
      (t.negrita ? '<w:b/>' : '') +
      (t.cursiva ? '<w:i/>' : '') +
      (t.subrayado ? '<w:u w:val="single"/>' : '');
    return `<w:r>${formato && `<w:rPr>${formato}</w:rPr>`}<w:t xml:space="preserve">${xml(t.texto)}</w:t></w:r>`;
  });
  return vineta
    ? `<w:p><w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr><w:r><w:t>${vineta}</w:t></w:r><w:r><w:tab/></w:r>${runs.join('')}</w:p>`
    : `<w:p>${runs.join('')}</w:p>`;
}

export function crearDocxDirecta(titulo: string, secciones: SeccionDirecta[]) {
  const zip = new PizZip();
  const prefix = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  zip.file(
    '[Content_Types].xml',
    `${prefix}
    <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
      <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
    </Types>`,
  );
  zip.file(
    '_rels/.rels',
    `${prefix}
    <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
      <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
    </Relationships>`,
  );
  const contenido = secciones
    .map(
      (seccion) =>
        parrafo(seccion.titulo, true) +
        seccion.lineas.map((linea) => parrafo(linea)).join('') +
        (seccion.ricas ?? []).map(parrafoRico).join(''),
    )
    .join('');
  zip.file(
    'word/document.xml',
    `${prefix}
    <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
      <w:body>${parrafo(titulo, true)}${contenido}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1000" w:right="1000" w:bottom="1000" w:left="1000"/></w:sectPr></w:body>
    </w:document>`,
  );
  return zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' });
}

export function crearPdfDirecta(hojas: { titulo: string; secciones: SeccionDirecta[] }[]) {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 50 });
    const partes: Buffer[] = [];
    doc.on('data', (parte: Buffer) => partes.push(parte));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    for (const [i, { titulo, secciones }] of hojas.entries()) {
      if (i > 0) doc.addPage();
      doc.font('Helvetica-Bold').fontSize(17).text(titulo).moveDown();
      for (const seccion of secciones) {
        doc.font('Helvetica-Bold').fontSize(12).text(seccion.titulo);
        doc.font('Helvetica').fontSize(11);
        for (const linea of seccion.lineas) doc.text(linea);
        for (const { vineta, tramos } of seccion.ricas ?? []) {
          const partes = vineta ? [{ texto: vineta + ' ' }, ...tramos] : tramos;
          partes.forEach((t: TramoRico, k) =>
            doc
              .font(
                'Helvetica' +
                  (t.negrita || t.cursiva ? '-' : '') +
                  (t.negrita ? 'Bold' : '') +
                  (t.cursiva ? 'Oblique' : ''),
              )
              .text(t.texto, {
                continued: k < partes.length - 1,
                underline: !!t.subrayado,
                indent: k === 0 && vineta ? 18 : 0,
              }),
          );
        }
        doc.moveDown();
      }
    }
    doc.end();
  });
}

export const documentoDirectaSelect = {
  id: true,
  tipo: true,
  nombre: true,
  version: true,
  invitadoId: true,
  estaDesactualizado: true,
  fechaGeneracion: true,
  mimeType: true,
} satisfies Prisma.ContratacionDirectaDocumentoSelect;

export async function guardarDocumentoDirecta(
  db: Prisma.TransactionClient,
  data: {
    expedienteId: string;
    tipo: string;
    nombre: string;
    contenido: Buffer;
    createdBy: string;
    invitadoId?: string;
    mimeType?: string;
  },
) {
  const donde = {
    expedienteId: data.expedienteId,
    tipo: data.tipo,
    invitadoId: data.invitadoId ?? null,
  };
  const anterior = await db.contratacionDirectaDocumento.findFirst({
    where: donde,
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  await db.contratacionDirectaDocumento.updateMany({
    where: { ...donde, estaDesactualizado: false },
    data: { estaDesactualizado: true },
  });
  return db.contratacionDirectaDocumento.create({
    data: { ...data, version: (anterior?.version ?? 0) + 1, mimeType: data.mimeType ?? MIME_DOCX },
    select: documentoDirectaSelect,
  });
}

export function disposicionDirecta(nombre: string, descarga: boolean) {
  const valor = encodeURIComponent(nombre).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${descarga ? 'attachment' : 'inline'}; filename*=UTF-8''${valor}`;
}
