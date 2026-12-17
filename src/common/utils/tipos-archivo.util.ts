/**
 * Tipos de archivo aceptados en las cargas, para `FileTypeValidator`.
 *
 * NestJS 11 detecta el tipo por el contenido del archivo (paquete `file-type`) y compara el MIME
 * completo: un Word .docx llega como `application/vnd.openxmlformats-officedocument.
 * wordprocessingml.document` y un .doc como `application/x-cfb`. La expresión anterior,
 * `/(pdf|docx|doc)$/`, solo aceptaba el PDF y rechazaba los Word con un 400 (QA 16-12).
 */
const WORD = [
  'application/msword',
  'application/x-cfb',
  'application/vnd\\.openxmlformats-officedocument\\.wordprocessingml\\.document',
];

/** PDF o Word (.doc, .docx). */
export const TIPOS_PDF_O_WORD = new RegExp(`^(application/pdf|${WORD.join('|')})$`);

/** Imagen (JPG, PNG, WEBP), PDF o Word. */
export const TIPOS_IMAGEN_PDF_O_WORD = new RegExp(
  `^(image/(jpeg|png|webp)|application/pdf|${WORD.join('|')})$`,
);
