import { numeroALetras } from '../common/utils/numero-a-letras.util';
import { type CondicionesBloques, expandirBloques } from './bloques-contrato';
import { LINEA_VACIA, aTextoPlano, renderizarPildoras } from './pildoras.util';
import {
  fechaLarga,
  formatearBs,
  formatearMonto,
  montoFielCumplimiento,
} from './tokens-contrato.resolver';
import type { ClausulaContrato } from './types/fase4.types';
import { textoCausalDecaimiento } from './dto/decaimiento.dto';

/**
 * Datos que reciben las plantillas `.docx` de la Fase 4.
 *
 * El contrato ya usa las marcas de su prototipo. Los documentos del ciclo aún no
 * tienen plantilla: sus nombres se ajustan aquí cuando se integren. Un dato
 * ausente se pinta como línea, igual que en las cláusulas.
 */

export interface OferenteDocumento {
  nombreProveedorEvaluado: string | null;
  rifProveedorEvaluado: string | null;
  nombreRepLegalEvaluado?: string | null;
}

export interface EntradaDocumentoCiclo {
  expediente: {
    codigoNomenclatura: string | null;
    descripcionObjeto: string | null;
    ente: { nombre: string | null; rif: string | null; ciudad?: string | null } | null;
    fasePreparatoria: {
      porcentajeFielCumplimiento: unknown;
      requiereGarantiaLaboral?: boolean | null;
      porcentajeGarantiaLaboral?: unknown;
    } | null;
    cronograma?: {
      fechaLimiteAdjudicacion: Date | null;
      fechaLimiteEvaluacion?: Date | null;
    } | null;
    comision?: {
      datosDesignacionComision: string | null;
      miembros: MiembroComision[];
    } | null;
  };
  ciclo: {
    numeroCiclo: number;
    caracterSnapshot: string;
    decision: string | null;
    causalDecaimiento: string | null;
    numCertificacionIncumplimiento?: string | null;
    fechaNotificacionAdjudicacionIncumplidor: Date | null;
    fechaCertificacionIncumplimiento: Date | null;
    fechaVencimientoGarantias: Date | null;
    fechaVencimientoFirmaContrato: Date | null;
    alcanceReadjudicacionParcial: string | null;
    montoReadjudicadoParcialBs: unknown;
    montoReadjudicadoBs: unknown;
    plazoEjecucionSubsiguiente: number | null;
    modalidadDegradadaSugerida: string | null;
    renglonesAfectadosDecaimiento: string | null;
    numResolucionDecaimiento: string | null;
    fechaResolucionDecaimiento: Date | null;
    numOficioNotificacionDecaimiento?: string | null;
    fechaOficioNotificacionDecaimiento?: Date | null;
    numNotificacionAdjudicacionSubsiguiente?: string | null;
    fechaNotificacionAdjudicacionSubsiguiente?: Date | null;
    numNotificacionFinProceso?: string | null;
    fechaNotificacionFinProceso?: Date | null;
    infractor: OferenteDocumento;
    subsiguiente: OferenteDocumento | null;
  };
  /** Quien recibe la notificación, cuando el documento va a un oferente. */
  destinatario: OferenteDocumento | null;
  /** Renglones que tenía el infractor, en adjudicación parcial. */
  alcanceInfractor?: string | null;
  /** Partidas que deja libres el infractor y asume el subsiguiente. */
  partidasLiberadas?: string | null;
  /** Autoridad o delegado. Lo que no aplica viene vacío. */
  firmas?: Record<string, string>;
  montoIncluyeIva?: boolean;
}

export interface MiembroComision {
  areaRepresentacion: string | null;
  tipoMiembro: string | null;
  nombreCompletoMiembro: string | null;
  cedulaMiembro: string | null;
}

function texto(valor: string | number | null | undefined): string {
  return valor == null || `${valor}`.trim() === '' ? LINEA_VACIA : `${valor}`;
}

function fecha(valor: Date | null): string {
  return valor ? fechaLarga(valor) : LINEA_VACIA;
}

function montoEnNumeros(monto: number | null): string {
  return monto != null ? formatearBs(monto) : LINEA_VACIA;
}

function montoEnLetras(monto: number | null): string {
  return monto != null ? numeroALetras(monto) : LINEA_VACIA;
}

/** `12,5`: el signo % lo escribe la plantilla. */
function porcentajeTexto(valor: unknown): string {
  return valor == null ? LINEA_VACIA : `${Number(valor)}`.replace('.', ',');
}

/** Sin "Bs.": las plantillas lo escriben delante de la marca. */
function montoSinMoneda(monto: number | null): string {
  return monto != null ? formatearMonto(monto) : LINEA_VACIA;
}

export function mapDatosCiclo({
  expediente,
  ciclo,
  destinatario,
  alcanceInfractor = null,
  partidasLiberadas = null,
  firmas = {},
  montoIncluyeIva = false,
}: EntradaDocumentoCiclo) {
  const esParcial = ciclo.caracterSnapshot === 'PARCIAL';
  const montoCrudo = esParcial ? ciclo.montoReadjudicadoParcialBs : ciclo.montoReadjudicadoBs;
  const monto = montoCrudo == null ? null : Number(montoCrudo);
  const porcentaje = expediente.fasePreparatoria?.porcentajeFielCumplimiento;
  const fianza = montoFielCumplimiento(
    monto,
    porcentaje == null ? null : Number(porcentaje),
    montoIncluyeIva,
  );
  const secretaria = expediente.comision?.miembros.find(
    (m) => m.areaRepresentacion === 'SECRETARIO_A' && m.tipoMiembro === 'MIEMBRO_PRINCIPAL',
  );
  const cargoFirmante = firmas.cargo_oficial_autoridad || firmas.cargo_oficial_delegado;

  return {
    ...firmas,

    // Membrete
    nom_ente_contratante_au_au: texto(expediente.ente?.nombre),
    cargo_oficial_autoridad_au_au: texto(cargoFirmante?.toUpperCase()),

    // Marcas de las plantillas
    nom_completo_miembro_secretaria: texto(secretaria?.nombreCompletoMiembro),
    cedula_miembro_secretaria: texto(secretaria?.cedulaMiembro),
    datos_designacion_comision: texto(expediente.comision?.datosDesignacionComision),
    cod_nomenclatura_proceso_au_au: texto(expediente.codigoNomenclatura),
    desc_objeto_contratacion_au_au: texto(expediente.descripcionObjeto),
    nom_ente_contratante: texto(expediente.ente?.nombre),
    loc_ciudad_ente: texto(expediente.ente?.ciudad),
    fec_limite_adjudicacion_au_au: fecha(expediente.cronograma?.fechaLimiteAdjudicacion ?? null),
    fec_limite_evaluacion_au_au: fecha(expediente.cronograma?.fechaLimiteEvaluacion ?? null),
    nombre_proveedor_incumplidor_au_au: texto(ciclo.infractor.nombreProveedorEvaluado),
    rif_proveedor_incumplidor_au_au: texto(ciclo.infractor.rifProveedorEvaluado),
    nombre_rep_legal_incumplidor_au_au: texto(ciclo.infractor.nombreRepLegalEvaluado),
    nombre_rep_legal_subsiguiente_au_au: texto(ciclo.subsiguiente?.nombreRepLegalEvaluado),
    num_notificacion_adjudicacion_subsiguiente_au_au: texto(
      ciclo.numNotificacionAdjudicacionSubsiguiente,
    ),
    fecha_notificacion_adjudicacion_subsiguiente_au_au: fecha(
      ciclo.fechaNotificacionAdjudicacionSubsiguiente ?? null,
    ),
    num_notificacion_fin_proceso_au_au: texto(ciclo.numNotificacionFinProceso),
    fecha_notificacion_fin_proceso_au_au: fecha(ciclo.fechaNotificacionFinProceso ?? null),
    // La lógica toma esta fecha del cronograma, no de un dato aparte.
    fecha_informe_recomendacion_au_au: fecha(expediente.cronograma?.fechaLimiteEvaluacion ?? null),
    partidas_adjudicadas_subsiguiente_au_au: texto(partidasLiberadas),
    porcentaje_fiel_cumplimiento_au_au: porcentajeTexto(porcentaje),
    porcentaje_garantia_laboral_au_au: porcentajeTexto(
      expediente.fasePreparatoria?.porcentajeGarantiaLaboral,
    ),
    requiere_garantia_laboral_au_au: expediente.fasePreparatoria?.requiereGarantiaLaboral === true,
    alcance_adjudicacion_parcial_au_au: texto(alcanceInfractor),
    num_oficio_notificacion_decaimiento_au_au: texto(ciclo.numOficioNotificacionDecaimiento),
    fecha_oficio_notificacion_decaimiento_au_au: fecha(
      ciclo.fechaOficioNotificacionDecaimiento ?? null,
    ),
    nombre_proveedor_subsiguiente_au_au: texto(ciclo.subsiguiente?.nombreProveedorEvaluado),
    rif_proveedor_subsiguiente_au_au: texto(ciclo.subsiguiente?.rifProveedorEvaluado),
    nombre_proveedor_subsiguiente_parcial_au_au: texto(ciclo.subsiguiente?.nombreProveedorEvaluado),
    rif_proveedor_subsiguiente_parcial_au_au: texto(ciclo.subsiguiente?.rifProveedorEvaluado),
    monto_adjudicado_subsiguiente_bs_au_au: montoSinMoneda(monto),
    monto_readjudicado_parcial_bs_au_au: montoSinMoneda(monto),
    existe_opcion_subsiguiente_au_au: ciclo.decision === 'SUBSIGUIENTE',
    no_existe_opcion_subsiguiente_au_au: ciclo.decision === 'DESIERTO',
    // La Resolución nombra estos mismos bloques de otra forma, "oden" incluido.
    existe_oden_prelacion_au_au: ciclo.decision === 'SUBSIGUIENTE',
    existe_opcion_subsiguiente_cd: ciclo.decision === 'SUBSIGUIENTE',
    no_existe_orden_prelacion_au_au: ciclo.decision === 'DESIERTO',
    declaratoria_desierta_residual_au_au: ciclo.decision === 'DESIERTO',
    caracter_adjudicacion_total_au_au: !esParcial,
    caracter_parcial_decaimiento_au_au: esParcial,

    // Bloques condicionales
    es_parcial: esParcial,
    es_total: !esParcial,
    decision_subsiguiente: ciclo.decision === 'SUBSIGUIENTE',
    decision_desierto: ciclo.decision === 'DESIERTO',

    // Expediente y ente
    nombre_ente_contratante_au_au: texto(expediente.ente?.nombre),
    rif_ente_au_au: texto(expediente.ente?.rif),
    nomenclatura_proceso_au_au: texto(expediente.codigoNomenclatura),
    objeto_contratacion_au_au: texto(expediente.descripcionObjeto),

    // Ciclo
    numero_ciclo_au_au: texto(ciclo.numeroCiclo),
    causal_decaimiento_au_au: texto(ciclo.causalDecaimiento),
    causal_especifica_decaimiento_cd: texto(textoCausalDecaimiento(ciclo.causalDecaimiento)),
    num_certificacion_incumplimiento_cd: texto(ciclo.numCertificacionIncumplimiento),
    fecha_notificacion_adjudicacion_incumplidor_au_au: fecha(
      ciclo.fechaNotificacionAdjudicacionIncumplidor,
    ),
    fecha_certificacion_incumplimiento_au_au: fecha(ciclo.fechaCertificacionIncumplimiento),
    fecha_vencimiento_garantias_au_au: fecha(ciclo.fechaVencimientoGarantias),
    fecha_vencimiento_firma_contrato_au_au: fecha(ciclo.fechaVencimientoFirmaContrato),
    num_resolucion_decaimiento_au_au: texto(ciclo.numResolucionDecaimiento),
    fecha_resolucion_decaimiento_au_au: fecha(ciclo.fechaResolucionDecaimiento),

    // Oferentes
    nombre_infractor_au_au: texto(ciclo.infractor.nombreProveedorEvaluado),
    rif_infractor_au_au: texto(ciclo.infractor.rifProveedorEvaluado),
    nombre_subsiguiente_au_au: texto(ciclo.subsiguiente?.nombreProveedorEvaluado),
    rif_subsiguiente_au_au: texto(ciclo.subsiguiente?.rifProveedorEvaluado),
    nombre_destinatario_au_au: texto(destinatario?.nombreProveedorEvaluado),
    rif_destinatario_au_au: texto(destinatario?.rifProveedorEvaluado),

    // Readjudicación
    alcance_readjudicacion_parcial_au_au: texto(ciclo.alcanceReadjudicacionParcial),
    monto_readjudicado_numeros_au_au: montoEnNumeros(monto),
    monto_readjudicado_letras_au_au: montoEnLetras(monto),
    plazo_ejecucion_subsiguiente_au_au: texto(ciclo.plazoEjecucionSubsiguiente),
    monto_fiel_cumplimiento_subsiguiente_bs_au_au: montoSinMoneda(fianza),

    // Desierto
    modalidad_degradada_sugerida_au_au: texto(ciclo.modalidadDegradadaSugerida),
    renglones_afectados_decaimiento_au_au: texto(ciclo.renglonesAfectadosDecaimiento),
  };
}

const UNIDADES = [
  '',
  'PRIMERA',
  'SEGUNDA',
  'TERCERA',
  'CUARTA',
  'QUINTA',
  'SEXTA',
  'SÉPTIMA',
  'OCTAVA',
  'NOVENA',
];
const DECENAS = ['', 'DÉCIMA', 'VIGÉSIMA', 'TRIGÉSIMA', 'CUADRAGÉSIMA', 'QUINCUAGÉSIMA'];

/** Número de cláusula en ordinal: 1 → PRIMERA, 22 → VIGÉSIMA SEGUNDA. */
export function ordinalClausula(numero: number): string {
  const decena = DECENAS[Math.floor(numero / 10)];
  if (decena === undefined) return `${numero}`;
  return [decena, UNIDADES[numero % 10]].filter(Boolean).join(' ');
}

/**
 * Ordena las cláusulas por su `order`. El frontend numera las cláusulas que se
 * agregan entre dos con letra ("21A" va después de la 21 y antes de la 22), así
 * que el orden no siempre es un número. Lo que no trae número conserva su lugar.
 * La numeración que se imprime sale después de la posición: PRIMERA, SEGUNDA…
 */
export function ordenarClausulas<T>(clausulas: readonly T[]): T[] {
  const clave = (c: T, indice: number): [number, string, number] => {
    const orden = (c as { order?: unknown })?.order;
    const texto = typeof orden === 'number' || typeof orden === 'string' ? `${orden}` : '';
    const m = /^\s*(\d+)\s*([a-z]*)\s*$/i.exec(texto);
    return m ? [Number(m[1]), m[2].toUpperCase(), indice] : [indice + 1, '', indice];
  };
  return clausulas
    .map((c, indice) => ({ c, k: clave(c, indice) }))
    .sort(
      (a, b) =>
        a.k[0] - b.k[0] ||
        a.k[1].length - b.k[1].length ||
        a.k[1].localeCompare(b.k[1]) ||
        a.k[2] - b.k[2],
    )
    .map((x) => x.c);
}

/** Lo que el contrato necesita además de las variables de las cláusulas. */
export interface DatosDocumentoContrato {
  bloques: CondicionesBloques;
  /** Autoridad o delegado que firma. Lo que no aplica viene vacío. */
  firmas: Record<string, string>;
  fechaFirma: string | null;
}

/** El contrato: marcas del prototipo y cláusulas en texto plano, en su orden. */
export function mapDatosContrato(
  tokens: Record<string, string | null>,
  clausulas: ClausulaContrato[],
  { bloques, firmas, fechaFirma }: DatosDocumentoContrato,
) {
  return {
    ...firmas,

    desc_objeto_contratacion_au_au: texto(tokens.objeto_contratacion_au_au),
    cod_nomenclatura_proceso_au_au: texto(tokens.nomenclatura_proceso_au_au),
    nom_ente_contratante: texto(tokens.nombre_ente_contratante_au_au),
    // Es opcional: sin órgano, la plantilla omite el tramo "ente adscrito a…".
    tiene_organo_adscripcion: Boolean(tokens.organo_adscripcion_au_au?.trim()),
    organo_adscripcion: texto(tokens.organo_adscripcion_au_au),
    rif_ente: texto(tokens.rif_ente_au_au),
    loc_ciudad_ente: texto(tokens.ciudad_domicilio_especial_au_au),
    fec_limite_firma_contrato_au_au: texto(fechaFirma),

    oferente_primera_opción_au_au: texto(tokens.nombre_contratista_au_au),
    rif_proveedor_evaluado_au_au: texto(tokens.rif_contratista_au_au),
    datos_registro_mercantil_proveedor_evaluado_au_au: texto(tokens.registro_mercantil_au_au),
    nombre_rep_legal_evaluado_au_au: texto(tokens.representante_contratista_au_au),
    cedula_rep_legal_evaluado_au_au: texto(tokens.cedula_representante_au_au),

    clausulas_custom_au_au: ordenarClausulas(clausulas).map((clausula, indice) => ({
      num_clausula_custom_au_au: ordinalClausula(indice + 1),
      // En mayúscula como en el pliego (QA: la cláusula agregada salía en minúscula).
      titulo_clausula_custom_au_au: (clausula.titulo ?? '').toLocaleUpperCase('es'),
      cuerpo_clausula_custom_au_au: aTextoPlano(
        renderizarPildoras(expandirBloques(clausula.cuerpoHtml ?? '', bloques), tokens, 'VALOR'),
      ),
    })),
  };
}
