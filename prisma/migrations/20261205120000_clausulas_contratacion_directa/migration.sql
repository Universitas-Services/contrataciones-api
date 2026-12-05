-- Cláusulas genéricas de Contratación Directa (tarjetas 1, 2, 11, 18 y 21).
-- Las versiones que citan el Pliego de Condiciones pasan a ser solo de Concurso Abierto
-- y se agregan sus versiones de CD. No toca las cláusulas que el administrador cambió
-- (solo las que siguen citando el pliego) ni duplica si ya existen.

UPDATE "tb_clausulas_genericas_ente"
SET "modalidad_catalogo" = 'CONCURSO_ABIERTO', "updated_at" = NOW()
WHERE "deleted_at" IS NULL
  AND "modalidad_catalogo" = 'GENERAL'
  AND "titulo_clausula_generica" IN ('OBJETO DEL CONTRATO', 'DOCUMENTOS CONTRACTUALES', 'MECANISMO DE AJUSTE DE PRECIOS', 'INALTERABILIDAD DE LAS CONDICIONES', 'DURACIÓN Y VIGENCIA DEL CONTRATO')
  AND "cuerpo_clausula_generica" ILIKE '%pliego de condiciones%';

INSERT INTO "tb_clausulas_genericas_ente"
  ("id_clausulas_genericas_ente", "id_admin_universitas", "titulo_clausula_generica",
   "cuerpo_clausula_generica", "modalidad_catalogo", "num_orden", "created_at", "updated_at")
SELECT gen_random_uuid()::text, u."id_admin_universitas", 'OBJETO DEL CONTRATO',
  'El objeto del presente contrato es la {desc_objeto_contratacion_cd}, de conformidad con el Punto de Cuenta y Acto Motivado de inicio, las Especificaciones Técnicas y los alcances definidos en el documento de "Condiciones de la Contratación" y en la oferta presentada por “LA CONTRATISTA” en el procedimiento de Contratación Directa N° {cod_nomenclatura_proceso_cd}, así como los anexos que más adelante se identifican y que forman parte integrante de este contrato.',
  'CONTRATACION_DIRECTA', 1, NOW(), NOW()
FROM (SELECT DISTINCT "id_admin_universitas" FROM "tb_clausulas_genericas_ente") u
WHERE NOT EXISTS (
  SELECT 1 FROM "tb_clausulas_genericas_ente" c
  WHERE c."id_admin_universitas" = u."id_admin_universitas"
    AND c."titulo_clausula_generica" = 'OBJETO DEL CONTRATO'
    AND c."modalidad_catalogo" = 'CONTRATACION_DIRECTA'
    AND c."deleted_at" IS NULL
);

INSERT INTO "tb_clausulas_genericas_ente"
  ("id_clausulas_genericas_ente", "id_admin_universitas", "titulo_clausula_generica",
   "cuerpo_clausula_generica", "modalidad_catalogo", "num_orden", "created_at", "updated_at")
SELECT gen_random_uuid()::text, u."id_admin_universitas", 'DOCUMENTOS CONTRACTUALES',
  'Forman parte integrante de este Contrato y se consideran plenamente reproducidos en él, siendo de obligatorio cumplimiento para “LAS PARTES”, los siguientes documentos y Anexos que se mencionan a continuación:
- Anexo A: Oferta Técnica-Económica, Estructura de Costos y Presupuesto detallado presentado por “LA CONTRATISTA”.
- Anexo B: Cauciones, Pólizas de Seguros, Garantías Contractuales y Solvencias de Ley.
- Anexo C: Documento de Condiciones de la Contratación, Especificaciones Técnicas (Términos de Referencia / Cómputos Métricos) y Acto Motivado de Adjudicación Directa.',
  'CONTRATACION_DIRECTA', 2, NOW(), NOW()
FROM (SELECT DISTINCT "id_admin_universitas" FROM "tb_clausulas_genericas_ente") u
WHERE NOT EXISTS (
  SELECT 1 FROM "tb_clausulas_genericas_ente" c
  WHERE c."id_admin_universitas" = u."id_admin_universitas"
    AND c."titulo_clausula_generica" = 'DOCUMENTOS CONTRACTUALES'
    AND c."modalidad_catalogo" = 'CONTRATACION_DIRECTA'
    AND c."deleted_at" IS NULL
);

INSERT INTO "tb_clausulas_genericas_ente"
  ("id_clausulas_genericas_ente", "id_admin_universitas", "titulo_clausula_generica",
   "cuerpo_clausula_generica", "modalidad_catalogo", "num_orden", "created_at", "updated_at")
SELECT gen_random_uuid()::text, u."id_admin_universitas", 'MECANISMO DE AJUSTE DE PRECIOS',
  '“LAS PARTES” convienen expresamente que para el reconocimiento de variaciones de precios que afecten realmente el valor de la presente contratación, se aplicará el siguiente mecanismo: [FORMULA ESCALATORIA O METODOLOGIA] (Fórmulas escalatorias con base en los indicadores publicados por el BCV o Comprobación Directa de Costos), conforme a lo estipulado en las Condiciones de la Contratación y el Artículo 20 de las Normas de Control Interno de la SUNAI.',
  'CONTRATACION_DIRECTA', 11, NOW(), NOW()
FROM (SELECT DISTINCT "id_admin_universitas" FROM "tb_clausulas_genericas_ente") u
WHERE NOT EXISTS (
  SELECT 1 FROM "tb_clausulas_genericas_ente" c
  WHERE c."id_admin_universitas" = u."id_admin_universitas"
    AND c."titulo_clausula_generica" = 'MECANISMO DE AJUSTE DE PRECIOS'
    AND c."modalidad_catalogo" = 'CONTRATACION_DIRECTA'
    AND c."deleted_at" IS NULL
);

INSERT INTO "tb_clausulas_genericas_ente"
  ("id_clausulas_genericas_ente", "id_admin_universitas", "titulo_clausula_generica",
   "cuerpo_clausula_generica", "modalidad_catalogo", "num_orden", "created_at", "updated_at")
SELECT gen_random_uuid()::text, u."id_admin_universitas", 'INALTERABILIDAD DE LAS CONDICIONES',
  '“LAS PARTES” declaran que las condiciones, precios, especificaciones técnicas y plazos establecidos en el presente contrato son fiel reflejo de lo dispuesto en el documento de Condiciones de la Contratación y en la oferta presentada por “LA CONTRATISTA”, los cuales no podrán ser alterados salvo por las causales y mediante los procedimientos legalmente establecidos, en cumplimiento del Artículo 119 de la Ley de Contrataciones Públicas.',
  'CONTRATACION_DIRECTA', 18, NOW(), NOW()
FROM (SELECT DISTINCT "id_admin_universitas" FROM "tb_clausulas_genericas_ente") u
WHERE NOT EXISTS (
  SELECT 1 FROM "tb_clausulas_genericas_ente" c
  WHERE c."id_admin_universitas" = u."id_admin_universitas"
    AND c."titulo_clausula_generica" = 'INALTERABILIDAD DE LAS CONDICIONES'
    AND c."modalidad_catalogo" = 'CONTRATACION_DIRECTA'
    AND c."deleted_at" IS NULL
);

INSERT INTO "tb_clausulas_genericas_ente"
  ("id_clausulas_genericas_ente", "id_admin_universitas", "titulo_clausula_generica",
   "cuerpo_clausula_generica", "modalidad_catalogo", "num_orden", "created_at", "updated_at")
SELECT gen_random_uuid()::text, u."id_admin_universitas", 'DURACIÓN Y VIGENCIA DEL CONTRATO',
  'Este Contrato tiene una vigencia formal que inicia a partir de [FECHA INICIO VIGENCIA], hasta [FECHA FIN VIGENCIA], ambas fechas inclusive. “LA CONTRATISTA” se compromete a cumplir fielmente los plazos establecidos, ejecutando el presente contrato de acuerdo con las condiciones exigidas en el documento de Condiciones de la Contratación y en la oferta técnica-económica presentada. La duración del contrato se extenderá conforme a lo descrito anteriormente y a la disponibilidad presupuestaria.',
  'CONTRATACION_DIRECTA', 21, NOW(), NOW()
FROM (SELECT DISTINCT "id_admin_universitas" FROM "tb_clausulas_genericas_ente") u
WHERE NOT EXISTS (
  SELECT 1 FROM "tb_clausulas_genericas_ente" c
  WHERE c."id_admin_universitas" = u."id_admin_universitas"
    AND c."titulo_clausula_generica" = 'DURACIÓN Y VIGENCIA DEL CONTRATO'
    AND c."modalidad_catalogo" = 'CONTRATACION_DIRECTA'
    AND c."deleted_at" IS NULL
);
