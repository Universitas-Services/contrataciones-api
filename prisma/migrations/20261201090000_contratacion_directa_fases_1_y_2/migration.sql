CREATE TABLE "tb_contratacion_directa" (
  "id_expediente" TEXT NOT NULL PRIMARY KEY REFERENCES "tb_expediente_contratacion"("id_expediente_au_au") ON DELETE CASCADE ON UPDATE CASCADE,
  "modulos" JSONB NOT NULL DEFAULT '{}',
  "fase1CerradaAt" TIMESTAMP(3),
  "fase2CerradaAt" TIMESTAMP(3),
  "desiertoFase2" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "updatedBy" TEXT
);

CREATE TABLE "tb_contratacion_directa_invitado" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "id_expediente" TEXT NOT NULL REFERENCES "tb_expediente_contratacion"("id_expediente_au_au") ON DELETE CASCADE ON UPDATE CASCADE,
  "proveedorId" TEXT,
  "rif" VARCHAR(20) NOT NULL,
  "razonSocial" VARCHAR(255) NOT NULL,
  "representante" VARCHAR(255) NOT NULL,
  "correo" VARCHAR(150) NOT NULL,
  "capacidadEspecial" TEXT NOT NULL,
  "justificacion" TEXT NOT NULL,
  "sinConflicto" BOOLEAN NOT NULL,
  "soporteId" TEXT NOT NULL,
  "ofertaId" TEXT,
  "evaluacionId" TEXT,
  "estadoRecepcion" TEXT NOT NULL DEFAULT 'PENDIENTE',
  "recepcion" JSONB NOT NULL DEFAULT '{}',
  "evaluacion" JSONB NOT NULL DEFAULT '{}',
  "resultado" TEXT NOT NULL DEFAULT 'PENDIENTE',
  "prelacion" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "updatedBy" TEXT,
  "deletedAt" TIMESTAMP(3)
);

CREATE UNIQUE INDEX "tb_contratacion_directa_invitado_id_expediente_rif_key"
ON "tb_contratacion_directa_invitado" ("id_expediente", "rif");
CREATE UNIQUE INDEX "tb_contratacion_directa_invitado_ofertaId_key" ON "tb_contratacion_directa_invitado" ("ofertaId");
CREATE UNIQUE INDEX "tb_contratacion_directa_invitado_evaluacionId_key" ON "tb_contratacion_directa_invitado" ("evaluacionId");

CREATE TABLE "tb_contratacion_directa_documento" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "id_expediente" TEXT NOT NULL REFERENCES "tb_expediente_contratacion"("id_expediente_au_au") ON DELETE CASCADE ON UPDATE CASCADE,
  "invitadoId" TEXT REFERENCES "tb_contratacion_directa_invitado"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "tipo" TEXT NOT NULL,
  "nombre" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "contenido" BYTEA NOT NULL,
  "version" INTEGER NOT NULL,
  "estaDesactualizado" BOOLEAN NOT NULL DEFAULT false,
  "fechaGeneracion" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" TEXT NOT NULL
);
CREATE INDEX "tb_contratacion_directa_documento_id_expediente_tipo_invi_idx"
ON "tb_contratacion_directa_documento" ("id_expediente", "tipo", "invitadoId");

CREATE TABLE "tb_contratacion_directa_archivo" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "id_expediente" TEXT NOT NULL REFERENCES "tb_expediente_contratacion"("id_expediente_au_au") ON DELETE CASCADE ON UPDATE CASCADE,
  "uso" TEXT NOT NULL,
  "nombre" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL,
  "contenido" BYTEA NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdBy" TEXT NOT NULL
);
CREATE INDEX "tb_contratacion_directa_archivo_id_expediente_idx"
ON "tb_contratacion_directa_archivo" ("id_expediente");
