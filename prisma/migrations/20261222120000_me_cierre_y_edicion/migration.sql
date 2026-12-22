-- Modalidades Excluidas: todo es editable hasta cerrar el expediente. Los cuatro cierres usan
-- el estatus CERRADO con el motivo aparte, y los cambios solo marcan qué documentos regenerar.

-- AlterTable
ALTER TABLE "tb_modalidad_excluida" ADD COLUMN     "motivo_cierre" TEXT;

-- AlterTable
ALTER TABLE "tb_fase_me" ADD COLUMN     "documentos_desactualizados" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "documentos_emitidos" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- El estado «Firmado» desaparece: un lote formalizado es un instrumento generado.
UPDATE "tb_fase_me"
SET "datos" = REPLACE("datos"::text, '"estado": "FIRMADO"', '"estado": "GENERADO"')::jsonb
WHERE "fase" = 4 AND "datos"::text LIKE '%"estado": "FIRMADO"%';

UPDATE "tb_fase_me" f
SET "documentos_emitidos" = ARRAY(
  SELECT d->>'clave'
  FROM jsonb_array_elements((
    SELECT e."documentos" FROM "tb_emision_me" e
    WHERE e."expediente_id" = f."expediente_id" AND e."fase" = f."fase"
    ORDER BY e."revision" DESC LIMIT 1
  )) d
)
WHERE f."cerradaAt" IS NOT NULL;

UPDATE "tb_modalidad_excluida" m
SET "motivo_cierre" = CASE
  WHEN m."bloqueo" IS NOT NULL THEN 'NO_AUTORIZADO'
  WHEN m."fase_actual" = 2 THEN 'CERRADO_FALLIDO_FASE2'
  WHEN EXISTS (
    SELECT 1 FROM "tb_fase_me" f, jsonb_array_elements(f."datos"->'lotes') l
    WHERE f."expediente_id" = m."expediente_id" AND f."fase" = 4 AND l->>'estado' = 'GENERADO'
  ) THEN 'EXPEDIENTE_EN_EJECUCION'
  ELSE 'CERRADO_DECAIMIENTO_FASE4'
END
WHERE m."bloqueo" IS NOT NULL OR m."finalizado";

UPDATE "tb_modalidad_excluida" SET "sellada" = "finalizado";

UPDATE "tb_expediente_contratacion" e
SET "estatus_proceso_au_au" = 'CERRADO', "declaratoria_desierto_au_au" = false
FROM "tb_modalidad_excluida" m
WHERE m."expediente_id" = e."id_expediente_au_au" AND m."motivo_cierre" IS NOT NULL
  AND e."estatus_proceso_au_au" <> 'ANULADO';
