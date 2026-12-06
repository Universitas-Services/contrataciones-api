-- Datos del certificado de incumplimiento que piden las plantillas de Contratación Directa.
ALTER TABLE "tb_decaimiento_adjudicacion_fase4_au_au" ADD COLUMN IF NOT EXISTS "aplica_ejecucion_garantia_mantenimiento_cd" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "tb_decaimiento_adjudicacion_fase4_au_au" ADD COLUMN IF NOT EXISTS "monto_mano_obra_subsiguiente_cd" DECIMAL(18,2);
ALTER TABLE "tb_decaimiento_adjudicacion_fase4_au_au" ADD COLUMN IF NOT EXISTS "plazo_tipo_subsiguiente_cd" VARCHAR(10);
