-- Normativa global, cláusulas genéricas y documentos de ejemplo pasan de una
-- modalidad a una lista de modalidades. Lista vacía = todas (antes GENERAL).

ALTER TABLE "tb_normativa_global"
  ADD COLUMN "modalidades_catalogo" "ModalidadCatalogoContratacion"[] NOT NULL DEFAULT ARRAY[]::"ModalidadCatalogoContratacion"[];

ALTER TABLE "tb_clausulas_genericas_ente"
  ADD COLUMN "modalidades_catalogo" "ModalidadCatalogoContratacion"[] NOT NULL DEFAULT ARRAY[]::"ModalidadCatalogoContratacion"[];

ALTER TABLE "tb_documentos_ejemplo"
  ADD COLUMN "modalidades_catalogo" "ModalidadCatalogoContratacion"[] NOT NULL DEFAULT ARRAY[]::"ModalidadCatalogoContratacion"[];

UPDATE "tb_clausulas_genericas_ente"
   SET "modalidades_catalogo" = ARRAY["modalidad_catalogo"]
 WHERE "modalidad_catalogo" <> 'GENERAL';

UPDATE "tb_documentos_ejemplo"
   SET "modalidades_catalogo" = ARRAY["modalidad_catalogo"]
 WHERE "modalidad_catalogo" <> 'GENERAL';

ALTER TABLE "tb_clausulas_genericas_ente" DROP COLUMN "modalidad_catalogo";
ALTER TABLE "tb_documentos_ejemplo" DROP COLUMN "modalidad_catalogo";
