import { z } from 'zod';
import { leerTextoRico, limpiarTextoRico, textoDeRico } from '../common/utils/texto-rico.util';
import { parrafoCrs, parrafoGarantias } from './clausulas-condicionales';
import { resolverMarcas } from './marcas';
import type {
  ContextoME,
  ResultadoME,
  ParcialME,
  DocumentoME,
  RecaudoME,
  ProveedorME,
} from './tipos';

const texto = (limite = 5000) => z.string().trim().max(limite).default('');
const fecha = z.union([z.iso.date(), z.literal('')]).default('');
const hora = z.union([z.iso.time({ precision: -1 }), z.literal('')]).default('');
const opcion = <T extends readonly string[]>(...valores: T) =>
  z.enum([...valores, ''] as [...T, '']).default('');
// null representa una decisión que el usuario aún no ha tomado.
const pregunta = z.boolean().nullable().default(null);
const importe = z.number().nonnegative().max(1e14).default(0);
const dias = z.number().int().min(0).max(36500).default(0);
/** Cantidades con hasta dos decimales (2,5 m², 0,75 h). */
export const cantidadME = z
  .number()
  .nonnegative()
  .max(1e9)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-4, 'Hasta dos decimales');
/** Texto con formato de una cláusula. Es opcional: sin él vale el texto plano. */
export const htmlME = z.string().max(90000).optional();
/** Si llega el HTML se guarda limpio y el texto plano sale de él, para que no se contradigan. */
export function conFormatoME<T extends { texto: string; html?: string }>(c: T): T {
  if (!c.html?.trim()) {
    const plano = { ...c };
    delete plano.html;
    return plano;
  }
  const html = limpiarTextoRico(c.html);
  return { ...c, html, texto: textoDeRico(html) };
}
/** Cuerpo de una cláusula para el documento: con formato si lo tiene. */
export const cuerpoME = (c: { texto: string; html?: string }) =>
  c.html ? { lineas: [], ricas: leerTextoRico(c.html) } : { lineas: c.texto.split('\n') };
const pct = z.number().min(0).max(100).default(0);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const perfil = z.enum(['PRIVADO', 'NATURAL', 'PUBLICO']);
export const esquemaProveedor = z.object({
  id,
  tipo: perfil.default('PRIVADO'),
  nombre: texto(255),
  rif: texto(30),
  direccion: texto(500),
  justificacion: texto(),
  capTecnica: texto(),
  capLegal: texto(),
  capFinanciera: texto(),
  resultado: opcion('ACREDITADO', 'PENDIENTE', 'NO_RECOMENDADO'),
  estatusRnc: texto(),
  fechaRnc: fecha,
  respaldo: texto(),
  solvencias: texto(),
  conflicto: texto(),
  unidadExpediente: texto(),
  codigo: texto(100),
  fechaEmision: fecha,
  representante: texto(255),
  cedulaRepresentante: texto(30),
  correo: texto(150),
  canal: opcion('FISICO', 'CORREO', 'MIXTO'),
  fechaRecepcion: z
    .union([z.iso.datetime({ local: true, precision: -1 }), z.literal('')])
    .default(''),
});
export type Proveedor1 = z.infer<typeof esquemaProveedor>;
const requisito = z.object({
  id,
  nombre: texto(200),
  evidencia: texto(),
  parametro: texto(),
  esencial: pregunta,
  aplica: z.array(perfil).max(3).default([]),
  oportunidad: z.enum(['OFERTA', 'FORMALIZACION']).default('OFERTA'),
});
const renglon = z.object({
  id,
  descripcion: texto(1000),
  unidad: texto(100),
  partida: texto(150),
  cantidad: cantidadME,
  precio: importe,
  // Mariana pide 16 % mientras no se elija otra; el front aún no envía la alícuota.
  alicuotaIva: z.union([z.literal(16), z.literal(8), z.literal(0)]).default(16),
});
export const titulos1 = {
  1: 'Actividades previas y justificación',
  2: 'Especificaciones técnicas y TDR',
  3: 'Punto de cuenta y acta de inicio',
  4: 'Condiciones económicas y formalización',
  5: 'Modelo de contrato o convenio',
  6: 'Presupuesto base',
  7: 'Régimen RNC y SNC',
  8: 'Matriz de verificación legal',
  9: 'Capacidad técnica y financiera',
  10: 'Costos y razonabilidad económica',
};
export type Modulo1 = keyof typeof titulos1;
export const modulos1 = Object.keys(titulos1).map(Number) as Modulo1[];
export const esquema1 = z.object({
  completados: z.array(z.number().int().min(1).max(10)).max(10).default([]),
  fechaRequerimiento: fecha,
  pac: opcion('PAC', 'MODIFICADO', 'SOBREVENIDA'),
  justificacionPac: texto(),
  recurrencia: texto(),
  almacen: pregunta,
  numeroAlmacen: texto(100),
  fechaAlmacen: fecha,
  fraccionamiento: opcion('NO', 'SI', 'REVISION'),
  certificacion: texto(),
  vinculacion: texto(),
  necesidad: texto(),
  ventajas: texto(),
  naturaleza: texto(),
  correspondencia: texto(),
  evidencia: texto(),
  autorizacionCentral: opcion('OTORGADA', 'EN_TRAMITE', 'PENDIENTE'),
  numeroAutorizacion: texto(100),
  fechaAutorizacion: fecha,
  organoAutoriza: texto(255),
  numeroDesabastecimiento: texto(100),
  fechaDesabastecimiento: fecha,
  autoridadDesabastecimiento: texto(255),
  calidad: texto(),
  proyectoObras: pregunta,
  numeroProyecto: texto(100),
  responsableProyecto: texto(255),
  moneda: opcion('Bs.', 'USD', 'EUR'),
  fechaEstudio: fecha,
  estudio: texto(),
  prevision: texto(),
  cdp: pregunta,
  numeroCdp: texto(100),
  fechaCdp: fecha,
  partida: texto(255),
  montoCdp: importe,
  supervision: texto(255),
  codigoInforme: texto(100),
  fechaInforme: fecha,
  conclusion: texto(),
  recomendacion: opcion('PROCEDE', 'CONDICIONADA', 'NO_PROCEDE'),
  revisor: pregunta,
  nombreRevisor: texto(150),
  cargoRevisor: texto(150),
  anexo: z
    .object({
      id,
      nombre: z
        .string()
        .trim()
        .max(255)
        .regex(/\.(pdf|docx)$/i),
    })
    .nullable()
    .default(null),
  codigoPunto: texto(100),
  fechaPunto: fecha,
  decision: opcion('PENDIENTE', 'AUTORIZADO', 'DEVUELTO', 'NO_AUTORIZADO'),
  fechaActa: fecha,
  horaActa: hora,
  responsableUc: texto(255),
  aprobacion: texto(),
  instruido: texto(255),
  autenticidad: texto(),
  codigoCondiciones: texto(100),
  normas: z.array(z.string().trim().min(1).max(5000)).max(100).default([]),
  normativa: texto(),
  otraMoneda: pregunta,
  nombreMoneda: texto(100),
  pago: texto(),
  correccion: texto(),
  validez: dias,
  tipoDiasValidez: opcion('HABILES', 'CONTINUOS'),
  pruebas: texto(),
  exigeEnsayos: pregunta,
  ensayos: texto(),
  plazo: texto(100),
  lugar: texto(300),
  cronograma: texto(),
  evento: opcion('FIRMA', 'ACTA', 'ANTICIPO', 'OTRO'),
  otroEvento: texto(150),
  obra: texto(),
  medio: texto(300),
  fechaRecepcion: fecha,
  horaRecepcion: hora,
  consorcio: pregunta,
  reglaConsorcio: texto(),
  direccionUc: texto(300),
  correoUc: texto(150),
  notificacion: texto(),
  exigeGarantias: pregunta,
  justificacionGarantias: texto(),
  fiel: pregunta,
  pctFiel: pct,
  retencionFiel: pregunta,
  laboral: pregunta,
  pctLaboral: pct,
  retencionLaboral: pregunta,
  mantenimiento: pregunta,
  pctMantenimiento: pct,
  anticipo: pregunta,
  pctAnticipo: pct,
  civil: pregunta,
  pctCivil: pct,
  montoCivil: importe,
  aplicaCrs: pregunta,
  crs: pct,
  modalidadCrs: opcion('FONDO', 'PROYECTO', 'MIXTO'),
  detalleCrs: texto(),
  instrumento: opcion('CONTRATO', 'ORDEN_COMPRA', 'ORDEN_SERVICIO'),
  diasGarantias: dias,
  diasFirma: dias,
  tipoDias: opcion('HABILES', 'CONTINUOS'),
  penalidad: importe,
  anexos: z.array(z.string().trim().min(1).max(255)).max(100).default([]),
  clausulas: z
    .array(
      z
        .object({
          titulo: texto(255),
          texto: texto(30000),
          html: htmlME,
          alcance: z.enum(['EXPEDIENTE', 'MODALIDAD', 'TODAS']),
        })
        .transform(conFormatoME),
    )
    .max(200)
    .default([]),
  renglones: z.array(renglon).max(1000).default([]),
  proveedores: z.array(esquemaProveedor).max(200).default([]),
  inscripcion: opcion('EXIGIBLE', 'EXENTO'),
  actualizacion: opcion('EXIGIBLE', 'EXENTO'),
  calificacion: opcion('EXENTO', 'REFERENCIA'),
  habilitacion: opcion('CERTIFICADO', 'VERIFICACION'),
  criterio: texto(),
  perfilLegal: opcion('PRIVADO', 'NATURAL', 'PUBLICO', 'FINANCIERA', 'MIXTO'),
  subsanacion: texto(),
  recaudos: z.array(requisito).max(200).default([]),
  criterios: z.array(requisito).max(200).default([]),
  exigeFinanciera: pregunta,
  soportes: z.array(requisito).max(200).default([]),
  formato: opcion('BIENES', 'SERVICIOS', 'APU', 'HONORARIOS', 'TARIFA', 'COTIZACION'),
  justificacionCostos: texto(),
  aplicaGastos: pregunta,
  gastos: pct,
  aplicaUtilidad: pregunta,
  utilidad: pct,
  aplicaDesviacion: pregunta,
  desviacion: pct,
});
export type Fase1Data = z.infer<typeof esquema1>;
export type Matriz1 = 'recaudos' | 'criterios' | 'soportes';
export const exentoPublico = (d: Fase1Data) =>
  d.proveedores.some(aceptable) &&
  d.proveedores.filter(aceptable).every((p) => p.tipo === 'PUBLICO');
export function aceptable(p: Proveedor1) {
  return p.resultado !== 'NO_RECOMENDADO';
}
export function numeral1(ctx: ContextoME) {
  return (
    [
      'ART5_SERVICIOS_PROFESIONALES',
      'ART5_SERVICIOS_FINANCIEROS',
      'ART5_ADQUISICION_INMUEBLES',
      'ART5_ADQUISICION_SEMOVIENTES',
      'ART5_OBRAS_ARTISTICAS_LITERARIAS_CIENTIFICAS',
      'ART5_ALIANZAS_COMERCIALES_ESTRATEGICAS',
      'ART5_SERVICIOS_BASICOS_INDISPENSABLES',
      'ART5_EJECUCION_DIRECTA_ADMINISTRACION',
      'ART5_CONTRATACION_ENTES_ESTADO',
      'ART5_ENCOMIENDAS_GESTION',
      'ART5_COMPRAS_CAJA_CHICA',
      'ART5_ESTADOS_EXCEPCION',
      'ART5_SEGURIDAD_DEFENSA_INTELIGENCIA',
      'ART5_DESABASTECIMIENTO_PRIMERA_NECESIDAD',
    ].indexOf(ctx.causal) + 1
  );
}
export function sinGarantias(d: Fase1Data, ctx: ContextoME) {
  return [8, 9, 10, 11].includes(numeral1(ctx)) || exentoPublico(d);
}
export function omitido1(m: Modulo1, d: Fase1Data, ctx: ContextoME) {
  return (
    (m === 5 && d.instrumento.startsWith('ORDEN_')) ||
    (m === 7 && (exentoPublico(d) || numeral1(ctx) === 9))
  );
}
/** Céntimos de cantidad × precio, ambos con dos decimales. */
export const centimosME = (cantidad: number, precio: number) =>
  Math.round((Math.round(cantidad * 100) * Math.round(precio * 100)) / 100);
/** Subtotal, IVA y total; el IVA se suma por renglón y se redondea una sola vez. */
export function totalesME(renglones: { cantidad: number; precio: number; alicuotaIva?: number }[]) {
  let subtotal = 0,
    iva = 0;
  for (const r of renglones) {
    const base = centimosME(r.cantidad, r.precio);
    subtotal += base;
    iva += base * (r.alicuotaIva ?? 16);
  }
  iva = Math.round(iva / 100);
  return { subtotal: subtotal / 100, iva: iva / 100, total: (subtotal + iva) / 100 };
}
/** Presupuesto base con IVA: es el que se compara con el umbral del CRS y con las ofertas. */
export const presupuesto1 = (d: Fase1Data) => totalesME(d.renglones).total;
export function sugerirCrs1(d: Fase1Data, ctx: ContextoME) {
  if ([8, 9, 10].includes(numeral1(ctx)) || exentoPublico(d)) return false;
  const tasa = d.moneda === 'USD' ? ctx.tasaReferencialBcv : d.moneda === 'Bs.' ? 1 : undefined;
  if (!ctx.valorUcau || !presupuesto1(d) || !tasa) return null;
  return (presupuesto1(d) * tasa) / ctx.valorUcau > 2500;
}
export function garantias1(d: Fase1Data, ctx: ContextoME) {
  if (!d.exigeGarantias || sinGarantias(d, ctx)) return [];
  return [
    d.fiel && `Fiel cumplimiento (${d.pctFiel} %)`,
    d.laboral && `Laboral (${d.pctLaboral} %)`,
    d.mantenimiento && `Mantenimiento de oferta (${d.pctMantenimiento} %)`,
    d.anticipo && `Anticipo (${d.pctAnticipo} %)`,
    d.civil && `Responsabilidad civil (${d.pctCivil} %, ${d.moneda} ${d.montoCivil})`,
  ].filter((valor): valor is string => !!valor);
}

type ClaveCampo<T> = {
  [K in keyof T]: T[K] extends string | number | boolean | null ? K : never;
}[keyof T];
export interface Campo1<T = Fase1Data> {
  clave: ClaveCampo<T>;
  titulo: string;
  tipo:
    | 'text'
    | 'textarea'
    | 'date'
    | 'time'
    | 'email'
    | 'datetime-local'
    | 'number'
    | 'opcion'
    | 'pregunta';
  opciones?: Record<string, string>;
  minimo?: number;
  maximo?: number;
  entero?: boolean;
  opcional?: boolean;
}
export interface Paso1 {
  titulo: string;
  campos: Campo1[];
}
function formulario<T>() {
  type K = ClaveCampo<T>;
  const campo = (
    clave: K,
    titulo: string,
    tipo: Campo1<T>['tipo'] = 'text',
    opcional = false,
  ): Campo1<T> => ({ clave, titulo, tipo, opcional });
  const lista = (
    clave: K,
    titulo: string,
    opciones: Record<string, string>,
    opcional = false,
  ): Campo1<T> => ({ ...campo(clave, titulo, 'opcion', opcional), opciones });
  const sn = (clave: K, titulo: string) => campo(clave, titulo, 'pregunta');
  const area = (clave: K, titulo: string, opcional = false) =>
    campo(clave, titulo, 'textarea', opcional);
  const fecha = (clave: K, titulo: string) => campo(clave, titulo, 'date');
  const numero = (
    clave: K,
    titulo: string,
    minimo = 0.01,
    maximo = 1e14,
    entero = false,
  ): Campo1<T> => ({ ...campo(clave, titulo, 'number'), minimo, maximo, entero });
  return { campo, lista, sn, area, fecha, numero };
}
const { campo: c, lista: l, sn, area: a, fecha: f, numero: n } = formulario<Fase1Data>();
const tipoDias = { HABILES: 'Hábiles', CONTINUOS: 'Continuos' };
const diasCampo = (clave: ClaveCampo<Fase1Data>, titulo: string) =>
  n(clave, titulo, 1, 36500, true);
export const instrumentos1 = {
  CONTRATO: 'Contrato formal o convenio',
  ORDEN_COMPRA: 'Orden de compra',
  ORDEN_SERVICIO: 'Orden de servicio',
};
export const perfiles1 = {
  PRIVADO: 'Persona jurídica privada',
  NATURAL: 'Persona natural',
  PUBLICO: 'Órgano o ente público',
};
// Este catálogo alimenta los pasos del editor, la validación y los campos impresos.
export function pasos1(m: Modulo1, d: Fase1Data, ctx: ContextoME): Paso1[] {
  const num = numeral1(ctx),
    apn = num >= 12;
  const paso = (titulo: string, ...campos: (Campo1 | false | null)[]) => ({
    titulo,
    campos: campos.filter((x): x is Campo1 => !!x),
  });
  const gar = d.exigeGarantias && !sinGarantias(d, ctx);
  switch (m) {
    case 1:
      return [
        paso(
          'Requerimiento y planificación',
          f('fechaRequerimiento', 'Fecha del requerimiento'),
          l('pac', 'Situación en el PAC', {
            PAC: 'Contemplada en el PAC',
            MODIFICADO: 'Incorporada por modificación del PAC',
            SOBREVENIDA: 'No contemplada inicialmente por causa sobrevenida',
          }),
          d.pac === 'SOBREVENIDA' && a('justificacionPac', 'Justificación fuera del PAC'),
          a('recurrencia', 'Análisis de recurrencia y agrupación'),
          sn('almacen', '¿Corresponde certificar inexistencia en almacén?'),
          d.almacen && c('numeroAlmacen', 'N.º de certificado de inexistencia'),
          d.almacen && f('fechaAlmacen', 'Fecha del certificado de almacén'),
          l('fraccionamiento', 'Análisis de fraccionamiento', {
            NO: 'No constituye fraccionamiento',
            SI: 'Sí constituye fraccionamiento',
            REVISION: 'Requiere revisión',
          }),
          a('certificacion', 'Certificación o análisis sobre no fraccionamiento'),
        ),
        paso(
          'Justificación del supuesto del artículo 5',
          a('vinculacion', 'Vinculación con los objetivos institucionales'),
          a('necesidad', 'Necesidad técnica'),
          a('ventajas', 'Ventajas de la contratación'),
          a('naturaleza', 'Justificación de la naturaleza del objeto'),
          a('correspondencia', 'Correspondencia con el supuesto de exclusión'),
          a('evidencia', 'Evidencia específica del numeral'),
          apn &&
            l('autorizacionCentral', 'Autorización del nivel central de la APN', {
              OTORGADA: 'Otorgada',
              EN_TRAMITE: 'En trámite',
              PENDIENTE: 'Pendiente',
            }),
          apn &&
            d.autorizacionCentral === 'OTORGADA' &&
            c('numeroAutorizacion', 'Oficio o resolución'),
          apn &&
            d.autorizacionCentral === 'OTORGADA' &&
            f('fechaAutorizacion', 'Fecha de autorización'),
          apn && d.autorizacionCentral === 'OTORGADA' && c('organoAutoriza', 'Órgano que autoriza'),
          num === 14 && c('numeroDesabastecimiento', 'N.º de certificación de desabastecimiento'),
          num === 14 && f('fechaDesabastecimiento', 'Fecha de la certificación'),
          num === 14 && c('autoridadDesabastecimiento', 'Autoridad certificante'),
          a('calidad', 'Especificaciones y niveles de calidad'),
          sn('proyectoObras', '¿Existe proyecto de ingeniería para la obra?'),
          d.proyectoObras && c('numeroProyecto', 'N.º de proyecto'),
          d.proyectoObras && c('responsableProyecto', 'Responsable del proyecto'),
        ),
        paso(
          'Estudio de mercado y presupuesto',
          l('moneda', 'Moneda de contratación', {
            'Bs.': 'Bolívares',
            USD: 'USD a tasa BCV',
            EUR: 'EUR a tasa BCV',
          }),
          f('fechaEstudio', 'Fecha del estudio de mercado'),
          a('estudio', 'Soporte del estudio de mercado'),
          a('prevision', 'Previsión presupuestaria'),
          sn('cdp', '¿Dispone de certificación presupuestaria previa?'),
          d.cdp && c('numeroCdp', 'N.º de certificación presupuestaria'),
          d.cdp && f('fechaCdp', 'Fecha de certificación'),
          d.cdp && c('partida', 'Partida presupuestaria'),
          d.cdp && n('montoCdp', 'Monto certificado'),
          c('supervision', 'Supervisión del contrato'),
        ),
        paso(
          'Informe de justificación',
          c('codigoInforme', 'N.º de informe técnico y jurídico'),
          f('fechaInforme', 'Fecha del informe'),
          a('conclusion', 'Conclusión de procedencia'),
          l('recomendacion', 'Recomendación', {
            PROCEDE: 'Recomienda la procedencia',
            CONDICIONADA: 'Recomienda procedencia condicionada',
            NO_PROCEDE: 'No recomienda procedencia',
          }),
          sn('revisor', '¿Interviene un revisor?'),
          d.revisor && c('nombreRevisor', 'Nombre del revisor'),
          d.revisor && c('cargoRevisor', 'Cargo del revisor'),
        ),
      ];
    case 3:
      return [
        paso(
          'Punto de cuenta de la máxima autoridad',
          c('codigoPunto', 'N.º de punto de cuenta'),
          f('fechaPunto', 'Fecha del punto de cuenta'),
          l('decision', 'Decisión de la máxima autoridad', {
            PENDIENTE: 'Pendiente de decisión',
            DEVUELTO: 'Devuelto para corrección',
            AUTORIZADO: 'Autorizado',
            NO_AUTORIZADO: 'No autorizado (cierre definitivo)',
          }),
        ),
        ...(d.decision === 'AUTORIZADO'
          ? [
              paso(
                'Acta de inicio de la unidad contratante',
                f('fechaActa', 'Fecha del acta de inicio'),
                c('horaActa', 'Hora', 'time'),
                c('responsableUc', 'Responsable designado'),
                a('aprobacion', 'Declaración de aprobación de condiciones'),
                c('instruido', 'Unidad o funcionario instruido'),
                a('autenticidad', 'Certificación de autenticidad'),
              ),
            ]
          : []),
      ];
    case 4:
      return [
        paso(
          'Condiciones económicas',
          c('codigoCondiciones', 'N.º de condiciones generales'),
          a('normativa', 'Normativa adicional', true),
          sn('otraMoneda', '¿Se contempla moneda extranjera?'),
          d.otraMoneda && c('nombreMoneda', 'Nombre de la moneda'),
          a('pago', 'Modalidad y forma de pago'),
          a('correccion', 'Regla para la corrección de errores'),
          diasCampo('validez', 'Validez de la oferta en días'),
          l('tipoDiasValidez', 'Tipo de días de validez', tipoDias),
        ),
        paso(
          'Calidad y ejecución',
          a('pruebas', 'Pruebas de calidad e inspecciones'),
          sn('exigeEnsayos', '¿Exige ensayos especializados?'),
          d.exigeEnsayos && a('ensayos', 'Ensayos de laboratorio'),
          c('plazo', 'Plazo de ejecución'),
          c('lugar', 'Lugar de entrega o ejecución'),
          a('cronograma', 'Cronograma de entrega'),
          l('evento', 'Inicio del plazo', {
            FIRMA: 'Firma del instrumento',
            ACTA: 'Acta de inicio de ejecución',
            ANTICIPO: 'Pago efectivo del anticipo',
            OTRO: 'Otro',
          }),
          d.evento === 'OTRO' && c('otroEvento', 'Especifique el evento'),
          (d.proyectoObras || ctx.tipo === 'OBRAS') && a('obra', 'Documentación de obra'),
        ),
        paso(
          'Recepción y notificaciones',
          c('medio', 'Lugar o medio de recepción'),
          f('fechaRecepcion', 'Fecha límite de recepción'),
          c('horaRecepcion', 'Hora límite', 'time'),
          sn('consorcio', '¿Se admite participación conjunta?'),
          a('reglaConsorcio', 'Reglas de participación conjunta'),
          c('direccionUc', 'Dirección de la unidad contratante'),
          c('correoUc', 'Correo oficial de la unidad contratante', 'email'),
          a('notificacion', 'Medio de notificación de adjudicación'),
        ),
        paso(
          'Garantías contractuales',
          !sinGarantias(d, ctx) && sn('exigeGarantias', '¿Se exigen garantías?'),
          !gar && a('justificacionGarantias', 'Justificación de no exigencia'),
          gar && sn('fiel', '¿Fianza de fiel cumplimiento?'),
          gar && d.fiel && n('pctFiel', 'Fiel cumplimiento (%)', 20, 100),
          gar && d.fiel && sn('retencionFiel', '¿Retención por fiel cumplimiento?'),
          gar && sn('laboral', '¿Fianza laboral?'),
          gar && d.laboral && n('pctLaboral', 'Garantía laboral (%)', 1, 10),
          gar && d.laboral && sn('retencionLaboral', '¿Retención por fianza laboral?'),
          gar && sn('mantenimiento', '¿Garantía de mantenimiento de oferta?'),
          gar && d.mantenimiento && n('pctMantenimiento', 'Mantenimiento (%)', 0.5, 10),
          gar && sn('anticipo', '¿Garantía de anticipo?'),
          gar && d.anticipo && n('pctAnticipo', 'Anticipo (%)', 1, 50),
          gar && sn('civil', '¿Póliza de responsabilidad civil?'),
          gar && d.civil && n('pctCivil', 'Responsabilidad civil (%)', 1, 100),
          gar && d.civil && n('montoCivil', 'Monto de la póliza'),
        ),
        paso(
          'Responsabilidad social y formalización',
          sn('aplicaCrs', '¿Aplica el compromiso de responsabilidad social?'),
          d.aplicaCrs && n('crs', 'CRS (%)', 1, 10),
          d.aplicaCrs &&
            l('modalidadCrs', 'Modalidad de CRS', {
              FONDO: 'Aporte en dinero al fondo',
              PROYECTO: 'Proyecto social',
              MIXTO: 'Mixta',
            }),
          a(
            'detalleCrs',
            d.aplicaCrs
              ? 'Condiciones del compromiso'
              : 'Justificación de la no exigibilidad de CRS',
          ),
          l('instrumento', 'Instrumento de formalización', instrumentos1),
          gar && diasCampo('diasGarantias', 'Entrega de garantías en días'),
          diasCampo('diasFirma', 'Formalización en días'),
          l('tipoDias', 'Cómputo de días', tipoDias),
          n('penalidad', 'Penalidad diaria'),
        ),
      ];
    case 7:
      return [
        paso(
          'Cuatro dimensiones del registro',
          l('inscripcion', 'Inscripción RNC', {
            EXIGIBLE: 'Exigible en oferta',
            EXENTO: 'Exento por art. 49.3 LCP',
          }),
          l('actualizacion', 'Actualización RNC', {
            EXIGIBLE: 'Exigible en oferta',
            EXENTO: 'No exigible en este supuesto',
          }),
          l('calificacion', 'Calificación RNC', {
            EXENTO: 'Exento por ley',
            REFERENCIA: 'Referencia adicional por riesgo',
          }),
          l('habilitacion', 'Habilitación SNC', {
            CERTIFICADO: 'Certificado vigente',
            VERIFICACION: 'Verificación interna de no inhabilitación',
          }),
          a('criterio', 'Criterio jurídico consolidado'),
        ),
      ];
    case 8:
      return [
        paso(
          'Condiciones de verificación',
          l('perfilLegal', 'Perfil jurídico del oferente', {
            ...perfiles1,
            FINANCIERA: 'Entidad financiera regulada',
            MIXTO: 'Mixto o indistinto',
          }),
          a('subsanacion', 'Regla para subsanar omisiones no esenciales'),
        ),
      ];
    case 9:
      return [
        paso(
          'Capacidad técnica y financiera',
          sn('exigeFinanciera', '¿Se exigen soportes financieros adicionales?'),
        ),
      ];
    case 10:
      return [
        paso(
          'Estructura de costos y topes',
          l('formato', 'Esquema requerido', {
            BIENES: 'Estructura detallada de bienes',
            SERVICIOS: 'Estructura detallada de servicios',
            APU: 'Análisis de precios unitarios de obras',
            HONORARIOS: 'Desglose de honorarios y gastos reembolsables',
            TARIFA: 'Tarifa oficial regulada o baremo gremial',
            COTIZACION: 'Cotización comercial detallada',
          }),
          ['TARIFA', 'COTIZACION'].includes(d.formato) &&
            a('justificacionCostos', 'Justificación de la excepción'),
          sn('aplicaGastos', '¿Aplica un tope para gastos administrativos?'),
          d.aplicaGastos &&
            n('gastos', 'Tope de gastos administrativos (máximo 12,50 %)', 0.01, 12.5),
          sn('aplicaUtilidad', '¿Aplica un tope de utilidad?'),
          d.aplicaUtilidad && n('utilidad', 'Tope de utilidad (máximo 30 %)', 0.01, 30),
          sn('aplicaDesviacion', '¿Controlar desviación frente al presupuesto base?'),
          d.aplicaDesviacion && n('desviacion', 'Desviación de referencia', 0.01, 100),
        ),
      ];
    default:
      return [];
  }
}

export function camposProveedor(p: Proveedor1, invitacion = false) {
  const { campo: c, area: a, lista: l, fecha: f } = formulario<Proveedor1>();
  if (invitacion)
    return [
      c('codigo', 'N.º de solicitud'),
      f('fechaEmision', 'Fecha de emisión'),
      c('representante', p.tipo === 'NATURAL' ? 'Persona de contacto' : 'Representante legal'),
      c('cedulaRepresentante', 'Cédula del representante legal', 'text', true),
      c('correo', 'Correo de contacto', 'email'),
      l(
        'canal',
        'Canal de envío',
        { FISICO: 'Físico', CORREO: 'Correo electrónico', MIXTO: 'Mixto' },
        true,
      ),
      c('fechaRecepcion', 'Acuse de recibo', 'datetime-local', true),
    ];
  const pub = p.tipo === 'PUBLICO';
  return [
    l('tipo', 'Perfil del proveedor', perfiles1),
    c(
      'nombre',
      p.tipo === 'NATURAL'
        ? 'Nombres y apellidos'
        : pub
          ? 'Nombre del órgano o ente'
          : 'Razón social',
    ),
    c('rif', 'RIF'),
    c('direccion', 'Domicilio fiscal'),
    a('justificacion', 'Justificación de la selección'),
    a('capTecnica', 'Capacidad técnica'),
    a('capLegal', pub ? 'Atribución o competencia legal' : 'Capacidad legal'),
    a('capFinanciera', 'Capacidad financiera'),
    l('resultado', 'Resultado preliminar', {
      ACREDITADO: 'Capacidades acreditadas',
      PENDIENTE: 'Documentos pendientes',
      NO_RECOMENDADO: 'No recomendado',
    }),
    ...(!pub
      ? [
          a('estatusRnc', 'Estatus RNC y SNC'),
          f('fechaRnc', 'Fecha de consulta al RNC'),
          a('solvencias', 'Solvencias'),
        ]
      : []),
    a('respaldo', pub ? 'Acto de creación y respaldo institucional' : 'Documentos de respaldo'),
    a('conflicto', 'Declaración sobre conflicto de intereses'),
    a('unidadExpediente', 'Unidad responsable del expediente'),
  ];
}
export function errorCampo1<T>(campo: Campo1<T>, datos: T) {
  const valor = datos[campo.clave];
  if (valor === null || valor === undefined || (typeof valor === 'string' && !valor.trim()))
    return campo.opcional ? '' : `Complete «${campo.titulo}».`;
  if (campo.tipo === 'email' && !z.email().safeParse(valor).success)
    return `Revise el correo en «${campo.titulo}».`;
  if (
    campo.tipo === 'number' &&
    (typeof valor !== 'number' ||
      valor < (campo.minimo ?? 0) ||
      valor > (campo.maximo ?? Infinity) ||
      !Number.isSafeInteger(Math.round(valor * 100)) ||
      Math.round(valor * 100) / 100 !== valor ||
      (campo.entero && !Number.isInteger(valor)))
  ) {
    const rango =
      campo.maximo === 1e14 ? `desde ${campo.minimo}` : `entre ${campo.minimo} y ${campo.maximo}`;
    return `«${campo.titulo}» requiere un valor ${campo.entero ? 'entero' : 'de hasta dos decimales'} ${rango}.`;
  }
  return '';
}
export const rif1 = (rif: string) => rif.toUpperCase().replace(/[.\s-]/g, '');
export function errorProveedor1(p: Proveedor1, d: Fase1Data, ctx: ContextoME, invitacion = false) {
  for (const campo of camposProveedor(p, invitacion)) {
    const e = errorCampo1(campo, p);
    if (e) return e;
  }
  if (invitacion) {
    if (p.fechaEmision < d.fechaActa || p.fechaEmision > d.fechaRecepcion)
      return 'La emisión debe estar entre el acta y la recepción de cotizaciones.';
    if (p.fechaRecepcion && p.fechaRecepcion.slice(0, 10) < p.fechaEmision)
      return 'El acuse de recibo no puede preceder a la solicitud.';
    if (
      d.proveedores.some(
        (x) =>
          x.id !== p.id &&
          aceptable(x) &&
          x.codigo.trim().toLowerCase() === p.codigo.trim().toLowerCase(),
      )
    )
      return 'El correlativo de invitación ya está registrado.';
  } else {
    if (!/^[VEJPGC]\d{8,9}$/.test(rif1(p.rif)))
      return 'El RIF debe contener letra, 7 u 8 dígitos y verificador.';
    if (d.proveedores.some((x) => x.id !== p.id && rif1(x.rif) === rif1(p.rif)))
      return 'El RIF ya está registrado.';
    if (numeral1(ctx) === 9 && p.tipo !== 'PUBLICO')
      return 'El numeral 9 corresponde a contrataciones entre entes públicos.';
  }
  return '';
}
const unicos = (filas: { id: string }[]) => new Set(filas.map((r) => r.id)).size === filas.length;
export function errorRenglon1(r: Fase1Data['renglones'][number]) {
  if (!r.descripcion.trim() || !r.partida.trim() || !r.unidad.trim())
    return 'Complete descripción, partida y unidad de medida.';
  if (
    r.cantidad <= 0 ||
    Math.round(r.cantidad * 100) / 100 !== r.cantidad ||
    r.precio <= 0 ||
    Math.round(r.precio * 100) / 100 !== r.precio ||
    !Number.isSafeInteger(Math.round(r.precio * 100) * Math.round(r.cantidad * 100))
  )
    return 'Indique una cantidad y un precio positivos con hasta dos decimales.';
  return '';
}
function errorMatriz(d: Fase1Data, clave: Matriz1) {
  const filas = d[clave];
  const nombre = { recaudos: 'legal', criterios: 'técnica', soportes: 'financiera' }[clave];
  if (
    !filas.length ||
    filas.some(
      (r) => !r.nombre.trim() || !r.evidencia.trim() || !r.parametro.trim() || r.esencial === null,
    )
  )
    return `Complete la matriz ${nombre} con al menos un criterio, su evidencia, parámetro y carácter esencial.`;
  if (!unicos(filas)) return `Hay identificadores duplicados en la matriz ${nombre}.`;
  if (
    d.proveedores
      .filter(aceptable)
      .some(
        (p) =>
          (clave !== 'soportes' || p.tipo !== 'PUBLICO') &&
          !filas.some((r) => !r.aplica.length || r.aplica.includes(p.tipo)),
      )
  )
    return `La matriz ${nombre} debe cubrir todos los perfiles aplicables.`;
  return '';
}
export function errorModulo1(m: Modulo1, d: Fase1Data, ctx: ContextoME) {
  if (omitido1(m, d, ctx)) return '';
  for (const paso of pasos1(m, d, ctx))
    for (const campo of paso.campos) {
      const e = errorCampo1(campo, d);
      if (e) return e;
    }
  switch (m) {
    case 1:
      if (!numeral1(ctx)) return 'Seleccione una causal válida del artículo 5 en la ficha.';
      if (d.almacen && d.fechaAlmacen > d.fechaRequerimiento)
        return 'El certificado de almacén no puede ser posterior al requerimiento.';
      if (d.fechaEstudio > d.fechaRequerimiento)
        return 'El estudio de mercado no puede ser posterior al requerimiento.';
      if (d.fechaInforme < d.fechaRequerimiento)
        return 'El informe de justificación no puede preceder al requerimiento.';
      break;
    case 2:
      if (!d.anexo) return 'Cargue el Anexo I en PDF o DOCX.';
      break;
    case 3:
      if (d.fechaPunto < d.fechaInforme)
        return 'El punto de cuenta no puede preceder al informe de justificación.';
      if (d.decision !== 'AUTORIZADO')
        return 'La máxima autoridad debe autorizar el punto de cuenta.';
      if (d.fechaActa < d.fechaPunto) return 'El acta no puede preceder al punto de cuenta.';
      break;
    case 4:
      if (!d.normas.length) return 'Seleccione al menos una normativa aplicable.';
      if (d.fechaRecepcion < d.fechaActa)
        return 'La recepción de ofertas no puede preceder al acta de inicio.';
      if (sinGarantias(d, ctx) && d.exigeGarantias)
        return 'No corresponden garantías en este supuesto. Revise la exención.';
      if (d.exigeGarantias && !garantias1(d, ctx).length)
        return 'Indique al menos un tipo de garantía.';
      if (d.evento === 'ANTICIPO' && !(d.exigeGarantias && d.anticipo))
        return 'Para iniciar con el pago del anticipo debe exigirse su garantía.';
      if (d.exigeGarantias && d.diasGarantias > d.diasFirma)
        return 'La entrega de garantías no puede ser posterior a la formalización.';
      break;
    case 5:
      if (!d.clausulas.length || d.clausulas.some((r) => !r.titulo.trim() || !r.texto.trim()))
        return 'Complete al menos una cláusula del modelo de contrato.';
      break;
    case 6:
      if (!d.renglones.length || !unicos(d.renglones))
        return 'Agregue al menos un renglón válido sin duplicar identificadores.';
      for (const r of d.renglones) {
        const error = errorRenglon1(r);
        if (error) return error;
      }
      if (presupuesto1(d) > Number.MAX_SAFE_INTEGER / 100)
        return 'El presupuesto supera la precisión monetaria admitida.';
      break;
    case 8:
      return errorMatriz(d, 'recaudos');
    case 9:
      return errorMatriz(d, 'criterios') || (d.exigeFinanciera ? errorMatriz(d, 'soportes') : '');
  }
  return '';
}
export function avance1(d: Fase1Data, ctx: ContextoME) {
  const aplica = modulos1.filter((m) => !omitido1(m, d, ctx));
  const listo = (m: Modulo1) =>
    !aplica.includes(m) || (d.completados.includes(m) && !errorModulo1(m, d, ctx));
  const aptos = d.proveedores.filter(aceptable);
  const errorProv = !unicos(d.proveedores)
    ? 'Hay proveedores repetidos.'
    : d.proveedores.map((p) => errorProveedor1(p, d, ctx)).find(Boolean) ||
      (!aptos.length ? 'Registre al menos un proveedor recomendado.' : '');
  const habilitado = (m: Modulo1) => {
    if (omitido1(m, d, ctx)) return false;
    if ([1, 2, 6].includes(m)) return true;
    // Al reabrir un módulo se mantienen los datos posteriores, pero se bloquean
    // sus acciones hasta volver a completar todos los requisitos anteriores.
    return aplica.filter((x) => x < m).every(listo) && (m < 7 || !errorProv);
  };
  return {
    aplica,
    listo,
    habilitado,
    aptos,
    errorProv,
    invitar: aplica.every(listo) && !errorProv,
  };
}
const eventos1 = {
  FIRMA: 'la firma del instrumento',
  ACTA: 'la suscripción del acta de inicio de ejecución',
  ANTICIPO: 'el pago efectivo del anticipo',
};
/** Las cláusulas con lo que ya se sabe del expediente; lo del adjudicatario lo pone la Fase 4. */
function clausulas1(d: Fase1Data, ctx: ContextoME) {
  const valores = {
    OBJETO: ctx.objeto,
    EXPEDIENTE: ctx.codigo,
    ENTE: ctx.ente,
    AUTORIDAD: ctx.autoridad,
    UNIDAD_USUARIA: ctx.unidad,
    UNIDAD_CONTRATANTE: ctx.unidadContratante?.nombre,
    NUMERAL: String(numeral1(ctx) || ''),
    FORMA_DE_PAGO: d.pago.trim().replace(/\.+$/, ''),
    SUPERVISION: d.supervision.trim(),
    EVENTO_INICIO_PLAZO: d.evento === 'OTRO' ? d.otroEvento.trim() : d.evento && eventos1[d.evento],
    PENALIDAD_DIARIA: d.penalidad ? numeroTexto(d.penalidad) : '',
    MONEDA: d.moneda,
    GARANTIAS_CONTRACTUALES: parrafoGarantias(d, garantias1(d, ctx).length > 0, ctx.objeto),
    COMPROMISO_DE_RESPONSABILIDAD_SOCIAL: parrafoCrs(d),
  };
  return d.clausulas.map((c) => ({
    ...c,
    texto: resolverMarcas(c.texto, valores),
    ...(c.html && { html: resolverMarcas(c.html, valores, true) }),
  }));
}
export function resumen1(d: Fase1Data, ctx: ContextoME): ParcialME {
  const rnc = !omitido1(7, d, ctx);
  const publica = exentoPublico(d);
  const matriz = (clave: Matriz1): RecaudoME[] =>
    d[clave].map((r) => ({
      ...r,
      esencial: r.esencial === true,
      aplica: r.aplica.length ? r.aplica : undefined,
    }));
  const proveedores: ProveedorME[] = d.proveedores.filter(aceptable).map((p) => ({
    id: p.id,
    nombre: p.nombre,
    rif: p.rif,
    tipo: p.tipo,
    direccion: p.direccion,
    correo: p.correo,
    representante: p.representante,
    cedulaRepresentante: p.cedulaRepresentante,
    fechaEmision: p.fechaEmision,
  }));
  const apn = numeral1(ctx) >= 12;
  const garantias = garantias1(d, ctx);
  return {
    proveedores,
    renglones: d.renglones,
    presupuesto: totalesME(d.renglones),
    instrumento: d.instrumento || 'CONTRATO',
    garantias,
    garantiasExigidas: garantias.length
      ? {
          fielCumplimiento: d.fiel ? d.pctFiel : null,
          retencionFielCumplimiento: !!d.fiel && !!d.retencionFiel,
          laboral: d.laboral ? d.pctLaboral : null,
          retencionLaboral: !!d.laboral && !!d.retencionLaboral,
          mantenimiento: d.mantenimiento ? d.pctMantenimiento : null,
          anticipo: d.anticipo ? d.pctAnticipo : null,
          responsabilidadCivil: d.civil ? d.pctCivil : null,
          montoResponsabilidadCivil: d.civil ? d.montoCivil : null,
        }
      : undefined,
    clausulas: d.instrumento === 'CONTRATO' ? clausulas1(d, ctx) : [],
    actividades: {
      proyectoObras: !!d.proyectoObras,
      numeroProyecto: d.proyectoObras ? d.numeroProyecto : '',
      numeroCdp: d.cdp ? d.numeroCdp : '',
      ...(d.cdp && { fechaCdp: d.fechaCdp, partidaCdp: d.partida, montoCdp: d.montoCdp }),
      autorizacionCentral: apn ? d.autorizacionCentral : '',
      moneda: d.moneda,
      ...(apn && d.autorizacionCentral === 'OTORGADA'
        ? {
            numeroAutorizacion: d.numeroAutorizacion,
            fechaAutorizacion: d.fechaAutorizacion,
            organoAutoriza: d.organoAutoriza,
          }
        : {}),
    },
    condiciones: {
      fechaRecepcion: d.fechaRecepcion,
      horaRecepcion: d.horaRecepcion,
      exigeEnsayos: !!d.exigeEnsayos,
      diasGarantias: garantias.length ? d.diasGarantias : 0,
      diasFirma: d.diasFirma,
      diasHabiles: d.tipoDias === 'HABILES',
      crs: d.aplicaCrs ? d.crs : 0,
      detalleCrs: d.detalleCrs,
    },
    rnc,
    regimen: rnc
      ? {
          inscripcion: d.inscripcion,
          actualizacion: d.actualizacion,
          calificacion: d.calificacion,
          habilitacion: d.habilitacion,
          criterio: d.criterio,
        }
      : undefined,
    recaudos: matriz('recaudos'),
    criterios: matriz('criterios'),
    exigeFinanciera: !!d.exigeFinanciera && !publica,
    soportes: d.exigeFinanciera && !publica ? matriz('soportes') : [],
    topes: {
      gastos: d.aplicaGastos ? d.gastos : 0,
      utilidad: d.aplicaUtilidad ? d.utilidad : 0,
      desviacion: d.aplicaDesviacion ? d.desviacion : 0,
    },
  };
}
/** Titular de la Unidad Contratante, que suscribe el acta, las solicitudes y el informe 3.1. */
export function firmaUnidad1({ unidadContratante: uc }: ContextoME) {
  return [
    uc?.nombre ?? '',
    uc
      ? [uc.responsable, uc.cargo, uc.cedula && 'C.I. ' + uc.cedula].filter(Boolean).join(' · ')
      : '',
    'Firma y sello ___________________________________',
  ].filter(Boolean);
}
export function textoCampo1<T>(campo: Campo1<T>, datos: T) {
  const valor = datos[campo.clave];
  if (valor == null || valor === '') return '';
  const texto =
    typeof valor === 'boolean'
      ? valor
        ? 'Sí'
        : 'No'
      : (campo.opciones?.[String(valor)] ?? String(valor));
  return campo.titulo + ' — ' + texto;
}
export const cantidadTexto = (n: number) => n.toLocaleString('es-VE', { maximumFractionDigits: 2 });
const numeroTexto = (n: number) =>
  n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const moneda1 = (d: Fase1Data, n: number) => d.moneda + ' ' + numeroTexto(n);
export function evaluar1(d: Fase1Data, ctx: ContextoME): ResultadoME {
  const { listo, aplica, errorProv, aptos, invitar } = avance1(d, ctx);
  const documentos: DocumentoME[] = [],
    errores: string[] = [];
  const bloqueado =
    d.decision === 'NO_AUTORIZADO' &&
    listo(1) &&
    listo(2) &&
    d.codigoPunto.trim() &&
    d.fechaPunto >= d.fechaInforme;
  for (const m of aplica)
    if (!listo(m))
      errores.push(
        titulos1[m] + ' · ' + (errorModulo1(m, d, ctx) || 'Marque el módulo como completado.'),
      );
  if (errorProv) errores.push(errorProv);
  const seccion = (titulo: string, ...lineas: string[]) => ({
    titulo,
    lineas: lineas.filter(Boolean),
  });
  const secciones = (m: Modulo1) =>
    pasos1(m, d, ctx).map((paso) =>
      seccion(paso.titulo, ...paso.campos.map((c) => textoCampo1(c, d))),
    );
  const base = seccion(
    'Datos del procedimiento',
    ctx.objeto,
    `Artículo 5, numeral ${numeral1(ctx)} · ${ctx.codigo}`,
    'Unidad Usuaria · ' + ctx.unidad,
    ctx.unidadContratante ? 'Unidad Contratante · ' + ctx.unidadContratante.nombre : '',
  );
  const firmaUc = seccion('Unidad Contratante', ...firmaUnidad1(ctx));
  const anexo = seccion(
    'Especificaciones técnicas y términos de referencia',
    'Anexo I · ' + d.anexo?.nombre,
  );
  const totales = totalesME(d.renglones);
  const presupuesto = seccion(
    'Presupuesto base',
    ...d.renglones.map(
      (r, i) =>
        `${i + 1}. ${r.partida} · ${r.descripcion} · ${cantidadTexto(r.cantidad)} ${r.unidad} × ${moneda1(d, r.precio)} = ${moneda1(d, centimosME(r.cantidad, r.precio) / 100)} · IVA ${r.alicuotaIva ? r.alicuotaIva + ' %' : 'exento'}`,
    ),
    'Subtotal · ' + moneda1(d, totales.subtotal),
    'IVA · ' + moneda1(d, totales.iva),
    'Total · ' + moneda1(d, totales.total),
  );
  const seleccion = d.proveedores.map((p) =>
    seccion(p.nombre, ...camposProveedor(p).map((c) => textoCampo1(c, p))),
  );
  const modelo = clausulas1(d, ctx).map((r, i) => ({
    titulo: `${i + 1}. ${r.titulo}`,
    ...cuerpoME(r),
  }));
  const matriz = (titulo: string, clave: Matriz1) =>
    seccion(
      titulo,
      ...d[clave].map(
        (r, i) =>
          `${i + 1}. ${r.nombre} · ${r.esencial ? 'Esencial' : 'No esencial'} · ${r.oportunidad === 'OFERTA' ? 'Con la oferta' : 'Al formalizar'} · ${r.aplica.map((p) => perfiles1[p]).join(', ') || 'Todos los perfiles'}\nEvidencia — ${r.evidencia}\nParámetro — ${r.parametro}`,
      ),
    );
  if (listo(1) && listo(2) && listo(6)) {
    documentos.push({
      clave: 'actividades',
      titulo: 'Actividades previas y requerimiento técnico',
      secciones: [base, ...secciones(1).slice(0, 3), anexo, presupuesto, ...seleccion],
    });
    documentos.push({
      clave: 'justificacion',
      titulo: 'Informe técnico y jurídico de justificación de exclusión',
      secciones: [base, ...secciones(1), anexo, presupuesto, ...seleccion],
    });
  }
  if (
    listo(1) &&
    listo(2) &&
    listo(6) &&
    d.codigoPunto &&
    d.fechaPunto >= d.fechaInforme &&
    d.decision
  ) {
    documentos.push({
      clave: 'punto-cuenta',
      titulo: 'Punto de cuenta y autorización de inicio',
      secciones: [
        base,
        ...secciones(3).slice(0, 1),
        seccion('Fundamento', d.codigoInforme, d.conclusion),
        presupuesto,
        seccion('Máxima autoridad', ctx.autoridad),
      ],
    });
  }
  if (bloqueado)
    return {
      bloqueo: 'NO_AUTORIZADO',
      errores: ['Punto de cuenta no autorizado. El expediente queda bloqueado.'],
      documentos,
    };
  if (listo(1) && listo(2) && listo(3) && d.instrumento === 'CONTRATO' && listo(4) && listo(5))
    documentos.push({
      clave: 'modelo',
      titulo: 'Modelo de contrato o convenio',
      secciones: [base, ...modelo],
    });
  if (invitar) {
    documentos.push({
      clave: 'condiciones',
      titulo: 'Condiciones generales de contratación',
      secciones: [
        base,
        seccion('Normativa aplicable', ...d.normas),
        ...secciones(4),
        anexo,
        presupuesto,
        ...(omitido1(7, d, ctx)
          ? [seccion('Régimen RNC y SNC', 'No aplica a entes públicos.')]
          : secciones(7)),
        ...secciones(8),
        matriz('Matriz legal', 'recaudos'),
        ...secciones(9),
        matriz('Capacidad técnica', 'criterios'),
        ...(d.exigeFinanciera ? [matriz('Soportes financieros', 'soportes')] : []),
        ...secciones(10),
        ...(d.anexos.length ? [seccion('Anexos', ...d.anexos)] : []),
        ...(d.instrumento === 'CONTRATO' ? modelo : []),
      ],
    });
    documentos.push({
      clave: 'acta',
      titulo: 'Acta de inicio y aprobación de condiciones',
      secciones: [
        base,
        ...secciones(3),
        seccion('Condiciones aprobadas', d.codigoCondiciones),
        ...seleccion,
        firmaUc,
      ],
    });
    for (const p of aptos) {
      const error = errorProveedor1(p, d, ctx, true);
      if (error) {
        errores.push(`Invitación a ${p.nombre} · ${error}`);
        continue;
      }
      documentos.push({
        clave: 'invitacion-' + p.id,
        titulo: 'Solicitud de cotización · ' + p.nombre,
        secciones: [
          seccion(
            p.codigo + ' · ' + p.fechaEmision,
            p.nombre,
            p.rif,
            p.direccion,
            p.representante + (p.cedulaRepresentante ? ' · C.I. ' + p.cedulaRepresentante : ''),
            p.correo,
          ),
          base,
          seccion(
            'Solicitud',
            `Se solicita presentar cotización conforme a las condiciones ${d.codigoCondiciones} y al Anexo I.`,
            `Recepción hasta ${d.fechaRecepcion} a las ${d.horaRecepcion} · ${d.medio}`,
            d.correoUc,
            d.responsableUc,
          ),
          anexo,
          ...(d.anexos.length ? [seccion('Anexos', ...d.anexos)] : []),
          firmaUc,
        ],
      });
    }
  }
  return { errores, documentos };
}
