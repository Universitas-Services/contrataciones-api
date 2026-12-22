-- Tema principal del documento (opcional). Solo agrega: no cambia ni borra datos.
-- AlterTable
ALTER TABLE "tb_bib_documento" ADD COLUMN "tema_principal" VARCHAR(255) NOT NULL DEFAULT '';

-- Opciones de base del catálogo «temas».
INSERT INTO "tb_bib_catalogo_opcion" ("id_opcion", "catalogo", "valor", "valor_normalizado")
VALUES
  (gen_random_uuid()::text, 'temas', 'Contrataciones Públicas', 'contrataciones publicas'),
  (gen_random_uuid()::text, 'temas', 'Derecho Urbanístico', 'derecho urbanistico')
ON CONFLICT ("catalogo", "valor_normalizado") DO NOTHING;
