-- Biblioteca Legal de Contrataciones Públicas: roles de curaduría.
-- CURADOR carga, edita y corrige documentos; REVISOR los aprueba o rechaza.
ALTER TYPE "RolUsuario" ADD VALUE IF NOT EXISTS 'CURADOR';
ALTER TYPE "RolUsuario" ADD VALUE IF NOT EXISTS 'REVISOR';
