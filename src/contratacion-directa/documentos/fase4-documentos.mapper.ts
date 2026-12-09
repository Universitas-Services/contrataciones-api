import { porcentajeEnLetras } from '../../common/utils/numero-a-letras.util';
import type { DecaimientoFase4, TipoDocumento } from '@prisma/client';
import { textoCausalDecaimiento } from '../../formalizacion-fase4/dto/decaimiento.dto';
import type { DictamenDirectaDto } from '../fase3.dto';
import {
  decimal,
  fechaTexto,
  montoDoble,
  ordinal,
  plazoTexto,
  type ContextoDirecta,
} from './contexto-directa';
import { bs, cadena, cedula, comunes, datosDe, fecha, txt } from './fase1-documentos.mapper';
import { firmanteCd } from './fase2-documentos.mapper';
import { garantias, numerosRenglon, pct } from './fase3-documentos.mapper';
import { SIN_DATO } from './plantilla-directa';

/**
 * Datos del contrato y de los cinco documentos del decaimiento de Contratación
 * Directa, según las "Automatizaciones Fase 4 CD" de la documentación.
 */

export const PLANTILLAS_FASE4_DIRECTA = {
  CONTRATO: 'cd-f4-contrato.docx',
  CERTIFICADO_INCUMPLIMIENTO: 'cd-f4-certificado-incumplimiento.docx',
  RESOLUCION_DECAIMIENTO: 'cd-f4-resolucion-decaimiento.docx',
  NOTIFICACION_DECAIMIENTO: 'cd-f4-notificacion-decaimiento.docx',
  NOTIFICACION_ADJUDICACION_SUBSIGUIENTE: 'cd-f4-notificacion-subsiguiente.docx',
  NOTIFICACION_FIN_PROCEDIMIENTO: 'cd-f4-notificacion-finalizacion.docx',
} as const satisfies Partial<Record<TipoDocumento, string>>;

export type TipoDocumentoCicloDirecta = Exclude<keyof typeof PLANTILLAS_FASE4_DIRECTA, 'CONTRATO'>;

/** El ciclo tal como se guarda; los cerrados sirven para lo heredado por readjudicación. */
export type CicloDirectaDoc = Omit<
  DecaimientoFase4,
  'createdAt' | 'updatedAt' | 'deletedAt' | 'createdBy' | 'updatedBy'
>;

/** Causales que se configuran al vencer un lapso: garantías (5 días) o firma (8 días). */
const CAUSALES_DE_PLAZO = new Set(['NO CONSIGNÓ GARANTÍAS', 'NO FIRMÓ CONTRATO']);

const iso = (valor: Date | null | undefined) => (valor ? valor.toISOString().slice(0, 10) : null);

/** Los ciclos cerrados en que `evaluacionId` asumió lo de otro, del más reciente al más antiguo. */
function readjudicacionesDe(evaluacionId: string, ciclos: CicloDirectaDoc[]) {
  return ciclos
    .filter(
      (c) =>
        c.estado === 'CERRADO' &&
        c.decision === 'SUBSIGUIENTE' &&
        c.subsiguienteEvaluacionId === evaluacionId,
    )
    .sort((a, b) => b.numeroCiclo - a.numeroCiclo);
}

function dictamenDe(ctx: ContextoDirecta, evaluacionId: string) {
  return ctx.fase3.dictamenes[evaluacionId] as DictamenDirectaDto | undefined;
}

function invitadoDe(ctx: ContextoDirecta, evaluacionId: string | null) {
  return evaluacionId ? ctx.participantes.find((p) => p.evaluacionId === evaluacionId) : undefined;
}

/** Partidas de un oferente: las de su dictamen y las de cada infractor al que reemplazó. */
function partidasDe(ctx: ContextoDirecta, evaluacionId: string, ciclos: CicloDirectaDoc[]) {
  const visitados = new Set<string>();
  const recorrer = (id: string): string[] => {
    if (visitados.has(id)) return [];
    visitados.add(id);
    return [
      ...(dictamenDe(ctx, id)?.partidas ?? []),
      ...readjudicacionesDe(id, ciclos).flatMap((c) => recorrer(c.infractorEvaluacionId)),
    ];
  };
  const unicas = [...new Set(recorrer(evaluacionId))];
  if (unicas.length) return unicas.join(', ');
  const delPresupuesto = [...new Set(ctx.presupuesto.map((i) => i.partida).filter(Boolean))];
  return delPresupuesto.length ? delPresupuesto.join(', ') : SIN_DATO;
}

/** Renglones de un oferente en números, más lo que asumió por readjudicación. */
function renglonesDe(ctx: ContextoDirecta, evaluacionId: string, ciclos: CicloDirectaDoc[]) {
  const propios = numerosRenglon(ctx, dictamenDe(ctx, evaluacionId)?.itemIds ?? []);
  const partes = [
    propios === SIN_DATO ? null : propios,
    ...readjudicacionesDe(evaluacionId, ciclos).map((c) => c.alcanceReadjudicacionParcial),
  ].filter((p): p is string => !!p?.trim());
  return partes.length ? partes.join(', ') : SIN_DATO;
}

/** Resolución que adjudicó a un oferente: la de la Fase 3 o la del decaimiento que lo promovió. */
function resolucionAdjudicacion(
  ctx: ContextoDirecta,
  evaluacionId: string,
  ciclos: CicloDirectaDoc[],
) {
  const promocion = readjudicacionesDe(evaluacionId, ciclos)[0];
  if (promocion) {
    return {
      num_resolucion_adjudicacion_cd: txt(promocion.numResolucionDecaimiento),
      fec_resolucion_adjudicacion_cd: fecha(promocion.fechaResolucionDecaimiento),
    };
  }
  const resolucion = ctx.fase3.documentos.find((d) => d.tipo === 'resolucion');
  return {
    num_resolucion_adjudicacion_cd: txt(resolucion?.numero),
    fec_resolucion_adjudicacion_cd: fecha(resolucion?.fecha),
  };
}

/** Ente, órgano de adscripción y firmante que comparten los seis documentos. */
function comunesFase4(ctx: ContextoDirecta) {
  const g = garantias(ctx);
  const ag = datosDe(ctx, 'aspectos-generales');
  const organo = ctx.ente.organoAdscripcion?.trim();
  return {
    ...comunes(ctx),
    ...firmanteCd(ctx),
    rif_ente: txt(ctx.ente.rif),
    dir_fiscal_ente: txt(ctx.enteFiscal.direccionFiscal),
    loc_estado_ente: txt(ctx.enteFiscal.estado),
    nom_unidad_admin_financiera: txt(ctx.enteFiscal.unidadAdminFinanciera),
    tiene_organo_adscripcion_cd: Boolean(organo),
    organo_adscripcion: txt(organo),
    requiere_garantia_laboral_cd: g.requiereLaboral,
    porcentaje_fiel_cumplimiento_cd: pct(g.fiel),
    porcentaje_garantia_laboral_cd: pct(g.laboral),
    // La retención usa el porcentaje cargado en la Fase 1, no uno fijo.
    porcentaje_fiel_cumplimiento_letras_cd: porcentajeEnLetras(g.fiel) ?? SIN_DATO,
    porcentaje_garantia_laboral_letras_cd: porcentajeEnLetras(g.laboral) ?? SIN_DATO,
    retencion_fiel_cumplimiento_cd: g.retencionFiel,
    retencion_garantia_laboral_cd: g.retencionLaboral,
    aplica_crs_cd: ctx.aplicaCrs,
    porcentaje_responsabilidad_social_cd: txt(ag.porcentajeCrs),
    // Las plantillas escriben el punto después de la marca.
    modalidad_crs_cd: txt(cadena(ag.modalidadCrs).replace(/[\s.]+$/, '')),
  };
}

/**
 * Datos de un documento del ciclo de decaimiento. `ciclos` son todos los del
 * expediente: los cerrados dicen qué heredó el infractor de readjudicaciones previas.
 */
export function datosCicloDirecta(
  ctx: ContextoDirecta,
  tipo: TipoDocumentoCicloDirecta,
  ciclo: CicloDirectaDoc,
  ciclos: CicloDirectaDoc[] = [],
) {
  const anteriores = ciclos.filter((c) => c.id !== ciclo.id);
  const g = garantias(ctx);
  const parcial = ciclo.caracterSnapshot === 'PARCIAL';
  const subsiguiente = ciclo.decision === 'SUBSIGUIENTE';
  const infractor = invitadoDe(ctx, ciclo.infractorEvaluacionId);
  const reserva = invitadoDe(ctx, ciclo.subsiguienteEvaluacionId);
  const informe = ctx.fase3.documentos.find((d) => d.tipo === 'informe');

  // Garantía de mantenimiento: solo si la Fase 1 la exigió y el certificado la ordenó.
  const aplicaGarantia = ciclo.aplicaEjecucionGarantiaMantenimiento && (g.mantenimiento ?? 0) > 0;
  const base = aplicaGarantia ? 2 : 1;
  const esCausalPlazo = CAUSALES_DE_PLAZO.has(ciclo.causalDecaimiento ?? '');

  const monto = decimal(parcial ? ciclo.montoReadjudicadoParcialBs : ciclo.montoReadjudicadoBs);
  const fiel = montoDoble(monto != null && g.fiel != null ? (monto * g.fiel) / 100 : null);
  const manoObra = decimal(ciclo.montoManoObraSubsiguiente);
  const laboral = montoDoble(
    manoObra != null && g.laboral != null ? (manoObra * g.laboral) / 100 : null,
  );
  const montoBs = monto == null ? SIN_DATO : bs(monto);
  const partidas = partidasDe(ctx, ciclo.infractorEvaluacionId, anteriores);
  const plazo = plazoTexto(ciclo.plazoEjecucionSubsiguiente, ciclo.plazoTipoSubsiguiente);
  const renglonesAfectados =
    ciclo.renglonesAfectadosDecaimiento?.trim() ||
    renglonesDe(ctx, ciclo.infractorEvaluacionId, anteriores);

  return {
    ...comunesFase4(ctx),
    ...resolucionAdjudicacion(ctx, ciclo.infractorEvaluacionId, anteriores),

    caracter_adjudicacion_total_cd: !parcial,
    caracter_parcial_decaimiento_cd: parcial,
    caracter_adjudicacion_parcial_cd: parcial,
    existe_opcion_subsiguiente_cd: subsiguiente,
    no_existe_opcion_subsiguiente_cd: !subsiguiente,
    aplica_ejecucion_garantia_mantenimiento_cd: aplicaGarantia,
    // Solo las causales de plazo certifican lapsos vencidos; un desistimiento puede
    // certificarse antes de que venzan (documentación, p. 260).
    es_causal_plazo_cd: esCausalPlazo,
    numeral_hechos_certificado_cd: esCausalPlazo ? '3.' : 'II.',

    // Numeración del RESUELVE: el SEGUNDO es la ejecución de la garantía, si aplica.
    numeral_accion_principal_decaimiento_cd: ordinal(base + 1),
    numeral_garantias_decaimiento_cd: ordinal(base + 2),
    numeral_reinicio_decaimiento_cd: ordinal(base + 2),
    numeral_notificacion_decaimiento_cd: ordinal(base + 3),
    numeral_snc_decaimiento_cd: ordinal(base + 4),
    numeral_snc_oficio_cd: aplicaGarantia ? '2.' : '1.',

    // Paso 1: certificado
    num_certificacion_incumplimiento_cd: txt(ciclo.numCertificacionIncumplimiento),
    fecha_certificacion_incumplimiento_cd: fecha(ciclo.fechaCertificacionIncumplimiento),
    fecha_notificacion_adjudicacion_incumplidor_cd: fecha(
      ciclo.fechaNotificacionAdjudicacionIncumplidor,
    ),
    fecha_vencimiento_garantias_cd: fecha(ciclo.fechaVencimientoGarantias),
    fecha_vencimiento_firma_contrato_cd: fecha(ciclo.fechaVencimientoFirmaContrato),
    causal_especifica_decaimiento_cd: txt(textoCausalDecaimiento(ciclo.causalDecaimiento)),
    renglones_afectados_decaimiento_cd: renglonesAfectados,

    // Pasos 2 a 4: resolución y notificaciones
    num_resolucion_decaimiento_cd: txt(ciclo.numResolucionDecaimiento),
    // La resolución la fecha con "a los …"; los oficios la citan "de fecha dd/mm/aaaa".
    fecha_resolucion_decaimiento_cd:
      tipo === 'RESOLUCION_DECAIMIENTO'
        ? fechaTexto(iso(ciclo.fechaResolucionDecaimiento))
        : fecha(ciclo.fechaResolucionDecaimiento),
    num_oficio_notificacion_decaimiento_cd: txt(ciclo.numOficioNotificacionDecaimiento),
    fecha_oficio_notificacion_decaimiento_cd: fecha(ciclo.fechaOficioNotificacionDecaimiento),
    num_notificacion_adjudicacion_subsiguiente_cd: txt(
      ciclo.numNotificacionAdjudicacionSubsiguiente,
    ),
    fecha_notificacion_adjudicacion_subsiguiente_cd: fecha(
      ciclo.fechaNotificacionAdjudicacionSubsiguiente,
    ),
    num_notificacion_fin_proceso_cd: txt(ciclo.numNotificacionFinProceso),
    fecha_notificacion_fin_proceso_cd: fecha(ciclo.fechaNotificacionFinProceso),

    // Informe de recomendación de la Fase 3 (orden de prelación)
    num_informe_verificacion_cd: txt(informe?.numero),
    fec_informe_recomendacion_cd: fecha(informe?.fecha),

    // Adjudicatario incumplidor
    nombre_proveedor_incumplidor_cd: txt(infractor?.razonSocial),
    rif_proveedor_incumplidor_cd: txt(infractor?.rif),
    nombre_rep_legal_incumplidor_cd: txt(infractor?.representante),

    // Subsiguiente (total y parcial usan marcas distintas para el mismo dato)
    nombre_proveedor_subsiguiente_cd: txt(reserva?.razonSocial),
    rif_proveedor_subsiguiente_cd: txt(reserva?.rif),
    nombre_proveedor_subsiguiente_parcial_cd: txt(reserva?.razonSocial),
    rif_proveedor_subsiguiente_parcial_cd: txt(reserva?.rif),
    nombre_rep_legal_subsiguiente_cd: txt(reserva?.representante),
    monto_adjudicado_subsiguiente_bs_cd: montoBs,
    monto_readjudicado_parcial_bs_cd: montoBs,
    partidas_adjudicadas_subsiguiente_cd: partidas,
    partidas_readjudicadas_parcial_cd: partidas,
    plazo_ejecucion_subsiguiente_cd: plazo,
    plazo_ejecucion_subsiguiente_parcial_cd: plazo,
    alcance_readjudicacion_parcial_cd: txt(ciclo.alcanceReadjudicacionParcial),
    monto_fiel_cumplimiento_subsiguiente_bs_cd: fiel.bs,
    monto_fiel_cumplimiento_subsiguiente_letras_cd: fiel.letras,
    monto_garantia_laboral_subsiguiente_bs_cd: laboral.bs,
    monto_garantia_laboral_subsiguiente_letras_cd: laboral.letras,
  };
}

/** Cláusula ya resuelta: título y cuerpo en texto plano. */
export interface ClausulaDirectaDoc {
  titulo: string;
  cuerpo: string;
}

/**
 * Contrato definitivo. `tokens` son los del contrato (Fase 4 y formulario CD);
 * las cláusulas vacías se omiten antes de numerar para no saltar ordinales.
 */
/**
 * Adjudicación parcial en el contrato: renglones, partidas, cantidades, plazo y monto del
 * adjudicado. Texto provisional hasta la redacción final de Mariana.
 */
function adjudicacionParcialContrato(
  ctx: ContextoDirecta,
  tokens: Record<string, string | null>,
  evaluacionId?: string,
) {
  const dictamen = evaluacionId ? dictamenDe(ctx, evaluacionId) : undefined;
  if (ctx.caracterAdjudicacion !== 'PARCIAL' || !dictamen) {
    return { es_adjudicacion_parcial_cd: false, renglones_adjudicados_cd: [] };
  }
  const ids = dictamen.itemIds ?? [];
  const dias = tokens.plazo_ejecucion_dias_au_au?.trim();
  return {
    es_adjudicacion_parcial_cd: true,
    renglones_parcial_cd: numerosRenglon(ctx, ids),
    partidas_parcial_cd: dictamen.partidas?.length ? dictamen.partidas.join(', ') : SIN_DATO,
    plazo_parcial_cd: dias ? `${dias} días ${tokens.tipo_plazo_cd ?? 'continuos'}` : SIN_DATO,
    monto_parcial_cd: txt(tokens.monto_contrato_numeros_au_au),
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
  };
}

export function datosContratoDirecta(
  ctx: ContextoDirecta,
  tokens: Record<string, string | null>,
  clausulas: ClausulaDirectaDoc[],
  ordinalClausula: (numero: number) => string,
  evaluacionId?: string,
) {
  const vigentes = clausulas.filter((c) => c.cuerpo.trim() || c.titulo.trim());
  return {
    ...comunesFase4(ctx),
    ...adjudicacionParcialContrato(ctx, tokens, evaluacionId),
    es_contrato_marco_cd: false,
    num_contrato_cd: txt(tokens.num_contrato_cd),
    nombre_proveedor_adjudicado_cd: txt(tokens.nombre_contratista_au_au),
    rif_proveedor_adjudicado_cd: txt(tokens.rif_contratista_au_au),
    datos_registro_mercantil_adjudicado_cd: txt(
      tokens.datos_registro_mercantil_adjudicado_cd ?? tokens.registro_mercantil_au_au,
    ),
    nombre_rep_legal_adjudicado_cd: txt(
      tokens.nombre_rep_legal_adjudicado_cd ?? tokens.representante_contratista_au_au,
    ),
    cedula_rep_legal_adjudicado_cd: cedula(
      tokens.cedula_rep_legal_adjudicado_cd ?? tokens.cedula_representante_au_au,
    ),
    cargo_rep_legal_adjudicado_cd: txt(tokens.cargo_rep_legal_adjudicado_cd),
    fec_consulta_rnc_firma_cd: txt(tokens.fec_consulta_rnc_firma_cd),
    num_resolucion_adjudicacion_cd: txt(tokens.num_resolucion_adjudicacion_cd),
    fec_resolucion_adjudicacion_cd: txt(tokens.fec_resolucion_adjudicacion_cd),
    fec_suscripcion_contrato_texto_cd: txt(tokens.fec_suscripcion_contrato_texto_cd),
    clausulas_custom_cd: vigentes.map((c, i) => ({
      num_clausula_custom_cd: ordinalClausula(i + 1),
      titulo_clausula_custom_cd: c.titulo.toLocaleUpperCase('es'),
      cuerpo_clausula_custom_cd: c.cuerpo,
    })),
  };
}
