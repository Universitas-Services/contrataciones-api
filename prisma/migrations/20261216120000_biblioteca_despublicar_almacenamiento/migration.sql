-- Biblioteca Legal: despublicación, almacenamiento por carpetas y rol en el historial.

-- 1. El revisor puede despublicar un documento.
ALTER TYPE "EstadoFlujoBiblioteca" ADD VALUE IF NOT EXISTS 'DESPUBLICADO';
ALTER TYPE "AccionHistorialBiblioteca" ADD VALUE IF NOT EXISTS 'DESPUBLICADO';

-- 2. Datos nuevos del documento.
ALTER TABLE "tb_bib_documento"
  ADD COLUMN "legible_ocr" BOOLEAN,
  ADD COLUMN "motivo_despublicacion" TEXT,
  ADD COLUMN "despublicado_at" TIMESTAMP(3),
  ADD COLUMN "archivos_eliminados_at" TIMESTAMP(3);

-- 3. El archivo guarda la ruta del objeto en el almacenamiento, no una URL pública.
ALTER TABLE "tb_bib_archivo" RENAME COLUMN "url" TO "ruta";

-- 4. El historial guarda el rol con el que se actuó.
ALTER TABLE "tb_bib_historial" ADD COLUMN "rol" "RolUsuario";
UPDATE "tb_bib_historial" h SET "rol" = u."rol" FROM "Usuario" u WHERE u."id" = h."id_usuario";
UPDATE "tb_bib_historial" SET "rol" = 'CURADOR' WHERE "rol" IS NULL;
ALTER TABLE "tb_bib_historial" ALTER COLUMN "rol" SET NOT NULL;
