import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { cifraME } from './clausulas-condicionales';
import { cantidadME, cantidadTexto, conFormatoME, cuerpoME, firmaUnidad1, htmlME } from './fase1';
import {
  garantia3,
  letras3,
  montoLetras3,
  ordinales3,
  pieAcuse3,
  recursosLopa,
  redondear3,
  valor3,
} from './fase3';
import { resolverMarcas } from './marcas';
import type { AdjudicacionME, ContextoME, DocumentoME, ResultadoME } from './tipos';

const texto = z.string().max(50000).default('');
const referencia = z.string().max(180).default('');
const fecha = z.union([z.iso.date(), z.literal('')]).default('');
const monto = z.number().min(0).max(1e12);
const id = z.string().min(1).max(160);
export const canales4 = [
  'Entrega física con acuse firmado y sellado',
  'Correo institucional con acuse de recibo',
  'Notificación física y electrónica',
] as const;
/** Textos del documento de ME para el canal, la causal y la disposición del expediente. */
const canalesTexto = [
  'Entrega presencial / física con acuse firmado y sellado',
  'Correo electrónico institucional con acuse de recibo',
  'Notificación mixta [física y electrónica]',
];
export const causales4 = {
  GARANTIAS:
    'No constitución o no consignación oportuna de las garantías contractuales exigidas dentro del plazo fijado',
  FIRMA:
    'Incomparecencia o negativa injustificada a consignar los recaudos del Art. 116 LCP y formalizar el instrumento contractual dentro del plazo fijado',
  DESISTIMIENTO: 'Desistimiento expreso o retiro de la oferta posterior a la adjudicación directa',
  INHABILITACION:
    'Inhabilitación sobrevenida ante el Servicio Nacional de Contrataciones (SNC) o suministro de información falsa',
} as const;
const acciones4 = {
  ARCHIVO: 'Archivo definitivo del expediente',
  NUEVO:
    'Instrucción a la Unidad Usuaria y Unidad Contratante para iniciar nuevo procedimiento de contratación',
};
export const estados4 = {
  PENDIENTE: 'Pendiente',
  GENERADO: 'Instrumento generado',
  TRAMITE: 'En trámite de decaimiento',
  CERTIFICADO: 'Incumplimiento certificado',
  DECAIDO: 'Decaimiento',
};
export const nombres4 = {
  CONTRATO: 'Contrato Definitivo / Convenio',
  ORDEN_COMPRA: 'Orden de Compra',
  ORDEN_SERVICIO: 'Orden de Servicio',
};
export const clausula4 = z
  .object({
    titulo: z.string().max(500),
    texto,
    html: htmlME,
    activa: z.boolean().default(true),
    origen: z.enum(['MODELO', 'EXPEDIENTE', 'MODALIDAD', 'TODAS']).default('EXPEDIENTE'),
  })
  .transform(conFormatoME);
type Estado4 = keyof typeof estados4;
export const lote4 = z.object({
  proveedorId: id,
  // «Firmado» ya no existe: el front lo envía al cerrar mientras retira su puente.
  estado: z
    .enum(['PENDIENTE', 'GENERADO', 'FIRMADO', 'TRAMITE', 'CERTIFICADO', 'DECAIDO'])
    .default('PENDIENTE')
    .transform((e): Estado4 => (e === 'FIRMADO' ? 'GENERADO' : e)),
  // Lo lleva el servidor: el lote decayó con su contrato u orden ya generado.
  instrumentoGenerado: z.boolean().optional(),
  numero: referencia,
  fecha,
  clausulas: z.array(clausula4).max(250).default([]),
  lineas: z
    .array(
      z.object({
        id,
        precio: monto,
        tributos: monto,
        // Lo que la orden ajusta de la adjudicación; sin ellos vale lo de la fase 3.
        cantidad: cantidadME.optional(),
        descripcion: z.string().max(255).optional(),
        iva: z.number().min(0).max(100).optional(),
      }),
    )
    .max(1000)
    .default([]),
  facturacion: texto,
  penalidad: monto.nullable().default(null),
  observaciones: texto,
  certificado: z
    .object({
      codigo: referencia,
      acuse: fecha,
      canal: z.enum(canales4).optional(),
      fecha,
      causal: z.enum(['', 'GARANTIAS', 'FIRMA', 'DESISTIMIENTO', 'INHABILITACION']).default(''),
      hechos: texto,
      existeComunicacion: z.boolean().optional(),
      refComunicacion: texto,
      instruccion: texto,
      reporte: z.boolean().nullable().default(null),
      justificacion: texto,
    })
    .prefault({}),
  cierre: z
    .object({
      resolucion: referencia,
      fecha,
      motivo: texto,
      accion: z.enum(['', 'ARCHIVO', 'NUEVO']).default(''),
      oficio: referencia,
      fechaOficio: fecha,
      parcial: z.boolean().default(false),
    })
    .prefault({}),
});
export const esquema4 = z.object({ lotes: z.array(lote4).max(500).default([]) });
export type Fase4Data = z.infer<typeof esquema4>;
export type Lote4 = z.infer<typeof lote4>;
export const final4 = (l: Lote4) => l.estado === 'GENERADO' || l.estado === 'DECAIDO';
export const enDecaimiento4 = (l: Lote4) =>
  ['TRAMITE', 'CERTIFICADO', 'DECAIDO'].includes(l.estado);
/** Emitir un documento de un lote exige que las fases anteriores estén completas. */
export const emite4 = (prev: Fase4Data, next: Fase4Data) =>
  next.lotes.some(
    (l) =>
      !['PENDIENTE', 'TRAMITE'].includes(l.estado) &&
      prev.lotes.find((x) => x.proveedorId === l.proveedorId)?.estado !== l.estado,
  );
/** Un lote que decae con su instrumento generado lo deja sin efecto, y la resolución lo cita. */
export function marcarInstrumentos4(prev: Fase4Data, next: Fase4Data): Fase4Data {
  return {
    lotes: next.lotes.map((lote) => {
      const l = { ...lote };
      delete l.instrumentoGenerado;
      const antes = prev.lotes.find((x) => x.proveedorId === l.proveedorId);
      const generado = antes?.estado === 'GENERADO' || antes?.instrumentoGenerado;
      return enDecaimiento4(l) && generado ? { ...l, instrumentoGenerado: true } : l;
    }),
  };
}
export const parcial4 = (datos: Fase4Data, ctx: ContextoME, proveedorId: string) =>
  ctx.adjudicaciones.some(
    (a) =>
      a.proveedorId !== proveedorId &&
      !datos.lotes.some((l) => l.proveedorId === a.proveedorId && l.estado === 'DECAIDO'),
  );
export function nuevoLote4(a: AdjudicacionME, ctx: ContextoME): Lote4 {
  const tributos = a.tributos ?? 0;
  let saldo = tributos;
  const lineas = a.renglones.map((r, idx) => {
    const importe =
      idx === a.renglones.length - 1
        ? saldo
        : Math.min(
            saldo,
            redondear3((tributos * redondear3(r.precio * r.cantidad)) / (a.total - tributos)),
          );
    saldo = redondear3(saldo - importe);
    return { id: r.id, precio: r.precio, tributos: importe };
  });
  return lote4.parse({
    proveedorId: a.proveedorId,
    lineas,
    clausulas:
      ctx.instrumento === 'CONTRATO'
        ? ctx.clausulas.map((c) => ({
            titulo: c.titulo,
            texto: resolver4(c.texto, a, ctx),
            ...(c.html && { html: resolver4(c.html, a, ctx, true) }),
            origen: 'MODELO',
          }))
        : [],
  });
}

export function resolver4(texto: string, a: AdjudicacionME, ctx: ContextoME, html = false) {
  const proveedor = ctx.proveedores.find((p) => p.id === a.proveedorId);
  const { fielCumplimiento: fiel, laboral } = a.montosGarantias ?? {};
  const cifra = (n: number) =>
    n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const valores = {
    OBJETO: ctx.objeto,
    EXPEDIENTE: ctx.codigo,
    ENTE: ctx.ente,
    AUTORIDAD: ctx.autoridad,
    PROVEEDOR: proveedor?.nombre,
    CONTRATISTA: proveedor?.nombre,
    RIF: proveedor?.rif,
    REPRESENTANTE: proveedor?.representante,
    CEDULA: a.cedula,
    MONTO: valor3(a.total, ctx),
    PLAZO: a.plazo,
    PARTIDAS: a.partidas,
    CDP: ctx.cdp,
    RESOLUCION: ctx.resolucion,
    FECHA_RESOLUCION: ctx.fechaResolucion,
    MONTO_CONTRATO_EN_LETRAS: letras3(a.total, ctx),
    MONTO_CONTRATO_EN_NUMEROS: cifra(a.total),
    PLAZO_EJECUCION_DIAS: a.plazo?.match(/\d+/)?.[0] ?? a.plazo,
    MONTO_GARANTIA_FIEL_CUMPLIMIENTO_LETRAS: fiel && cifraME(fiel),
    MONTO_GARANTIA_FIEL_CUMPLIMIENTO_NUMEROS: fiel && cifra(fiel),
    MONTO_FIANZA_LABORAL_LETRAS: laboral && cifraME(laboral),
    MONTO_FIANZA_LABORAL_NUMEROS: laboral && cifra(laboral),
  };
  return resolverMarcas(texto, valores, html);
}

export function vencimiento4(fecha: string, dias: number, ctx: ContextoME) {
  if (!fecha || !Number.isSafeInteger(dias) || dias < 0 || dias > 3660) return '';
  const d = new Date(fecha + 'T00:00:00Z');
  if (Number.isNaN(d.getTime())) return '';
  const feriados = new Set(ctx.feriados?.map((f) => f.slice(0, 10)));
  while (dias > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (
      ctx.condiciones?.diasHabiles !== false &&
      (d.getUTCDay() === 0 ||
        d.getUTCDay() === 6 ||
        feriados.has(d.toISOString().slice(0, 10)) ||
        feriados.has(d.toISOString().slice(5, 10)))
    )
      continue;
    dias--;
  }
  return d.toISOString().slice(0, 10);
}

export function cuadro4(l: Lote4, a: AdjudicacionME) {
  const cantidades = new Map(a.renglones.map((x) => [x.id, x.cantidad]));
  const base = redondear3(
    l.lineas.reduce(
      (s, r) => s + redondear3((r.cantidad ?? cantidades.get(r.id) ?? 0) * r.precio),
      0,
    ),
  );
  const tributos = redondear3(l.lineas.reduce((s, r) => s + r.tributos, 0));
  return { base, tributos, total: redondear3(base + tributos) };
}

export function revisarInstrumento4(l: Lote4, a: AdjudicacionME, ctx: ContextoME) {
  if (!l.numero.trim()) return 'Indique el número del instrumento.';
  if (ctx.instrumento === 'CONTRATO') {
    // La fecha del contrato se escribe a mano al firmar: aquí es opcional.
    if (l.fecha && l.fecha < (ctx.fechaNotificacion || ctx.fechaResolucion || ''))
      return 'La fecha del contrato no puede ser anterior a la notificación.';
    const activas = l.clausulas.filter((c) => c.activa);
    if (!activas.length || activas.some((c) => !c.titulo.trim() || !c.texto.trim()))
      return 'Incluya al menos una cláusula activa y complete sus títulos y textos.';
    if (activas.some((c) => /\[[^\]]+\]|\{[^{}]+\}/.test(resolver4(c.titulo + c.texto, a, ctx))))
      return 'Complete los marcadores pendientes de las cláusulas activas.';
  } else {
    if (!l.fecha || l.fecha < (ctx.fechaResolucion || ''))
      return 'Indique la fecha de emisión de la orden, igual o posterior a la resolución.';
    if (!l.facturacion.trim() || l.penalidad === null)
      return 'Indique condiciones de facturación y penalidad diaria.';
    const importes = cuadro4(l, a);
    if (
      !l.lineas.length ||
      l.lineas.length !== a.renglones.length ||
      new Set(l.lineas.map((r) => r.id)).size !== l.lineas.length ||
      l.lineas.some(
        (r) =>
          r.precio <= 0 ||
          r.cantidad === 0 ||
          r.tributos !== redondear3(r.tributos) ||
          !a.renglones.some((x) => x.id === r.id),
      )
    )
      return 'Verifique los precios y renglones contra la adjudicación de fase 3.';
    if (importes.total !== a.total || importes.tributos !== (a.tributos ?? 0))
      return 'El importe y los tributos de la orden deben coincidir con la adjudicación.';
  }
}

export function revisarCertificado4(l: Lote4, a: AdjudicacionME, ctx: ContextoME) {
  const c = l.certificado;
  if (!c.codigo.trim() || !c.fecha || !c.acuse || !c.causal || !c.hechos.trim())
    return 'Complete el correlativo, las fechas, la causal y los hechos del incumplimiento.';
  if (!c.canal) return 'Elija el canal por el que se practicó la notificación.';
  if (c.existeComunicacion && !c.refComunicacion.trim())
    return 'Indique los datos de la comunicación del adjudicatario.';
  if (c.acuse < (ctx.fechaNotificacion || '') || c.fecha < c.acuse)
    return 'Respete el orden de notificación, acuse y certificación.';
  if (
    c.causal === 'GARANTIAS' &&
    !garantia3(ctx, l.proveedorId).some((x) => !/mantenimiento/i.test(x))
  )
    return 'Al proveedor no se le exigen garantías contractuales.';
  if (c.causal === 'GARANTIAS' || c.causal === 'FIRMA') {
    const dias = c.causal === 'FIRMA' ? ctx.condiciones?.diasFirma : ctx.condiciones?.diasGarantias;
    if (!dias) return 'Complete en la fase 1 el plazo de formalización y de garantías.';
    const vencimiento = vencimiento4(c.acuse, dias, ctx);
    if (!vencimiento || c.fecha <= vencimiento)
      return (
        'La fecha de certificación debe ser posterior al vencimiento del plazo (' +
        vencimiento +
        ').'
      );
  }
  if (a.garantiaMantenimiento && !c.instruccion.trim())
    return 'Indique qué procede sobre la garantía de mantenimiento.';
  if (c.reporte === null || (!c.reporte && !c.justificacion.trim()))
    return 'Decida si procede el reporte al SNC y justifique su omisión cuando corresponda.';
}
export function revisarCierre4(l: Lote4) {
  const r = l.cierre;
  if (
    !r.resolucion.trim() ||
    !r.fecha ||
    !r.motivo.trim() ||
    !r.accion ||
    !r.oficio.trim() ||
    !r.fechaOficio
  )
    return 'Complete la resolución motivada, la disposición y el oficio de cierre.';
  if (r.fecha < l.certificado.fecha || r.fechaOficio < r.fecha)
    return 'Respete el orden de certificación, resolución y notificación.';
}
function revisarLote4(l: Lote4, a: AdjudicacionME, ctx: ContextoME) {
  if (l.estado === 'PENDIENTE' || l.estado === 'TRAMITE') return;
  if (enDecaimiento4(l))
    return (
      revisarCertificado4(l, a, ctx) || (l.estado === 'DECAIDO' ? revisarCierre4(l) : undefined)
    );
  return revisarInstrumento4(l, a, ctx);
}

// Nada se sella por lote: todo es editable hasta cerrar el expediente. Solo la certificación y el
// decaimiento no vuelven atrás. Se revisan los lotes que cambian, para que editar una fase
// anterior no impida guardar los demás. La comparación usa los datos ya normalizados por Zod.
export function validarCambio4(
  prev: Fase4Data,
  next: Fase4Data,
  ctx: ContextoME,
): string | undefined {
  if (new Set(next.lotes.map((l) => l.proveedorId)).size !== next.lotes.length)
    return 'Hay lotes duplicados.';
  const numeros = new Set<string>();
  for (const antes of prev.lotes) {
    // Un proveedor que la fase 3 ya no adjudica puede retirarse.
    if (!ctx.adjudicaciones.some((a) => a.proveedorId === antes.proveedorId)) continue;
    const estado = next.lotes.find((x) => x.proveedorId === antes.proveedorId)?.estado ?? '';
    if (antes.estado === 'DECAIDO' && estado !== 'DECAIDO')
      return 'El decaimiento declarado no se puede revertir.';
    if (antes.estado === 'CERTIFICADO' && !['CERTIFICADO', 'DECAIDO'].includes(estado))
      return 'La certificación emitida no se puede revertir.';
  }
  for (const l of next.lotes) {
    if (l.estado === 'GENERADO') {
      const numero = l.numero.trim().toUpperCase();
      if (numeros.has(numero)) return 'No repita el número del instrumento.';
      numeros.add(numero);
    }
    const antes = prev.lotes.find((x) => x.proveedorId === l.proveedorId);
    if (antes && isDeepStrictEqual(antes, l)) continue;
    const a = ctx.adjudicaciones.find((x) => l.proveedorId === x.proveedorId);
    if (!a) return 'Solo se formalizan los lotes adjudicados.';
    const error = revisarLote4(l, a, ctx);
    if (error) return error;
    if (antes?.estado === 'DECAIDO') {
      if (l.cierre.parcial !== antes.cierre.parcial)
        return 'El alcance del decaimiento declarado no se puede cambiar.';
      continue;
    }
    if (l.estado === 'DECAIDO' && antes?.estado !== 'CERTIFICADO')
      return 'Emita la certificación de incumplimiento antes de resolver el decaimiento.';
    if (l.estado === 'DECAIDO') {
      if (l.cierre.parcial !== parcial4(next, ctx, l.proveedorId))
        return 'Verifique si corresponde el cierre del lote o del expediente completo.';
      if (
        next.lotes.filter(
          (x) =>
            x.estado === 'DECAIDO' &&
            !prev.lotes.some((y) => y.proveedorId === x.proveedorId && y.estado === 'DECAIDO'),
        ).length > 1
      )
        return 'Confirme cada decaimiento por separado.';
    }
  }
}

export function ordinales4(l: Lote4, a: AdjudicacionME, ctx: ContextoME) {
  const c = l.certificado,
    r = l.cierre;
  const sinEfecto = l.instrumentoGenerado
    ? ' Queda sin efecto el instrumento «' +
      nombres4[ctx.instrumento] +
      '» N.º ' +
      l.numero +
      (l.fecha ? ' de fecha ' + l.fecha : '') +
      '.'
    : '';
  return ordinales3([
    (r.parcial
      ? 'Declarar el decaimiento parcial del lote adjudicado sin afectar los demás instrumentos.'
      : 'Declarar el decaimiento y la terminación del procedimiento sin readjudicación.') +
      sinEfecto,
    'Liberar ' +
      valor3(a.total, ctx) +
      ' del CDP ' +
      ctx.cdp +
      '. ' +
      (r.parcial && r.accion === 'ARCHIVO'
        ? 'Archivo del lote afectado.'
        : r.accion
          ? acciones4[r.accion] + '.'
          : ''),
    a.garantiaMantenimiento
      ? 'Garantía de mantenimiento ' + a.garantiaMantenimiento + ' · ' + c.instruccion
      : '',
    c.reporte ? 'Remitir el expediente al SNC para el trámite sancionatorio.' : '',
    'Notificar al adjudicatario y remitir copia a Auditoría Interna.',
  ]);
}

function documentos4(l: Lote4, a: AdjudicacionME, ctx: ContextoME, indice: number): DocumentoME[] {
  const p = ctx.proveedores.find((p) => p.id === l.proveedorId);
  if (!p || l.estado === 'PENDIENTE' || l.estado === 'TRAMITE') return [];
  const proveedor = p.nombre + ' (' + p.rif + ')';
  const asunto = [
    proveedor,
    'Representación · ' + (p.representante || p.nombre) + ' · C.I. ' + (a.cedula || ''),
    p.direccion ? 'Domicilio · ' + p.direccion : '',
    'Resolución de adjudicación ' +
      ctx.resolucion +
      ' del ' +
      ctx.fechaResolucion +
      ' · CDP ' +
      ctx.cdp,
    (ctx.caracter ? 'Adjudicación ' + ctx.caracter.toLowerCase() + ' · ' : '') +
      'Monto adjudicado ' +
      montoLetras3(a.total, ctx) +
      ' · Plazo ' +
      a.plazo +
      ' · Partidas ' +
      a.partidas,
  ].filter(Boolean);
  const codigo = (tipo: string) => 'me-' + tipo + '-' + (indice + 1);
  if (enDecaimiento4(l)) {
    const c = l.certificado,
      r = l.cierre;
    const plazo = (nombre: string, dias: number | undefined) =>
      dias
        ? `Vencimiento del plazo de ${nombre} · ${vencimiento4(c.acuse, dias, ctx)} (${dias} días ${ctx.condiciones?.diasHabiles === false ? 'continuos' : 'hábiles'})`
        : '';
    const garantias = garantia3(ctx, l.proveedorId).some((x) => !/mantenimiento/i.test(x));
    const docs: DocumentoME[] = [
      {
        clave: codigo('42'),
        titulo: '4.2 Certificación Administrativa de Incumplimiento de Formalización · ' + p.nombre,
        secciones: [
          {
            titulo: c.codigo + ' · ' + c.fecha,
            lineas: [
              ...asunto,
              'Acuse de ' +
                a.notificacion +
                ' · ' +
                c.acuse +
                ' · ' +
                canalesTexto[canales4.indexOf(c.canal!)],
              garantias ? plazo('garantías', ctx.condiciones?.diasGarantias) : '',
              plazo('formalización', ctx.condiciones?.diasFirma),
            ].filter(Boolean),
          },
          {
            titulo: 'Incumplimiento certificado',
            lineas: [
              c.causal && causales4[c.causal],
              c.hechos,
              c.existeComunicacion ? 'Comunicación del adjudicatario · ' + c.refComunicacion : '',
              a.garantiaMantenimiento
                ? 'Garantía de mantenimiento de oferta · ' + c.instruccion
                : '',
              c.reporte
                ? 'Procede la remisión al SNC (Art. 167.5 LCP y Art. 8 RLCP).'
                : 'No procede la remisión al SNC. ' + c.justificacion,
            ].filter(Boolean),
          },
          { titulo: 'Unidad Contratante', lineas: firmaUnidad1(ctx) },
        ],
      },
    ];
    if (l.estado === 'DECAIDO')
      docs.push(
        {
          clave: codigo('43'),
          titulo:
            (r.parcial
              ? '4.3 Resolución Motivada de Decaimiento Parcial de Adjudicación Directa'
              : '4.3 Resolución Motivada de Decaimiento de Adjudicación Directa y Terminación del Procedimiento') +
            ' · ' +
            p.nombre,
          secciones: [
            {
              titulo: r.resolucion + ' · ' + r.fecha,
              lineas: [
                ...asunto,
                'Vista la certificación ' + c.codigo + ' del ' + c.fecha,
                c.causal && causales4[c.causal],
                c.existeComunicacion
                  ? 'Vista la comunicación del adjudicatario · ' + c.refComunicacion
                  : '',
                r.motivo,
              ].filter(Boolean),
            },
            { titulo: 'Resuelve', lineas: ordinales4(l, a, ctx) },
            { titulo: 'Máxima autoridad', lineas: [ctx.autoridad] },
          ],
        },
        {
          clave: codigo('44'),
          titulo:
            (r.parcial
              ? '4.4 Oficio de Notificación de Decaimiento Parcial'
              : '4.4 Oficio de Notificación de Decaimiento y Cierre del Expediente') +
            ' · ' +
            p.nombre,
          secciones: [
            {
              titulo: r.oficio + ' · ' + r.fechaOficio,
              lineas: [
                ...asunto,
                'Se le notifica el decaimiento de su adjudicación por incumplimiento de formalización mediante Resolución N.º ' +
                  r.resolucion +
                  ' de ' +
                  r.fecha +
                  '. Se acompaña copia íntegra.',
                r.motivo,
              ],
            },
            { titulo: 'Resuelve', lineas: ordinales4(l, a, ctx) },
            { titulo: 'Recursos', lineas: [recursosLopa] },
            { titulo: 'Unidad Contratante', lineas: firmaUnidad1(ctx) },
            { titulo: 'Acuse de recibo', lineas: pieAcuse3 },
          ],
        },
      );
    return docs;
  }
  const contrato = ctx.instrumento === 'CONTRATO';
  const cabecera = {
    titulo: [l.numero, l.fecha].filter(Boolean).join(' · '),
    lineas: [...asunto, ...(contrato ? [] : (a.garantias ?? []))],
  };
  const detalle = {
    titulo: 'Renglones adjudicados',
    lineas: a.renglones.map((x) => {
      const r = ctx.renglones.find((y) => y.id === x.id);
      const linea = contrato ? undefined : l.lineas.find((y) => y.id === x.id);
      const cantidad = linea?.cantidad ?? x.cantidad,
        precio = linea?.precio ?? x.precio;
      return (
        (linea?.descripcion?.trim() || r?.descripcion || x.id) +
        (r?.partida ? ' · Partida ' + r.partida : '') +
        ' · ' +
        cantidadTexto(cantidad) +
        ' ' +
        (r?.unidad || '') +
        ' × ' +
        valor3(precio, ctx) +
        (linea
          ? ' · IVA ' +
            (linea.iva === undefined ? '' : cantidadTexto(linea.iva) + ' % ') +
            valor3(linea.tributos, ctx) +
            ' = ' +
            valor3(redondear3(cantidad * precio) + linea.tributos, ctx)
          : '')
      );
    }),
  };
  const firmas = {
    titulo: 'Suscripción',
    lineas: [
      contrato
        ? 'A los ______ días del mes de ________________________ del año ________.'
        : 'Fecha de recepción _____________________',
      'Por el ente _____________________     Por el contratista _____________________',
    ],
  };
  if (contrato)
    return [
      {
        clave: codigo('41a'),
        titulo: '4.1A ' + nombres4.CONTRATO + ' · ' + p.nombre,
        secciones: [
          cabecera,
          detalle,
          ...l.clausulas
            .filter((c) => c.activa)
            .map((c, k) => ({
              titulo: k + 1 + '. ' + c.titulo,
              ...cuerpoME({
                texto: resolver4(c.texto, a, ctx),
                html: c.html && resolver4(c.html, a, ctx, true),
              }),
            })),
          firmas,
        ],
      },
    ];
  return [
    {
      clave: codigo('41b'),
      titulo: '4.1B ' + nombres4[ctx.instrumento] + ' · ' + p.nombre,
      secciones: [
        cabecera,
        detalle,
        {
          titulo: 'Guía para el registro en el sistema contable del ente',
          lineas: [
            'Base ' +
              valor3(cuadro4(l, a).base, ctx) +
              ' · IVA ' +
              valor3(a.tributos ?? 0, ctx) +
              ' · Total ' +
              montoLetras3(a.total, ctx),
            'Facturación · ' + l.facturacion,
            'Penalidad diaria por retraso · ' + valor3(l.penalidad ?? 0, ctx),
            l.observaciones,
          ].filter(Boolean),
        },
        firmas,
      ],
    },
  ];
}
export function evaluar4(datos: Fase4Data, ctx: ContextoME): ResultadoME {
  const errores: string[] = [],
    documentos: DocumentoME[] = [];
  if (!ctx.adjudicaciones.length) errores.push('Complete la adjudicación de fase 3.');
  const error = validarCambio4(datos, datos, ctx);
  if (error) return { errores: [error], documentos };
  const estados: (Estado4 | undefined)[] = [];
  ctx.adjudicaciones.forEach((a, indice) => {
    const l = datos.lotes.find((x) => x.proveedorId === a.proveedorId);
    const nombre = ctx.proveedores.find((p) => p.id === a.proveedorId)?.nombre || a.proveedorId;
    estados.push(l?.estado);
    if (!l || !final4(l)) errores.push('Falta formalizar o cerrar el lote de ' + nombre + '.');
    if (!l) return;
    // Un lote que dejó de cuadrar con la adjudicación no emite hasta corregirlo.
    const pendiente = revisarLote4(l, a, ctx);
    if (pendiente) errores.push(nombre + ' · ' + pendiente);
    else documentos.push(...documentos4(l, a, ctx, indice));
  });
  return {
    errores,
    documentos,
    formalizado: estados.includes('GENERADO'),
    decaimiento: !errores.length && estados.every((e) => e === 'DECAIDO'),
  };
}
