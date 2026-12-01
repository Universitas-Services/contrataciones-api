CREATE TYPE "ModalidadCatalogoContratacion" AS ENUM ('GENERAL', 'CONCURSO_ABIERTO', 'CONTRATACION_DIRECTA');

ALTER TABLE "tb_documentos_ejemplo"
  ADD COLUMN "modalidad_catalogo" "ModalidadCatalogoContratacion" NOT NULL DEFAULT 'GENERAL';

ALTER TABLE "tb_clausulas_genericas_ente"
  ADD COLUMN "modalidad_catalogo" "ModalidadCatalogoContratacion" NOT NULL DEFAULT 'GENERAL';

ALTER TABLE "tb_biblioteca_clausulas_ente"
  ADD COLUMN "modalidad_catalogo" "ModalidadCatalogoContratacion" NOT NULL DEFAULT 'GENERAL';
