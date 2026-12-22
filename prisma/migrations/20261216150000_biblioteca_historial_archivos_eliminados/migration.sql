-- El sistema anota en el historial los PDF que borra al vencer su plazo en «ocultos».
-- Esas entradas no tienen usuario ni rol.
-- AlterEnum
ALTER TYPE "AccionHistorialBiblioteca" ADD VALUE 'ARCHIVOS_ELIMINADOS';

-- AlterTable
ALTER TABLE "tb_bib_historial" ALTER COLUMN "id_usuario" DROP NOT NULL,
ALTER COLUMN "rol" DROP NOT NULL;

