-- Contratación Directa: el usuario cierra el procedimiento cuando pasa a ejecución (Mariana, 09/12).
ALTER TYPE "EstatusProceso" ADD VALUE IF NOT EXISTS 'CERRADO';
