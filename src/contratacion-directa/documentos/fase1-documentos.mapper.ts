import {
  formatCurrencyVE,
  formatDateToSpanishLong,
  formatToDDMMYYYY,
} from '../../common/utils/date-formatter.util';
import { montoEnUcau } from '../../common/utils/valor-ucau.util';
import { cifraEnLetras, porcentajeEnLetras } from '../../common/utils/numero-a-letras.util';
import {
  condicionesDe,
  expandirBloques,
  type CondicionesBloques,
} from '../../formalizacion-fase4/bloques-contrato';
import {
  ordenarClausulas,
  ordinalClausula,
} from '../../formalizacion-fase4/documentos-fase4.mapper';
import { aTextoPlano, renderizarPildoras } from '../../formalizacion-fase4/pildoras.util';
import { resolverTokensFase1 } from '../../formalizacion-fase4/tokens-contrato.resolver';
import type { DatosDirecta, ModulosDirecta } from '../contratacion-directa.reglas';
import { SIN_DATO } from './plantilla-directa';

/**
 * Datos de los documentos de la Fase 1 de Contratación Directa, según las
 * "Automatizaciones Fase 1 CD" de la documentación. Cada función devuelve el
 * diccionario de su plantilla; las comunes comparten encabezado, firmas y montos.
 */

const IVA = 0.16;

export interface InvitadoDocumento {
  razonSocial: string;
  rif: string;
  representante: string;
  correo: string;
  capacidadEspecial: string;
  justificacion: string;
}

export interface ItemPresupuestoDocumento {
  /** Renglón del presupuesto; las Fases 3 y 4 lo usan para numerar lo adjudicado. */
  id?: string;
  descripcion: string;
  unidad: string;
  cantidad: number;
  precioUnitario: number;
  partida: string;
}

export interface MiembroDocumento {
  nombre: string;
  cedula: string;
  tipo: string;
  area: string;
}

export interface ContextoFase1 {
  expediente: {
    codigoNomenclatura: string;
    descripcionObjeto: string;
    numeralCausal: string | null;
    tipoContratacion: string;
    valorUcauBase: number;
    valorUcau: number | null;
    montoEstimadoBs: number;
    firmaComoDelegado: boolean;
  };
  ente: {
    nombre: string | null;
    rif: string | null;
    ciudad: string | null;
    organoAdscripcion: string | null;
    siglas?: string | null;
  };
  autoridad: {
    nombreCompletoAutoridad: string;
    cedulaAutoridad: string;
    cargoOficialAutoridad: string;
    datosDesignacionAutoridad: string | null;
    nombreCompletoDelegado: string | null;
    cedulaDelegado: string | null;
    cargoOficialDelegado: string | null;
    datosDesignacionDelegado: string | null;
  } | null;
  unidadUsuaria: { nombre: string; responsable: string; cargo: string } | null;
  unidadContratante: {
    nombre: string;
    responsable: string;
    cedula: string | null;
    cargo: string;
    designacion: string | null;
  } | null;
  miembrosComision: MiembroDocumento[];
  modulos: ModulosDirecta;
  invitados: InvitadoDocumento[];
  presupuesto: ItemPresupuestoDocumento[];
  requiereComision: boolean;
  aplicaCrs: boolean;
  requiereExclusividad: boolean;
  /** Lo sincronizado en `tb_fase_preparatoria`, para resolver las variables de las cláusulas. */
  fasePreparatoria: Record<string, unknown> | null;
}

// ── Ayudantes ─────────────────────────────────────────────────────────────

export const txt = (valor: unknown) =>
  typeof valor === 'string' && valor.trim()
    ? valor.trim()
    : typeof valor === 'number'
      ? String(valor)
      : SIN_DATO;
export const fecha = (valor: unknown) => (valor ? formatToDDMMYYYY(valor as string) : SIN_DATO);
export const bs = (monto: number) => formatCurrencyVE(monto);
export const si = (valor: unknown) => valor === true;
/** Texto de un valor guardado; un objeto o lista no se convierte en texto. */
export const cadena = (valor: unknown): string =>
  typeof valor === 'string' ? valor : typeof valor === 'number' ? String(valor) : '';
/** Texto largo del formulario: si llega con formato (HTML), sale como texto con sus párrafos. */
export const largo = (valor: unknown) => txt(aTextoPlano(cadena(valor)));
/** La plantilla pone el punto final: se quita el del dato para no repetirlo. */
/** Siglas que guardaban los expedientes de CD anteriores al régimen jurídico de la biblioteca. */
const NORMATIVAS_POR_SIGLA: Record<string, string> = {
  CRBV: 'Constitución de la República Bolivariana de Venezuela',
  LCP: 'Ley de Contrataciones Públicas',
  RLCP: 'Reglamento de la Ley de Contrataciones Públicas',
  LOPA: 'Ley Orgánica de Procedimientos Administrativos',
  SUNAI: 'Normas de Control Interno en Contrataciones Públicas',
  LOCGR: 'Ley Orgánica de la Contraloría General de la República y SNCF',
  LOAFSP: 'Ley Orgánica de la Administración Financiera del Sector Público',
  LOPJ: 'Ley Orgánica de Precios Justos',
};

export const sinPunto = (valor: string) => valor.replace(/[\s.]+$/, '');

/** "13456789" → "13.456.789"; lo que ya trae puntos u otro formato queda igual. */
const conMiles = (numero: string) =>
  /^\d{4,}$/.test(numero) ? numero.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : numero;

/**
 * Cédula con su prefijo una sola vez y con separador de miles: la base la guarda como
 * "V-13.456.789", pero el representante del contrato se escribe a mano ("V-1234567").
 * Si llega sin letra, se asume venezolana.
 */
export function cedula(valor: unknown): string {
  const limpio = cadena(valor).trim();
  if (!limpio) return SIN_DATO;
  const conLetra = /^([VEJPG])\s*-\s*(.+)$/i.exec(limpio);
  if (conLetra) return `${conLetra[1]}-${conMiles(conLetra[2].trim())}`;
  return `V-${conMiles(limpio.replace(/^[VE]\s*/i, ''))}`;
}

/**
 * Las plantillas ya dicen "Designado(a) según" o "facultado(a) según": si el dato
 * guardado empieza con su propia frase ("Proclamado según…"), se le quita.
 */
export function designacion(valor: unknown): string {
  const limpio = cadena(valor)
    .trim()
    .replace(
      /^(designad|proclamad|nombrad|elect|facultad)[oa](\(a\))?\s+(seg[uú]n|mediante|por)\s+/i,
      '',
    );
  return txt(sinPunto(limpio));
}

/** "10:00" → "10:00 a. m."; lo que no es una hora válida se devuelve vacío. */
export function horaDoce(valor: unknown): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(cadena(valor).trim());
  if (!m) return '';
  const h = Number(m[1]);
  if (h > 23) return '';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${m[2]} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

export function datosDe(
  ctx: Pick<ContextoFase1, 'modulos'>,
  modulo: keyof ModulosDirecta,
): DatosDirecta {
  return ctx.modulos[modulo]?.datos ?? {};
}

/**
 * Bloques de la cláusula de garantías del contrato de CD: los decide la tarjeta de Aspectos
 * Generales de la Fase 1 de CD, no la fase preparatoria de CA (Misael 14-12).
 */
export function condicionesDirecta(ctx: Pick<ContextoFase1, 'modulos'>): CondicionesBloques {
  const ag = datosDe(ctx, 'aspectos-generales');
  return {
    ...condicionesDe({
      retencionFielCumplimiento: si(ag.retencionFielCumplimiento),
      anticipoContrato: si(ag.anticipoContrato),
      requiereGarantiaLaboral: si(ag.requiereGarantiaLaboral),
      retencionFianzaLaboral: si(ag.requiereGarantiaLaboral) && si(ag.retencionFianzaLaboral),
      polizaResponsabilidadCivil: si(ag.polizaResponsabilidadCivil),
    }),
    directa: true,
  };
}

/** Quita acentos y pasa a minúsculas, para reconocer criterios por su nombre. */
function normalizar(valor: unknown): string {
  return cadena(valor).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

interface CriterioLeido {
  id: string;
  nombre: string;
  descripcion: string;
  pregunta: string;
  activo: boolean;
  tieneModelo: boolean;
  crudo: Record<string, unknown>;
}

function criteriosDe(datos: DatosDirecta): CriterioLeido[] {
  const lista = Array.isArray(datos.criterios) ? (datos.criterios as unknown[]) : [];
  return lista.map((valor) => {
    const c = (valor && typeof valor === 'object' ? valor : {}) as Record<string, unknown>;
    return {
      id: cadena(c.id),
      nombre: cadena(c.nombre).trim(),
      descripcion: cadena(c.descripcion).trim(),
      pregunta: cadena(c.pregunta).trim(),
      activo: c.activo !== false,
      tieneModelo: Boolean(c.modeloEjemploId || c.modeloId || c.soporteId),
      crudo: c,
    };
  });
}

/**
 * Los criterios predeterminados se reconocen por el identificador que les da el
 * frontend. Los expedientes anteriores usaban otros identificadores, que se reconocen
 * por su forma; el nombre solo cuenta cuando no hay identificador. Un personalizado
 * (el frontend le da un UUID) nunca se confunde con un predeterminado por su nombre.
 */
function clasificar<C extends string>(
  criterios: CriterioLeido[],
  reglas: Record<C, RegExp>,
  ids: Record<string, C>,
): { encontrados: Record<C, boolean>; otros: CriterioLeido[] } {
  const encontrados = Object.fromEntries(Object.keys(reglas).map((k) => [k, false])) as Record<
    C,
    boolean
  >;
  const otros: CriterioLeido[] = [];
  const porForma = (texto: string) =>
    (Object.keys(reglas) as C[]).find((k) => reglas[k].test(texto));
  for (const criterio of criterios.filter((c) => c.activo)) {
    const id = normalizar(criterio.id).trim();
    const tipo = id ? (ids[id] ?? porForma(id)) : porForma(normalizar(criterio.nombre));
    if (tipo) encontrados[tipo] = true;
    else otros.push(criterio);
  }
  return { encontrados, otros };
}

// Identificadores de los criterios predeterminados en el frontend.
const IDS_LEGALES: Record<string, keyof typeof RECAUDOS_LEGALES> = {
  carta: 'mod_carta_manifestacion_voluntad_cd',
  ci: 'mod_ci_rep_legal_cd',
  rif: 'mod_copia_rif_vigente_cd',
  rnc: 'mod_certificado_rnc_cd',
  solvencia: 'mod_solvencia_laboral_cd',
  socios: 'mod_declaracion_socios_no_inhabilitados_cd',
  deudas: 'mod_declaracion_no_deudas_ente_cd',
  impedimentos: 'mod_declaracion_no_impedimentos_lcp_cd',
  lugar: 'mod_declaracion_conocimiento_lugar_cd',
};
const IDS_FINANCIEROS: Record<string, keyof typeof CRITERIOS_FINANCIEROS> = {
  'integridad-capital': 'integridad_capital_cd',
  'suficiencia-economica': 'suficiencia_capacidad_cd',
};
const IDS_TECNICOS: Record<string, keyof typeof CRITERIOS_TECNICOS> = {
  correspondencia: 'correspondencia_tecnica_cd',
  experiencia: 'experiencia_comprobada_cd',
  capacidad: 'capacidad_operativa_cd',
};

// El orden importa: el RNC antes que el RIF, porque ambos dicen "registro".
const RECAUDOS_LEGALES = {
  mod_certificado_rnc_cd: /\brnc\b|nacional de contratistas/,
  mod_copia_rif_vigente_cd: /\brif\b|informacion fiscal/,
  mod_carta_manifestacion_voluntad_cd: /manifestacion|voluntad/,
  mod_ci_rep_legal_cd: /cedula|\bci\b|identidad/,
  mod_solvencia_laboral_cd: /solvencia/,
  mod_declaracion_socios_no_inhabilitados_cd: /socios|inhabilitad/,
  mod_declaracion_no_deudas_ente_cd: /deuda|obligaciones exigibles/,
  mod_declaracion_no_impedimentos_lcp_cd: /impedimento/,
  mod_declaracion_conocimiento_lugar_cd: /conocimiento del lugar|lugar/,
};
const CRITERIOS_FINANCIEROS = {
  integridad_capital_cd: /capital|integridad/,
  suficiencia_capacidad_cd: /suficiencia|capacidad financiera/,
};
const CRITERIOS_TECNICOS = {
  correspondencia_tecnica_cd: /correspondencia|\btdr\b/,
  experiencia_comprobada_cd: /experiencia/,
  capacidad_operativa_cd: /capacidad|operativ/,
};

const SITUACION_PAC: Record<string, string> = {
  CONTEMPLADA: 'Contemplada en el PAC',
  REPROGRAMADA: 'Incorporada mediante reprogramación',
  NO_CONTEMPLADA: 'No contemplada inicialmente',
};

/** Montos del presupuesto: el subtotal es la suma sin IVA, el total le suma el 16 %. */
export function montosPresupuesto(items: ItemPresupuestoDocumento[]) {
  const subtotal = items.reduce(
    (suma, item) => suma + Math.round(item.cantidad * item.precioUnitario * 100) / 100,
    0,
  );
  return montosDesdeSubtotal(subtotal);
}

/** IVA del 16 % y total a partir del subtotal sin IVA, redondeados a céntimos. */
export function montosDesdeSubtotal(subtotalSinIva: number) {
  const subtotal = Math.round(subtotalSinIva * 100) / 100;
  const iva = Math.round(subtotal * IVA * 100) / 100;
  return { subtotal, iva, total: Math.round((subtotal + iva) * 100) / 100 };
}

/** Partidas sin repetir, con la coma que pide la plantilla entre ellas. */
function partidas(items: ItemPresupuestoDocumento[]) {
  const unicas = [...new Set(items.map((i) => i.partida.trim()).filter(Boolean))];
  return unicas.map((codigo, i) => ({
    codigo_partida_cd: i < unicas.length - 1 ? `${codigo}, ` : codigo,
  }));
}

export function firmante(ctx: ContextoFase1) {
  const a = ctx.autoridad;
  const delegado = ctx.expediente.firmaComoDelegado;
  return {
    nombre: txt(delegado ? a?.nombreCompletoDelegado : a?.nombreCompletoAutoridad),
    cedula: cedula(delegado ? a?.cedulaDelegado : a?.cedulaAutoridad),
    cargo: txt(delegado ? a?.cargoOficialDelegado : a?.cargoOficialAutoridad),
    designacion: designacion(delegado ? a?.datosDesignacionDelegado : a?.datosDesignacionAutoridad),
  };
}

/** Encabezado, actores y montos que repiten casi todos los documentos. */
export function comunes(ctx: ContextoFase1) {
  const { expediente: e, ente, unidadUsuaria: uu, unidadContratante: uc } = ctx;
  const ap = datosDe(ctx, 'actividades-previas');
  const montos = montosPresupuesto(ctx.presupuesto);
  const ucauPresupuesto = montoEnUcau(montos.total, e.valorUcau);
  return {
    cod_nomenclatura_proceso_cd: txt(e.codigoNomenclatura),
    // Las plantillas ponen el punto después del objeto y de los hechos.
    desc_objeto_contratacion_cd: sinPunto(txt(e.descripcionObjeto)),
    numeral_causal_procedencia_cd: txt(e.numeralCausal),
    nom_ente_contratante: txt(ente.nombre),
    loc_ciudad_ente: txt(ente.ciudad),

    nom_unidad_usuaria: txt(uu?.nombre),
    nom_responsable_unidad_usuaria: txt(uu?.responsable),
    cargo_responsable_unidad_usuaria: txt(uu?.cargo),

    nom_unidad_contratante: txt(uc?.nombre),
    nom_responsable_unidad_contratante: txt(uc?.responsable),
    cedula_respo_unidad_contratante: cedula(uc?.cedula),
    cargo_responsable: txt(uc?.cargo),
    datos_designacion_unidad_contratante: designacion(uc?.designacion),

    valor_ucau_base: bs(e.valorUcauBase),
    valor_ucau: e.valorUcau ? bs(e.valorUcau) : SIN_DATO,
    // El presupuesto (con IVA) expresado en UCAU; el monto de la Fase 0 sigue en valor_ucau_base.
    ucau_presupuesto_cd: ucauPresupuesto == null ? SIN_DATO : bs(ucauPresupuesto),
    monto_estimado_bs: bs(e.montoEstimadoBs),
    sub_total_cd: bs(montos.subtotal),
    iva_sub_total_cd: bs(montos.iva),
    monto_total_renglon_cd: bs(montos.total),
    partidas_cd: partidas(ctx.presupuesto),

    // Actividades Previas, que alimentan casi todos los documentos
    num_punto_cuenta_cd: txt(ap.numeroPuntoCuenta),
    fec_emision_ptoc_cd: fecha(ap.fechaPuntoCuenta),
    hechos_causal_cd: sinPunto(largo(ap.hechos)),
    descarte_competitivas_cd: sinPunto(largo(ap.imposibilidadCompetitiva)),
    num_certificacion_presupuestaria_cd: txt(ap.certificacionPresupuestaria),
    fec_estudio_mercado_cd: fecha(ap.fechaEstudioMercado),
    situacion_pac_cd: SITUACION_PAC[String(ap.situacionPac)] ?? txt(ap.situacionPac),
    almacen_bienes_cd: e.tipoContratacion === 'BIENES',
    nro_inexistencia_almacen_cd: txt(ap.instrumentoInventario),

    // OBS-111: en el Punto de Cuenta la lista va en una sola línea: «A (RIF: …), B (RIF: …) y C (RIF: …)».
    proveedores_sugeridos_cd: ctx.invitados.map((i, n, todos) => ({
      nombre_proveedor_sugerido_cd: txt(i.razonSocial),
      rif_proveedor_sugerido_cd: txt(i.rif),
      separador_proveedor_cd: n === todos.length - 1 ? '' : n === todos.length - 2 ? ' y ' : ', ',
    })),
  };
}

// ── Documentos ────────────────────────────────────────────────────────────

/** Requerimiento Técnico y Justificación (Actividades Previas). */
export function datosActividadesPrevias(ctx: ContextoFase1) {
  const ap = datosDe(ctx, 'actividades-previas');
  const tipo = ctx.expediente.tipoContratacion;
  return {
    ...comunes(ctx),
    fuera_pac_cd: String(ap.situacionPac) !== 'CONTEMPLADA',
    justificacion_fuera_pac_cd: largo(ap.justificacionFueraPac),
    certificacion_no_fraccionamiento_cd: largo(ap.justificacionNoFraccionamiento),
    necesidad_tecnica_cd: largo(ap.necesidad),
    especificaciones_y_calidad_cd: largo(ap.caracteristicas),
    proyecto_obras_cd: tipo === 'OBRAS',
    num_proyecto_ingenieria_cd: txt(ap.proyectoIngenieria),
    ventajas_contratacion_cd: largo(ap.ventajas),
    analisis_correspondencia_cd: largo(ap.analisisJuridico),
    exclusividad_aplica_cd: ctx.requiereExclusividad,
    justificacion_exclusividad_cd: largo(ap.justificacionExclusividad),
    supervision_contrato_cd: largo(ap.supervision),
    // La justificación y el conflicto de interés se registran por proveedor.
    justificacion_seleccion_cd: ctx.invitados.length
      ? // Cada justificación cierra con su punto; la plantilla pone el de la última (MAN-33).
        ctx.invitados
          .map((i) => `${i.razonSocial}: ${sinPunto(cadena(i.justificacion))}`)
          .join('.\n')
      : SIN_DATO,
    conflicto_interes_cd: ctx.invitados.length
      ? 'Se certifica la ausencia de conflicto de intereses con los proveedores sugeridos, según la declaración jurada consignada por cada uno.'
      : SIN_DATO,
  };
}

/** Punto de Cuenta y Acto Motivado de inicio del procedimiento. */
export function datosPuntoCuenta(ctx: ContextoFase1) {
  const f = firmante(ctx);
  return {
    ...comunes(ctx),
    nombre_firmante_cd: f.nombre,
    cedula_firmante_cd: f.cedula,
    cargo_firmante_cd: f.cargo,
    designacion_firmante_cd: f.designacion,
    aplica_delegacion_cd: ctx.expediente.firmaComoDelegado,
    supera_umbral_comision_cd: ctx.requiereComision,
  };
}

/** Códigos que guardaban los expedientes anteriores al 17-12; hoy el front guarda el nombre. */
const ANEXOS_REMISION: Record<string, string> = {
  REQUERIMIENTO: 'Requerimiento Técnico y Justificación.',
  PUNTO_CUENTA: 'Proyecto de Punto de Cuenta y Acto Motivado.',
  ESTUDIO_MERCADO: 'Estudio de Mercado y Análisis de Costos.',
  CDP: 'Certificación de Disponibilidad Presupuestaria (CDP).',
  INEXISTENCIA_ALMACEN: 'Constancia de Inexistencia en Almacén.',
};

/** Oficio de Remisión a la Comisión de Contrataciones. */
export function datosRemisionComision(ctx: ContextoFase1) {
  const ic = datosDe(ctx, 'intervencion-comision');
  const anexos = Array.isArray(ic.anexos)
    ? (ic.anexos as unknown[])
        .map((a) => String(a).trim())
        .filter(Boolean)
        .map((a) => ANEXOS_REMISION[a] ?? a)
    : [];
  return {
    ...comunes(ctx),
    num_memorando_remision_cd: txt(ic.numeroRemision),
    fec_memorando_remision_cd: fecha(ic.fechaRemision),
    anexos_remision_comision_cd: anexos.length ? anexos.map((a) => `- ${a}`).join('\n') : SIN_DATO,
  };
}

/** Informe de Opinión de la Comisión de Contrataciones. */
export function datosOpinionComision(ctx: ContextoFase1) {
  const ic = datosDe(ctx, 'intervencion-comision');
  const miembro = (area: string) =>
    ctx.miembrosComision.find(
      (m) => m.area === area && ['MIEMBRO_PRINCIPAL', 'SECRETARIO', 'COORDINADOR'].includes(m.tipo),
    ) ?? ctx.miembrosComision.find((m) => m.area === area);
  const firma = (area: string) => {
    const m = miembro(area);
    return { nombre: txt(m?.nombre), cedula: txt(m?.cedula) };
  };
  const juridica = firma('AREA_JURIDICA');
  const economica = firma('AREA_ECONOMICA_FINANCIERA');
  const tecnica = firma('AREA_TECNICA');
  const secretaria = firma('SECRETARIO_A');
  return {
    ...comunes(ctx),
    num_opinion_comision_cd: txt(ic.numeroOpinion),
    fec_opinion_comision_cd: fecha(ic.fechaOpinion),
    sentido_opinion_comision_cd: ic.sentido === 'NO_FAVORABLE' ? 'NO FAVORABLE' : 'FAVORABLE',
    nom_completo_miembro_juridica: juridica.nombre,
    cedula_miembro_juridica: juridica.cedula,
    nom_completo_miembro_economica: economica.nombre,
    cedula_miembro_economica: economica.cedula,
    nom_completo_miembro_tecnica: tecnica.nombre,
    cedula_miembro_tecnica: tecnica.cedula,
    nom_completo_miembro_secretaria: secretaria.nombre,
    cedula_miembro_secretaria: secretaria.cedula,
  };
}

/** Acta de Inicio del procedimiento. */
/** Si el texto del funcionario nombra al responsable ("Lic. María Delgado · Directora"). */
function mismaPersona(funcionario: unknown, responsable: unknown): boolean {
  const normal = (v: unknown) =>
    cadena(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const nombre = normal(responsable);
  return nombre.length > 0 && normal(funcionario).includes(nombre);
}

export function datosActaInicio(ctx: ContextoFase1) {
  const acta = datosDe(ctx, 'acta-inicio-invitacion');
  const verificacion = fecha(acta.fechaVerificacionRnc);
  // La documentación define la suscripción del acta como fecha y hora.
  const hora = horaDoce(acta.horaActa);
  return {
    ...comunes(ctx),
    fec_suscripcion_acta_cd: acta.fechaActa
      ? formatDateToSpanishLong(acta.fechaActa as string) + (hora ? `, siendo las ${hora}` : '')
      : SIN_DATO,
    funcionario_solicita_oferta_cd: txt(acta.funcionario),
    // Si quien remite las invitaciones es el mismo responsable, no se instruye a sí mismo.
    instruye_a_otro_funcionario_cd: !mismaPersona(
      acta.funcionario,
      ctx.unidadContratante?.responsable,
    ),
    proveedores_sugeridos_cd: ctx.invitados.map((i) => ({
      nombre_proveedor_sugerido_cd: txt(i.razonSocial),
      rif_proveedor_sugerido_cd: txt(i.rif),
      fec_verificacion_rnc_cd: verificacion,
      condiciones_capacidad_proveedor_sugerido_cd: sinPunto(
        largo(i.capacidadEspecial || i.justificacion),
      ),
      justificacion_seleccion_proveedor_cd: sinPunto(largo(i.justificacion)),
    })),
  };
}

/** Invitación a presentar oferta: un documento por proveedor. */
export function datosInvitacion(ctx: ContextoFase1, invitado: InvitadoDocumento) {
  const acta = datosDe(ctx, 'acta-inicio-invitacion');
  const ag = datosDe(ctx, 'aspectos-generales');
  return {
    ...comunes(ctx),
    representante_proveedor_sugerido_cd: txt(invitado.representante),
    nombre_proveedor_sugerido_cd: txt(invitado.razonSocial),
    rif_proveedor_sugerido_cd: txt(invitado.rif),
    correo_proveedor_sugerido_cd: txt(invitado.correo),
    // Sin un campo propio, la invitación se fecha con el acta, que es cuando se emite.
    fec_envio_invitacion_cd: fecha(acta.fechaEnvioInvitacion ?? acta.fechaActa),
    lapso_aclaratorias_cd:
      acta.inicioAclaratorias && acta.finAclaratorias
        ? `del ${fecha(acta.inicioAclaratorias)} al ${fecha(acta.finAclaratorias)}`
        : SIN_DATO,
    fec_limite_modificaciones_cd: fecha(acta.fechaLimiteModificaciones),
    dias_validez_oferta_cd: txt(acta.diasValidezOferta),
    fec_recepcion_oferta_cd: fecha(acta.fechaCierreOfertas),
    hora_limite_entrega_oferta_cd: horaDoce(acta.horaCierreOfertas) || SIN_DATO,
    lugar_recepcion_oferta_cd: txt(sinPunto(cadena(acta.lugarRecepcion))),
    dias_evaluacion_cd: txt(acta.diasEvaluacion),
    requiere_garantia_laboral_cd: si(ag.requiereGarantiaLaboral),
  };
}

/** Condiciones de la Contratación (el "pliego" de la Contratación Directa). */
/**
 * Valores de las marcas de las cláusulas del modelo de contrato de CD. Salen con el dato de la
 * Fase 1; lo que llega en la Fase 4 (contratista, monto) queda como línea. Lo usan el anexo de
 * las condiciones y la vista previa al agregar una cláusula (QA 14-12).
 */
/**
 * Cláusula del repositorio al agregarla al modelo de contrato de la Fase 1 (Misael 15-12): los
 * bloques de garantías se cambian por su texto, o se quitan si no aplican según los Aspectos
 * Generales, como en el lienzo de la Fase 4; después se ponen los datos del expediente.
 */
export function resolverClausulaDirecta(ctx: ContextoFase1, cuerpoHtml: string): string {
  return renderizarPildoras(
    expandirBloques(cuerpoHtml, condicionesDirecta(ctx)),
    valoresClausulasDirecta(ctx),
    'RESOLVER',
  );
}

export function valoresClausulasDirecta(ctx: ContextoFase1) {
  return resolverTokensFase1({
    descripcionObjeto: ctx.expediente.descripcionObjeto,
    codigoNomenclatura: ctx.expediente.codigoNomenclatura,
    ente: ctx.ente,
    unidadUsuaria: { nombreUnidadUsuaria: ctx.unidadUsuaria?.nombre ?? null },
    fasePreparatoria: ctx.fasePreparatoria,
  });
}

export function datosCondiciones(ctx: ContextoFase1) {
  const acta = datosDe(ctx, 'acta-inicio-invitacion');
  const ag = datosDe(ctx, 'aspectos-generales');
  const legalDatos = datosDe(ctx, 'calificacion-legal');
  const razonabilidad = datosDe(ctx, 'razonabilidad-economica');
  const f = firmante(ctx);

  const legal = clasificar(criteriosDe(legalDatos), RECAUDOS_LEGALES, IDS_LEGALES);
  const financiera = clasificar(
    criteriosDe(datosDe(ctx, 'calificacion-financiera')),
    CRITERIOS_FINANCIEROS,
    IDS_FINANCIEROS,
  );
  const tecnica = clasificar(
    criteriosDe(datosDe(ctx, 'calificacion-tecnica')),
    CRITERIOS_TECNICOS,
    IDS_TECNICOS,
  );
  const otrosEvaluacion = criteriosDe(razonabilidad).filter((c) => c.activo);

  const normativas = Array.isArray(ag.normativas)
    ? (ag.normativas as unknown[]).map((n) => String(n).trim()).filter(Boolean)
    : [];
  const complementarias = cadena(ag.normativaComplementaria)
    .split(/\r?\n/)
    .map((n) => n.trim())
    .filter(Boolean);

  const valores = valoresClausulasDirecta(ctx);
  const bloques = condicionesDirecta(ctx);
  const clausulas = Array.isArray(datosDe(ctx, 'modelo-contrato').clauses)
    ? (datosDe(ctx, 'modelo-contrato').clauses as Record<string, unknown>[])
    : [];

  const montoCivil = Number(ag.montoResponsabilidadCivilBs);
  const civil = si(ag.polizaResponsabilidadCivil);

  return {
    ...comunes(ctx),

    // Una viñeta por norma y con su nombre completo (QA 14-12); los expedientes anteriores
    // guardaban siglas.
    normativa_general_cd: (normativas.length ? normativas : [SIN_DATO]).map((n) => ({
      normativa_general_cd: sinPunto(NORMATIVAS_POR_SIGLA[n.toUpperCase()] ?? n),
    })),
    normativa_legal_cd: complementarias.map((n) => ({ normativa_legal_cd: sinPunto(n) })),
    aplica_emergencia_cd: String(ctx.expediente.numeralCausal).trim() === '4',

    // Anexo IV: partes del modelo de contrato
    siglas_ente_cd: txt(ctx.ente.siglas),
    tiene_organo_adscripcion_cd: Boolean(cadena(ctx.ente.organoAdscripcion).trim()),
    nom_organo_adscripcion_cd: txt(ctx.ente.organoAdscripcion),

    fec_limite_entrega_oferta_cd: fecha(acta.fechaCierreOfertas),
    hora_limite_entrega_oferta_cd: horaDoce(acta.horaCierreOfertas) || SIN_DATO,
    lugar_recepcion_oferta_cd: txt(sinPunto(cadena(acta.lugarRecepcion))),
    dias_validez_oferta_cd: txt(acta.diasValidezOferta),

    // Sobre único: recaudos legales
    ...legal.encontrados,
    sustituto_dj_rif_vigente_cd:
      legal.encontrados.mod_copia_rif_vigente_cd && si(legalDatos.permiteDeclaracionRif),
    sustituto_dj_certificado_rnc_cd:
      legal.encontrados.mod_certificado_rnc_cd && si(legalDatos.permiteDeclaracionRnc),
    desc_otro_recaudo_sobre1_cd: legal.otros.map((c) => ({
      desc_otro_recaudo_sobre1_cd: sinPunto(cadena(c.nombre)),
    })),
    modelo_otro_recaudo_sobre1_cd: legal.otros
      .filter((c) => c.tieneModelo)
      // La plantilla imprime cada modelo con la misma marca de la lista de recaudos.
      .map((c) => ({ desc_otro_recaudo_sobre1_cd: c.nombre })),

    // Calificación financiera y técnica (pasa / no pasa)
    ...financiera.encontrados,
    otro_criterio_calif_finan_cd: financiera.otros.map((c) => ({
      aspecto_evaluar_finan_cd: txt(c.nombre),
      definicion_tecnica_finan_cd: txt(c.descripcion),
      criterio_aprobacion_finan_cd: txt(c.pregunta),
    })),
    ...tecnica.encontrados,
    otro_criterio_calif_tecn_cd: tecnica.otros.map((c) => ({
      aspecto_evaluar_tecn_cd: txt(c.nombre),
      definicion_tecnica_tecn_cd: txt(c.descripcion),
      criterio_aprobacion_tecn_cd: txt(c.pregunta),
    })),

    // Razonabilidad económica
    margen_desviacion_aceptable_cd: txt(razonabilidad.margenDesviacion),
    otro_criterio_eval_cd: otrosEvaluacion.map((c) => ({
      nivel_analisis_eval_cd: txt(c.crudo.nivel ?? c.nombre),
      criterio_evaluado_eval_cd: txt(c.crudo.criterio ?? c.descripcion),
      parametro_aprobacion_eval_cd: txt(c.crudo.parametro ?? c.pregunta),
      dictamen_matriz_eval_cd: txt(c.crudo.dictamen),
    })),

    // Moneda, CRS y garantías
    moneda_diferente_cd: si(ag.monedaDiferente),
    moneda_nacional_cd: !si(ag.monedaDiferente),
    nom_moneda_extranjera_cd: txt(ag.moneda),
    aplica_crs_cd: ctx.aplicaCrs,
    porcentaje_responsabilidad_social_cd: txt(ag.porcentajeCrs),
    // Las plantillas escriben el punto después de la marca.
    forma_responsabilidad_social_cd: txt(cadena(ag.formaCrs).replace(/[\s.]+$/, '')),
    porcentaje_fiel_cumplimiento_cd: txt(ag.porcentajeFielCumplimiento),
    // La retención usa el porcentaje cargado en la Fase 1, no uno fijo.
    porcentaje_fiel_cumplimiento_letras_cd:
      porcentajeEnLetras(cadena(ag.porcentajeFielCumplimiento)) ?? SIN_DATO,
    retencion_fiel_cumplimiento_cd: si(ag.retencionFielCumplimiento),
    requiere_garantia_laboral_cd: si(ag.requiereGarantiaLaboral),
    porcentaje_garantia_laboral_cd: txt(ag.porcentajeGarantiaLaboral),
    porcentaje_garantia_laboral_letras_cd:
      porcentajeEnLetras(cadena(ag.porcentajeGarantiaLaboral)) ?? SIN_DATO,
    retencion_fianza_laboral_cd: si(ag.requiereGarantiaLaboral) && si(ag.retencionFianzaLaboral),
    poliza_responsabilidad_civil_cd: civil,
    monto_responsabilidad_civil_bs_cd: civil && montoCivil > 0 ? bs(montoCivil) : SIN_DATO,
    monto_responsabilidad_civil_bs_letras_cd:
      civil && montoCivil > 0 ? cifraEnLetras(montoCivil) : SIN_DATO,
    porcentaje_responsabilidad_civil_cd: txt(ag.porcentajeResponsabilidadCivil),
    anticipo_contrato_cd: si(ag.anticipoContrato),
    porcentaje_anticipo_cd: txt(ag.porcentajeAnticipo),

    // Anexo: presupuesto base
    items_presupuesto_cd: ctx.presupuesto.map((i, n) => ({
      numero_item_cd: String(n + 1),
      descripcion_item_cd: txt(i.descripcion),
      codigo_partida_cd: txt(i.partida),
      unidad_medida_cd: txt(i.unidad),
      cantidad_requerida_cd: formatCurrencyVE(i.cantidad),
      precio_unitario_estimado_cd: bs(i.precioUnitario),
      total_items_cd: bs(Math.round(i.cantidad * i.precioUnitario * 100) / 100),
    })),

    // Firma de la Máxima Autoridad o su delegado
    nom_completo_autoridad: f.nombre,
    cedula_autoridad: f.cedula,
    cargo_oficial_autoridad: f.cargo,
    datos_designacion_autoridad: f.designacion,

    // Anexo: modelo de contrato
    clausulas_custom_cd: ordenarClausulas(clausulas).map((c, i) => ({
      num_clausula_custom_cd: ordinalClausula(i + 1),
      titulo_clausula_custom_cd: cadena(c.titulo).trim().toLocaleUpperCase('es') || SIN_DATO,
      cuerpo_clausula_custom_cd: aTextoPlano(
        renderizarPildoras(expandirBloques(cadena(c.cuerpoHtml), bloques), valores, 'VALOR'),
      ),
    })),
  };
}
