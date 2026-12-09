-- OBS-56: al cambiar un dictamen, los documentos de la Fase 3 se invalidan pero lo escrito
-- en ellos (análisis, estricta necesidad, motivación, números y fechas) se conserva para precargar.
ALTER TABLE "tb_contratacion_directa_fase3" ADD COLUMN "ultimosDatos" JSONB NOT NULL DEFAULT '{}';
