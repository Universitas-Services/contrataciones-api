import type { ContratacionDirectaInvitado } from '@prisma/client';
import { objeto, type EtapaDirecta, type EvaluacionDirecta } from '../contratacion-directa.reglas';
import type { ContextoDirecta } from './contexto-directa';
import { fechaTexto } from './contexto-directa';
import {
  bs,
  cadena,
  cedula,
  comunes,
  datosDe,
  designacion,
  fecha,
  firmante,
  horaDoce,
  largo,
  montosPresupuesto,
  sinPunto,
  txt,
} from './fase1-documentos.mapper';
import { SIN_DATO } from './plantilla-directa';

/**
 * Datos de los tres documentos del desierto de la Fase 2 de Contratación Directa,
 * según la pestaña "Automatización 2" de la documentación.
 */

/** Texto literal de cada numeral del Artículo 113 de la LCP, como lo cita la plantilla. */
export const CAUSALES_ART_113: Record<number, string> = {
  1: 'Ninguna oferta haya sido presentada',
  2: 'Todas las ofertas resulten rechazadas o los oferentes descalificados, de conformidad con lo establecido en las condiciones de la contratación',
  3: 'Esté suficientemente justificado que de continuar el procedimiento podría causarse perjuicio al contratante',
};

const ESTATUS_ETAPA: Record<EtapaDirecta, string> = {
  LEGAL: 'DESCALIFICADO EN FASE LEGAL (Art. 66.12 LCP)',
  FINANCIERA: 'DESCALIFICADO EN FASE FINANCIERA (Art. 67 RLCP)',
  TECNICA: 'DESCALIFICADO EN FASE DE IDONEIDAD TÉCNICA (Art. 68 RLCP)',
  ECONOMICA: 'OFERTA RECHAZADA EN DETERMINACIÓN DE RAZONABILIDAD ECONÓMICA (Art. 21 Normas SUNAI)',
};
const ORDEN_ETAPAS: EtapaDirecta[] = ['LEGAL', 'FINANCIERA', 'TECNICA', 'ECONOMICA'];

export interface DesiertoFase2Guardado {
  causal: number;
  justificacion: string;
  informe: { numero: string; fecha: string };
  resolucion: { numero: string; fecha: string };
  /** Sin oficio con la causal 1: nadie presentó oferta (Mariana, 09/12). */
  notificacion: { numero: string; fecha: string } | null;
}

const porcentaje = (valor: unknown) => bs(Number(valor));

function montoOferta(invitado: ContratacionDirectaInvitado): number | null {
  const monto = Number(objeto(invitado.recepcion).monto);
  return Number.isFinite(monto) && monto > 0 ? monto : null;
}

/** Observaciones de una etapa: la general o, si no hay, las de cada criterio. */
function observacionesDe(dictamen: Record<string, unknown> | undefined): string {
  if (!dictamen) return '';
  const general = cadena(dictamen.observaciones).trim();
  if (general) return general;
  return Object.values(objeto(dictamen.observacionesCriterio))
    .map((v) => cadena(v).trim())
    .filter(Boolean)
    .join('; ');
}

/**
 * Estatus legible y motivo de la descalificación de un oferente, tomados de la
 * primera etapa que no cumplió (documentación, regla global 2 del desierto).
 */
export function motivoDescalificacion(ctx: ContextoDirecta, invitado: ContratacionDirectaInvitado) {
  const evaluacion = objeto(invitado.evaluacion) as EvaluacionDirecta;
  const etapa = ORDEN_ETAPAS.find((e) => evaluacion[e]?.resultado === 'NO_CUMPLE');
  if (!etapa) {
    const motivo = observacionesDe(Object.values(evaluacion).find(Boolean));
    return {
      estatus_evaluacion_legible_cd: 'DESCALIFICADO',
      motivo_consolidado_descalificacion_cd: motivo ? sinPunto(largo(motivo)) : SIN_DATO,
    };
  }
  const dictamen = evaluacion[etapa]!;
  let motivo = '';
  if (etapa === 'ECONOMICA') {
    const razones: string[] = [];
    const gastos = Number(dictamen.gastosAdministrativos);
    const utilidad = Number(dictamen.utilidadNeta);
    if (gastos > 12.5) {
      razones.push(
        `Excedió el límite legal máximo de Gastos Administrativos (Ofertó: ${porcentaje(gastos)}% vs. tope legal de 12,50%).`,
      );
    }
    if (utilidad > 30) {
      razones.push(
        `Excedió el límite legal máximo de Utilidad Neta (Ofertó: ${porcentaje(utilidad)}% vs. tope legal de 30,00%).`,
      );
    }
    const margen = Number(datosDe(ctx, 'razonabilidad-economica').margenDesviacion ?? 0);
    const presupuesto = montosPresupuesto(ctx.presupuesto).total;
    const oferta = montoOferta(invitado);
    if (oferta != null && presupuesto > 0 && oferta > presupuesto * (1 + margen / 100) + 0.005) {
      razones.push(
        `El monto ofertado (Bs. ${bs(oferta)}) supera el margen máximo de desviación aceptable (${porcentaje(margen)}%) respecto al Presupuesto Base estimado (Bs. ${bs(presupuesto)}).`,
      );
    }
    motivo = razones.join(' ');
  }
  motivo ||= observacionesDe(dictamen);
  return {
    estatus_evaluacion_legible_cd: ESTATUS_ETAPA[etapa],
    motivo_consolidado_descalificacion_cd: motivo ? sinPunto(largo(motivo)) : SIN_DATO,
  };
}

const normalizado = (valor: string) =>
  valor.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * "Director General de Alcaldía X", salvo que el cargo ya nombre al ente: con
 * "Gobernador del Estado Miranda" y "Gobernación del Estado Miranda" no se repite.
 * Se compara el nombre completo o, sin su primera palabra, la jurisdicción
 * ("del Estado Miranda"), si tiene al menos tres palabras.
 */
export function cargoConEnte(cargo: string, ente: string | null | undefined): string {
  // Sin ente o sin cargo queda igual que antes: "<cargo> de <ente>", con el faltante a la vista.
  const nombre = ente?.trim() || SIN_DATO;
  if (nombre === SIN_DATO || cargo === SIN_DATO) return `${cargo} de ${nombre}`;
  const c = normalizado(cargo);
  const e = normalizado(nombre);
  const jurisdiccion = e.split(' ').slice(1);
  const yaLoNombra =
    c.includes(e) || (jurisdiccion.length >= 3 && c.includes(jurisdiccion.join(' ')));
  return yaLoNombra ? cargo : `${cargo} de ${nombre}`;
}

/** Quien firma por el ente: la Máxima Autoridad o su delegado. */
export function firmanteCd(ctx: ContextoDirecta) {
  const f = firmante(ctx);
  return {
    nombre_firmante_cd: f.nombre,
    cedula_firmante_cd: f.cedula,
    cargo_firmante_cd: f.cargo,
    cargo_firmante_ente_cd: cargoConEnte(f.cargo, ctx.ente.nombre),
    designacion_firmante_cd: f.designacion,
  };
}

/** Variables de la declaratoria que comparten los tres documentos. */
function comunesDesierto(ctx: ContextoDirecta, desierto: DesiertoFase2Guardado) {
  const { causal } = desierto;
  const uc = ctx.unidadContratante;
  return {
    ...comunes(ctx),
    ...firmanteCd(ctx),
    cedula_respo_unidad_contratante: cedula(uc?.cedula),
    datos_designacion_unidad_contratante: designacion(uc?.designacion),
    numeral_causal_desierto_cd: String(causal),
    causal_declaratoria_desierto_cd: CAUSALES_ART_113[causal] ?? SIN_DATO,
    justificacion_declaratoria_desierto_cd: sinPunto(largo(desierto.justificacion)),
    es_desierto_causal_1_cd: causal === 1,
    es_desierto_causal_2_cd: causal === 2,
    es_desierto_causal_3_cd: causal === 3,
    num_informe_desierto_cd: txt(desierto.informe.numero),
    fec_informe_desierto_cd: fecha(desierto.informe.fecha),
    num_resolucion_desierto_fase2_cd: txt(desierto.resolucion.numero),
    num_notificacion_desierto_fase2_cd: txt(desierto.notificacion?.numero),
  };
}

const recibida = (i: ContratacionDirectaInvitado) => i.estadoRecepcion === 'RECIBIDA';

/** Informe de Recomendación de Declaratoria de Desierto (F2-1). */
export function datosInformeDesierto(ctx: ContextoDirecta, desierto: DesiertoFase2Guardado) {
  const acta = datosDe(ctx, 'acta-inicio-invitacion');
  const ofertas = ctx.participantes.filter(recibida);
  const evaluados = ofertas.length ? ofertas : ctx.participantes;
  // OBS-103: «Dentro del lapso establecido» solo si cada oferta se recibió entre el envío de la
  // invitación y el cierre de ofertas; si no, «Se recibió propuesta…».
  const dia = (valor: unknown) => cadena(valor).slice(0, 10);
  const desde = dia(acta.fechaEnvioInvitacion ?? acta.fechaActa);
  const hasta = dia(acta.fechaCierreOfertas);
  const enLapso = (i: ContratacionDirectaInvitado) => {
    const recibidaEl = dia(objeto(i.recepcion).fecha);
    return !!recibidaEl && (!desde || recibidaEl >= desde) && (!hasta || recibidaEl <= hasta);
  };
  return {
    ...comunesDesierto(ctx, desierto),
    ofertas_en_lapso_cd: ofertas.length > 0 && ofertas.every(enLapso),
    // OBS-109: en la Causal 3 sin ofertas no se citan «las actuaciones de los participantes».
    hay_ofertas_recibidas_cd: ofertas.length > 0,
    fec_suscripcion_acta_cd: fecha(acta.fechaActa),
    // Sin un campo propio, la invitación se fecha con el acta, que es cuando se emite.
    fec_envio_invitacion_cd: fecha(acta.fechaEnvioInvitacion ?? acta.fechaActa),
    fec_limite_entrega_oferta_cd: fecha(acta.fechaCierreOfertas),
    fec_recepcion_oferta_cd: fecha(acta.fechaCierreOfertas),
    hora_limite_entrega_oferta_cd: horaDoce(acta.horaCierreOfertas) || SIN_DATO,
    lugar_recepcion_oferta_cd: txt(sinPunto(cadena(acta.lugarRecepcion))),
    proveedores_invitados_sin_oferta_cd: ctx.participantes
      .filter((i) => !recibida(i))
      .map((i) => {
        const motivo = cadena(objeto(i.recepcion).motivo).trim();
        return {
          nombre_proveedor_sugerido_cd: txt(i.razonSocial),
          rif_proveedor_sugerido_cd: txt(i.rif),
          motivo_no_oferta_cd: motivo ? sinPunto(largo(motivo)) : 'No consignó respuesta',
        };
      }),
    oferentes_descalificados_cd: ofertas.map((i) => {
      const monto = montoOferta(i);
      return {
        nombre_proveedor_oferente_cd: txt(i.razonSocial),
        rif_proveedor_oferente_cd: txt(i.rif),
        monto_oferta_bs_cd: monto == null ? SIN_DATO : bs(monto),
        ...motivoDescalificacion(ctx, i),
      };
    }),
    oferentes_evaluados_cd: evaluados.map((i, n) => ({
      nombre_proveedor_oferente_cd: txt(i.razonSocial),
      rif_proveedor_oferente_cd: txt(i.rif),
      separador_cd: n < evaluados.length - 1 ? '; ' : '',
    })),
  };
}

/** Acto Motivado de Resolución de Declaratoria de Desierto (F2-2). */
export function datosResolucionDesierto(ctx: ContextoDirecta, desierto: DesiertoFase2Guardado) {
  return {
    ...comunesDesierto(ctx, desierto),
    // "a los …" en el encabezado y en el cierre.
    fec_resolucion_desierto_fase2_cd: fechaTexto(desierto.resolucion.fecha),
  };
}

/**
 * Destinatarios del oficio: todos los invitados con la causal 1; con las causales 2 y 3,
 * quienes ofertaron. Si con la causal 3 nadie ofertó, se notifica a todos los invitados.
 */
export function destinatariosDesierto(ctx: ContextoDirecta, causal: number) {
  const ofertas = ctx.participantes.filter(recibida);
  return causal === 1 || !ofertas.length ? ctx.participantes : ofertas;
}

/** Oficio de Notificación de Desierto (F2-3), uno por destinatario. */
export function datosNotificacionDesierto(
  ctx: ContextoDirecta,
  desierto: DesiertoFase2Guardado,
  invitado: ContratacionDirectaInvitado,
) {
  return {
    ...comunesDesierto(ctx, desierto),
    fec_resolucion_desierto_fase2_cd: fecha(desierto.resolucion.fecha),
    fec_notificacion_desierto_fase2_cd: fecha(desierto.notificacion?.fecha),
    representante_proveedor_sugerido_cd: txt(invitado.representante),
    nombre_proveedor_sugerido_cd: txt(invitado.razonSocial),
    rif_proveedor_sugerido_cd: txt(invitado.rif),
    ...(desierto.causal === 2
      ? motivoDescalificacion(ctx, invitado)
      : { estatus_evaluacion_legible_cd: '', motivo_consolidado_descalificacion_cd: '' }),
  };
}
