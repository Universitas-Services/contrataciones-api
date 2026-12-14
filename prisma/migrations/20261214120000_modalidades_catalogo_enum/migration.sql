-- Las tres modalidades que faltaban en los catálogos de UNIVERSITAS.
-- Van en su propia migración: PostgreSQL no deja usar un valor nuevo del enum
-- en la misma transacción que lo crea.
ALTER TYPE "ModalidadCatalogoContratacion" ADD VALUE IF NOT EXISTS 'CONCURSO_CERRADO';
ALTER TYPE "ModalidadCatalogoContratacion" ADD VALUE IF NOT EXISTS 'CONSULTA_PRECIOS';
ALTER TYPE "ModalidadCatalogoContratacion" ADD VALUE IF NOT EXISTS 'MODALIDADES_EXCLUIDAS';
