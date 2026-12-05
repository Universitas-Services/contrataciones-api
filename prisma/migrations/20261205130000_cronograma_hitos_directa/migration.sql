-- Hitos propios del cronograma de Contratación Directa.
ALTER TABLE "tb_cronograma_expediente" ADD COLUMN IF NOT EXISTS "hitos_directa_cd" JSONB;
