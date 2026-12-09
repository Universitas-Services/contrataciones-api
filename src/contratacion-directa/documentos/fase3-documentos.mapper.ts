import { porcentajeEnLetras } from '../../common/utils/numero-a-letras.util';
import type { ContratacionDirectaInvitado } from '@prisma/client';
import { objeto, type EvaluacionDirecta } from '../contratacion-directa.reglas';
import type { DocumentoEmitidoFase3Directa } from '../fase3.documentos';
import type {
  DictamenDirectaDto,
  DocumentoFase3DirectaDto,
  TipoDocumentoFase3Directa,
} from '../fase3.dto';
import {
  decimal,
  fechaTexto,
  montoDoble,
  ordinal,
  plazoTexto,
  type ContextoDirecta,
} from './contexto-directa';
import {
  bs,
  cadena,
  cedula,
  comunes,
  datosDe,
  datosOpinionComision,
  designacion,
  fecha,
  largo,
  si,
  sinPunto,
  txt,
} from './fase1-documentos.mapper';
import { firmanteCd, motivoDescalificacion } from './fase2-documentos.mapper';
import { SIN_DATO } from './plantilla-directa';

/**
 * Datos de los cinco documentos de la Fase 3 de Contratación Directa, según las
 * "Automatizaciones Fase 3 CD" de la documentación.
 *
 * Los bloques que en la plantilla repiten datos de un oferente (oferente único,
 * adjudicación total) se envían como una lista de un elemento: docxtemplater toma
 * esos datos dentro del bloque y deja la raíz para lo que es del expediente.
 */

/** Plantilla de cada documento de la Fase 3. */
export const PLANTILLAS_FASE3_DIRECTA: Record<TipoDocumentoFase3Directa, string> = {
  informe: 'cd-f3-informe-verificacion.docx',
  remision: 'cd-f3-remision-comision.docx',
  opinion: 'cd-f3-opinion-comision.docx',
  resolucion: 'cd-f3-resolucion-adjudicacion.docx',
  notificacion: 'cd-f3-notificacion-adjudicacion.docx',
};

/** Documento de la Fase 3 que se emite o ya se emitió, con lo que capturó el usuario. */
export type DocumentoFase3Doc = Pick<
  DocumentoEmitidoFase3Directa,
  'tipo' | 'numero' | 'fecha' | 'evaluacionId' | 'sentido'
> & { datos?: DocumentoFase3DirectaDto };

const RNC_TEXTO = {
  HABILITADO: 'Inscrito y Habilitado',
  EN_TRAMITE: 'En trámite (presentó declaración jurada)',
} as const;
const RNC_ESTATUS = {
  HABILITADO: 'HABILITADO',
  EN_TRAMITE: 'EN TRÁMITE (declaración jurada, Art. 48 LCP)',
} as const;
const RNC_SIN_VENCIMIENTO =
  'No aplica: inscripción en trámite con declaración jurada (Art. 48 LCP)';
const OPINION_EN_TRAMITE = 'EN TRÁMITE DE EMISIÓN PREVIA A LA ADJUDICACIÓN';
const NO_VERIFICADO = 'No aplica (descalificada en la evaluación)';

interface Oferente {
  invitado: ContratacionDirectaInvitado;
  evaluacionId: string;
  monto: number | null;
  calificado: boolean;
  dictamen: DictamenDirectaDto | null;
}

const recibida = (i: ContratacionDirectaInvitado) => i.estadoRecepcion === 'RECIBIDA';
/** Porcentaje como lo escribe la Fase 1: "20" o "12,50". */
export const pct = (valor: number | null) =>
  valor == null ? SIN_DATO : Number.isInteger(valor) ? String(valor) : bs(valor);
const cumple = (valor: boolean) => (valor ? 'CUMPLE' : 'NO CUMPLE');
const tasa = (valor: number | null) =>
  valor == null
    ? SIN_DATO
    : new Intl.NumberFormat('es-VE', {
        minimumFractionDigits: 4,
        maximumFractionDigits: 4,
      }).format(valor);

/** Quienes ofertaron: primero los calificados por monto y prelación, luego el resto. */
export function oferentesFase3(ctx: ContextoDirecta): Oferente[] {
  const dictamenes = ctx.fase3.dictamenes as Record<string, DictamenDirectaDto | undefined>;
  const lista = ctx.participantes.filter(recibida).map((invitado) => {
    const monto = Number(objeto(invitado.recepcion).monto);
    const evaluacionId = invitado.evaluacionId ?? invitado.id;
    return {
      invitado,
      evaluacionId,
      monto: Number.isFinite(monto) && monto > 0 ? monto : null,
      calificado: invitado.resultado === 'CALIFICADO',
      dictamen: dictamenes[evaluacionId] ?? null,
    };
  });
  return lista.sort(
    (a, b) =>
      Number(b.calificado) - Number(a.calificado) ||
      (a.monto ?? Infinity) - (b.monto ?? Infinity) ||
      (a.invitado.prelacion ?? Infinity) - (b.invitado.prelacion ?? Infinity),
  );
}

/** Garantías del expediente: los porcentajes de la Fase 1 y si se retienen. */
export function garantias(ctx: ContextoDirecta) {
  const ag = datosDe(ctx, 'aspectos-generales');
  const fp = ctx.fasePreparatoria ?? {};
  const laboral = si(ag.requiereGarantiaLaboral) || fp.requiereGarantiaLaboral === true;
  return {
    fiel: decimal(ag.porcentajeFielCumplimiento ?? fp.porcentajeFielCumplimiento),
    laboral: laboral ? decimal(ag.porcentajeGarantiaLaboral ?? fp.porcentajeGarantiaLaboral) : null,
    requiereLaboral: laboral,
    retencionFiel: si(ag.retencionFielCumplimiento) || fp.retencionFielCumplimiento === true,
    retencionLaboral:
      laboral && (si(ag.retencionFianzaLaboral) || fp.retencionFianzaLaboral === true),
    mantenimiento: decimal(ag.porcentajeMantenimiento ?? fp.porcentajeMantenimientoOferta),
  };
}

/** Dictamen de la oferta frente al presupuesto con IVA y el margen aceptable. */
function dictamenMercado(ctx: ContextoDirecta, desviacion: number | null) {
  if (desviacion == null) return SIN_DATO;
  const margen = Number(datosDe(ctx, 'razonabilidad-economica').margenDesviacion ?? 0);
  if (desviacion <= 0) return 'ÓPTIMO';
  return desviacion <= margen ? 'ACEPTABLE' : 'RECHAZADO';
}

/** Lo que las plantillas dicen de cada oferente evaluado. */
function datosOferente(ctx: ContextoDirecta, o: Oferente) {
  const evaluacion = objeto(o.invitado.evaluacion) as EvaluacionDirecta;
  const legal: Record<string, unknown> = evaluacion.LEGAL ?? {};
  const economica: Record<string, unknown> = evaluacion.ECONOMICA ?? {};
  const rnc = (o.dictamen?.rnc ?? legal.rnc) as keyof typeof RNC_TEXTO | undefined;
  const acta = datosDe(ctx, 'acta-inicio-invitacion');
  const gastos = decimal(economica.gastosAdministrativos);
  const utilidad = decimal(economica.utilidadNeta);
  const exigeMantenimiento = (garantias(ctx).mantenimiento ?? 0) > 0;
  const d = o.dictamen;
  const sinAdjudicar =
    d && !d.adjudicado ? `No adjudicado: ${sinPunto(largo(d.causaNoAdjudicacion))}` : '';
  const noAplica = o.calificado
    ? 'Verificado en la calificación técnica de la Fase 2'
    : 'No aplica (descalificado en la evaluación)';
  return {
    nombre_proveedor_oferente_cd: txt(o.invitado.razonSocial),
    rif_proveedor_oferente_cd: txt(o.invitado.rif),
    // A una descalificada puede faltarle el RNC: el documento final no deja el dato en blanco.
    habilitado_tramite_rnc: rnc ? RNC_TEXTO[rnc] : o.calificado ? SIN_DATO : NO_VERIFICADO,
    estatus_rnc_cd: rnc ? RNC_ESTATUS[rnc] : o.calificado ? SIN_DATO : NO_VERIFICADO,
    fec_vencimiento_rnc_cd:
      rnc === 'EN_TRAMITE'
        ? RNC_SIN_VENCIMIENTO
        : legal.fechaVigenciaRnc || o.calificado
          ? fecha(legal.fechaVigenciaRnc)
          : NO_VERIFICADO,
    fec_verificacion_rnc_cd: fecha(acta.fechaVerificacionRnc ?? objeto(o.invitado.recepcion).fecha),
    estatus_evaluacion: o.calificado
      ? 'CALIFICADO'
      : motivoDescalificacion(ctx, o.invitado).estatus_evaluacion_legible_cd,
    monto_oferta_bs_cd: o.monto == null ? SIN_DATO : bs(o.monto),
    // La plantilla pone el punto después de estos textos.
    certifica_especificaciones_cd: d?.adjudicado
      ? sinPunto(largo(d.cumplimientoTecnico))
      : sinAdjudicar || noAplica,
    capacidad_operativa_real_cd: d?.adjudicado ? sinPunto(largo(d.capacidadOperativa)) : noAplica,
    valida_garantia_mantenimiento_cd: !exigeMantenimiento
      ? 'NO EXIGIDA'
      : d?.adjudicado
        ? largo(d.validacionGarantia)
        : noAplica,
    porcentaje_gastos_admin_ofertado_cd: gastos == null ? SIN_DATO : bs(gastos),
    eval_razonabilidad_gastos_admin_cd: gastos == null ? SIN_DATO : cumple(gastos <= 12.5),
    porcentaje_utilidad_neta_ofertado_cd: utilidad == null ? SIN_DATO : bs(utilidad),
    eval_razonabilidad_utilidad_cd: utilidad == null ? SIN_DATO : cumple(utilidad <= 30),
    dictamen_mercado_razonabilidad_cd: dictamenMercado(ctx, decimal(economica.desviacion)),
  };
}

/** Números de renglón (1, 2, …) en el orden del presupuesto. */
export function numerosRenglon(ctx: ContextoDirecta, ids: string[]) {
  const numeros = ctx.presupuesto
    .map((item, i) => (item.id && ids.includes(item.id) ? i + 1 : 0))
    .filter(Boolean);
  return numeros.length ? numeros.join(', ') : SIN_DATO;
}

/** Lo adjudicado a un oferente: montos, renglones, plazo, garantías y reservas. */
function datosAdjudicado(ctx: ContextoDirecta, o: Oferente, oferentes: Oferente[]) {
  const d = o.dictamen!;
  const g = garantias(ctx);
  const monto = d.montoBs ?? null;
  const fiel = montoDoble(monto != null && g.fiel != null ? (monto * g.fiel) / 100 : null);
  const laboral = montoDoble(
    d.manoObraBs != null && g.laboral != null ? (d.manoObraBs * g.laboral) / 100 : null,
  );
  const ids = d.itemIds ?? [];
  const porEvaluacion = new Map(oferentes.map((x) => [x.evaluacionId, x]));
  const [segunda, tercera] = (d.reservas ?? []).map((id) => porEvaluacion.get(id));
  const montoBs = monto == null ? SIN_DATO : bs(monto);
  const partidas = d.partidas?.length ? d.partidas.join(', ') : SIN_DATO;
  const plazo = plazoTexto(d.plazoDias, d.plazoTipo);
  const representante = txt(o.invitado.representante);
  return {
    nombre_proveedor_adjudicado_cd: txt(o.invitado.razonSocial),
    rif_proveedor_adjudicado_cd: txt(o.invitado.rif),
    representante_proveedor_adjudicado_cd: representante,
    // La plantilla de la notificación escribe la marca con "C" mayúscula.
    representante_proveedor_adjudicado_Cd: representante,
    correo_proveedor_adjudicado_cd: txt(o.invitado.correo),
    monto_adjudicado_total_cd: montoBs,
    monto_adjudicado_parcial_cd: montoBs,
    monto_total_adjudicado_bs_cd: montoBs,
    partidas_adjudicadas_total_cd: partidas,
    partidas_adjudicadas_parcial_cd: partidas,
    plazo_ejecucion_oferta_ganadora_cd: plazo,
    plazo_ejecucion_oferta_parcial_cd: plazo,
    cantidad_renglones_parcial_cd: numerosRenglon(ctx, ids),
    alcance_adjudicacion_parcial_cd: ctx.presupuesto
      .filter((item) => item.id && ids.includes(item.id))
      .map((item) => item.descripcion)
      .join('; '),
    // Adjudicación parcial: detalle por renglón para la notificación y el contrato.
    renglones_adjudicados_cd: ctx.presupuesto
      .map((item, i) => ({ item, numero: i + 1 }))
      .filter(({ item }) => item.id && ids.includes(item.id))
      .map(({ item, numero }) => ({
        num_renglon_cd: String(numero),
        desc_renglon_cd: txt(item.descripcion),
        cantidad_renglon_cd: String(item.cantidad ?? '').replace('.', ',') || SIN_DATO,
        unidad_renglon_cd: txt(item.unidad),
        partida_renglon_cd: txt(item.partida),
      })),
    monto_fiel_cumplimiento_bs_cd: fiel.bs,
    monto_fiel_cumplimiento_bs_letras_cd: fiel.letras,
    monto_garantia_laboral_bs_cd: laboral.bs,
    monto_garantia_laboral_bs_letras_cd: laboral.letras,
    // Reservas del lote: si no hay, la plantilla oculta las líneas de prelación.
    es_multiples_oferentes_cd: Boolean(segunda),
    nombre_segunda_opcion_parcial_cd: txt(segunda?.invitado.razonSocial),
    rif_segunda_opcion_parcial_cd: txt(segunda?.invitado.rif),
    oferente_tercera_opcion_parcial_cd: Boolean(tercera),
    nombre_tercera_opcion_parcial_cd: txt(tercera?.invitado.razonSocial),
    rif_tercera_opcion_parcial_cd: txt(tercera?.invitado.rif),
  };
}

/** Busca un documento de la fase: el que se emite ahora o el vigente. */
function buscador(documentos: DocumentoFase3Doc[]) {
  return (tipo: TipoDocumentoFase3Directa) => documentos.find((d) => d.tipo === tipo);
}

/** Todo lo que comparten los cinco documentos de la Fase 3. */
export function datosFase3(ctx: ContextoDirecta, documentos: DocumentoFase3Doc[]) {
  const doc = buscador(documentos);
  const ag = datosDe(ctx, 'aspectos-generales');
  const uc = ctx.unidadContratante;
  const a = ctx.autoridad;
  const g = garantias(ctx);
  const oferentes = oferentesFase3(ctx);
  const calificados = oferentes.filter((o) => o.calificado);
  const adjudicados = calificados.filter((o) => o.dictamen?.adjudicado);
  const total = ctx.caracterAdjudicacion !== 'PARCIAL';
  const informe = doc('informe');
  const opinion = doc('opinion');
  const remision = doc('remision');
  const resolucion = doc('resolucion');

  // Adjudicación total: la primera opción y, en reserva, los demás calificados.
  const ganador = adjudicados[0];
  const reservasTotal = calificados.filter((o) => o !== ganador);
  const [segunda, tercera] = reservasTotal;
  const totalScope = ganador
    ? {
        ...datosOferente(ctx, ganador),
        ...datosAdjudicado(ctx, ganador, oferentes),
        es_multiples_oferentes_cd: Boolean(segunda),
        nombre_segunda_opcion_cd: txt(segunda?.invitado.razonSocial),
        rif_segunda_opcion_cd: txt(segunda?.invitado.rif),
        oferente_tercera_opcion_cd: Boolean(tercera),
        nombre_tercera_opcion_cd: txt(tercera?.invitado.razonSocial),
        rif_tercera_opcion_cd: txt(tercera?.invitado.rif),
      }
    : null;
  const parciales = total
    ? []
    : adjudicados.map((o) => ({
        ...datosOferente(ctx, o),
        ...datosAdjudicado(ctx, o, oferentes),
      }));

  // Renglones que ninguna oferta cubrió (desierto parcial).
  const asignados = new Set(adjudicados.flatMap((o) => o.dictamen?.itemIds ?? []));
  const sinOferta = total
    ? []
    : ctx.presupuesto.filter((item) => item.id && !asignados.has(item.id));
  const hayDesierto = sinOferta.length > 0;
  const hayReservas = total ? Boolean(segunda) : parciales.some((p) => p.es_multiples_oferentes_cd);

  // Numeración del RESUELVE de la resolución (documentación, matriz de ordinales).
  let n = hayReservas ? 3 : 2;
  const numeralDesierto = hayDesierto ? ordinal(n++) : SIN_DATO;

  const sentido = opinion?.sentido ?? opinion?.datos?.sentido;
  return {
    ...comunes(ctx),
    ...firmanteCd(ctx),
    nom_completo_autoridad: txt(a?.nombreCompletoAutoridad),
    cargo_oficial_autoridad: txt(a?.cargoOficialAutoridad),
    cedula_respo_unidad_contratante: cedula(uc?.cedula),
    datos_designacion_unidad_contratante: designacion(uc?.designacion),
    datos_designacion_comision: txt(ctx.comision.designacion),
    tasa_referencial_bcv: tasa(ctx.tasaReferencialBcv),

    supera_umbral_comision_cd: ctx.requiereComision,
    aplica_emergencia_cd: ctx.expediente.numeralCausal === '4',
    aplica_crs_cd: ctx.aplicaCrs,
    porcentaje_responsabilidad_social_cd: txt(ag.porcentajeCrs),
    // Las plantillas escriben el punto después de la marca.
    modalidad_crs_cd: txt(cadena(ag.modalidadCrs).replace(/[\s.]+$/, '')),
    forma_responsabilidad_social_cd: largo(ag.formaCrs).replace(/[\s.]+$/, ''),
    requiere_garantia_laboral_cd: g.requiereLaboral,
    porcentaje_fiel_cumplimiento_cd: pct(g.fiel),
    porcentaje_garantia_laboral_cd: pct(g.laboral),
    // La retención usa el porcentaje cargado en la Fase 1, no uno fijo.
    porcentaje_fiel_cumplimiento_letras_cd: porcentajeEnLetras(g.fiel) ?? SIN_DATO,
    porcentaje_garantia_laboral_letras_cd: porcentajeEnLetras(g.laboral) ?? SIN_DATO,
    retencion_fiel_cumplimiento_cd: g.retencionFiel,
    retencion_garantia_laboral_cd: g.retencionLaboral,

    // Participantes (secciones III y IV del informe)
    es_oferente_unico_cd: oferentes.length === 1 ? [datosOferente(ctx, oferentes[0])] : false,
    es_multiples_oferentes_cd: oferentes.length > 1,
    texto_estructuras_costos_cd:
      calificados.length > 1 ? 'las Estructuras de Costos' : 'la Estructura de Costos',
    oferentes_evaluados_cd: oferentes.map((o, i) => ({
      ...datosOferente(ctx, o),
      separador_cd: i < oferentes.length - 1 ? '; ' : '',
    })),
    // Recaudos, oferta técnica y económica y CRS (secciones IV y V): solo los calificados.
    oferentes_calificados_cd: calificados.map((o, i) => ({
      ...datosOferente(ctx, o),
      separador_cd: i < calificados.length - 1 ? '; ' : '',
    })),

    // Adjudicación
    caracter_adjudicacion_total_cd: total && totalScope ? [totalScope] : false,
    caracter_adjudicacion_parcial_cd: !total,
    oferentes_adjudicados_cd: parciales,
    declaratoria_desierta_parcial_cd: hayDesierto,
    items_sin_ofertas_cd: hayDesierto
      ? numerosRenglon(
          ctx,
          sinOferta.map((i) => i.id!),
        )
      : '',
    motivo_items_sin_ofertas_cd: hayDesierto
      ? largo(informe?.datos?.motivoDesiertoParcial).replace(/[\s.]+$/, '')
      : '',
    numeral_desierto_cd: numeralDesierto,
    numeral_crs_cd: ordinal(n),
    numeral_garantias_cd: ordinal(n + 1),
    numeral_formalizar_contrato_cd: ordinal(n + 2),
    hay_reservas_cd: hayReservas,

    // Singular o plural según cuántas ofertas se evaluaron y cuántos resultaron adjudicados.
    texto_propuestas_evaluadas_cd:
      calificados.length > 1 ? 'las propuestas evaluadas' : 'la propuesta evaluada',
    texto_ofertas_cd: calificados.length > 1 ? 'las ofertas' : 'la oferta',
    texto_adjudicatarios_deberan_cd:
      adjudicados.length > 1 ? 'Los adjudicatarios deberán' : 'El adjudicatario deberá',
    texto_contratos_respectivos_cd:
      adjudicados.length > 1 ? 'de los contratos respectivos' : 'del contrato respectivo',
    texto_al_adjudicatario_cd: adjudicados.length > 1 ? 'a los adjudicatarios' : 'al adjudicatario',
    texto_empresas_adjudicadas_cd:
      adjudicados.length > 1 ? 'las empresas adjudicadas' : 'la empresa adjudicada',
    // La disponibilidad solo se afirma si la Fase 1 registró la certificación.
    hay_certificacion_presupuestaria_cd: Boolean(
      cadena(datosDe(ctx, 'actividades-previas').certificacionPresupuestaria).trim(),
    ),

    // Documentos de la fase
    num_informe_verificacion_cd: txt(informe?.numero),
    fec_informe_recomendacion_cd: fecha(informe?.fecha),
    analisis_comparativo_precio_cd: largo(informe?.datos?.analisisPrecios).replace(/[\s.]+$/, ''),
    justifica_emergencia_cantidades_cd: largo(informe?.datos?.justificacionEmergencia).replace(
      /[\s.]+$/,
      '',
    ),
    num_memorando_remision_cd: txt(remision?.numero),
    fec_memorando_remision_cd: fecha(remision?.fecha),
    // Regla contra el bloqueo circular: el informe se emite antes que la opinión.
    num_opinion_comision_cd: opinion ? txt(opinion.numero) : OPINION_EN_TRAMITE,
    fec_opinion_comision_cd: fecha(opinion?.fecha),
    sentido_opinion_comision_cd: sentido === 'NO_FAVORABLE' ? 'NO FAVORABLE' : 'FAVORABLE',
    sentido_opinion_texto_cd: !opinion
      ? ''
      : sentido === 'NO_FAVORABLE'
        ? ' No Favorable'
        : ' Favorable',
    // Opinión NO FAVORABLE: la Comisión expone sus motivos y la Máxima Autoridad se aparta
    // motivadamente (Arts. 9 y 18.4 LOPA). Los textos definitivos los da Mariana.
    opinion_no_favorable_cd: !!opinion && sentido === 'NO_FAVORABLE',
    motivos_opinion_comision_cd: sinPunto(largo(opinion?.datos?.motivacion)) || SIN_DATO,
    justificacion_apartamiento_cd:
      sinPunto(
        largo(resolucion?.datos?.justificacionApartamiento ?? resolucion?.datos?.motivacion),
      ) || SIN_DATO,
    num_resolucion_adjudicacion_cd: txt(resolucion?.numero),
    justificacion_principios_lcp_cd: largo(resolucion?.datos?.motivacion).replace(/[\s.]+$/, ''),
  };
}

/** Informe de Verificación y Recomendación (F3-1). */
export function datosInformeVerificacion(ctx: ContextoDirecta, documentos: DocumentoFase3Doc[]) {
  return datosFase3(ctx, documentos);
}

/** Oficio de Remisión a la Comisión (F3-2). */
export function datosRemisionFase3(ctx: ContextoDirecta, documentos: DocumentoFase3Doc[]) {
  return datosFase3(ctx, documentos);
}

/** Informe de Opinión Técnica de la Comisión (F3-3), con las firmas de sus miembros. */
export function datosOpinionFase3(ctx: ContextoDirecta, documentos: DocumentoFase3Doc[]) {
  const miembros = datosOpinionComision(ctx);
  const firmas = Object.fromEntries(
    Object.entries(miembros).filter(([clave]) => /^(nom_completo|cedula)_miembro_/.test(clave)),
  );
  return {
    ...datosFase3(ctx, documentos),
    ...firmas,
    justificacion_seleccion_cd: ctx.invitados.length
      ? ctx.invitados.map((i) => `${i.razonSocial}: ${cadena(i.justificacion)}`).join('\n')
      : SIN_DATO,
  };
}

/** Acto Motivado de Resolución de Adjudicación (F3-4). */
export function datosResolucionFase3(ctx: ContextoDirecta, documentos: DocumentoFase3Doc[]) {
  const datos = datosFase3(ctx, documentos);
  const resolucion = buscador(documentos)('resolucion');
  return {
    ...datos,
    // El artículo de prelación solo aparece si alguien quedó en reserva.
    es_multiples_oferentes_cd: datos.hay_reservas_cd,
    fec_resolucion_adjudicacion_cd: fechaTexto(resolucion?.fecha),
  };
}

/** Notificación de Adjudicación (F3-5), una por adjudicatario. */
export function datosNotificacionFase3(
  ctx: ContextoDirecta,
  documentos: DocumentoFase3Doc[],
  evaluacionId: string,
) {
  const oferentes = oferentesFase3(ctx);
  const adjudicado = oferentes.find(
    (o) => o.evaluacionId === evaluacionId && o.dictamen?.adjudicado,
  );
  const notificacion = documentos.find(
    (d) => d.tipo === 'notificacion' && d.evaluacionId === evaluacionId,
  );
  return {
    ...datosFase3(ctx, documentos),
    ...(adjudicado && {
      ...datosOferente(ctx, adjudicado),
      ...datosAdjudicado(ctx, adjudicado, oferentes),
    }),
    fec_notificacion_adjudicacion_cd: fecha(notificacion?.fecha),
  };
}

/** Diccionario de un documento de la Fase 3 según su tipo. */
export function datosDocumentoFase3(
  ctx: ContextoDirecta,
  tipo: TipoDocumentoFase3Directa,
  documentos: DocumentoFase3Doc[],
  evaluacionId?: string,
) {
  switch (tipo) {
    case 'informe':
      return datosInformeVerificacion(ctx, documentos);
    case 'remision':
      return datosRemisionFase3(ctx, documentos);
    case 'opinion':
      return datosOpinionFase3(ctx, documentos);
    case 'resolucion':
      return datosResolucionFase3(ctx, documentos);
    case 'notificacion':
      return datosNotificacionFase3(ctx, documentos, evaluacionId ?? '');
  }
}
