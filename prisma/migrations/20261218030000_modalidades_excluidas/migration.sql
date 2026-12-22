-- AlterTable
ALTER TABLE "tb_expediente_contratacion" ADD COLUMN     "causal_procedencia_me" VARCHAR(100);

-- CreateTable
CREATE TABLE "tb_modalidad_excluida" (
    "expediente_id" TEXT NOT NULL,
    "fase_actual" INTEGER NOT NULL DEFAULT 1,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "bloqueo" TEXT,
    "sellada" BOOLEAN NOT NULL DEFAULT false,
    "finalizado" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "tb_modalidad_excluida_pkey" PRIMARY KEY ("expediente_id")
);

-- CreateTable
CREATE TABLE "tb_fase_me" (
    "expediente_id" TEXT NOT NULL,
    "fase" INTEGER NOT NULL,
    "datos" JSONB NOT NULL,
    "contexto" JSONB,
    "cerradaAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "tb_fase_me_pkey" PRIMARY KEY ("expediente_id","fase")
);

-- CreateTable
CREATE TABLE "tb_emision_me" (
    "expediente_id" TEXT NOT NULL,
    "fase" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "documentos" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "tb_emision_me_pkey" PRIMARY KEY ("expediente_id","fase","revision")
);

-- CreateTable
CREATE TABLE "tb_archivo_me" (
    "id" TEXT NOT NULL,
    "expediente_id" TEXT NOT NULL,
    "fase" INTEGER NOT NULL,
    "nombre" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "contenido" BYTEA NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tb_archivo_me_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "tb_archivo_me_expediente_id_fase_idx" ON "tb_archivo_me"("expediente_id", "fase");

-- AddForeignKey
ALTER TABLE "tb_modalidad_excluida" ADD CONSTRAINT "tb_modalidad_excluida_expediente_id_fkey" FOREIGN KEY ("expediente_id") REFERENCES "tb_expediente_contratacion"("id_expediente_au_au") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_fase_me" ADD CONSTRAINT "tb_fase_me_expediente_id_fkey" FOREIGN KEY ("expediente_id") REFERENCES "tb_modalidad_excluida"("expediente_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_emision_me" ADD CONSTRAINT "tb_emision_me_expediente_id_fkey" FOREIGN KEY ("expediente_id") REFERENCES "tb_modalidad_excluida"("expediente_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_archivo_me" ADD CONSTRAINT "tb_archivo_me_expediente_id_fkey" FOREIGN KEY ("expediente_id") REFERENCES "tb_expediente_contratacion"("id_expediente_au_au") ON DELETE CASCADE ON UPDATE CASCADE;
