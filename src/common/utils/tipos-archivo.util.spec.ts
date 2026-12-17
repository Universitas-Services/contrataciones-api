import { TIPOS_IMAGEN_PDF_O_WORD, TIPOS_PDF_O_WORD } from './tipos-archivo.util';

/** QA 16-12: el Admin dice «PDF o DOCX», pero los Word daban 400 al cargarlos. */
describe('tipos de archivo aceptados en las cargas', () => {
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  it('PDF o Word acepta los MIME que detecta NestJS por el contenido', () => {
    for (const mime of ['application/pdf', DOCX, 'application/msword', 'application/x-cfb'])
      expect(TIPOS_PDF_O_WORD.test(mime)).toBe(true);
    for (const mime of ['image/png', 'application/zip', `${DOCX}.x`, 'text/plain'])
      expect(TIPOS_PDF_O_WORD.test(mime)).toBe(false);
  });

  it('documentos de ejemplo aceptan además imágenes', () => {
    for (const mime of ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', DOCX])
      expect(TIPOS_IMAGEN_PDF_O_WORD.test(mime)).toBe(true);
    for (const mime of ['image/gif', 'application/zip'])
      expect(TIPOS_IMAGEN_PDF_O_WORD.test(mime)).toBe(false);
  });
});
