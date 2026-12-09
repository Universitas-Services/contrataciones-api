-- MAN-01: nombres de usuarios creados con texto UTF-8 leído como Latin-1 ("VerÃ³nica").
-- Solo toca filas con la secuencia "Ã"; en una base sin nombres dañados no cambia nada.
UPDATE "Usuario"
SET
  "nombre" = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
    "nombre",
    'Ã¡', 'á'), 'Ã©', 'é'), 'Ã­', 'í'), 'Ã³', 'ó'), 'Ãº', 'ú'), 'Ã±', 'ñ'), 'Ã¼', 'ü'),
    'Ã‰', 'É'), 'Ã“', 'Ó'), 'Ãš', 'Ú'), 'Ã‘', 'Ñ'),
  "apellido" = REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
    "apellido",
    'Ã¡', 'á'), 'Ã©', 'é'), 'Ã­', 'í'), 'Ã³', 'ó'), 'Ãº', 'ú'), 'Ã±', 'ñ'), 'Ã¼', 'ü'),
    'Ã‰', 'É'), 'Ã“', 'Ó'), 'Ãš', 'Ú'), 'Ã‘', 'Ñ')
WHERE "nombre" LIKE '%Ã%' OR "apellido" LIKE '%Ã%';
