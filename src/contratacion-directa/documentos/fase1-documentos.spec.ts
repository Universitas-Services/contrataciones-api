import PizZip from 'pizzip';
import { renderizarPlantillaDirecta, SIN_DATO } from './plantilla-directa';
import {
  cedula,
  datosDe,
  designacion,
  datosActaInicio,
  datosActividadesPrevias,
  datosCondiciones,
  datosInvitacion,
  datosOpinionComision,
  datosPuntoCuenta,
  datosRemisionComision,
  montosPresupuesto,
  resolverClausulaDirecta,
} from './fase1-documentos.mapper';
import { contextoFase1 } from './fase1-documentos.fixture';

/** Párrafos de un Word generado, en texto plano. */
function parrafos(buffer: Buffer): string[] {
  const xml = new PizZip(buffer).file('word/document.xml')!.asText();
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((p) =>
    (p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join(''),
  );
}

/**
 * Misael 15-12: al agregar GARANTÍAS CONTRACTUALES al modelo de contrato de la Fase 1, las marcas
 * de los bloques quedaban como píldoras. Ahora salen con su texto o se quitan si no aplican.
 */
describe('cláusula de garantías en el editor de la Fase 1 de CD', () => {
  const GARANTIAS =
    '<p>a) GARANTÍA DE FIEL CUMPLIMIENTO: Artículo 123 de la LCP, {retencion_fiel_cumplimiento_cd}.</p>' +
    '<p>{modelo_anticipo_contrato_cd}</p><p>{modelo_garantia_laboral_cd}</p>' +
    '<p>{modelo_poliza_responsabilidad_civil_cd}</p>';

  it('con las garantías marcadas en Aspectos Generales pone su texto', () => {
    const html = resolverClausulaDirecta(contextoFase1('obras'), GARANTIAS);
    expect(html).toContain('retención equivalente del 10%');
    expect(html).toContain('b) GARANTÍA DE ANTICIPO: En caso');
    expect(html).toContain('c) GARANTÍA LABORAL:');
    expect(html).toContain('d) PÓLIZA DE RESPONSABILIDAD CIVIL:');
    expect(html).not.toMatch(/\{[a-z_]+\}/);
    expect(html).not.toMatch(/data-token-id="(retencion_fiel|modelo_)/);
  });

  it('sin garantías marcadas quita los bloques', () => {
    const html = resolverClausulaDirecta(contextoFase1('bienes'), GARANTIAS);
    expect(html).not.toMatch(/ANTICIPO|GARANTÍA LABORAL|PÓLIZA|retención/);
    expect(html).not.toMatch(/\{[a-z_]+\}/);
  });
});

const DOCUMENTOS = [
  ['cd-actividades-previas.docx', datosActividadesPrevias, true],
  ['cd-punto-cuenta.docx', datosPuntoCuenta, false],
  ['cd-remision-comision.docx', datosRemisionComision, false],
  ['cd-opinion-comision.docx', datosOpinionComision, false],
  ['cd-condiciones.docx', datosCondiciones, false],
  ['cd-acta-inicio.docx', datosActaInicio, false],
] as const;

function generar(variante: 'bienes' | 'obras', plantilla: string, filas = false) {
  const ctx = contextoFase1(variante);
  const mapper = DOCUMENTOS.find(([p]) => p === plantilla)![1];
  return parrafos(renderizarPlantillaDirecta(plantilla, mapper(ctx), { quitarFilasVacias: filas }));
}

const texto = (plantilla: string, datos: Record<string, unknown>) =>
  parrafos(renderizarPlantillaDirecta(plantilla, datos)).join('\n');

describe('Documentos de la Fase 1 de Contratación Directa', () => {
  describe('ajustes del recorrido del 05/12', () => {
    it('la cédula sale con su prefijo una sola vez', () => {
      expect(cedula('V-13.456.789')).toBe('V-13.456.789');
      expect(cedula('E-1.234')).toBe('E-1.234');
      expect(cedula('13.456.789')).toBe('V-13.456.789');
      expect(cedula('')).toBe(SIN_DATO);
      for (const [plantilla, mapper] of DOCUMENTOS) {
        expect(texto(plantilla, mapper(contextoFase1('obras')))).not.toMatch(/V-\s*V-/);
      }
    });

    it('la designación no repite la frase de la plantilla', () => {
      expect(designacion('Proclamado según Acta del CNE N° 2021-11-21')).toBe(
        'Acta del CNE N° 2021-11-21',
      );
      expect(designacion('Designado(a) según Resolución 12')).toBe('Resolución 12');
      expect(designacion('Resolución 12')).toBe('Resolución 12');
      const ctx = contextoFase1('bienes');
      ctx.autoridad!.datosDesignacionAutoridad = 'Proclamado según Acta del CNE N° 1';
      const pc = texto('cd-punto-cuenta.docx', datosPuntoCuenta(ctx));
      expect(pc).toContain('Designado(a) según Acta del CNE N° 1');
      expect(pc).not.toContain('según Proclamado');
    });

    it('QA 17-12: el Oficio de Remisión nombra los anexos, también los guardados con código', () => {
      const ctx = contextoFase1('obras');
      datosDe(ctx, 'intervencion-comision').anexos = [
        'REQUERIMIENTO',
        'PUNTO_CUENTA',
        'ESTUDIO_MERCADO',
        'CDP',
        'INEXISTENCIA_ALMACEN',
        'Constancia de Inexistencia en Almacén.',
        'Otro soporte',
      ];
      expect(datosRemisionComision(ctx).anexos_remision_comision_cd.split('\n')).toEqual([
        '- Requerimiento Técnico y Justificación.',
        '- Proyecto de Punto de Cuenta y Acto Motivado.',
        '- Estudio de Mercado y Análisis de Costos.',
        '- Certificación de Disponibilidad Presupuestaria (CDP).',
        '- Constancia de Inexistencia en Almacén.',
        '- Constancia de Inexistencia en Almacén.',
        '- Otro soporte',
      ]);
      const oficio = texto('cd-remision-comision.docx', datosRemisionComision(ctx));
      expect(oficio).toContain('- Proyecto de Punto de Cuenta y Acto Motivado.');
      expect(oficio).not.toMatch(/PUNTO_CUENTA|ESTUDIO_MERCADO|INEXISTENCIA_ALMACEN/);
    });

    it('QA 16-12: las Condiciones tienen el encabezado «EVALUACIÓN:»', () => {
      const cond = texto('cd-condiciones.docx', datosCondiciones(contextoFase1('bienes')));
      expect(cond).toMatch(/EVALUACIÓN:\s*- Determinación de Razonabilidad de Precios:/);
    });

    it('QA 16-12: la Opinión de la Comisión nombra también la Consulta de Precios', () => {
      const opinion = texto(
        'cd-opinion-comision.docx',
        datosOpinionComision(contextoFase1('bienes')),
      );
      expect(opinion).toContain(
        'modalidades competitivas (Concurso Abierto, Concurso Cerrado o Consulta de Precios)',
      );
    });

    it('el Anexo IV nombra las siglas y el órgano de adscripción solo si existe', () => {
      const ctx = contextoFase1('bienes');
      ctx.ente.siglas = 'ALCP';
      const con = texto('cd-condiciones.docx', datosCondiciones(ctx));
      expect(con).toContain('se denominará (ALCP), ente adscrito a Gobernación, representado');
      expect(con).toContain('MODELO DE CONTRATO');
      expect(con).not.toContain('CONTRATO MARCO');

      ctx.ente.organoAdscripcion = null;
      const sin = texto('cd-condiciones.docx', datosCondiciones(ctx));
      expect(sin).toContain('se denominará (ALCP), representado');
      expect(sin).not.toContain('ente adscrito');
    });

    it('la invitación expresa el presupuesto con IVA en UCAU y deja el acuse para la firma', () => {
      const ctx = contextoFase1();
      const inv = texto('cd-invitacion.docx', datosInvitacion(ctx, ctx.invitados[0]));
      // 3.485,80 Bs. entre 40 Bs. por UCAU
      expect(inv).toContain('Bs. 3.485,80 (Equivalente a 87,15 UCAU)');
      expect(inv).toContain('Fecha: ____/____/________ Hora:');
    });

    it('el Requerimiento muestra el valor en Bs. de la UCAU', () => {
      const ap = generar('bienes', 'cd-actividades-previas.docx', true).join('\n');
      expect(ap).toMatch(/\(UCAU\):\s+40,00 Bs\./);
    });

    it('el acta lleva la hora de suscripción y la justificación de cada proveedor', () => {
      const ctx = contextoFase1();
      ctx.modulos['acta-inicio-invitacion']!.datos.horaActa = '14:30';
      const acta = texto('cd-acta-inicio.docx', datosActaInicio(ctx));
      expect(acta).toContain(
        'a los 15 días del mes de noviembre del año 2026, siendo las 02:30 p. m.,',
      );
      expect(acta).toContain('Justificación de la Selección: Entrega inmediata.');
    });

    it.each(['bienes', 'obras'] as const)(
      'QA 15-12: el Anexo III no deja páginas en blanco ni espacio antes de «MODELO:» (%s)',
      (variante) => {
        const xml = new PizZip(
          renderizarPlantillaDirecta(
            'cd-condiciones.docx',
            datosCondiciones(contextoFase1(variante)),
          ),
        )
          .file('word/document.xml')!
          .asText();
        const paginas = xml
          .split(/<w:br w:type="page"\/>|<w:pageBreakBefore\/>/)
          .map((p) =>
            (p.match(/<w:t[^>]*>[^<]*<\/w:t>/g) ?? [])
              .map((t) => t.replace(/<[^>]+>/g, ''))
              .join(''),
          );
        expect(paginas.filter((p) => !p.trim())).toHaveLength(0);
        expect(paginas.filter((p) => /^MODELO/.test(p.trim())).length).toBeGreaterThan(1);
        const lineas = (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((p) =>
          (p.match(/<w:t[^>]*>[^<]*<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join(''),
        );
        expect(lineas.filter((t) => /^\s+MODELO:/.test(t))).toEqual([]);
      },
    );

    it('QA 14-12: el marco jurídico lleva una viñeta y el nombre completo en cada norma', () => {
      const ctx = contextoFase1();
      ctx.modulos['aspectos-generales']!.datos.normativas = ['CRBV', 'LCP', 'Ley de Salud.'];
      const xml = new PizZip(
        renderizarPlantillaDirecta('cd-condiciones.docx', datosCondiciones(ctx)),
      )
        .file('word/document.xml')!
        .asText();
      for (const norma of [
        'Constitución de la República Bolivariana de Venezuela.',
        'Ley de Contrataciones Públicas.',
        'Ley de Salud.',
      ]) {
        const parrafo = (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).find((p) =>
          p.includes(`>${norma}<`),
        );
        expect(parrafo).toContain('<w:numPr>');
      }
    });

    it('QA 14-12: la línea del RNC sin « .(O …)», recaudos propios en negrita y una sola fuente', () => {
      const ctx = contextoFase1('bienes');
      ctx.modulos['calificacion-legal']!.datos.criterios = [
        ...(ctx.modulos['calificacion-legal']!.datos.criterios as object[]),
        { id: 'propio', nombre: 'Carta de Garantía de Fábrica', activo: true },
      ];
      const buffer = renderizarPlantillaDirecta('cd-condiciones.docx', datosCondiciones(ctx));
      const cond = parrafos(buffer).join('\n');
      expect(cond).toContain('Planilla Resumen o Declaración Jurada de RNC en trámite.');
      expect(cond).not.toContain('.(O');
      const xml = new PizZip(buffer).file('word/document.xml')!.asText();
      expect(xml).toMatch(/<w:b w:val="1"\/>[^]*?>Carta de Garantía de Fábrica</);
      expect(xml).not.toMatch(/Arial Unicode MS|Calibri/);
      ctx.modulos['calificacion-legal']!.datos.permiteDeclaracionRnc = false;
      const sinDj = texto('cd-condiciones.docx', datosCondiciones(ctx));
      expect(sinDj).toContain('Planilla Resumen.');
      expect(sinDj).not.toContain('RNC en trámite');
    });

    it('las Condiciones usan el margen de desviación del expediente', () => {
      const ctx = contextoFase1();
      ctx.modulos['razonabilidad-economica']!.datos.margenDesviacion = 15;
      const cond = texto('cd-condiciones.docx', datosCondiciones(ctx));
      expect(cond).toContain('≤ 15% de desviación');
      expect(cond).toContain('(más de 0% y hasta 15% por encima del Base)');
      expect(cond).toMatch(/Oferta (>|&gt;) 15% superior al Presupuesto Base/);
      expect(cond).not.toContain('≤ 10%');
    });

    it('los textos con formato salen como texto con sus párrafos', () => {
      const ctx = contextoFase1();
      ctx.modulos['actividades-previas']!.datos.hechos = '<p>Primero <b>A</b>.</p><p>Luego B.</p>';
      // La plantilla pone el punto final.
      expect(datosActaInicio(ctx).hechos_causal_cd).toBe('Primero A.\nLuego B');
    });

    it('el acta no repite puntos ni instruye al responsable a sí mismo', () => {
      const ctx = contextoFase1();
      ctx.modulos['actividades-previas']!.datos.hechos = 'Falla del equipo.';
      ctx.invitados[0].capacidadEspecial = 'Taller propio.';
      ctx.invitados[0].justificacion = 'Único proveedor.';
      ctx.modulos['acta-inicio-invitacion']!.datos.funcionario =
        'Lic. Luis Mora · Director de Compras';
      let acta = texto('cd-acta-inicio.docx', datosActaInicio(ctx));
      expect(acta).not.toContain('..');
      expect(acta).toContain('MOTIVACIÓN DEL PROCEDIMIENTO: Falla del equipo. Se ratifica');
      expect(acta).toContain('en su carácter de Director de Compras,');
      expect(acta).not.toContain('Jefe de la Unidad Contratante');
      expect(acta).toContain('Asimismo, esta Unidad Contratante procederá de manera inmediata');
      ctx.modulos['acta-inicio-invitacion']!.datos.funcionario = 'Pedro Pérez, Analista';
      acta = texto('cd-acta-inicio.docx', datosActaInicio(ctx));
      expect(acta).toContain('Asimismo, se instruye a Pedro Pérez, Analista proceder de manera');
    });

    it('las Condiciones nombran la forma de cada garantía y remiten al Anexo II', () => {
      const ctx = contextoFase1('obras');
      const cond = texto('cd-condiciones.docx', datosCondiciones(ctx));
      expect(cond).not.toContain('mediante bajo');
      expect(cond).not.toContain('anteriormente referida');
      expect(cond).not.toContain('Ver Modelo en Anexo III');
      expect(cond).not.toMatch(/\bde de\b/);
      expect(cond).toContain('especificaciones contenidas en el Anexo II.');
      expect(cond).toContain('se entregan como anexo de estas Condiciones');
      expect(cond).toContain('se completan en la Fase 4, al suscribir el contrato');
      expect(cond).not.toContain('000000');
      expect(cond).not.toContain('202_');
      expect(cond).toMatch(/constitución será mediante fianza(?: o retención)?, bajo/);
    });

    it('las retenciones usan el porcentaje de la Fase 1, no uno fijo', () => {
      const ctx = contextoFase1('obras');
      ctx.modulos['aspectos-generales']!.datos.porcentajeGarantiaLaboral = 7;
      const cond = texto('cd-condiciones.docx', datosCondiciones(ctx));
      expect(cond).toContain('retención del veinte por ciento (20%)');
      expect(cond).toContain('retención del siete por ciento (7%)');
      expect(cond).not.toMatch(/diez por ciento \(10%\)|cinco por ciento \(05%\)/);
    });

    it('reconoce los criterios por el id del frontend y no por el nombre de un personalizado', () => {
      const ctx = contextoFase1();
      ctx.modulos['calificacion-legal']!.datos.criterios = [
        { id: 'carta', nombre: 'Carta', activo: true },
        { id: 'lugar', nombre: 'Visita', activo: true },
      ];
      ctx.modulos['calificacion-tecnica']!.datos.criterios = [
        { id: 'experiencia', nombre: 'Experiencia', activo: true },
        {
          id: '0b6f1c1e-1111-4a2b-9c3d-123456789abc',
          nombre: 'Capacidad de experiencia adicional',
          activo: true,
        },
      ];
      const datos = datosCondiciones(ctx);
      expect(datos.mod_carta_manifestacion_voluntad_cd).toBe(true);
      expect(datos.mod_declaracion_conocimiento_lugar_cd).toBe(true);
      expect(datos.experiencia_comprobada_cd).toBe(true);
      expect(datos.capacidad_operativa_cd).toBe(false);
      expect(datos.otro_criterio_calif_tecn_cd).toHaveLength(1);
    });

    it('las cláusulas con marcas _cd se llenan igual que las _au_au', () => {
      const ctx = contextoFase1();
      ctx.modulos['modelo-contrato']!.datos.clauses = [
        {
          order: 1,
          titulo: 'Objeto',
          cuerpoHtml:
            '<p>Objeto: {desc_objeto_contratacion_cd} N° {cod_nomenclatura_proceso_cd}.</p>',
        },
      ];
      expect(datosCondiciones(ctx).clausulas_custom_cd[0].cuerpo_clausula_custom_cd).toBe(
        'Objeto: Adquisición de equipos de laboratorio N° CD-ALC-001-2026.',
      );
    });
  });

  describe.each(['bienes', 'obras'] as const)('escenario %s', (variante) => {
    it.each(DOCUMENTOS.map(([p, , f]) => [p, f]))(
      '%s se llena sin marcas ni datos mal convertidos',
      (plantilla, filas) => {
        const texto = generar(variante, plantilla, filas).join('\n');
        expect(texto).not.toMatch(/\{[#/^]?[\w.]+\}/);
        expect(texto).not.toMatch(/\[object Object\]|undefined|NaN|\btrue\b|\bfalse\b/);
      },
    );

    it('cd-invitacion.docx se llena para cada proveedor', () => {
      const ctx = contextoFase1(variante);
      for (const invitado of ctx.invitados) {
        const texto = parrafos(
          renderizarPlantillaDirecta('cd-invitacion.docx', datosInvitacion(ctx, invitado)),
        ).join('\n');
        expect(texto).toContain(invitado.razonSocial);
        expect(texto).toContain(invitado.correo);
        expect(texto).not.toMatch(/\{[#/^]?[\w.]+\}|\[object Object\]/);
      }
    });
  });

  describe('Actividades Previas', () => {
    it('quita completas las filas que no aplican al objeto ni a la causal', () => {
      const bienes = generar('bienes', 'cd-actividades-previas.docx', true).join('\n');
      expect(bienes).toContain('INEXISTENCIA EN ALMACÉN');
      expect(bienes).toContain('SOPORTE DE EXCLUSIVIDAD');
      expect(bienes).not.toContain('PROYECTO DE INGENIERÍA');
      expect(bienes).not.toContain('JUSTIFICACIÓN FUERA DE PAC');

      const obras = generar('obras', 'cd-actividades-previas.docx', true).join('\n');
      expect(obras).toContain('PROYECTO DE INGENIERÍA (Si aplica): N° PI-2026-5');
      expect(obras).toContain('JUSTIFICACIÓN FUERA DE PAC');
      expect(obras).not.toContain('INEXISTENCIA EN ALMACÉN');
      expect(obras).not.toContain('SOPORTE DE EXCLUSIVIDAD');
    });

    it('lista cada proveedor sugerido en sus propias líneas', () => {
      const lineas = generar('bienes', 'cd-actividades-previas.docx', true);
      expect(lineas).toContain('RIF DEL PROVEEDOR: J-11111111-1');
      expect(lineas).toContain('RIF DEL PROVEEDOR: J-22222222-2');
      expect(lineas.filter((l) => l.startsWith('IDENTIFICACIÓN DEL PROVEEDOR'))).toHaveLength(2);
    });
  });

  describe('montos del presupuesto', () => {
    it('el subtotal va sin IVA y el total le suma el 16 %', () => {
      expect(montosPresupuesto(contextoFase1().presupuesto)).toEqual({
        subtotal: 3005,
        iva: 480.8,
        total: 3485.8,
      });
      const texto = generar('bienes', 'cd-actividades-previas.docx', true).join('\n');
      expect(texto).toContain('Presupuesto Base (Sin IVA): 3.005,00');
      expect(texto).toContain('Presupuesto Base (Con IVA): 3.485,80');
    });

    it('el Punto de Cuenta imputa cada partida una sola vez', () => {
      const texto = generar('bienes', 'cd-punto-cuenta.docx').join('\n');
      expect(texto).toContain('4.04.01, 4.02.06');
      expect(texto).not.toContain('4.04.01, 4.04.01');
    });

    it('los renglones del presupuesto van numerados', () => {
      const datos = datosCondiciones(contextoFase1());
      expect(datos.items_presupuesto_cd.map((i) => i.numero_item_cd)).toEqual(['1', '2', '3']);
    });
  });

  describe('firmas', () => {
    it('el Punto de Cuenta lo firma la Máxima Autoridad o su delegado', () => {
      expect(datosPuntoCuenta(contextoFase1('bienes')).nombre_firmante_cd).toBe('María Gómez');
      expect(datosPuntoCuenta(contextoFase1('obras')).nombre_firmante_cd).toBe('Pedro Díaz');
    });

    it('la Opinión la firman los miembros de la Comisión por área', () => {
      const texto = generar('obras', 'cd-opinion-comision.docx').join('\n');
      for (const nombre of ['Abg. Jurídica', 'Lcda. Económica', 'Ing. Técnica', 'Secretaria']) {
        expect(texto).toContain(nombre);
      }
      expect(texto).toContain('FAVORABLE');
    });
  });

  describe('Condiciones de la Contratación', () => {
    it('los recaudos reconocidos activan su bloque y los demás van como adicionales', () => {
      const datos = datosCondiciones(contextoFase1('bienes'));
      expect(datos.mod_copia_rif_vigente_cd).toBe(true);
      expect(datos.mod_certificado_rnc_cd).toBe(true);
      expect(datos.mod_carta_manifestacion_voluntad_cd).toBe(true);
      expect(datos.mod_ci_rep_legal_cd).toBe(false);
      expect(datos.sustituto_dj_certificado_rnc_cd).toBe(true);
      expect(datos.sustituto_dj_rif_vigente_cd).toBe(false);
      expect(datos.desc_otro_recaudo_sobre1_cd).toEqual([
        { desc_otro_recaudo_sobre1_cd: 'Constancia municipal' },
      ]);
    });

    it('el modelo de declaración del RIF se dirige a la Unidad Contratante', () => {
      const t = texto('cd-condiciones.docx', {
        ...datosCondiciones(contextoFase1('bienes')),
        sustituto_dj_rif_vigente_cd: true,
      });
      expect(t).toContain('para que la Unidad Contratante proceda a su verificación digital');
      expect(t).not.toMatch(/Comisión de\s+Contrataciones/);
    });

    it('los criterios financieros y técnicos predeterminados y los personalizados', () => {
      const datos = datosCondiciones(contextoFase1('bienes'));
      expect(datos.integridad_capital_cd).toBe(true);
      expect(datos.suficiencia_capacidad_cd).toBe(false);
      expect(datos.otro_criterio_calif_finan_cd).toEqual([
        {
          aspecto_evaluar_finan_cd: 'Liquidez',
          definicion_tecnica_finan_cd: 'Activo / pasivo',
          criterio_aprobacion_finan_cd: 'Mayor a 1',
        },
      ]);
      expect(datos.capacidad_operativa_cd).toBe(true);
      expect(datos.otro_criterio_calif_tecn_cd).toEqual([]);
    });

    it('la emergencia, la moneda, el CRS y las garantías siguen a los datos', () => {
      const bienes = datosCondiciones(contextoFase1('bienes'));
      expect(bienes.aplica_emergencia_cd).toBe(false);
      expect(bienes.moneda_nacional_cd).toBe(true);
      expect(bienes.aplica_crs_cd).toBe(false);
      expect(bienes.poliza_responsabilidad_civil_cd).toBe(false);

      const obras = datosCondiciones(contextoFase1('obras'));
      expect(obras.aplica_emergencia_cd).toBe(true);
      expect(obras.moneda_diferente_cd).toBe(true);
      expect(obras.aplica_crs_cd).toBe(true);
      expect(obras.retencion_fianza_laboral_cd).toBe(true);
      expect(obras.monto_responsabilidad_civil_bs_letras_cd).toBe('CINCUENTA MIL');
    });

    it('las cláusulas salen en mayúscula, numeradas y con el dato del expediente', () => {
      const [primera, segunda] = datosCondiciones(contextoFase1()).clausulas_custom_cd;
      expect(primera.num_clausula_custom_cd).toBe('PRIMERA');
      expect(primera.titulo_clausula_custom_cd).toBe('OBJETO');
      expect(primera.cuerpo_clausula_custom_cd).toBe(
        'El objeto es Adquisición de equipos de laboratorio.',
      );
      // El monto del contrato aún no existe en la Fase 1: queda la línea para llenar.
      expect(segunda.cuerpo_clausula_custom_cd).toContain(SIN_DATO);
    });
  });

  describe('Acta de Inicio e Invitación', () => {
    it('el acta lleva la fecha en texto extendido y las condiciones de cada proveedor', () => {
      const datos = datosActaInicio(contextoFase1());
      expect(datos.fec_suscripcion_acta_cd).toBe('15 días del mes de noviembre del año 2026');
      expect(datos.proveedores_sugeridos_cd[1].condiciones_capacidad_proveedor_sugerido_cd).toBe(
        'Taller certificado',
      );
    });

    it('la invitación arma el lapso de aclaratorias y se fecha con el acta', () => {
      const ctx = contextoFase1();
      const datos = datosInvitacion(ctx, ctx.invitados[0]);
      expect(datos.lapso_aclaratorias_cd).toBe('del 16/11/2026 al 18/11/2026');
      expect(datos.fec_envio_invitacion_cd).toBe('15/11/2026');
    });
  });

  describe('reporte QA del 10/12', () => {
    it('OBS-97: la hora límite de entrega va con a. m./p. m.', () => {
      const ctx = contextoFase1();
      expect(datosInvitacion(ctx, ctx.invitados[0]).hora_limite_entrega_oferta_cd).toBe(
        '10:00 a. m.',
      );
      const condiciones = generar('bienes', 'cd-condiciones.docx').join('\n');
      expect(condiciones).toContain('Hora: 10:00 a. m.');
      expect(condiciones).not.toContain('a. m..');
    });

    it('OBS-111: el Punto de Cuenta separa a los proveedores sugeridos', () => {
      const texto = generar('bienes', 'cd-punto-cuenta.docx').join('\n');
      expect(texto).toMatch(/\(RIF: [^)]+\) y [^ (]/);
      expect(texto).not.toMatch(/\(RIF: [^)]+\)[A-Z]/);
    });

    it('OBS-93 y OBS-94: solvencia laboral como declaración jurada y recaudos con guion', () => {
      const texto = generar('bienes', 'cd-condiciones.docx').join('\n');
      expect(texto).toContain('- Declaración Jurada de Solvencia Laboral.');
      expect(texto).not.toContain('Certificado de Solvencia Laboral');
      expect(texto).toContain('- Constancia municipal.');
    });
  });
});
