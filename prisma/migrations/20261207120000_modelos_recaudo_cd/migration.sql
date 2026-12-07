-- Modelos de recaudo de Contratación Directa (Calificación legal, documentación de CD p. 85-90).
-- Los 8 formatos en blanco viven en el repositorio (src/documentos-ejemplo/modelos-cd) y el API
-- los sirve en /modelos-recaudo/:codigo; la url se guarda relativa y el API la completa con su
-- dominio al responder. No duplica ni toca los que ya existan con el mismo código.

INSERT INTO "tb_documentos_ejemplo"
  ("id_documento_ejemplo_au_au", "cod_documento_ejemplo_au_au", "nombre_documento_ejemplo_au_au",
   "desc_documento_ejemplo_au_au", "file_name_au_au", "mime_type_au_au", "size_bytes_au_au",
   "storage_key_au_au", "url_au_au", "orden_au_au", "activo_au_au", "modalidad_catalogo",
   "created_at", "updated_at")
SELECT gen_random_uuid()::text, m.codigo, m.nombre,
  'Formato en blanco que el oferente llena y firma (Calificación legal de Contratación Directa).',
  m.codigo || '.docx',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  m.bytes, NULL, '/modelos-recaudo/' || m.codigo, m.orden, true, 'CONTRATACION_DIRECTA',
  NOW(), NOW()
FROM (VALUES
  ('cd-mod-carta', 'Modelo de Carta de Manifestación de Voluntad', 7854, 1),
  ('cd-mod-dj-rif', 'Modelo de Declaración Jurada de RIF', 7735, 2),
  ('cd-mod-dj-rnc', 'Modelo de Declaración Jurada de Registro en Trámite (RNC)', 7763, 3),
  ('cd-mod-solvencia', 'Modelo de Declaración Jurada de Solvencia Laboral', 7650, 4),
  ('cd-mod-socios', 'Modelo de Declaración Jurada de socios no inhabilitados', 7638, 5),
  ('cd-mod-deudas', 'Modelo de Declaración Jurada de no poseer obligaciones exigibles', 7572, 6),
  ('cd-mod-impedimentos', 'Modelo de Declaración Jurada de no tener impedimentos (LCP)', 7866, 7),
  ('cd-mod-lugar', 'Modelo de Declaración Jurada de conocimiento del lugar', 7515, 8)
) AS m(codigo, nombre, bytes, orden)
ON CONFLICT ("cod_documento_ejemplo_au_au") DO NOTHING;
