import PizZip from 'pizzip';
import { renderizarPlantillaDirecta, SIN_DATO } from './plantilla-directa';
import {
  datosActaInicio,
  datosActividadesPrevias,
  datosCondiciones,
  datosInvitacion,
  datosOpinionComision,
  datosPuntoCuenta,
  datosRemisionComision,
  montosPresupuesto,
} from './fase1-documentos.mapper';
import { contextoFase1 } from './fase1-documentos.fixture';

/** Párrafos de un Word generado, en texto plano. */
function parrafos(buffer: Buffer): string[] {
  const xml = new PizZip(buffer).file('word/document.xml')!.asText();
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((p) =>
    (p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join(''),
  );
}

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

describe('Documentos de la Fase 1 de Contratación Directa', () => {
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
});
