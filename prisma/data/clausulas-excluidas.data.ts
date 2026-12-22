/**
 * Las 22 cláusulas de Modalidades Excluidas de la documentación (micromódulo 5), con sus marcas.
 * Las de garantías y CRS son condicionales: su párrafo se arma con lo marcado en el micromódulo 4
 * (`src/modalidades-excluidas/clausulas-condicionales.ts`). La migración
 * 20261222130000_clausulas_modalidades_excluidas carga las mismas.
 */
export const CLAUSULAS_EXCLUIDAS_SEED: { titulo: string; orden: number; cuerpo: string }[] = [
  {
    titulo: 'OBJETO DEL CONTRATO',
    orden: 1,
    cuerpo:
      'El objeto del presente instrumento es la {desc_objeto_contratacion_me}, tramitada bajo el régimen de procedimiento excluido de las modalidades de selección conforme al Artículo 5, Numeral {numeral_causal_me} de la Ley de Contrataciones Públicas, de conformidad con el Punto de Cuenta y Autorización de Inicio, las Especificaciones Técnicas / Términos de Referencia y los alcances definidos en las Condiciones Generales de Contratación y en la oferta presentada por “LA CONTRATISTA” en el expediente N° {cod_nomenclatura_proceso_me}, así como los anexos que más adelante se identifican y que forman parte integrante de este contrato.',
  },
  {
    titulo: 'DOCUMENTOS CONTRACTUALES',
    orden: 2,
    cuerpo:
      'Forman parte integrante de este Contrato y se consideran plenamente reproducidos en él, siendo de obligatorio cumplimiento para “LAS PARTES”, los siguientes documentos y Anexos que se mencionan a continuación:\n- Anexo A: Oferta Técnica-Económica, Estructura de Costos y Presupuesto detallado presentado por “LA CONTRATISTA”.\n- Anexo B: Cauciones, Pólizas de Seguros, Garantías Contractuales y Solvencias de Ley (cuando resulten exigibles conforme a las Condiciones Generales).\n- Anexo C: Condiciones Generales de Contratación, Especificaciones Técnicas / Términos de Referencia (Anexo I) y Acto Motivado de Adjudicación Directa dictado por la Máxima Autoridad.',
  },
  {
    titulo: 'MONTO DEL CONTRATO Y CRÉDITO PRESUPUESTARIO',
    orden: 3,
    cuerpo:
      'El monto total del presente contrato es la cantidad de [MONTO CONTRATO EN LETRAS] (Bs. [MONTO CONTRATO EN NUMEROS]) (incluyendo el Impuesto al Valor Agregado (IVA), de resultar aplicable), los cuales serán imputados a la(s) siguiente(s) Partida(s) Presupuestaria(s) N° [PARTIDAS PRESUPUESTARIAS]. De conformidad con lo establecido en el Artículo 74 de la Ley de Contrataciones Públicas y el Artículo 24, literal "d" de las Normas de Control Interno de la SUNAI, se hace constar que el límite financiero de este contrato se encuentra totalmente respaldado por la disponibilidad presupuestaria debidamente certificada para el presente ejercicio fiscal.\nQueda expresamente entendido entre “LAS PARTES” que el monto total aquí estipulado constituye un límite máximo presupuestario y no genera una obligación de pago inmediata para “EL CONTRATANTE”, de modo que la deuda particular nacerá únicamente con la emisión, recepción y ejecución conforme de cada Orden de Compra, Orden de Servicio, Informe o Valuación, garantizando así la trazabilidad financiera del gasto; en consecuencia, la ejecución efectiva de los recursos estará sujeta a la disponibilidad certificada del presente ejercicio fiscal y, tratándose de contratos que abarquen más de un ejercicio, supeditada estrictamente a la obtención de los correspondientes créditos presupuestarios en las leyes de presupuesto de cada anualidad futura involucrada, sin que la falta de disponibilidad en períodos subsiguientes genere derechos resarcitorios para “LA CONTRATISTA”.',
  },
  {
    titulo: 'PLAZO DE EJECUCIÓN',
    orden: 4,
    cuerpo:
      '“LA CONTRATISTA” se compromete a iniciar, desarrollar y culminar la ejecución total del objeto contractual en un plazo de: [PLAZO EJECUCION DIAS]. Este plazo se contará a partir de [EVENTO INICIO PLAZO] (fecha que sea señalada de manera formal mediante la suscripción del Acta de Inicio correspondiente o recepción efectiva de la Orden de Compra o Servicio).',
  },
  {
    titulo: 'CONDICIONES DE LA EJECUCIÓN PRESUPUESTARIA',
    orden: 5,
    cuerpo:
      '“LAS PARTES” entienden y aceptan que el presente Contrato se suscribe y su ejecución se inicia con base en la disponibilidad presupuestaria existente para el presente ejercicio fiscal y en consecuencia:\n- Ejecución sujeta a Disponibilidad: La ejecución de las porciones del objeto contractual cuyo financiamiento corresponda a futuros ejercicios fiscales, estará sujeta a la obtención de los créditos presupuestarios correspondientes por parte de “EL CONTRATANTE”.\n- Inexistencia de Obligación: La no obtención de la disponibilidad presupuestaria para ejercicios futuros no generará obligación de pago para “EL CONTRATANTE” ni derecho a indemnización para “LA CONTRATISTA” por la porción no ejecutada del contrato.\n- Formalización de la Continuidad: La continuidad de la ejecución en ejercicios fiscales subsiguientes se formalizará mediante la suscripción de las adendas contractuales respectivas, una vez se cuente con la debida disponibilidad presupuestaria.',
  },
  {
    titulo: 'CONDICIONES Y MODO DE PAGO',
    orden: 6,
    cuerpo:
      'Los pagos a “LA CONTRATISTA” se realizarán conforme a la modalidad convenida ({modalidad_forma_pago_me}), contra la ejecución y recepción conforme del objeto contractual, según el siguiente procedimiento:\n1.- Soporte de la Ejecución: “LA CONTRATISTA” deberá presentar ante {nom_ente_contratante}, para su revisión y validación, el soporte que acredite la porción del contrato ejecutada, el cual corresponderá a: [TIPO SOPORTE EJECUCION] (Valuaciones de obra, Actas de entrega, o Informes de actividades según aplique).\n2.- Criterios de Aceptación: La conformidad de dicho soporte estará sujeta al cumplimiento de los siguientes criterios: [CRITERIOS DE ACEPTACION SOPORTE].\n3.- Consignación de factura: Una vez recibida la conformidad, “LA CONTRATISTA” tendrá un plazo de [PLAZO CONSIGNACION FACTURA] días hábiles para consignar la factura original, la cual deberá cumplir con las exigencias fiscales dictadas por el SENIAT.\n4.- Trámite de Pago: Una vez recibido el soporte con la debida conformidad de la Unidad Supervisora, se dará curso al proceso administrativo para el respectivo pago.\n5.- Desembolso: “EL CONTRATANTE” procederá al pago de la factura dentro de los [PLAZO CALENDARIO DESEMBOLSO] días calendario a partir de la fecha de recepción conforme de la factura original en la unidad administrativa correspondiente, en estricto acatamiento del Artículo 36 de las Normas de Control Interno de la SUNAI.',
  },
  {
    titulo: 'SUPERVISIÓN DEL CONTRATO',
    orden: 7,
    cuerpo:
      '“EL CONTRATANTE” designa la administración, control y fiscalización técnica del presente contrato a cargo de la {nom_unidad_usuaria}, la cual actuará como Unidad Usuaria y velará por la correcta ejecución de las obligaciones asumidas por “LA CONTRATISTA” conforme a lo estipulado en las Especificaciones Técnicas / Términos de Referencia, sin perjuicio de las competencias de supervisión ejercidas por {supervision_contrato_me}.',
  },
  {
    titulo: 'GARANTÍAS CONTRACTUALES',
    orden: 8,
    cuerpo: '{garantias_contractuales_me}',
  },
  {
    titulo: 'COMPROMISO DE RESPONSABILIDAD SOCIAL',
    orden: 9,
    cuerpo: '{compromiso_responsabilidad_social_me}',
  },
  {
    titulo: 'PENALIZACIÓN POR RETRASO E INCUMPLIMIENTO',
    orden: 10,
    cuerpo:
      'En caso de retrasos o demoras en la ejecución de las obligaciones contractuales por causas imputables a “LA CONTRATISTA”, se aplicará una penalización diaria equivalente a {monto_penalidad_diaria_me} {moneda_contratacion_me} (o al [PORCENTAJE MULTA DIARIA]% calculado sobre [BASE CALCULO MULTA]) por cada día hábil de retraso. Previo a la imposición física de la sanción, “EL CONTRATANTE” notificará por escrito a “LA CONTRATISTA” a los fines de que regularice o subsane la situación en un plazo no mayor de [PLAZO SUBSANACION INCUMPLIMIENTO] días hábiles. Si las multas acumuladas alcanzan el [LIMITACION PORCENTAJE RESCISION]% del valor contractual total (sin IVA), “EL CONTRATANTE” iniciará de forma obligatoria el procedimiento administrativo para la rescisión unilateral del contrato por incumplimiento, de acuerdo con el Artículo 33 de las Normas de Control Interno dictadas por la SUNAI.',
  },
  {
    titulo: 'MECANISMO DE AJUSTE DE PRECIOS',
    orden: 11,
    cuerpo:
      '“LAS PARTES” convienen expresamente que para el reconocimiento de variaciones de precios que afecten realmente el valor de la presente contratación, se aplicará el siguiente mecanismo: [FORMULA ESCALATORIA O METODOLOGIA] (Fórmulas escalatorias con base en los indicadores publicados por el BCV o Comprobación Directa de Costos), conforme a lo estipulado en las Condiciones Generales de Contratación y el Artículo 20 de las Normas de Control Interno de la SUNAI.',
  },
  {
    titulo: 'PROHIBICIÓN DE CESIÓN DEL CONTRATO',
    orden: 12,
    cuerpo:
      'Queda expresamente prohibida la cesión o traspaso total o parcial de este contrato por parte de “LA CONTRATISTA”, sin contar previamente con la autorización formal, expresa y emitida por escrito de la Máxima Autoridad de “EL CONTRATANTE”, de conformidad con el Artículo 120 de la Ley de Contrataciones Públicas. Cualquier pacto o convenio en contrario será considerado nulo y sin validez jurídica.',
  },
  {
    titulo: 'EVALUACIÓN DE DESEMPEÑO',
    orden: 13,
    cuerpo:
      'Al finalizar la ejecución del contrato, “EL CONTRATANTE” realizará una evaluación del desempeño de “LA CONTRATISTA”, conforme a lo exigido en el Artículo 8 del Reglamento de la LCP y el Artículo 40 de las Normas dictadas por la SUNAI. Esta evaluación medirá de manera objetiva los siguientes factores: [FACTORES EVALUACION CUANTITATIVOS]. El dictamen obtenido le será notificado formalmente a “LA CONTRATISTA” y remitido ante el Servicio Nacional de Contrataciones (SNC) a los fines de garantizar el debido proceso.',
  },
  {
    titulo: 'GARANTÍA POST-EJECUCIÓN',
    orden: 14,
    cuerpo:
      '“LA CONTRATISTA” se obliga de manera formal a garantizar la calidad y el correcto funcionamiento del objeto contractual por un lapso mínimo de [LAPSO MINIMO GARANTIA POST] días continuos, contados a partir de la firma del Acta de Recepción Definitiva. Durante este lapso de garantía, “LA CONTRATISTA” subsanará, reparará o sustituirá a su entero costo cualquier defecto o vicio oculto detectado.',
  },
  {
    titulo: 'EJECUCIÓN DEL CONTRATO',
    orden: 15,
    cuerpo:
      'La ejecución del presente Contrato se materializará de manera formal a través de la emisión y notificación sucesiva de Órdenes de Compra (para bienes), Órdenes de Servicio (para servicios u obras) o Actas de Ejecución correspondientes. Será condición indispensable para la validez de cada orden que se incorpore la referencia inequívoca a este procedimiento excluido N° {cod_nomenclatura_proceso_me}, de estricta conformidad con lo dictado en el Artículo 11 de las Normas de Control Interno de la SUNAI.',
  },
  {
    titulo: 'RESCISIÓN DEL CONTRATO',
    orden: 16,
    cuerpo:
      'El presente contrato podrá terminar por las siguientes causas:\n- Por Cumplimiento del Objeto: Una vez que “LA CONTRATISTA” haya ejecutado la totalidad de las obligaciones a su cargo a entera satisfacción de “EL CONTRATANTE”.\n- Por Mutuo Acuerdo de “LAS PARTES”: Cuando circunstancias de interés público o de fuerza mayor así lo justifiquen, “LAS PARTES” podrán convenir en la terminación anticipada del contrato, suscribiendo el acta de finiquito correspondiente.\n- Por Rescisión Unilateral por Causa Imputable a “LA CONTRATISTA”: “EL CONTRATANTE” podrá rescindir unilateralmente el contrato, previa sustanciación del debido procedimiento administrativo que garantice el derecho a la defensa, si “LA CONTRATISTA” incurre en alguna de las causales previstas en el Artículo 155 de la LCP, o de pleno derecho ante inhabilitación sobrevenida conforme al Artículo 10 de la Ley Constitucional Contra la Guerra Económica.\n- Por Rescisión Unilateral por Causa No Imputable a “LA CONTRATISTA”: “EL CONTRATANTE” podrá rescindir el contrato por razones de interés público, en cuyo caso procederá la indemnización correspondiente de conformidad con los Artículos 152 y 153 de la LCP.',
  },
  {
    titulo: 'MODIFICACIONES CONTRACTUALES',
    orden: 17,
    cuerpo:
      'Cualquier modificación a las condiciones establecidas en este contrato sólo podrá realizarse por las causales previstas en la Ley de Contrataciones Públicas, tales como la alteración del presupuesto o la necesidad de prórrogas justificadas. Toda modificación deberá ser solicitada por escrito, debidamente justificada por la parte interesada, y aprobada mediante un acto administrativo formal suscrito por la Máxima Autoridad de “EL CONTRATANTE”, en cumplimiento del Artículo 32 de las Normas SUNAI. Ninguna modificación tendrá efecto si no se formaliza a través de la correspondiente adenda a este contrato.',
  },
  {
    titulo: 'INALTERABILIDAD DE LAS CONDICIONES',
    orden: 18,
    cuerpo:
      '“LAS PARTES” declaran que las condiciones, precios, especificaciones técnicas y plazos establecidos en el presente contrato son fiel reflejo de lo dispuesto en las Condiciones Generales de Contratación y en la oferta presentada por “LA CONTRATISTA”, los cuales no podrán ser alterados salvo por las causales y mediante los procedimientos legalmente establecidos, en cumplimiento del Artículo 119 de la Ley de Contrataciones Públicas.',
  },
  {
    titulo: 'FINIQUITO DEL CONTRATO',
    orden: 19,
    cuerpo:
      'Una vez culminada la ejecución total del objeto del contrato y efectuada la recepción definitiva a satisfacción de “EL CONTRATANTE”, la unidad administrativa financiera procederá a elaborar el Finiquito Contable correspondiente, de conformidad con lo establecido en el Artículo 38 de las Normas SUNAI aplicables. Dicho finiquito tendrá como propósito:\n- Realizar una conciliación final entre el monto total del contrato, los pagos efectuados, los anticipos amortizados, las retenciones aplicadas y cualquier otra deducción o crédito que hubiere tenido lugar.\n- Determinar la existencia de saldos pendientes de pago a favor de “LA CONTRATISTA” o de montos a ser reintegrados a “EL CONTRATANTE”.\n- Servir como base para la liberación de las garantías constituidas y cualquier retención existente, una vez que todas las cuentas estén debidamente saldadas.',
  },
  {
    titulo: 'CIERRE ADMINISTRATIVO DEL CONTRATO',
    orden: 20,
    cuerpo:
      'Una vez culminada la ejecución del objeto contractual y efectuada la recepción definitiva, se dará inicio al Cierre Administrativo del Contrato, tal como se indica en el Artículo 39 de las Normas SUNAI, el cual comprenderá las siguientes etapas:\n- Recepción Definitiva: Información técnica preparada por la Unidad Usuaria y el Supervisor que certificarán el cumplimiento de lo contratado (recepción definitiva del bien, servicio u obra).\n- Elaboración del Finiquito: Se procederá con la elaboración del Finiquito Contable según lo estipulado en la cláusula correspondiente.\n- Evaluación de Desempeño: Se aplicará la medición de actuación de “LA CONTRATISTA” y su notificación al SNC.\n- Liberación de Garantías: Cumplidos los pasos anteriores y saldadas todas las obligaciones, se procederá a la liberación de las garantías constituidas y cualquier retención existente (cuando aplique).\n- Informe favorable del área a quien corresponde la asesoría jurídica de “EL CONTRATANTE”; se exceptúa este requisito cuando se trate de cierre administrativo de órdenes de compra o servicio utilizadas como contrato.\n- Suscripción del Acta de Cierre Administrativo firmada por el representante legal de “LA CONTRATISTA” y la Máxima Autoridad de “EL CONTRATANTE” o quienes estén delegados para tal fin. En caso de imposibilidad de lograr la participación y firma de “LA CONTRATISTA”, se procederá al cierre unilateral, dejando constancia de la situación en el expediente.',
  },
  {
    titulo: 'DURACIÓN Y VIGENCIA DEL CONTRATO',
    orden: 21,
    cuerpo:
      'Este Contrato tiene una vigencia formal que inicia a partir de [FECHA INICIO VIGENCIA], hasta [FECHA FIN VIGENCIA], ambas fechas inclusive. “LA CONTRATISTA” se compromete a cumplir fielmente los plazos establecidos, ejecutando el presente contrato de acuerdo con las condiciones exigidas en las Condiciones Generales de Contratación y en la oferta técnica-económica presentada. La duración del contrato se extenderá conforme a lo descrito anteriormente y a la disponibilidad presupuestaria.',
  },
  {
    titulo: 'DOMICILIO ESPECIAL Y RESOLUCIÓN DE CONTROVERSIAS',
    orden: 22,
    cuerpo:
      'Para todos los efectos derivados del presente instrumento contractual, así como para la resolución de cualquier duda o controversia que pudiera suscitarse con motivo de su interpretación, ejecución o cumplimiento, “LAS PARTES” eligen como domicilio especial, único y excluyente la ciudad de [CIUDAD DOMICILIO ESPECIAL], a la jurisdicción de cuyos tribunales competentes declaran someterse de forma expresa.',
  },
];
