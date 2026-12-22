import { z } from 'zod';
import { enteroALetras } from '../common/utils/numero-a-letras.util';
import { cantidadME, cantidadTexto, firmaUnidad1, totalesME } from './fase1';
import type { ContextoME, DocumentoME, ParcialME, ResultadoME } from './tipos';

const texto = z.string().max(12000).default('');
const referencia = z.string().max(180).default('');
const fecha = z.union([z.iso.date(), z.literal('')]).default('');
const monto = z.number().min(0).max(1e12).default(0);
const porcentaje = z.number().min(0).max(100).nullable().default(null);
const identificador = z.string().min(1).max(160);
const archivo = z.object({ id: identificador, nombre: z.string().min(1).max(255) }).optional();

export const linea3 = z.object({
  id: identificador,
  cantidad: cantidadME,
  precio: monto,
});
export const fallo3 = z.object({
  proveedorId: identificador,
  decision: z.enum(['', 'ADJUDICADO', 'NO_ADJUDICADO']).default(''),
  causa: texto,
  alcance: texto,
  renglones: z.array(linea3).max(1000).default([]),
  cedula: referencia,
  partidas: texto,
  tributos: monto,
  plazo: referencia,
  analisis: texto,
  gastos: porcentaje,
  utilidad: porcentaje,
  manoObra: monto,
  garantiaMantenimiento: texto,
  correo: z.string().max(254).default(''),
  acuse: archivo,
  notificado: z.boolean().default(false),
});
export const medios3 = [
  'Oficio físico con acuse de recibo',
  'Correo electrónico institucional oficial',
  'Remisión física y digital al expediente de Auditoría Interna',
] as const;
export const esquema3 = z.object({
  // Sin valor por defecto: la clave falta hasta que alguien elige.
  caracter: z.enum(['TOTAL', 'PARCIAL']).optional(),
  decisiones: z.array(fallo3).max(500).default([]),
  informe: z
    .object({
      cdp: referencia,
      fechaCdp: fecha,
      partidas: texto,
      monto,
      motivacion: texto,
      articulo5: texto,
      mercado: texto,
      motivoSin: texto,
      codigo: referencia,
      fecha,
      analista: referencia,
      cargo: referencia,
      renglonesSinAdjudicar: z.boolean().optional(),
      firmaAnalista: z.boolean().optional(),
      generado: z.boolean().default(false),
    })
    .prefault({}),
  resolucion: z
    .object({
      estadoApn: z.enum(['', 'PENDIENTE', 'EN_TRAMITE', 'OTORGADA']).default(''),
      numeroApn: referencia,
      fechaApn: fecha,
      organo: referencia,
      codigo: referencia,
      fecha,
      motivacion: texto,
      medio: z.enum(medios3).optional(),
      oficio: referencia,
      fechaOficio: fecha,
      generada: z.boolean().default(false),
    })
    .prefault({}),
});

export type Fase3Data = z.infer<typeof esquema3>;
export type Decision3 = z.infer<typeof fallo3>;
export const redondear3 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const valor3 = (n: number, ctx: ContextoME) =>
  (ctx.actividades?.moneda || 'Bs.') +
  ' ' +
  n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** «CIEN BOLÍVARES CON 50/100», en la moneda del procedimiento. */
export function letras3(monto: number, ctx: ContextoME) {
  const centimos = Math.round(Math.abs(monto) * 100);
  const moneda = ctx.actividades?.moneda;
  return (
    enteroALetras(Math.floor(centimos / 100)) +
    (moneda === 'USD' ? ' DÓLARES ESTADOUNIDENSES' : moneda === 'EUR' ? ' EUROS' : ' BOLÍVARES') +
    ' CON ' +
    String(centimos % 100).padStart(2, '0') +
    '/100'
  );
}
export const montoLetras3 = (n: number, ctx: ContextoME) =>
  valor3(n, ctx) + ' (' + letras3(n, ctx) + ')';
export const base3 = (d: Decision3) =>
  redondear3(d.renglones.reduce((s, r) => s + redondear3(r.cantidad * r.precio), 0));
export const total3 = (d: Decision3) => redondear3(base3(d) + d.tributos);
export const adjudicados3 = (datos: Fase3Data) =>
  datos.decisiones.filter((d) => d.decision === 'ADJUDICADO');
export const ofertas3 = (ctx: ContextoME) =>
  ctx.ofertas.filter((o) => o.apto && ctx.proveedores.some((p) => p.id === o.proveedorId));
export const precisaApn3 = (ctx: ContextoME) =>
  [
    'ART5_ESTADOS_EXCEPCION',
    'ART5_SEGURIDAD_DEFENSA_INTELIGENCIA',
    'ART5_DESABASTECIMIENTO_PRIMERA_NECESIDAD',
  ].includes(ctx.causal);
export const garantia3 = (ctx: ContextoME, id: string) =>
  ctx.proveedores.find((p) => p.id === id)?.tipo === 'PUBLICO' ? [] : ctx.garantias;
export function oficio3(datos: Fase3Data, id: string) {
  const ganadores = adjudicados3(datos);
  return (
    datos.resolucion.oficio +
    (ganadores.length > 1
      ? '-' + String(ganadores.findIndex((d) => d.proveedorId === id) + 1).padStart(2, '0')
      : '')
  );
}

export function resumenEconomico3(datos: Fase3Data, ctx: ContextoME) {
  const ganadores = adjudicados3(datos);
  const base = redondear3(ganadores.reduce((s, d) => s + base3(d), 0));
  const tributos = redondear3(ganadores.reduce((s, d) => s + d.tributos, 0));
  const total = redondear3(base + tributos);
  // Total con tributos contra el presupuesto base con IVA.
  const pb = (ctx.presupuesto ?? totalesME(ctx.renglones)).total;
  const desv = pb ? redondear3(((total - pb) * 100) / pb) : 0;
  const moneda = ctx.actividades?.moneda;
  const factor = moneda === 'USD' ? ctx.tasaReferencialBcv : moneda === 'EUR' ? 0 : 1;
  const ucau = factor && ctx.valorUcau > 0 ? redondear3((total * factor) / ctx.valorUcau) : null;
  return { base, tributos, total, pb, desv, ucau };
}

/** Dictamen de mercado con los tres literales del documento. */
export function mercado3(
  { total, pb, desv }: { total: number; pb: number; desv: number },
  ctx: ContextoME,
) {
  if (total <= pb) return 'AJUSTADO AL PRESUPUESTO BASE';
  const tope = ctx.topes?.desviacion ?? 0;
  return tope > 0 && desv > tope
    ? 'ALERTA: EXCEDE DESVIACIÓN REFERENCIAL — REQUIERE JUSTIFICACIÓN RIGUROSA'
    : 'SUPERIOR AL PRESUPUESTO BASE — SUJETO A JUSTIFICACIÓN TÉCNICA';
}
const tope3 = (valor: number, tope: number | undefined) =>
  !tope
    ? ''
    : valor <= tope
      ? ' · CONFORME A REFERENCIA'
      : ' · EXCEDE REFERENCIA — JUSTIFICADO EN ANÁLISIS';

/** La autorización de la APN de la resolución o, si no se escribió, la del micromódulo 1. */
export function apn3({ resolucion: r }: Fase3Data, { actividades: a }: ContextoME) {
  return {
    estado: r.estadoApn || a?.autorizacionCentral || '',
    numero: r.numeroApn.trim() || a?.numeroAutorizacion || '',
    fecha: r.fechaApn || a?.fechaAutorizacion || '',
    organo: r.organo.trim() || a?.organoAutoriza || '',
  };
}

export function remanentes3(datos: Fase3Data, ctx: ContextoME) {
  const usadas = new Map<string, number>();
  for (const d of adjudicados3(datos))
    for (const r of d.renglones) usadas.set(r.id, (usadas.get(r.id) ?? 0) + r.cantidad);
  return ctx.renglones
    .map((r) => ({ ...r, cantidad: redondear3(r.cantidad - (usadas.get(r.id) ?? 0)) }))
    .filter((r) => r.cantidad !== 0);
}

/** La cédula del dictamen o, si no se escribió, la del proveedor en la Fase 1. */
export const cedula3 = (d: Decision3, ctx: ContextoME) =>
  d.cedula.trim() ||
  (ctx.proveedores.find((p) => p.id === d.proveedorId)?.cedulaRepresentante ?? '').trim();

export function revisarDecision3(d: Decision3, datos: Fase3Data, ctx: ContextoME) {
  const oferta = ctx.ofertas.find((o) => o.proveedorId === d.proveedorId && o.apto);
  if (!oferta || !ctx.proveedores.some((x) => x.id === d.proveedorId))
    return 'La oferta ya no figura entre las conformes de la fase 2.';
  if (!d.decision) return 'Seleccione el dictamen.';
  if (d.decision === 'NO_ADJUDICADO')
    return d.causa.trim() ? undefined : 'Motive la no adjudicación.';

  if (!cedula3(d, ctx) || !d.partidas.trim() || !d.plazo.trim() || !d.analisis.trim())
    return 'Complete la cédula, las partidas, el plazo y el análisis de costos.';
  if (
    !d.renglones.length ||
    d.renglones.some(
      (r) =>
        !ctx.renglones.some((x) => x.id === r.id) ||
        r.cantidad <= 0 ||
        r.precio <= 0 ||
        !Number.isSafeInteger(Math.round(r.cantidad * r.precio * 100)) ||
        r.cantidad !== redondear3(r.cantidad),
    ) ||
    new Set(d.renglones.map((r) => r.id)).size !== d.renglones.length
  )
    return 'Indique renglones vigentes y sin duplicar, con cantidades y precios positivos.';
  if (base3(d) <= 0 || total3(d) > 1e12 || d.tributos !== redondear3(d.tributos))
    return 'Verifique la base adjudicada y los tributos (máximo dos decimales).';
  if (datos.caracter === 'PARCIAL') {
    if (!d.alcance.trim()) return 'Describa el alcance de la adjudicación parcial.';
    if (total3(d) > redondear3(oferta.total))
      return 'El monto parcial excede la oferta presentada.';
  }
  if (d.manoObra > base3(d)) return 'La mano de obra supera la base adjudicada.';
  if (
    garantia3(ctx, d.proveedorId).some((g) => /mantenimiento/i.test(g)) &&
    !d.garantiaMantenimiento.trim()
  )
    return 'Identifique la garantía de mantenimiento de oferta.';
  return undefined;
}

export const correoValido3 = (correo: string) => !correo || z.email().safeParse(correo).success;

export function revisar3(datos: Fase3Data, ctx: ContextoME) {
  const ofertas = ofertas3(ctx),
    adjudicados = adjudicados3(datos),
    pendientes = remanentes3(datos, ctx);
  const decisiones: string[] = [],
    informe: string[] = [],
    resolucion: string[] = [],
    oficios: string[] = [];
  const i = datos.informe,
    r = datos.resolucion,
    total = resumenEconomico3(datos, ctx).total;
  if (!datos.caracter) decisiones.push('Elija el carácter de la adjudicación, total o parcial.');
  if (!adjudicados.length) decisiones.push('Seleccione al menos un adjudicatario conforme.');
  if (new Set(datos.decisiones.map((d) => d.proveedorId)).size !== datos.decisiones.length)
    decisiones.push('No duplique dictámenes por proveedor.');
  if (datos.caracter === 'TOTAL' && (adjudicados.length !== 1 || pendientes.length))
    decisiones.push(
      'La adjudicación total corresponde a un único proveedor y a todas las cantidades.',
    );
  if (pendientes.some((x) => x.cantidad < 0))
    decisiones.push('Hay cantidades adjudicadas por encima de lo solicitado.');
  if (
    datos.caracter === 'PARCIAL' &&
    ofertas.some((o) => !datos.decisiones.some((d) => d.proveedorId === o.proveedorId))
  )
    decisiones.push('Dictamine todas las ofertas conformes.');
  for (const d of datos.decisiones) {
    const error = revisarDecision3(d, datos, ctx);
    if (error)
      decisiones.push(
        (ctx.proveedores.find((p) => p.id === d.proveedorId)?.nombre || 'Proveedor') +
          ' · ' +
          error,
      );
  }
  if (!i.cdp.trim() || !i.fechaCdp || !i.partidas.trim() || i.monto < total)
    informe.push('Complete el CDP definitivo con cobertura suficiente para el monto adjudicado.');
  if (!i.articulo5.trim() || !i.mercado.trim() || (ofertas.length > 1 && !i.motivacion.trim()))
    informe.push(
      'Complete la motivación de selección, el encuadramiento del artículo 5 y el análisis de mercado.',
    );
  if (pendientes.some((x) => x.cantidad > 0) && !i.motivoSin.trim())
    informe.push('Justifique los renglones o cantidades pendientes de adjudicar.');
  if (!i.codigo.trim() || !i.fecha || i.fecha < i.fechaCdp || i.fecha < (ctx.fechaInforme || ''))
    informe.push(
      'Registre número y fecha del informe, sin anticipar el CDP ni el informe técnico.',
    );
  if (i.firmaAnalista && !i.analista.trim())
    informe.push('Indique el analista que firma el informe.');
  if (Boolean(i.analista.trim()) !== Boolean(i.cargo.trim()))
    informe.push('Indique nombre y cargo del analista o deje ambos en blanco.');
  const apn = apn3(datos, ctx);
  if (
    precisaApn3(ctx) &&
    (apn.estado !== 'OTORGADA' || !apn.numero || !apn.fecha || !apn.organo || apn.fecha > r.fecha)
  )
    resolucion.push(
      'La autorización previa de la APN debe estar otorgada y documentada antes de resolver.',
    );
  if (!r.codigo.trim() || !r.fecha || r.fecha < i.fecha || !r.motivacion.trim())
    resolucion.push(
      'Indique número, motivación y fecha de resolución igual o posterior al informe.',
    );
  if (!r.medio) resolucion.push('Elija el medio de remisión a Auditoría Interna.');
  if (!r.oficio.trim() || !r.fechaOficio || r.fechaOficio < r.fecha)
    resolucion.push('Indique el oficio y su fecha igual o posterior a la resolución.');
  if (adjudicados.some((d) => !correoValido3(d.correo)))
    oficios.push('Revise el correo para notificación.');
  if (adjudicados.some((d) => !d.notificado))
    oficios.push('Genere la notificación individual de cada adjudicatario.');
  return { decisiones, informe, resolucion, oficios };
}

export const ordinales3 = (lineas: string[]) =>
  lineas
    .filter(Boolean)
    .map((l, i) => ['PRIMERO', 'SEGUNDO', 'TERCERO', 'CUARTO', 'QUINTO'][i] + '. ' + l);
export const recursosLopa =
  'Contra este acto procede el Recurso de Reconsideración dentro de los quince (15) días hábiles siguientes a su notificación (Art. 94 LOPA) y la vía contencioso-administrativa (Art. 32 LOJCA).';
export const pieAcuse3 = [
  'Recibido por _____________________     C.I. _____________________',
  'Firma y sello _____________________     Fecha y hora _____________________',
];

// Del documento: fiel cumplimiento sobre el total, laboral sobre la mano de obra, anticipo y CRS
// sobre la base.
export function garantias3(d: Decision3, ctx: ContextoME) {
  const condiciones = ctx.condiciones;
  const parte = (sobre: number, porcentaje: number) =>
    montoLetras3(redondear3((sobre * porcentaje) / 100), ctx);
  const lineas = garantia3(ctx, d.proveedorId).map((g) => {
    const porcentaje = Number(g.match(/([\d.,]+)\s*%/)?.[1].replace(',', '.'));
    const sobre = /laboral/i.test(g)
      ? d.manoObra
      : /fiel cumplimiento/i.test(g)
        ? total3(d)
        : /anticipo/i.test(g)
          ? base3(d)
          : null;
    return !porcentaje || sobre === null ? g : g + ' · ' + parte(sobre, porcentaje);
  });
  if (condiciones?.crs && ctx.proveedores.find((p) => p.id === d.proveedorId)?.tipo !== 'PUBLICO')
    lineas.push(
      'Compromiso de responsabilidad social (' +
        condiciones.crs +
        ' %) · ' +
        parte(base3(d), condiciones.crs),
    );
  return lineas;
}

function montosGarantias3(d: Decision3, ctx: ContextoME) {
  const g = garantia3(ctx, d.proveedorId).length ? ctx.garantiasExigidas : undefined;
  const parte = (sobre: number, porcentaje: number | null) =>
    porcentaje === null ? undefined : redondear3((sobre * porcentaje) / 100);
  return (
    g && {
      fielCumplimiento: parte(total3(d), g.fielCumplimiento),
      laboral: parte(d.manoObra, g.laboral),
      anticipo: parte(base3(d), g.anticipo),
    }
  );
}

export function evaluar3(datos: Fase3Data, ctx: ContextoME): ResultadoME {
  const controles = revisar3(datos, ctx);
  const documentos: DocumentoME[] = [];
  const i = datos.informe,
    r = datos.resolucion;
  const resultado = (errores: string[]): ResultadoME => ({ errores, documentos });
  if (controles.decisiones.length) return resultado(controles.decisiones);
  if (controles.informe.length) return resultado(controles.informe);
  if (!i.generado) return resultado(['Genere el informe de análisis y recomendación.']);
  const adjudicados = adjudicados3(datos),
    sumas = resumenEconomico3(datos, ctx);
  const moneda = (n: number) => valor3(n, ctx);
  const proveedor = (d: Decision3) => ctx.proveedores.find((p) => p.id === d.proveedorId)!;
  const nombre = (d: Decision3) => proveedor(d).nombre + ' (' + proveedor(d).rif + ')';
  const detalle = (d: Decision3) => [
    'Representación · ' +
      (proveedor(d).representante || proveedor(d).nombre) +
      ' · C.I. ' +
      cedula3(d, ctx),
    datos.caracter === 'TOTAL' ? 'Totalidad del objeto' : d.alcance,
    ...d.renglones.map((x) => {
      const item = ctx.renglones.find((t) => t.id === x.id)!;
      return (
        item.descripcion +
        ' · ' +
        cantidadTexto(x.cantidad) +
        ' ' +
        item.unidad +
        ' × ' +
        moneda(x.precio) +
        ' = ' +
        moneda(x.precio * x.cantidad)
      );
    }),
    'Base ' +
      moneda(base3(d)) +
      ' · Tributos ' +
      moneda(d.tributos) +
      ' · Total ' +
      montoLetras3(total3(d), ctx),
    'Partidas ' + d.partidas + ' · Plazo ' + d.plazo,
    ...garantias3(d, ctx),
  ];
  const lotes = adjudicados.map((d) => ({ titulo: nombre(d), lineas: detalle(d) }));
  const cdp =
    'CDP definitivo N.º ' +
    i.cdp +
    ' de ' +
    i.fechaCdp +
    ' por ' +
    moneda(i.monto) +
    ' · ' +
    i.partidas;
  const pendientes = remanentes3(datos, ctx);
  const resumen =
    'Total consolidado ' +
    montoLetras3(sumas.total, ctx) +
    (sumas.ucau !== null
      ? ' · ' +
        sumas.ucau.toLocaleString('es-VE', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }) +
        ' UCAU'
      : '');
  const caracter = datos.caracter!.toLowerCase();
  const apn = apn3(datos, ctx);
  documentos.push({
    clave: 'me-31',
    titulo: '3.1 Informe de análisis y recomendación de adjudicación directa',
    secciones: [
      {
        titulo: i.codigo + ' · ' + i.fecha,
        lineas: [
          cdp,
          resumen,
          'Artículo 5 · ' + i.articulo5,
          'Presupuesto base ' +
            moneda(sumas.pb) +
            ' · Desviación ' +
            cantidadTexto(sumas.desv) +
            ' % · ' +
            mercado3(sumas, ctx),
          'Análisis de mercado · ' + i.mercado,
          i.motivacion,
        ].filter(Boolean),
      },
      ...adjudicados.map((d, k) => ({
        titulo: nombre(d),
        lineas: [
          ...lotes[k].lineas,
          d.analisis,
          d.gastos === null
            ? ''
            : 'Gastos administrativos ' + d.gastos + ' %' + tope3(d.gastos, ctx.topes?.gastos),
          d.utilidad === null
            ? ''
            : 'Utilidad ' + d.utilidad + ' %' + tope3(d.utilidad, ctx.topes?.utilidad),
        ].filter(Boolean),
      })),
      ...ofertas3(ctx)
        .filter((o) => !adjudicados.some((a) => a.proveedorId === o.proveedorId))
        .map((o) => ({
          titulo:
            'No seleccionado · ' + ctx.proveedores.find((p) => p.id === o.proveedorId)?.nombre,
          lineas: [
            datos.decisiones.find((d) => d.proveedorId === o.proveedorId)?.causa ||
              'Adjudicación total a ' + nombre(adjudicados[0]),
          ],
        })),
      ...(pendientes.length
        ? [
            {
              titulo: 'Sin adjudicar',
              lineas: [
                ...pendientes.map(
                  (x) => x.descripcion + ' · ' + cantidadTexto(x.cantidad) + ' ' + x.unidad,
                ),
                i.motivoSin,
              ],
            },
          ]
        : []),
      {
        titulo: 'Unidad Contratante',
        lineas: [...firmaUnidad1(ctx), i.analista ? i.analista + ' · ' + i.cargo : ''].filter(
          Boolean,
        ),
      },
    ],
  });
  if (controles.resolucion.length) return resultado(controles.resolucion);
  if (!r.generada) return resultado(['Genere la resolución de adjudicación directa.']);
  documentos.push({
    clave: 'me-32',
    titulo: '3.2 Resolución motivada de adjudicación directa',
    secciones: [
      {
        titulo: r.codigo + ' · ' + r.fecha,
        lineas: [
          cdp,
          'Visto el informe ' + i.codigo + ' de ' + i.fecha,
          r.motivacion,
          ...(precisaApn3(ctx)
            ? ['Autorización previa ' + apn.numero + ' del ' + apn.fecha + ' · ' + apn.organo]
            : []),
        ],
      },
      {
        titulo: 'Resuelve',
        lineas: ordinales3([
          'Adjudicar en forma ' +
            caracter +
            ' a ' +
            adjudicados.map(nombre).join(', ') +
            '. ' +
            resumen +
            '.',
          adjudicados.some((d) => garantia3(ctx, d.proveedorId).length)
            ? 'Exigir las garantías contractuales indicadas por lote.'
            : '',
          ctx.condiciones?.crs && adjudicados.some((d) => proveedor(d).tipo !== 'PUBLICO')
            ? 'Exigir el compromiso de responsabilidad social según el detalle de cada lote.'
            : '',
          'Formalizar el instrumento previa consignación de recaudos.',
          'Notificar a los adjudicatarios y remitir copia a Auditoría Interna mediante ' +
            r.medio!.toLowerCase() +
            '.',
        ]),
      },
      ...lotes,
      { titulo: 'Máxima autoridad', lineas: [ctx.autoridad] },
    ],
  });
  adjudicados.forEach((d, k) => {
    if (!d.notificado || !correoValido3(d.correo)) return;
    documentos.push({
      clave: 'me-33-' + (k + 1),
      titulo: '3.3 Notificación de adjudicación · ' + proveedor(d).nombre,
      secciones: [
        {
          titulo: oficio3(datos, d.proveedorId) + ' · ' + r.fechaOficio,
          lineas: [
            nombre(d),
            d.correo,
            'Se notifica la adjudicación ' +
              caracter +
              ' mediante Resolución N.º ' +
              r.codigo +
              ' de fecha ' +
              r.fecha +
              '. Se acompaña copia íntegra de la resolución.',
          ].filter(Boolean),
        },
        lotes[k],
        { titulo: 'Recursos', lineas: [recursosLopa] },
        { titulo: 'Acuse de recibo', lineas: pieAcuse3 },
      ],
    });
  });
  return resultado(controles.oficios);
}

export function resumen3(datos: Fase3Data, ctx: ContextoME): ParcialME {
  return {
    adjudicaciones: adjudicados3(datos)
      .filter((d) => ofertas3(ctx).some((o) => o.proveedorId === d.proveedorId))
      .map((d) => ({
        proveedorId: d.proveedorId,
        domicilio: ctx.proveedores.find((p) => p.id === d.proveedorId)?.direccion,
        representante: ctx.proveedores.find((p) => p.id === d.proveedorId)?.representante,
        renglones: d.renglones,
        base: base3(d),
        total: total3(d),
        garantias: garantias3(d, ctx),
        montosGarantias: montosGarantias3(d, ctx),
        tributos: d.tributos,
        cedula: cedula3(d, ctx),
        partidas: d.partidas,
        plazo: d.plazo,
        garantiaMantenimiento: garantia3(ctx, d.proveedorId).some((g) => /mantenimiento/i.test(g))
          ? d.garantiaMantenimiento
          : '',
        notificacion: oficio3(datos, d.proveedorId),
      })),
    caracter: datos.caracter,
    cdp: datos.informe.cdp,
    resolucion: datos.resolucion.codigo,
    fechaResolucion: datos.resolucion.fecha,
    fechaNotificacion: datos.resolucion.fechaOficio,
  };
}
