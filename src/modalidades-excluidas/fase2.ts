import { z } from 'zod';
import { firmaUnidad1 } from './fase1';
import type {
  ContextoME,
  DocumentoME,
  OfertaME,
  ParcialME,
  ProveedorME,
  RecaudoME,
  ResultadoME,
} from './tipos';

export const canales = ['Presencial / Físico', 'Correo electrónico oficial', 'Mixto'] as const;
export const subsanaciones = [
  'Pendiente de respuesta',
  'Subsanado conforme',
  'No subsanado en plazo',
] as const;
export const causales = [
  'Ausencia total de ofertas dentro del lapso establecido',
  'Incumplimiento documental, legal, financiero o del régimen RNC/SNC en todas las ofertas',
  'No conformidad técnica de todas las ofertas frente al Anexo I',
  'Desistimiento institucional, pérdida de la necesidad o perjuicio sobrevenido al ente contratante',
] as const;
export const acciones = [
  'Archivo definitivo del expediente',
  'Reformulación de condiciones generales y nueva solicitud de oferta',
  'Remisión a la Unidad Usuaria para replanteamiento técnico o presupuestario',
] as const;
const enTramite = 'En trámite · subsanable';
const ausente = 'No consignada';
const inhabilitado = 'Inhabilitado en el portal SNC';
export const dimensiones = {
  inscripcion: ['Verificada y vigente', 'Exento por el art. 49.3 LCP', enTramite, ausente],
  actualizacion: ['Actualizada y vigente', 'No exigible en este supuesto', enTramite, ausente],
  calificacion: ['Exento por ley (art. 49.3 LCP)', 'Verificada como referencia adicional', ausente],
  habilitacion: [
    'Verificado sin inhabilitación ante el SNC',
    'Certificado de habilitación RNC vigente',
    'No Aplica - Órgano o Ente Público',
    inhabilitado,
  ],
} as const;
/** Textos del documento de ME para lo que el front guarda con su propia redacción. */
const literales: Record<string, string> = {
  'Verificada y vigente': 'Verificada - Vigente',
  'Exento por el art. 49.3 LCP': 'Exento por Art. 49.3 LCP',
  [enTramite]: 'En trámite / Subsanable',
  [ausente]: 'No Consignada',
  'Actualizada y vigente': 'Actualizada y Vigente',
  'No exigible en este supuesto': 'No Exigible en este Supuesto',
  'Exento por ley (art. 49.3 LCP)': 'Exento por Ley (Art. 49.3 LCP)',
  'Verificada como referencia adicional': 'Verificada como Referencia Adicional',
  'Verificado sin inhabilitación ante el SNC': 'Verificado - No Inhabilitado ante el SNC',
  'Certificado de habilitación RNC vigente': 'Certificado de Habilitación RNC Vigente',
  [inhabilitado]: 'Inhabilitado en Portal SNC (Impedimento Legal)',
  Apta: 'APTO LEGAL',
  'No apta': 'NO APTO LEGAL',
  'En subsanación': 'EN SUBSANACIÓN',
  Conforme: 'CONFORME TÉCNICAMENTE',
  'No conforme': 'NO CONFORME TÉCNICAMENTE',
  'En aclaratoria': 'EN ACLARATORIA TÉCNICA',
};
export const literal2 = (valor: string) => literales[valor] ?? valor;

const texto = z.string().trim().max(4000).default('');
const breve = z.string().trim().max(200).default('');
const fecha = z.union([z.iso.date(), z.literal('')]).default('');
const hora = z.union([z.iso.time({ precision: -1 }), z.literal('')]).default('');
const bandera = z.boolean().default(false);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const monto = z.number().min(0).max(1e12).multipleOf(0.01).optional();
// Días, o el texto de la oferta («45 días hábiles»).
const dias = z
  .union([z.number().int().positive().max(36500), z.string().trim().max(150)])
  .optional();
const diasTexto = (v: number | string | undefined) => (typeof v === 'number' ? v + ' días' : v);
const cumple = z.enum(['', 'Cumple', 'No cumple']).default('');
const respuesta = z.object({
  id,
  resultado: z.enum(['', 'Cumple', 'No cumple', 'Subsanable']).default(''),
  observacion: texto,
});
const tramite = z.object({
  solicitado: z.boolean().optional(),
  detalle: texto,
  solicitud: fecha,
  limite: fecha,
  resultado: z.enum(['', ...subsanaciones]).default(''),
  observacion: texto,
});
const matriz = z
  .array(respuesta)
  .max(500)
  .refine(
    (items) => new Set(items.map((r) => r.id)).size === items.length,
    'Hay recaudos duplicados',
  )
  .default([]);
const recepcion = z.object({
  registrada: bandera,
  presento: z.boolean().optional(),
  motivo: texto,
  fecha,
  hora,
  canal: z.enum(['', ...canales]).default(''),
  persona: breve,
  monto,
  tributos: monto,
  plazo: dias,
  vigencia: dias,
});
const evaluacion = {
  registrada: bandera,
  respuestas: matriz,
  tramite: tramite.prefault({}),
  motivacion: texto,
};
const legal = z.object({
  ...evaluacion,
  fechaSnc: fecha,
  inscripcion: z.enum(['', ...dimensiones.inscripcion]).default(''),
  actualizacion: z.enum(['', ...dimensiones.actualizacion]).default(''),
  calificacion: z.enum(['', ...dimensiones.calificacion]).default(''),
  habilitacion: z.enum(['', ...dimensiones.habilitacion]).default(''),
  observacionRnc: texto,
  financiera: cumple,
  analisisFinanciero: texto,
});
const tecnica = z.object({
  ...evaluacion,
  anexo: cumple,
  analisis: texto,
  plazo: cumple,
  logistica: texto,
  obra: texto,
  ensayos: texto,
});
export const esquemaOferta = z.object({
  proveedorId: id,
  recepcion: recepcion.prefault({}),
  legal: legal.prefault({}),
  tecnica: tecnica.prefault({}),
});
const cabecera = { codigo: breve, fecha };
export const esquema2 = z.object({
  ofertas: z
    .array(esquemaOferta)
    .max(500)
    .refine(
      (items) => new Set(items.map((r) => r.proveedorId)).size === items.length,
      'La oferta del proveedor ya fue registrada',
    )
    .default([]),
  acta: z.object({ ...cabecera, hora }).prefault({}),
  informe: z
    .object({
      ...cabecera,
      recomendaciones: texto,
      especialista: z.boolean().optional(),
      nombre: breve,
      cargo: breve,
      colegiatura: breve,
    })
    .prefault({}),
  fallido: z
    .object({
      ...cabecera,
      // Sin valor por defecto: confirmar cierra el expediente y no se revierte.
      confirmado: z.boolean().optional(),
      causal: z.enum(['', ...causales]).default(''),
      motivacion: texto,
      accion: z.enum(['', ...acciones]).default(''),
      instrucciones: texto,
    })
    .prefault({}),
});
export type Fase2Data = z.infer<typeof esquema2>;
export type Cotizacion = z.infer<typeof esquemaOferta>;
export type Tramite = z.infer<typeof tramite>;
export type Matriz = z.infer<typeof matriz>;

export function totalOferta(r: Cotizacion['recepcion']) {
  return (Math.round((r.monto ?? 0) * 100) + Math.round((r.tributos ?? 0) * 100)) / 100;
}

export function ofertaDe(datos: Fase2Data, proveedor: ProveedorME) {
  return (
    datos.ofertas.find((o) => o.proveedorId === proveedor.id) ??
    esquemaOferta.parse({ proveedorId: proveedor.id })
  );
}

export function requisitos(lista: RecaudoME[], proveedor: ProveedorME) {
  return lista.filter(
    (r) =>
      r.oportunidad !== 'FORMALIZACION' && (!r.aplica?.length || r.aplica.includes(proveedor.tipo)),
  );
}

export function requiereFinanciera(ctx: ContextoME, proveedor: ProveedorME) {
  return (
    proveedor.tipo !== 'PUBLICO' &&
    (ctx.exigeFinanciera ?? requisitos(ctx.soportes ?? [], proveedor).length > 0)
  );
}

export function requiereSubsanacion(legal: Cotizacion['legal'], proveedor: ProveedorME) {
  return (
    (proveedor.tipo !== 'PUBLICO' &&
      (legal.inscripcion === enTramite || legal.actualizacion === enTramite)) ||
    legal.respuestas.some((r) => r.resultado === 'Subsanable')
  );
}

export function esTardia(r: Cotizacion['recepcion'], ctx: ContextoME) {
  const c = ctx.condiciones;
  return !!(
    r.presento &&
    r.fecha &&
    r.hora &&
    c?.fechaRecepcion &&
    c.horaRecepcion &&
    (r.fecha > c.fechaRecepcion || (r.fecha === c.fechaRecepcion && r.hora > c.horaRecepcion))
  );
}

export function validarRecepcion(
  r: Cotizacion['recepcion'],
  proveedor: ProveedorME,
  ctx: ContextoME,
) {
  if (r.presento === undefined) return 'Indique si presentó oferta.';
  if (!r.presento) return r.motivo ? '' : 'Explique por qué no presentó oferta.';
  if (!ctx.condiciones?.fechaRecepcion || !ctx.condiciones.horaRecepcion)
    return 'Complete el límite de recepción en la fase 1.';
  if (!r.fecha || !r.hora || !r.canal || !r.persona)
    return 'Complete fecha, hora, canal y persona que entrega la oferta.';
  if (proveedor.fechaEmision && r.fecha < proveedor.fechaEmision)
    return 'La recepción es anterior a la solicitud de oferta.';
  if (!r.monto || r.tributos === undefined)
    return 'Indique un monto base positivo y los tributos, incluso si son cero.';
  if (totalOferta(r) > 1e12) return 'Revise el monto total de la oferta.';
  if (!r.plazo || !r.vigencia) return 'Indique el plazo y la vigencia de la oferta.';
  return '';
}

function validarMatriz(lista: RecaudoME[], respuestas: Matriz) {
  const mapa = new Map(respuestas.map((r) => [r.id, r]));
  for (const item of lista) {
    const r = mapa.get(item.id);
    if (!r?.resultado) return `Evalúe «${item.nombre}».`;
    if (item.esencial && r.resultado === 'Subsanable')
      return `«${item.nombre}» es esencial y no admite subsanación.`;
    if (r.resultado !== 'Cumple' && !r.observacion)
      return `Agregue una observación para «${item.nombre}».`;
  }
  return lista.length !== respuestas.length
    ? 'La matriz de requisitos cambió. Revise y guarde la evaluación.'
    : '';
}

function validarTramite(t: Tramite, obligatorio: boolean, recepcion: string) {
  if (obligatorio && !t.solicitado)
    return 'Debe registrar la aclaratoria o subsanación solicitada.';
  if (t.solicitado === undefined) return 'Indique si solicitó aclaratorias o subsanaciones.';
  if (!t.solicitado) return '';
  if (!t.detalle || !t.solicitud || !t.limite || !t.resultado)
    return 'Indique el requerimiento, las fechas y el resultado del trámite.';
  if (t.solicitud < recepcion || t.limite < t.solicitud)
    return 'La solicitud debe ser igual o posterior a la recepción, y el límite igual o posterior a la solicitud.';
  return '';
}

export function validarLegal(o: Cotizacion, p: ProveedorME, ctx: ContextoME) {
  const l = o.legal;
  // Lo exigido en la fase 1 es informativo: solo bloquea la inhabilitación en el portal.
  if (
    p.tipo !== 'PUBLICO' &&
    (!l.fechaSnc || !l.inscripcion || !l.actualizacion || !l.calificacion || !l.habilitacion)
  )
    return 'Registre la consulta SNC y las cuatro dimensiones del RNC.';
  return (
    validarMatriz(requisitos(ctx.recaudos, p), l.respuestas) ||
    validarTramite(l.tramite, requiereSubsanacion(l, p), o.recepcion.fecha) ||
    (requiereFinanciera(ctx, p) && (!l.financiera || !l.analisisFinanciero)
      ? 'Complete la verificación financiera y su análisis.'
      : '') ||
    (!l.motivacion ? 'Redacte la motivación del dictamen legal.' : '')
  );
}

export function validarTecnica(o: Cotizacion, p: ProveedorME, ctx: ContextoME) {
  const t = o.tecnica;
  if (!t.anexo || !t.analisis || !t.plazo || !t.logistica)
    return 'Complete la evaluación del Anexo I y del plazo, con sus respectivos análisis.';
  if (ctx.actividades?.proyectoObras && !t.obra)
    return 'Complete la verificación frente al proyecto de obra.';
  if (ctx.condiciones?.exigeEnsayos && !t.ensayos)
    return 'Registre los ensayos y pruebas especializadas.';
  return (
    validarMatriz(requisitos(ctx.criterios, p), t.respuestas) ||
    validarTramite(
      t.tramite,
      t.respuestas.some((r) => r.resultado === 'Subsanable'),
      o.recepcion.fecha,
    ) ||
    (!t.motivacion ? 'Redacte la motivación del dictamen técnico.' : '')
  );
}

function incumple(respuestas: Matriz, tramite: Tramite) {
  return (
    respuestas.some((r) => r.resultado === 'No cumple') ||
    (tramite.solicitado && tramite.resultado === subsanaciones[2])
  );
}

function pendiente(t: Tramite) {
  return t.solicitado && t.resultado === subsanaciones[0];
}

export function dictamenLegal(l: Cotizacion['legal'], p: ProveedorME, ctx: ContextoME) {
  const fallaRnc =
    p.tipo !== 'PUBLICO' &&
    (l.habilitacion === inhabilitado || l.inscripcion === ausente || l.actualizacion === ausente);
  if (
    fallaRnc ||
    incumple(l.respuestas, l.tramite) ||
    (requiereFinanciera(ctx, p) && l.financiera === 'No cumple')
  )
    return 'No apta';
  return pendiente(l.tramite) ? 'En subsanación' : 'Apta';
}

export function dictamenTecnico(t: Cotizacion['tecnica']) {
  if (t.anexo === 'No cumple' || t.plazo === 'No cumple' || incumple(t.respuestas, t.tramite))
    return 'No conforme';
  return pendiente(t.tramite) ? 'En aclaratoria' : 'Conforme';
}

export function estadoOferta(oferta: Cotizacion, proveedor: ProveedorME, ctx: ContextoME) {
  const r = oferta.recepcion,
    l = oferta.legal,
    t = oferta.tecnica;
  const recepcion =
    !r.registrada || validarRecepcion(r, proveedor, ctx)
      ? 'Pendiente'
      : !r.presento
        ? 'No presentó'
        : esTardia(r, ctx)
          ? 'Extemporánea'
          : 'Recibida';
  const legal =
    recepcion !== 'Recibida'
      ? '—'
      : !l.registrada || validarLegal(oferta, proveedor, ctx)
        ? 'Pendiente'
        : dictamenLegal(l, proveedor, ctx);
  const tecnica =
    legal !== 'Apta'
      ? '—'
      : !t.registrada || validarTecnica(oferta, proveedor, ctx)
        ? 'Pendiente'
        : dictamenTecnico(t);
  const legalLista =
    recepcion !== 'Pendiente' && legal !== 'Pendiente' && legal !== 'En subsanación';
  const definitiva = legalLista && tecnica !== 'Pendiente' && tecnica !== 'En aclaratoria';
  return { oferta, proveedor, recepcion, legal, tecnica, legalLista, definitiva };
}
export type Fila = ReturnType<typeof estadoOferta>;

export function panel2(datos: Fase2Data, ctx: ContextoME) {
  const filas = ctx.proveedores.map((p) => estadoOferta(ofertaDe(datos, p), p, ctx));
  const recibidas = filas.filter((f) => f.recepcion === 'Recibida');
  const aptas = recibidas.filter((f) => f.legal === 'Apta');
  const conformes = aptas.filter((f) => f.tecnica === 'Conforme');
  const legalLista = filas.length > 0 && filas.every((f) => f.legalLista);
  const todasListas = legalLista && filas.every((f) => f.definitiva);
  const causal =
    legalLista && !recibidas.length
      ? causales[0]
      : legalLista && !aptas.length
        ? causales[1]
        : todasListas && !conformes.length
          ? causales[2]
          : causales[3];
  const base =
    filas
      .map((f) => f.proveedor.fechaEmision ?? '')
      .sort()
      .at(-1) ?? '';
  const { acta: a, informe: i, fallido: d } = datos;
  const ultimoLimite = (tramites: Tramite[]) =>
    tramites
      .map((t) => (t.solicitado ? t.limite : ''))
      .sort()
      .at(-1) ?? '';
  const limiteLegal = ultimoLimite(recibidas.map((f) => f.oferta.legal.tramite));
  const limiteTecnico = ultimoLimite(aptas.map((f) => f.oferta.tecnica.tramite));
  const errorActa = !legalLista
    ? 'Complete la recepción y la verificación legal de cada oferta.'
    : !a.codigo || !a.fecha || !a.hora
      ? 'Complete el correlativo, la fecha y la hora del acta.'
      : a.fecha < base ||
          recibidas.some(
            ({ oferta: { recepcion: r } }) =>
              a.fecha < r.fecha || (a.fecha === r.fecha && a.hora < r.hora),
          )
        ? 'El acta no puede ser anterior a las solicitudes ni a las ofertas recibidas en plazo.'
        : a.fecha < limiteLegal
          ? `El acta no puede ser anterior al último plazo de subsanación (${limiteLegal}).`
          : '';
  const errorInforme =
    !todasListas || !aptas.length
      ? 'Concluya la evaluación técnica de las ofertas aptas.'
      : !i.codigo || !i.fecha
        ? 'Complete el correlativo y la fecha del informe técnico.'
        : i.fecha < (a.fecha || base)
          ? 'El informe técnico no puede ser anterior al acta.'
          : i.fecha < limiteTecnico
            ? `El informe técnico no puede ser anterior al último plazo de aclaratoria (${limiteTecnico}).`
            : conformes.length && !i.recomendaciones
              ? 'Indique las recomendaciones de supervisión.'
              : i.especialista === undefined
                ? 'Indique si suscribe un especialista.'
                : i.especialista && (!i.nombre || !i.cargo || !i.colegiatura)
                  ? 'Complete nombre, cargo y colegiatura del especialista.'
                  : '';
  const errorFallido = !d.confirmado
    ? 'Confirme la declaratoria del procedimiento fallido.'
    : !d.codigo || !d.fecha || !d.causal || !d.motivacion || !d.accion || !d.instrucciones
      ? 'Complete todos los datos del cierre motivado.'
      : d.causal !== causal && (d.causal !== causales[3] || causal === causales[0])
        ? 'La causal no corresponde al estado de las ofertas.'
        : [i.fecha, a.fecha, base].some((f) => d.fecha < f)
          ? 'La fecha del cierre es anterior a la solicitud, al acta o al informe.'
          : '';
  return {
    filas,
    recibidas,
    aptas,
    conformes,
    legalLista,
    todasListas,
    causal,
    base,
    errorActa,
    errorInforme,
    errorFallido,
  };
}

function lineasMatriz(lista: RecaudoME[], respuestas: Matriz, tramite: Tramite) {
  const lineas = lista.map((r) => {
    const respuesta = respuestas.find((item) => item.id === r.id);
    return `${r.nombre} (${r.esencial ? 'esencial' : 'no esencial'}) — ${respuesta?.resultado}${respuesta?.observacion ? ' · ' + respuesta.observacion : ''}`;
  });
  if (tramite.solicitado)
    lineas.push(
      `Aclaratoria o subsanación solicitada el ${tramite.solicitud}, con plazo hasta el ${tramite.limite}.`,
      tramite.detalle,
      tramite.resultado.toUpperCase(),
      tramite.observacion,
    );
  return lineas.filter(Boolean);
}
const numero = new Intl.NumberFormat('es-VE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function seccionLegal(
  { proveedor: p, oferta: { recepcion: r, legal: l }, recepcion, legal }: Fila,
  ctx: ContextoME,
) {
  const lineas = [recepcion];
  const moneda = ctx.actividades?.moneda || 'Bs.';
  if (!r.presento) lineas.push(r.motivo);
  else {
    lineas.push(
      `Recibida el ${r.fecha} a las ${r.hora} por ${r.canal}. Remitente o representante que entrega la oferta — ${r.persona}.`,
      `Monto base ${moneda} ${numero.format(r.monto!)} · Tributos ${moneda} ${numero.format(r.tributos!)} · Total ${moneda} ${numero.format(totalOferta(r))}.`,
      `Plazo de ejecución — ${diasTexto(r.plazo)}. Vigencia de la oferta — ${diasTexto(r.vigencia)}.`,
    );
    if (recepcion === 'Recibida') {
      if (p.tipo !== 'PUBLICO')
        lineas.push(
          `Consulta SNC del ${l.fechaSnc}. Inscripción — ${literal2(l.inscripcion)}. Actualización — ${literal2(l.actualizacion)}. Calificación — ${literal2(l.calificacion)}. Habilitación — ${literal2(l.habilitacion)}.`,
          l.observacionRnc,
        );
      lineas.push(...lineasMatriz(requisitos(ctx.recaudos, p), l.respuestas, l.tramite));
      if (requiereFinanciera(ctx, p))
        lineas.push(`Capacidad financiera — ${l.financiera}. ${l.analisisFinanciero}`);
      lineas.push(`Dictamen legal — ${literal2(legal)}`, l.motivacion);
    }
  }
  return { titulo: `${p.nombre} · ${p.rif}`, lineas: lineas.filter(Boolean) };
}

export function evaluar2(datos: Fase2Data, ctx: ContextoME): ResultadoME {
  const { acta: a, informe: i, fallido: d } = datos;
  const panel = panel2(datos, ctx);
  const errores: string[] = [];
  const documentos: DocumentoME[] = [];
  if (!panel.filas.length) return { errores: ['Registre proveedores en la fase 1.'], documentos };
  if (!panel.errorActa)
    documentos.push({
      clave: 'constancia_verificacion_proveedor_me',
      titulo: 'Constancia de recepción y acta de verificación documental y legal',
      secciones: [
        {
          titulo: `Acta n.º ${a.codigo}`,
          lineas: [
            `La Unidad Contratante deja constancia el ${a.fecha} a las ${a.hora} de la recepción y verificación de las siguientes ofertas.`,
            `Límite de recepción — ${ctx.condiciones?.fechaRecepcion} a las ${ctx.condiciones?.horaRecepcion}.`,
          ],
        },
        ...panel.filas.map((f) => seccionLegal(f, ctx)),
        { titulo: 'Unidad Contratante', lineas: firmaUnidad1(ctx) },
      ],
    });
  if (!panel.errorInforme && !panel.errorActa)
    documentos.push({
      clave: 'informe_conformidad_tecnica_me',
      titulo: 'Informe de conformidad técnica de la oferta',
      secciones: [
        {
          titulo: `Informe n.º ${i.codigo} del ${i.fecha}`,
          lineas: [
            `Con base en el acta n.º ${a.codigo} del ${a.fecha}, la Unidad Usuaria presenta los resultados de la evaluación técnica.`,
          ],
        },
        ...panel.aptas.map(({ proveedor: p, oferta: { tecnica: t }, tecnica }) => ({
          titulo: `${p.nombre} · ${p.rif}`,
          lineas: [
            `Especificaciones técnicas (Anexo I) — ${t.anexo}. ${t.analisis}`,
            `Plazo y logística — ${t.plazo}. ${t.logistica}`,
            ctx.actividades?.proyectoObras
              ? `Verificación del proyecto ${ctx.actividades.numeroProyecto} — ${t.obra}`
              : '',
            ctx.condiciones?.exigeEnsayos ? `Ensayos especializados — ${t.ensayos}` : '',
            ...lineasMatriz(requisitos(ctx.criterios, p), t.respuestas, t.tramite),
            `Dictamen técnico — ${literal2(tecnica)}`,
            t.motivacion,
          ].filter(Boolean),
        })),
        ...(panel.conformes.length
          ? [
              {
                titulo: 'Recomendaciones para la supervisión contractual',
                lineas: [i.recomendaciones],
              },
            ]
          : []),
        {
          titulo: 'Firmas',
          lineas: [
            'Unidad Usuaria ___________________________________',
            ...(i.especialista
              ? [`${i.nombre} · ${i.cargo} · Colegiatura ${i.colegiatura} ______________________`]
              : []),
          ],
        },
      ],
    });
  if (d.confirmado) {
    if (panel.errorFallido) errores.push(panel.errorFallido);
    else
      documentos.push({
        clave: 'informe_procedimiento_fallido_me',
        titulo: 'Acta e informe motivado de procedimiento fallido',
        secciones: [
          { titulo: `Acta n.º ${d.codigo} del ${d.fecha}`, lineas: [d.causal, d.motivacion] },
          { titulo: 'Acción administrativa recomendada', lineas: [d.accion, d.instrucciones] },
          { titulo: 'Unidad Contratante', lineas: firmaUnidad1(ctx) },
        ],
      });
    return { errores, documentos, desierto: !errores.length };
  }
  if (panel.causal !== causales[3])
    errores.push(`${panel.causal}. Registre el procedimiento fallido o revise las ofertas.`);
  else {
    if (panel.errorActa) errores.push(panel.errorActa);
    if (panel.errorInforme) errores.push(panel.errorInforme);
  }
  return { errores, documentos };
}

export function resumen2(datos: Fase2Data, ctx: ContextoME): ParcialME {
  if (datos.fallido.confirmado) return { ofertas: [] };
  const panel = panel2(datos, ctx);
  const ofertas: OfertaME[] = panel.recibidas.map(
    ({ proveedor: p, oferta: { recepcion: r, legal: l, tecnica: t }, legal, tecnica }) => ({
      proveedorId: p.id,
      monto: r.monto!,
      tributos: r.tributos!,
      total: totalOferta(r),
      plazo: r.plazo!,
      vigencia: r.vigencia!,
      apto: tecnica === 'Conforme',
      dictamenLegal: legal,
      dictamenTecnico: tecnica,
      observaciones: legal === 'Apta' ? t.motivacion : l.motivacion,
      ...(p.tipo !== 'PUBLICO' ? { fechaSnc: l.fechaSnc } : {}),
    }),
  );
  return { ofertas, fechaInforme: datos.informe.fecha };
}
