CREATE TABLE "tb_contratacion_directa_fase3" (
    "expedienteId" TEXT NOT NULL,
    "dictamenes" JSONB NOT NULL DEFAULT '{}',
    "documentos" JSONB NOT NULL DEFAULT '[]',
    "cerradaAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "tb_contratacion_directa_fase3_pkey" PRIMARY KEY ("expedienteId"),
    CONSTRAINT "tb_contratacion_directa_fase3_exp_fkey" FOREIGN KEY ("expedienteId")
      REFERENCES "tb_expediente_contratacion"("id_expediente_au_au") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "tb_contrato_definitivo_fase4_au_au" ADD COLUMN "datos_contrato_cd" JSONB;
ALTER TABLE "tb_decaimiento_adjudicacion_fase4_au_au"
  ADD COLUMN "id_acuse_subsiguiente_cd" TEXT,
  ADD COLUMN "fecha_efectiva_subsiguiente_cd" TIMESTAMP(3);
