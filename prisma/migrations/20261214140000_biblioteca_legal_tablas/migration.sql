-- Biblioteca Legal de Contrataciones Públicas: documentos, archivos, historial,
-- etiquetas (N a N con documentos) y opciones de catálogo. Solo crea objetos nuevos.

-- CreateEnum
CREATE TYPE "TipoDocumentoBiblioteca" AS ENUM ('LEGISLACION', 'LEGISLACION_INTERNACIONAL', 'ORDENANZA', 'INSTRUMENTO_INTERNACIONAL', 'SENTENCIA', 'SENTENCIA_INTERNACIONAL', 'DOCTRINA_ADMINISTRATIVA', 'DOCTRINA', 'OTRO');

-- CreateEnum
CREATE TYPE "EstadoFlujoBiblioteca" AS ENUM ('BORRADOR', 'PENDIENTE_APROBACION', 'OBSERVADO', 'PUBLICADO');

-- CreateEnum
CREATE TYPE "AccionHistorialBiblioteca" AS ENUM ('CREADO', 'EDITADO', 'ENVIADO_REVISION', 'APROBADO', 'RECHAZADO', 'PUBLICADO');

-- CreateEnum
CREATE TYPE "ClaveArchivoBiblioteca" AS ENUM ('PRINCIPAL', 'OCR', 'TRADUCIDO');

-- CreateTable
CREATE TABLE "tb_bib_documento" (
    "id_documento" TEXT NOT NULL,
    "tipo_documento" "TipoDocumentoBiblioteca" NOT NULL,
    "estado_flujo" "EstadoFlujoBiblioteca" NOT NULL DEFAULT 'BORRADOR',
    "version" INTEGER NOT NULL DEFAULT 1,
    "titulo" VARCHAR(500) NOT NULL,
    "campos" JSONB NOT NULL DEFAULT '{}',
    "categorias" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "otros_temas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "resumen_descriptivo" TEXT NOT NULL DEFAULT '',
    "resumen_corto" TEXT NOT NULL DEFAULT '',
    "palabra_clave" VARCHAR(255) NOT NULL DEFAULT '',
    "no_legible" BOOLEAN NOT NULL DEFAULT false,
    "motivo_rechazo" TEXT,
    "id_creado_por" TEXT NOT NULL,
    "id_actualizado_por" TEXT NOT NULL,
    "id_revisado_por" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "publicado_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "tb_bib_documento_pkey" PRIMARY KEY ("id_documento")
);

-- CreateTable
CREATE TABLE "tb_bib_archivo" (
    "id_archivo" TEXT NOT NULL,
    "id_documento" TEXT NOT NULL,
    "clave" "ClaveArchivoBiblioteca" NOT NULL,
    "nombre" VARCHAR(255) NOT NULL,
    "tamano_bytes" INTEGER NOT NULL,
    "tipo_mime" VARCHAR(100) NOT NULL,
    "url" TEXT NOT NULL,
    "id_subido_por" TEXT NOT NULL,
    "subido_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tb_bib_archivo_pkey" PRIMARY KEY ("id_archivo")
);

-- CreateTable
CREATE TABLE "tb_bib_historial" (
    "id_historial" TEXT NOT NULL,
    "id_documento" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "accion" "AccionHistorialBiblioteca" NOT NULL,
    "estado_anterior" "EstadoFlujoBiblioteca",
    "estado_nuevo" "EstadoFlujoBiblioteca" NOT NULL,
    "motivo" TEXT,
    "cambios" JSONB NOT NULL DEFAULT '[]',
    "id_usuario" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tb_bib_historial_pkey" PRIMARY KEY ("id_historial")
);

-- CreateTable
CREATE TABLE "tb_bib_etiqueta" (
    "id_etiqueta" TEXT NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "id_creado_por" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tb_bib_etiqueta_pkey" PRIMARY KEY ("id_etiqueta")
);

-- CreateTable
CREATE TABLE "tb_bib_documento_etiqueta" (
    "id_documento" TEXT NOT NULL,
    "id_etiqueta" TEXT NOT NULL,

    CONSTRAINT "tb_bib_documento_etiqueta_pkey" PRIMARY KEY ("id_documento","id_etiqueta")
);

-- CreateTable
CREATE TABLE "tb_bib_catalogo_opcion" (
    "id_opcion" TEXT NOT NULL,
    "catalogo" VARCHAR(50) NOT NULL,
    "valor" VARCHAR(255) NOT NULL,
    "valor_normalizado" VARCHAR(255) NOT NULL,
    "personalizada" BOOLEAN NOT NULL DEFAULT false,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "id_creado_por" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tb_bib_catalogo_opcion_pkey" PRIMARY KEY ("id_opcion")
);

-- CreateIndex
CREATE INDEX "tb_bib_documento_estado_flujo_tipo_documento_idx" ON "tb_bib_documento"("estado_flujo", "tipo_documento");

-- CreateIndex
CREATE INDEX "tb_bib_documento_id_creado_por_estado_flujo_idx" ON "tb_bib_documento"("id_creado_por", "estado_flujo");

-- CreateIndex
CREATE INDEX "tb_bib_documento_titulo_idx" ON "tb_bib_documento"("titulo");

-- CreateIndex
CREATE UNIQUE INDEX "tb_bib_archivo_id_documento_clave_key" ON "tb_bib_archivo"("id_documento", "clave");

-- CreateIndex
CREATE INDEX "tb_bib_historial_id_documento_created_at_idx" ON "tb_bib_historial"("id_documento", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "tb_bib_etiqueta_slug_key" ON "tb_bib_etiqueta"("slug");

-- CreateIndex
CREATE INDEX "tb_bib_documento_etiqueta_id_etiqueta_idx" ON "tb_bib_documento_etiqueta"("id_etiqueta");

-- CreateIndex
CREATE UNIQUE INDEX "tb_bib_catalogo_opcion_catalogo_valor_normalizado_key" ON "tb_bib_catalogo_opcion"("catalogo", "valor_normalizado");

-- AddForeignKey
ALTER TABLE "tb_bib_documento" ADD CONSTRAINT "tb_bib_documento_id_creado_por_fkey" FOREIGN KEY ("id_creado_por") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_documento" ADD CONSTRAINT "tb_bib_documento_id_actualizado_por_fkey" FOREIGN KEY ("id_actualizado_por") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_documento" ADD CONSTRAINT "tb_bib_documento_id_revisado_por_fkey" FOREIGN KEY ("id_revisado_por") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_archivo" ADD CONSTRAINT "tb_bib_archivo_id_documento_fkey" FOREIGN KEY ("id_documento") REFERENCES "tb_bib_documento"("id_documento") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_archivo" ADD CONSTRAINT "tb_bib_archivo_id_subido_por_fkey" FOREIGN KEY ("id_subido_por") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_historial" ADD CONSTRAINT "tb_bib_historial_id_documento_fkey" FOREIGN KEY ("id_documento") REFERENCES "tb_bib_documento"("id_documento") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_historial" ADD CONSTRAINT "tb_bib_historial_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_etiqueta" ADD CONSTRAINT "tb_bib_etiqueta_id_creado_por_fkey" FOREIGN KEY ("id_creado_por") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_documento_etiqueta" ADD CONSTRAINT "tb_bib_documento_etiqueta_id_documento_fkey" FOREIGN KEY ("id_documento") REFERENCES "tb_bib_documento"("id_documento") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_documento_etiqueta" ADD CONSTRAINT "tb_bib_documento_etiqueta_id_etiqueta_fkey" FOREIGN KEY ("id_etiqueta") REFERENCES "tb_bib_etiqueta"("id_etiqueta") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tb_bib_catalogo_opcion" ADD CONSTRAINT "tb_bib_catalogo_opcion_id_creado_por_fkey" FOREIGN KEY ("id_creado_por") REFERENCES "Usuario"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
