/** Recorrido HTTP contra API y base de semilla locales y aisladas. Deja expedientes para QA visual. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import PizZip from 'pizzip';
import {
  datosInvitadoDirecta,
  dictamenesDirecta,
  modulosFase1Directa,
  presupuestoDirecta,
  recepcionDirecta,
} from '../../test/fixtures/contratacion-directa';
import { crearPdfDirecta } from '../../src/contratacion-directa/contratacion-directa.documento';

const base = new URL(process.env.DIRECTA_TEST_API_URL ?? 'http://127.0.0.1:4320');
const db = new URL(process.env.DATABASE_URL ?? 'postgresql://missing@invalid/missing');
const locales = ['localhost', '127.0.0.1'];
assert(
  locales.includes(base.hostname) && locales.includes(db.hostname),
  'Use una API y una base PostgreSQL de pruebas locales.',
);

const prisma = new PrismaClient();
const marca = randomUUID().slice(0, 8);
const modeloRecaudo = async (codigo: string) =>
  (await prisma.documentoEjemplo.findUniqueOrThrow({ where: { codigo } })).id;
let token = '';
let pasos = 0;

async function http<T>(
  metodo: string,
  ruta: string,
  datos?: unknown,
  rechazo?: number,
): Promise<T> {
  const multipart = datos instanceof FormData;
  const response = await fetch(new URL(ruta, base), {
    method: metodo,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(datos !== undefined && !multipart && { 'Content-Type': 'application/json' }),
    },
    body: multipart ? datos : datos === undefined ? undefined : JSON.stringify(datos),
  });
  if (rechazo)
    assert.equal(response.status, rechazo, `${metodo} ${ruta} · ${await response.clone().text()}`);
  else
    assert(
      response.ok,
      `${metodo} ${ruta} · HTTP ${response.status} · ${await response.clone().text()}`,
    );
  pasos += 1;
  const binario = !response.headers.get('content-type')?.includes('json');
  return (binario ? Buffer.from(await response.arrayBuffer()) : await response.json()) as T;
}

interface Documento {
  id: string;
  tipo: string;
  nombre?: string;
  invitadoId?: string | null;
  acuseId?: string;
  acuseMime?: string;
}
interface Invitado {
  id: string;
  razonSocial: string;
  evaluacionId: string;
  prelacion: number | null;
  recepcion?: unknown;
}
interface Preparacion {
  invitados: Invitado[];
  documentos: Documento[];
  cerrada: boolean;
}
interface Adjudicacion {
  documentos: (Documento & { fechaNotificacion?: string; causal?: number })[];
  oferentes: {
    evaluacionId: string;
    rnc: string | null;
    gastosAdministrativos: number | null;
    decaimiento: { decaido: boolean; readjudicado: boolean };
    acuse?: { pendiente: boolean; fechaEfectiva: string | null };
  }[];
  fase2CerradaAt: string | null;
  fase1: { porcentajeFielCumplimiento: number | null; plazoEjecucion: string | null };
  cerradaAt: string | null;
  gates: {
    faseHabilitada: boolean;
    puedeCerrar: boolean;
    puedeCargarAcuse?: boolean;
    puedeDeclararDesierto: boolean;
    puedeEmitirInforme: boolean;
  };
}
interface Evaluacion {
  criterios: Record<string, { id: string; modeloEjemploId?: string }[]>;
  invitados: Invitado[];
  documentos: Documento[];
  causalSugerida: number | null;
  puedeAvanzar: boolean;
  cerrada: boolean;
  desierto: { causal: number } | null;
}
interface Formalizacion {
  oferentes: {
    evaluacionId: string;
    estatus: string;
    fechaNotificacion: string | null;
    acusePendiente?: boolean;
    puedeDeclararDecaimiento: boolean;
    contrato: { estado: string; estaDesactualizado: boolean } | null;
    renglones?: number[];
  }[];
  gates: {
    faseHabilitada: boolean;
    puedeDeclararDecaimiento: boolean;
    contratosBloqueados: boolean;
  };
  cicloActivo: { acuseSubsiguienteId: string | null } | null;
  ciclosCerrados: Record<string, { documentoId?: string | null } | null | string | number>[];
}
interface Contrato {
  clauses: unknown[];
  documentoId: string | null;
  tokens: Record<string, string | null>;
  datosDirecta?: { rncHabilitado?: boolean | null };
}

function archivo(pdf: Uint8Array<ArrayBuffer>, extras: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(extras)) form.set(key, value);
  form.set('archivo', new Blob([pdf], { type: 'application/pdf' }), 'soporte-prueba.pdf');
  return form;
}

function esWord(buffer: Buffer) {
  assert.equal(buffer.toString('ascii', 0, 2), 'PK', 'Se esperaba un archivo OOXML');
}

/** El Word salió de la plantilla de documentación y no quedó ninguna marca sin llenar. */
function plantillaLlena(buffer: Buffer, nombre: string) {
  const texto = new PizZip(buffer)
    .file('word/document.xml')
    ?.asText()
    .replace(/<[^>]+>/g, '');
  assert(texto, `${nombre}: sin document.xml`);
  assert(!/\{[#/^]?[\w.]+\}/.test(texto), `${nombre}: quedaron marcas sin llenar`);
  assert(!/\[object Object\]|undefined/.test(texto), `${nombre}: datos mal convertidos`);
}

/** Lo que llega al pegar desde Word: ancho cero, espacio duro y salto manual. */
const PEGADO = 'Situación\u200b documentada\u00a0en la ficha\u000bcon su soporte\u0002';
const LIMPIO = 'Situación documentada en la ficha\ncon su soporte';

/** QA 22-12: el texto pegado se guarda limpio, también en borrador, y no gasta el tope. */
async function verificarTextoPegado(cd: string, datos: Record<string, unknown>) {
  const ruta = `${cd}/fase-1/modulos/actividades-previas`;
  const guardar = async (estado: string, hechos: string, rechazo?: number) => {
    await http('PUT', ruta, { estado, datos: { ...datos, hechos } }, rechazo);
    const { modulos } = await http<{ modulos: Record<string, { datos: { hechos: string } }> }>(
      'GET',
      `${cd}/fase-1`,
    );
    return modulos['actividades-previas'].datos.hechos;
  };
  assert.equal(await guardar('BORRADOR', PEGADO), LIMPIO);
  const largo = await guardar('COMPLETADO', 'a'.repeat(2990) + '\u200b'.repeat(5) + 'b'.repeat(10));
  assert.equal(largo.length, 3000, 'los invisibles no gastan el tope');
  await guardar('COMPLETADO', '\u200b\u200b', 400);
  assert.equal(await guardar('COMPLETADO', PEGADO), LIMPIO);
}

async function preparar(
  unidadId: string,
  pdf: Uint8Array<ArrayBuffer>,
  escenario = '',
  numeroInvitados = 2,
) {
  const codigo = `E2E-CD-${marca}${escenario ? `-${escenario}` : ''}`;
  const creado = await http<{ data: { expediente: { id: string } } }>(
    'POST',
    '/expedientes/borrador/contratacion-directa',
    {
      descripcionObjeto: 'Suministro\u200b de materiales\u00a0para la prueba integral de Directa',
      codigoNomenclatura: codigo,
      tipoContratacion: 'BIENES',
      montoEstimadoBs: 1000,
      montoEstimadoDolar: 25,
      valorUcauBase: 2500,
      numeralCausalProcedenciaCd: '4',
      causalProcedenciaCd: 'Causal de prueba de emergencia',
      unidadContratanteId: unidadId,
    },
  );
  const id = creado.data.expediente.id;
  const { descripcionObjeto } = await prisma.expedienteContratacion.findUniqueOrThrow({
    where: { id },
  });
  assert.equal(descripcionObjeto, 'Suministro de materiales para la prueba integral de Directa');
  // El tope del objeto es el mismo del front.
  await http('PATCH', `/expedientes/${id}`, { descripcionObjeto: 'a'.repeat(5001) }, 400);
  const cd = `/contratacion-directa/expedientes/${id}`;
  const f4 = `/formalizacion-fase4/expediente/${id}`;
  console.log(`Expediente de prueba ${id} (${codigo})`);
  if (!escenario) {
    // Cronograma de CD: sin los mínimos de días hábiles del Concurso Abierto y con sus hitos.
    const columnas = Object.fromEntries(
      [
        'fechaLlamadoParticipar',
        'fechaInicioDisponibilidadPliego',
        'fechaFinDisponibilidadPliego',
        'fechaSolicitudAclaratorias',
        'fechaRespuestaAclaratorias',
        'fechaModificacionPliego',
        'fechaActoRecepcionAperturaSobres',
        'fechaLimiteEvaluacion',
        'fechaLimiteAdjudicacion',
        'fechaLimiteNotificacion',
        'fechaLimiteGarantias',
        'fechaLimiteFirmaContrato',
      ].map((campo) => [campo, '2026-11-09']),
    );
    const hitosDirecta = {
      fecEnvioInvitacionCd: '2026-11-09',
      fecRecepcionOfertaCd: '2026-11-11',
      fecLimiteAdjudicacionCd: '2026-11-13',
      fecLimiteNotificacionCd: '2026-11-16',
      fecLimiteGarantiasCd: '2026-11-23',
      fecLimiteFirmaContratoCd: '2026-11-26',
    };
    await http(
      'PUT',
      `/expedientes/${id}/cronograma`,
      { ...columnas, hitosDirecta: { ...hitosDirecta, fecRecepcionOfertaCd: '2026-11-08' } },
      400,
    );
    await http('PUT', `/expedientes/${id}/cronograma`, { ...columnas, hitosDirecta });
    const ficha = await http<{ data: { cronograma: { hitosDirecta: unknown } | null } }>(
      'GET',
      `/expedientes/${id}`,
    );
    assert.deepEqual(ficha.data.cronograma?.hitosDirecta, hitosDirecta);
  }

  await http('POST', `${cd}/fase-1/documentos/CONDICIONES`, {}, 409);
  const { id: especificaciones } = await http<{ id: string }>(
    'POST',
    `${cd}/fase-1/archivos`,
    archivo(pdf, { uso: 'ESPECIFICACIONES' }),
  );
  const { id: soporte } = await http<{ id: string }>(
    'POST',
    `${cd}/fase-1/archivos`,
    archivo(pdf, { uso: 'CONFLICTO' }),
  );
  const recaudo = !escenario
    ? (
        await http<{ id: string }>(
          'POST',
          `${cd}/fase-1/archivos`,
          archivo(pdf, { uso: 'RECAUDO' }),
        )
      ).id
    : null;
  const baseModulos = modulosFase1Directa(especificaciones);
  // QA 22-12: con garantía laboral, el contrato debe traer el monto de la fianza.
  const conFianza = escenario === 'PNF';
  const modulos = recaudo
    ? {
        ...baseModulos,
        'calificacion-legal': {
          ...baseModulos['calificacion-legal'],
          criterios: baseModulos['calificacion-legal'].criterios.map((c) => ({
            ...c,
            soporteId: recaudo,
          })),
        },
      }
    : {
        ...baseModulos,
        'calificacion-legal': { ...baseModulos['calificacion-legal'], permiteDeclaracionRif: true },
        ...(conFianza && {
          'aspectos-generales': {
            ...baseModulos['aspectos-generales'],
            requiereGarantiaLaboral: true,
            porcentajeGarantiaLaboral: 5,
            retencionFianzaLaboral: true,
          },
          'modelo-contrato': {
            clauses: baseModulos['modelo-contrato'].clauses.map((c) => ({
              ...c,
              cuerpoHtml: `${c.cuerpoHtml}<p>Garantías: {modelo_garantia_laboral_cd}</p>`,
            })),
          },
        }),
      };
  if (!escenario) {
    await verificarTextoPegado(cd, baseModulos['actividades-previas']);
    Object.assign(modulos['actividades-previas'], { hechos: PEGADO });
  }
  for (const [modulo, datos] of Object.entries(modulos)) {
    await http('PUT', `${cd}/fase-1/modulos/${modulo}`, { estado: 'COMPLETADO', datos });
  }
  // La cláusula arrastrada al modelo de contrato se ve con los datos del expediente (QA 14-12).
  const vista = await http<{ cuerpoHtml: string }>(
    'POST',
    `${cd}/fase-1/modelo-contrato/resolver`,
    {
      cuerpoHtml:
        '<p>Objeto: {desc_objeto_contratacion_cd}. CRS: {porcentaje_responsabilidad_social_cd}%.</p>',
    },
  );
  assert.match(vista.cuerpoHtml, /data-resolved="true"/, 'resolver: las marcas quedan resueltas');
  assert.doesNotMatch(vista.cuerpoHtml, /\{desc_objeto_contratacion_cd\}/);
  // QA 15-12: las garantías que no aplican según los Aspectos Generales no dejan píldoras.
  const garantias = await http<{ cuerpoHtml: string }>(
    'POST',
    `${cd}/fase-1/modelo-contrato/resolver`,
    {
      cuerpoHtml:
        '<p>a) GARANTÍA DE FIEL CUMPLIMIENTO: Art. 123 LCP, {retencion_fiel_cumplimiento_cd}.</p>' +
        '<p>{modelo_anticipo_contrato_cd}</p><p>{modelo_poliza_responsabilidad_civil_cd}</p>',
    },
  );
  assert.doesNotMatch(garantias.cuerpoHtml, /retencion_fiel|modelo_anticipo|modelo_poliza/);
  assert.match(garantias.cuerpoHtml, /Art\. 123 LCP\.<\/p>/);
  await http('POST', `${cd}/fase-1/presupuesto`, presupuestoDirecta);
  // El presupuesto se devuelve sin IVA, con el IVA del 16 % y con el total (MM7).
  const { presupuesto, modulos: leidos } = await http<{
    presupuesto: { subtotal: number; iva: number; total: number };
    modulos: Record<string, { datos: { criterios: { id: string; modeloEjemploId?: string }[] } }>;
  }>('GET', `${cd}/fase-1`);
  // El RIF con declaración jurada permitida trae su modelo fijo; con soporte propio, no.
  const modeloRif = leidos['calificacion-legal'].datos.criterios.find((c) => c.id === 'rif');
  assert.equal(
    modeloRif?.modeloEjemploId,
    recaudo ? undefined : await modeloRecaudo('cd-mod-dj-rif'),
  );
  assert.equal(presupuesto.iva, Math.round(presupuesto.subtotal * 16) / 100);
  assert.equal(presupuesto.total, Math.round((presupuesto.subtotal + presupuesto.iva) * 100) / 100);
  let invitados: Invitado[] = [];
  for (let i = 1; i <= numeroInvitados; i++) {
    const guardado = await http<
      Preparacion & { registroProveedor: { id: string; yaExistia: boolean } | null }
    >('POST', `${cd}/fase-1/invitados`, datosInvitadoDirecta(soporte, i));
    invitados = guardado.invitados;
    // El invitado nuevo queda en el Registro de Proveedores, como en CA (QA 14-12).
    const registro = guardado.registroProveedor;
    assert(registro?.id, 'el invitado debe quedar en el Registro de Proveedores');
    const proveedor = await prisma.proveedor.findUniqueOrThrow({ where: { id: registro.id } });
    assert.equal(proveedor.rif, `J-10000000-${i}`);
    const enlazado = await prisma.contratacionDirectaInvitado.findFirstOrThrow({
      where: { expedienteId: id, rif: proveedor.rif, deletedAt: null },
    });
    assert.equal(enlazado.proveedorId, registro.id);
  }
  for (const tipo of ['ACTIVIDADES_PREVIAS', 'PUNTO_CUENTA', 'CONDICIONES', 'ACTA_INICIO']) {
    const { documentos } = await http<Preparacion>('POST', `${cd}/fase-1/documentos/${tipo}`, {});
    const doc = documentos.find((d) => d.tipo === tipo);
    assert(doc, `Documento ${tipo} sin referencia`);
    if (!escenario) {
      const contenido = await http<Buffer>('GET', `${cd}/documentos/${doc.id}`);
      esWord(contenido);
      plantillaLlena(contenido, tipo);
      assert(!/[\u200b-\u200d\ufeff]/.test(textoWord(contenido)), `${tipo}: con invisibles`);
      if (tipo === 'CONDICIONES') {
        const zip = await http<Buffer>('GET', `${cd}/fase-1/condiciones.zip`);
        esWord(zip);
        const items = new PizZip(zip).files;
        const archivos = Object.values(items)
          .filter((item) => !item.dir)
          .map((item) => item.name);
        assert(doc.nombre && recaudo);
        const esperados = [
          doc.nombre,
          // OBS-96: los anexos van con su nombre original; el repetido se numera.
          'anexos/soporte-prueba.pdf',
          'anexos/soporte-prueba (2).pdf',
        ];
        assert.deepEqual(
          archivos.sort(),
          esperados.sort(),
          'El ZIP debe contener el Word y solo sus anexos',
        );
        assert.deepEqual(
          items[doc.nombre].asNodeBuffer(),
          contenido,
          'El ZIP debe incluir la versión vigente de Condiciones',
        );
        for (const ruta of esperados.filter((f) => f.startsWith('anexos/'))) {
          assert.deepEqual(items[ruta].asNodeBuffer(), Buffer.from(pdf));
        }
      }
    }
  }
  for (const invitado of invitados)
    await http('POST', `${cd}/fase-1/documentos/INVITACION`, { invitadoId: invitado.id });
  if (!escenario) {
    // Una invitación en Word por proveedor, juntas en un ZIP.
    const paquete = new PizZip(await http<Buffer>('GET', `${cd}/fase-1/invitaciones.zip`));
    const invitaciones = Object.values(paquete.files).filter((item) => !item.dir);
    assert.equal(invitaciones.length, invitados.length, 'Una invitación por proveedor');
    for (const invitacion of invitaciones) {
      esWord(invitacion.asNodeBuffer());
      plantillaLlena(invitacion.asNodeBuffer(), invitacion.name);
    }
    // QA 15-12: cambiar el cronograma deja para regenerar los documentos que imprimen fechas.
    const { data: ficha } = await http<{ data: { cronograma: Record<string, unknown> } }>(
      'GET',
      `/expedientes/${id}`,
    );
    const cronograma = Object.fromEntries(
      Object.entries(ficha.cronograma)
        .filter(([campo]) => campo.startsWith('fecha') && campo !== 'fechaVerificacionRecaudos')
        .map(([campo, valor]) => [campo, String(valor).slice(0, 10)]),
    );
    const hitos = ficha.cronograma.hitosDirecta as Record<string, string>;
    type RespuestaCronograma = { data: { documentosDesactualizados: string[] } };
    const sinCambio = await http<RespuestaCronograma>('PUT', `/expedientes/${id}/cronograma`, {
      ...cronograma,
      hitosDirecta: hitos,
    });
    assert.deepEqual(sinCambio.data.documentosDesactualizados, []);
    const cambio = await http<RespuestaCronograma>('PUT', `/expedientes/${id}/cronograma`, {
      ...cronograma,
      hitosDirecta: { ...hitos, fecLimiteFirmaContratoCd: '2026-11-27' },
    });
    assert.deepEqual(
      [...cambio.data.documentosDesactualizados].sort(),
      ['ACTA_INICIO', 'CONDICIONES', 'INVITACION'],
      'cronograma: quedan para regenerar los documentos con fechas',
    );
    for (const tipo of ['CONDICIONES', 'ACTA_INICIO'])
      await http('POST', `${cd}/fase-1/documentos/${tipo}`, {});
    for (const invitado of invitados)
      await http('POST', `${cd}/fase-1/documentos/INVITACION`, { invitadoId: invitado.id });
  }
  assert((await http<Preparacion>('POST', `${cd}/fase-1/cerrar`)).cerrada);
  return { id, cd, f4, invitados };
}

async function evaluar(
  cd: string,
  invitado: Invitado,
  monto: number,
  verificarCompuerta = false,
  yaRecibidoConLegal = false,
) {
  const ruta = `${cd}/fase-2/invitados/${invitado.id}`;
  if (!yaRecibidoConLegal) await http('PUT', `${ruta}/recepcion`, recepcionDirecta(monto));
  if (verificarCompuerta)
    await http('PUT', `${ruta}/evaluacion/TECNICA`, dictamenesDirecta.TECNICA, 409);
  for (const [etapa, datos] of Object.entries(dictamenesDirecta)) {
    if (yaRecibidoConLegal && etapa === 'LEGAL') continue;
    await http('PUT', `${ruta}/evaluacion/${etapa}`, datos);
  }
}

async function verificarDesiertosFase2(unidadId: string, pdf: Uint8Array<ArrayBuffer>) {
  const tipos = ['INFORME_DESIERTO_CD', 'RESOLUCION_DESIERTO_CD', 'NOTIFICACION_FIN_CD'];
  for (const causal of [1, 2, 3]) {
    const { id, cd, f4, invitados } = await preparar(
      unidadId,
      pdf,
      `DES2-${causal}`,
      causal === 1 ? 2 : 1,
    );
    const rutaInvitado = (invitado: Invitado) => `${cd}/fase-2/invitados/${invitado.id}`;
    if (causal === 1) {
      // La carta excusa se carga con la Fase 2 abierta y queda en la recepción.
      const { id: carta } = await http<{ id: string }>(
        'POST',
        `${cd}/fase-1/archivos`,
        archivo(pdf, { uso: 'CARTA_EXCUSA' }),
      );
      const declinada = await http<Evaluacion>('PUT', `${rutaInvitado(invitados[0])}/recepcion`, {
        estado: 'DECLINADA',
        motivo: 'El invitado declinó expresamente.',
        cartaExcusaId: carta,
      });
      assert.equal(
        (
          declinada.invitados.find((i) => i.id === invitados[0].id)?.recepcion as {
            cartaExcusaId?: string;
          }
        )?.cartaExcusaId,
        carta,
      );
      await http('PUT', `${rutaInvitado(invitados[1])}/recepcion`, {
        estado: 'NO_RESPONDIO',
        motivo: 'No se registró entrega en el lapso.',
      });
    } else if (causal === 2) {
      await http('PUT', `${rutaInvitado(invitados[0])}/recepcion`, recepcionDirecta(900));
      await http('PUT', `${rutaInvitado(invitados[0])}/evaluacion/LEGAL`, {
        respuestas: { rif: false },
        observaciones: 'El RIF no cumple la condición exigida.',
      });
      await http(
        'PUT',
        `${rutaInvitado(invitados[0])}/evaluacion/FINANCIERA`,
        dictamenesDirecta.FINANCIERA,
        409,
      );
    }
    const antes = await http<Evaluacion>('GET', `${cd}/fase-2`);
    // El evaluador ve el modelo del RIF en el centro de evaluación.
    assert.equal(antes.criterios.LEGAL[0].modeloEjemploId, await modeloRecaudo('cd-mod-dj-rif'));
    assert.equal(antes.causalSugerida, causal === 3 ? null : causal);
    assert.equal(antes.puedeAvanzar, false);
    await http('POST', `${cd}/fase-2/cerrar`, undefined, 409);
    const emision = {
      causal,
      justificacion:
        'Motivación de la declaratoria redactada para una prueba sin efectos administrativos.',
      informe: { numero: `INF-D2-${causal}-${marca}`, fecha: '2026-11-12' },
      resolucion: { numero: `RES-D2-${causal}-${marca}`, fecha: '2026-11-13' },
      // Con la causal 1 no hay oficio (Mariana, 09/12): el front no manda sus datos.
      ...(causal !== 1 && {
        notificacion: { numero: `NOT-D2-${causal}-${marca}`, fecha: '2026-11-14' },
      }),
    };
    await http('POST', `${cd}/fase-2/desierto`, { ...emision, causal: causal === 1 ? 2 : 1 }, 409);
    await http(
      'POST',
      `${cd}/fase-2/desierto`,
      {
        ...emision,
        resolucion: { ...emision.resolucion, fecha: '2026-11-11' },
      },
      400,
    );
    if (causal === 1) {
      // El informe no puede fecharse antes de vencer la recepción (10/11) (MAN-41).
      await http(
        'POST',
        `${cd}/fase-2/desierto`,
        { ...emision, informe: { ...emision.informe, fecha: '2026-11-09' } },
        400,
      );
      const estado = await http<{ recepcionVencida: boolean }>('GET', `${cd}/fase-2`);
      assert.equal(estado.recepcionVencida, true);
    }
    const desierto = await http<Evaluacion>('POST', `${cd}/fase-2/desierto`, emision);
    assert.equal(desierto.cerrada, true);
    assert.equal(desierto.desierto?.causal, causal);
    // Un oficio por destinatario: ninguno con la causal 1; quienes ofertaron con la 2;
    // todos los invitados si con la 3 nadie ofertó.
    const destinatarios = causal === 1 ? 0 : causal === 2 ? 1 : invitados.length;
    const oficios = desierto.documentos.filter((d) => d.tipo === tipos[2]);
    assert.equal(oficios.length, destinatarios, `Causal ${causal}: un oficio por destinatario`);
    assert.equal(new Set(oficios.map((d) => d.invitadoId)).size, destinatarios);
    assert.deepEqual(
      [...new Set(desierto.documentos.map((d) => d.tipo))].sort(),
      (causal === 1 ? tipos.slice(0, 2) : tipos).sort(),
    );
    for (const d of desierto.documentos) {
      const word = await http<Buffer>('GET', `${cd}/documentos/${d.id}`);
      esWord(word);
      plantillaLlena(word, d.nombre ?? d.tipo);
    }
    assert.equal((await http<Adjudicacion>('GET', `${cd}/fase-3`)).gates.faseHabilitada, false);
    assert.equal((await http<Formalizacion>('GET', f4)).gates.faseHabilitada, false);
    await http('PATCH', `/expedientes/${id}/revertir-desierto`, undefined, 409);
    // Los documentos del desierto se pueden regenerar con lo guardado.
    const regenerado = await http<Evaluacion>('POST', `${cd}/fase-2/desierto/regenerar`);
    assert.equal(regenerado.documentos.length, desierto.documentos.length);
    assert(
      regenerado.documentos.every(
        (d) => d.id !== desierto.documentos.find((a) => a.tipo === d.tipo)?.id,
      ),
    );
  }
}

async function verificarDesiertoFase3(unidadId: string, pdf: Uint8Array<ArrayBuffer>) {
  const { id, cd, f4, invitados } = await preparar(unidadId, pdf, 'DES3');
  for (const [indice, invitado] of invitados.entries())
    await evaluar(cd, invitado, 900 + indice * 10);
  await http('POST', `${cd}/fase-2/cerrar`);
  const estado = await http<Adjudicacion>('PUT', `${cd}/fase-3/caracter`, { caracter: 'PARCIAL' });
  const emision = {
    motivacion:
      'Ningún oferente puede cubrir los renglones aprobados para el procedimiento simulado.',
    numeroInforme: `INF-D3-${marca}`,
    fechaInforme: '2026-11-12',
    numeroResolucion: `RES-D3-${marca}`,
    fechaResolucion: '2026-11-13',
    numeroNotificacion: `NOT-D3-${marca}`,
    fechaNotificacion: '2026-11-14',
  };
  await http('POST', `${cd}/fase-3/desierto`, emision, 409);
  for (const oferente of estado.oferentes) {
    await http('PUT', `${cd}/fase-3/dictamenes/${oferente.evaluacionId}`, {
      adjudicado: false,
      causaNoAdjudicacion: 'No se acredita capacidad para el alcance requerido.',
    });
  }
  const candidato = await http<Adjudicacion>('GET', `${cd}/fase-3`);
  assert.equal(candidato.gates.puedeDeclararDesierto, true);
  assert.equal(candidato.gates.puedeEmitirInforme, false);
  await http('POST', `${cd}/fase-3/cerrar`, undefined, 409);
  await http('POST', `${cd}/fase-3/desierto`, { ...emision, causal: 1 }, 400);
  const cierre = await http<Adjudicacion>('POST', `${cd}/fase-3/desierto`, {
    ...emision,
    causal: 2,
  });
  assert(cierre.cerradaAt, 'La declaratoria debe cerrar Fase 3');
  assert(cierre.documentos.every((d) => d.causal === 2));
  assert.equal(cierre.gates.puedeDeclararDesierto, false);
  assert.deepEqual(
    cierre.documentos.map((d) => d.tipo),
    ['informe-desierto', 'resolucion-desierto', 'notificacion-fin'],
  );
  for (const d of cierre.documentos)
    esWord(await http<Buffer>('GET', `${cd}/fase-3/documentos/${d.id}/download`));
  assert.equal((await http<Formalizacion>('GET', f4)).gates.faseHabilitada, false);
  await http('PATCH', `/expedientes/${id}/revertir-desierto`, undefined, 409);
}

/** Texto plano de un Word, un párrafo por línea. */
function textoWord(buffer: Buffer) {
  return new PizZip(buffer)
    .file('word/document.xml')!
    .asText()
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '');
}

/** Adjudicación parcial con opinión NO FAVORABLE de la Comisión, hasta el contrato y el cierre. */
async function verificarParcialNoFavorable(unidadId: string, pdf: Uint8Array<ArrayBuffer>) {
  const { id, cd, f4, invitados } = await preparar(unidadId, pdf, 'PNF');
  for (const [indice, invitado] of invitados.entries())
    await evaluar(cd, invitado, 900 + indice * 10);
  await http('POST', `${cd}/fase-2/cerrar`);
  // Con Comisión asignada, la resolución exige antes su opinión.
  const { enteId } = await prisma.expedienteContratacion.findUniqueOrThrow({ where: { id } });
  const comision = await prisma.comisionContrataciones.findFirstOrThrow({
    where: { enteId, deletedAt: null },
  });
  await prisma.expedienteContratacion.update({ where: { id }, data: { comisionId: comision.id } });
  const estado = await http<Adjudicacion & { items: { id: string }[] }>(
    'PUT',
    `${cd}/fase-3/caracter`,
    { caracter: 'PARCIAL' },
  );
  const [primero, segundo] = estado.oferentes.map((o) => o.evaluacionId);
  await http('PUT', `${cd}/fase-3/dictamenes/${primero}`, {
    adjudicado: true,
    itemIds: [estado.items[0].id],
    montoBs: 900,
    plazoDias: 20,
    plazoTipo: 'CONTINUOS',
    manoObraBs: 640,
    cumplimientoTecnico: 'Cumple la ficha técnica',
    capacidadOperativa: 'Existencias y despacho comprobados',
    rnc: 'HABILITADO',
  });
  await http('PUT', `${cd}/fase-3/dictamenes/${segundo}`, {
    adjudicado: false,
    causaNoAdjudicacion: 'Su renglón quedó asignado a la oferta de menor precio.',
  });
  await http('POST', `${cd}/fase-3/documentos/informe`, {
    numero: `INF-PNF-${marca}`,
    fecha: '2026-11-12',
    analisisPrecios: 'Precio comparado con el estudio de mercado',
    justificacionEmergencia: 'Una unidad indispensable para atender la necesidad documentada',
  });
  await http('POST', `${cd}/fase-3/documentos/remision`, {
    numero: `MEM-PNF-${marca}`,
    fecha: '2026-11-12',
  });
  await http('POST', `${cd}/fase-3/documentos/opinion`, {
    numero: `OP-PNF-${marca}`,
    fecha: '2026-11-13',
    sentido: 'NO_FAVORABLE',
    motivacion: 'El margen de utilidad supera lo observado en el estudio de mercado',
  });
  await http('POST', `${cd}/fase-3/documentos/resolucion`, {
    numero: `RES-PNF-${marca}`,
    fecha: '2026-11-13',
    motivacion: 'La urgencia de la necesidad justifica adjudicar pese a la opinión',
    justificacionApartamiento: 'La urgencia de la necesidad justifica adjudicar pese a la opinión',
    fechaNotificacion: '2026-11-14',
  });
  const notificado = await http<Adjudicacion>('POST', `${cd}/fase-3/documentos/notificacion`, {
    numero: `NOT-PNF-${marca}`,
    fecha: '2026-11-14',
    evaluacionId: primero,
  });
  const esperado: Record<string, string[]> = {
    informe: ['INFORME N°: INF-PNF-', 'ADJUDICACIÓN PARCIAL'],
    // Dictamen, CONSIDERANDO y redacción parcial van según el documento funcional (Mariana).
    opinion: ['ACTA N°: OP-PNF-', 'OPINIÓN NO FAVORABLE', '(UCAU), esta Comisión'],
    resolucion: ['Opinión Técnica No Favorable N° OP-PNF-'],
  };
  for (const doc of notificado.documentos) {
    const word = await http<Buffer>('GET', `${cd}/fase-3/documentos/${doc.id}/download`);
    plantillaLlena(word, `parcial NO FAVORABLE ${doc.tipo}`);
    const texto = textoWord(word);
    for (const frase of esperado[doc.tipo] ?? [])
      assert(texto.includes(frase), `${doc.tipo}: falta «${frase}»`);
  }
  await http(
    'POST',
    `${cd}/fase-3/notificaciones/${primero}/acuse`,
    archivo(pdf, { fecha: '2026-11-16' }),
  );
  await http('POST', `${cd}/fase-3/cerrar`);
  const ruta = `${f4}/contratos/${primero}`;
  const precarga = await http<Contrato>('GET', ruta);
  const datosDirecta = {
    numeroContrato: `CONT-PNF-${marca}`,
    fechaFirma: '2026-11-18',
    rncHabilitado: true,
    fechaConsultaRnc: '2026-11-18',
    nombreRepresentante: 'Representante ficticio',
    cedulaRepresentante: 'V-12345678',
    cargoRepresentante: 'Representante legal',
    registroMercantil: 'Registro, tomo y folio de prueba',
  };
  const contrato = await http<Contrato>('POST', `${ruta}/generar`, {
    clauses: precarga.clauses,
    datosDirecta,
  });
  const word = await http<Buffer>('GET', `${f4}/documentos/${contrato.documentoId}/download`);
  plantillaLlena(word, 'CONTRATO parcial');
  const contratoTexto = textoWord(word);
  assert(!/\[[A-ZÁÉÍÓÚÑ ]{6,}\]/.test(contratoTexto), 'Contrato con corchetes sin resolver');
  // La fianza es el 5 % de los Bs. 640 de mano de obra, no la mano de obra completa.
  assert(
    contratoTexto.includes('la fianza es de TREINTA Y DOS Bolívares (Bs. 32,00)'),
    'Contrato sin el monto de la fianza laboral',
  );
  await http('POST', `${f4}/cerrar`);
  const cerrado = await prisma.expedienteContratacion.findUniqueOrThrow({ where: { id } });
  assert.equal(cerrado.estatusProceso, 'CERRADO');
}

async function main() {
  const sesion = await http<{ access_token: string; user: { ente: { id: string } } }>(
    'POST',
    '/auth/login',
    {
      email: process.env.DIRECTA_TEST_EMAIL ?? 'ejecutor@miranda.gob.ve',
      password: process.env.DIRECTA_TEST_PASSWORD ?? 'miranda123',
    },
  );
  token = sesion.access_token;
  // Los 8 modelos de recaudo están en el catálogo de CD con url absoluta y se descargan sin sesión.
  const catalogo = await http<
    { codigo: string; url: string }[] | { data: { codigo: string; url: string }[] }
  >('GET', '/documentos-ejemplo?modalidad=CONTRATACION_DIRECTA');
  const modelos = (Array.isArray(catalogo) ? catalogo : catalogo.data).filter((d) =>
    d.codigo.startsWith('cd-mod-'),
  );
  assert.equal(modelos.length, 8);
  for (const modelo of modelos) {
    assert.equal(modelo.url, new URL(`/modelos-recaudo/${modelo.codigo}`, base).href);
    const respuesta = await fetch(modelo.url);
    assert.equal(respuesta.status, 200, modelo.url);
    new PizZip(Buffer.from(await respuesta.arrayBuffer())).file('word/document.xml')!.asText();
  }
  const unidad = await prisma.unidadContratante.findFirstOrThrow({
    where: { enteId: sesion.user.ente.id, deletedAt: null },
  });
  const pdf = Uint8Array.from(
    await crearPdfDirecta([
      {
        titulo: 'Soporte ficticio',
        secciones: [
          { titulo: 'Prueba', lineas: ['Documento de prueba sin efectos administrativos.'] },
        ],
      },
    ]),
  );
  // Tres invitados: el tercero queda descalificado en lo legal (QA de Verónica, MAN-34).
  const { id, cd, f4, invitados } = await preparar(unidad.id, pdf, '', 3);
  // Un hecho consumado no puede tener fecha posterior a hoy en Caracas (MAN-36).
  const manana = new Date(Date.now() - 4 * 3_600_000 + 86_400_000).toISOString().slice(0, 10);
  // El ejecutor lee la Unidad Contratante del expediente y su detalle.
  const ficha = await http<{ data: { unidadContratante: { id: string } | null } }>(
    'GET',
    `/expedientes/${id}`,
  );
  assert.equal(ficha.data.unidadContratante?.id, unidad.id);
  await http('GET', `/unidad-contratante/${unidad.id}`);
  // Un RNC vencido antes de la recepción de la oferta se guarda: el front solo avisa.
  const rutaPrimero = `${cd}/fase-2/invitados/${invitados[0].id}`;
  await http('PUT', `${rutaPrimero}/recepcion`, recepcionDirecta(980));
  await http('PUT', `${rutaPrimero}/evaluacion/LEGAL`, {
    ...dictamenesDirecta.LEGAL,
    fechaVigenciaRnc: '2026-11-01',
  });
  // El primero ya tiene recepción y dictamen legal (con el RNC vencido).
  await evaluar(cd, invitados[0], 980, false, true);
  await evaluar(cd, invitados[1], 900, true);
  // Mientras el tercero no esté evaluado, nadie tiene prelación (OBS-16).
  const sinPrelacion = await http<{ invitados: Invitado[] }>('GET', `${cd}/fase-2`);
  assert(
    sinPrelacion.invitados.every((i) => i.prelacion == null),
    'Prelación antes de tiempo',
  );
  const rutaTercero = `${cd}/fase-2/invitados/${invitados[2].id}`;
  // QA 15-12: una fecha futura se acepta dentro del lapso; fuera de él responde por el lapso.
  const fueraDeLapso = await http<{ message: string }>(
    'PUT',
    `${rutaTercero}/recepcion`,
    { ...recepcionDirecta(850), fecha: manana },
    400,
  );
  assert.equal(fueraDeLapso.message, 'La fecha de recepción está fuera del lapso de la invitación');
  await http('PUT', `${rutaTercero}/recepcion`, recepcionDirecta(850));
  await http('PUT', `${rutaTercero}/evaluacion/LEGAL`, {
    ...dictamenesDirecta.LEGAL,
    respuestas: { rif: false },
    observaciones: 'No consignó el RIF vigente',
  });
  const conPrelacion = await http<{ invitados: Invitado[] }>('GET', `${cd}/fase-2`);
  assert.deepEqual(
    invitados.map((i) => conPrelacion.invitados.find((x) => x.id === i.id)?.prelacion),
    [2, 1, null],
    'Prelación al terminar la evaluación, sin el descalificado',
  );
  await http('POST', `${cd}/fase-2/cerrar`);
  // Las fases no quedan en solo lectura al avanzar (QA 14-12).
  assert((await http<Preparacion>('POST', `${cd}/fase-1/cerrar`)).cerrada, 'cerrar es idempotente');
  await http('DELETE', `${cd}/fase-1/invitados/${invitados[2].id}`, undefined, 409);
  await http('POST', `${cd}/fase-1/presupuesto`, presupuestoDirecta, 409);
  // Volver a evaluar con la Fase 2 finalizada la reabre; al finalizarla de nuevo se regenera la
  // prelación.
  const reevaluada = await http<Evaluacion>('PUT', `${rutaTercero}/evaluacion/LEGAL`, {
    ...dictamenesDirecta.LEGAL,
    respuestas: { rif: false },
    observaciones: 'No consignó el RIF vigente',
    borrador: true,
  });
  assert.equal(reevaluada.cerrada, false, 'la Fase 2 vuelve a quedar en curso');
  assert(
    reevaluada.invitados.every((i) => i.prelacion == null),
    'prelación sin el pendiente',
  );
  await http('PUT', `${rutaTercero}/evaluacion/LEGAL`, {
    ...dictamenesDirecta.LEGAL,
    respuestas: { rif: false },
    observaciones: 'No consignó el RIF vigente',
  });
  const refinalizada = await http<Evaluacion>('POST', `${cd}/fase-2/cerrar`);
  assert.equal(refinalizada.cerrada, true);
  assert.deepEqual(
    invitados.map((i) => refinalizada.invitados.find((x) => x.id === i.id)?.prelacion),
    [2, 1, null],
    'prelación regenerada',
  );
  const fase2 = await http<{ invitados: Invitado[] }>('GET', `${cd}/fase-2`);
  const primero = fase2.invitados.find((i) => i.id === invitados[1].id)!.evaluacionId;
  const segundo = fase2.invitados.find((i) => i.id === invitados[0].id)!.evaluacionId;
  const estadoF3 = await http<Adjudicacion>('GET', `${cd}/fase-3`);
  assert.deepEqual(
    estadoF3.oferentes.map((o) => o.evaluacionId),
    [primero, segundo],
    'Prelación por menor precio',
  );
  assert(estadoF3.fase2CerradaAt);
  assert.equal(typeof estadoF3.fase1.porcentajeFielCumplimiento, 'number');
  assert(estadoF3.oferentes.every((o) => typeof o.gastosAdministrativos === 'number'));
  await http('PUT', `${cd}/fase-3/caracter`, { caracter: 'TOTAL' });
  await http('PUT', `${cd}/fase-3/dictamenes/${primero}`, {
    adjudicado: true,
    montoBs: 900,
    plazoDias: 30,
    manoObraBs: 100,
    cumplimientoTecnico: 'Cumple la ficha técnica',
    capacidadOperativa: 'Existencias y despacho comprobados',
    rnc: 'EN_TRAMITE',
  });
  const conRnc = await http<Adjudicacion>('GET', `${cd}/fase-3`);
  assert.equal(conRnc.oferentes.find((o) => o.evaluacionId === primero)?.rnc, 'EN_TRAMITE');
  // Con dictámenes en la Fase 3, lo evaluado en la Fase 2 queda fijo.
  await http('PUT', `${rutaTercero}/evaluacion/LEGAL`, dictamenesDirecta.LEGAL, 409);
  await http('PUT', `${rutaTercero}/recepcion`, recepcionDirecta(850), 409);
  await http('POST', `${cd}/fase-3/documentos/informe`, {
    numero: `INF-${marca}`,
    fecha: '2026-11-12',
    analisisPrecios: 'Precio comparado con el estudio de mercado',
    justificacionEmergencia: 'Una unidad indispensable para atender la necesidad documentada',
  });
  const resolucion = {
    numero: `RES-${marca}`,
    fecha: '2026-11-13',
    motivacion: 'Se acoge la recomendación tras evaluar el expediente',
  };
  await http(
    'POST',
    `${cd}/fase-3/documentos/resolucion`,
    { ...resolucion, fechaNotificacion: '2026-11-12' },
    400,
  );
  const resuelto = await http<Adjudicacion>('POST', `${cd}/fase-3/documentos/resolucion`, {
    ...resolucion,
    fechaNotificacion: '2026-11-14',
  });
  assert.equal(
    resuelto.documentos.find((d) => d.tipo === 'resolucion')?.fechaNotificacion,
    '2026-11-14',
  );
  await http(
    'POST',
    `${cd}/fase-3/documentos/notificacion`,
    { numero: `RESERVA-${marca}`, fecha: '2026-11-14', evaluacionId: segundo },
    400,
  );
  const notificado = await http<Adjudicacion>('POST', `${cd}/fase-3/documentos/notificacion`, {
    numero: `NOT-${marca}`,
    fecha: '2026-11-14',
    evaluacionId: primero,
  });
  // Informe, resolución y notificación salen de sus plantillas, sin marcas sueltas.
  for (const doc of notificado.documentos) {
    const word = await http<Buffer>('GET', `${cd}/fase-3/documentos/${doc.id}/download`);
    esWord(word);
    plantillaLlena(word, `fase 3 ${doc.tipo}`);
    if (doc.tipo !== 'informe') continue;
    // La descalificada aparece en la sección III y no en la verificación (IV y V).
    const informe = new PizZip(word)
      .file('word/document.xml')!
      .asText()
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '');
    const [identificacion, verificacion] = informe.split(/^IV\. PROCESO DE VERIFICACI/m);
    assert(identificacion.includes('Proveedor CD 3'), 'Informe 3.1: falta la descalificada en III');
    assert(
      verificacion && !verificacion.includes('Proveedor CD 3'),
      'Informe 3.1: descalificada en IV',
    );
    // La tasa BCV la trae la Fase 0; el expediente de prueba no la tiene.
    const blancos = verificacion
      .split('\n')
      .filter((l) => /(?<!_)________(?!_)/.test(l) && !l.includes('Tasa BCV'));
    assert(!blancos.length, `Informe 3.1: datos en blanco\n${blancos.join('\n')}`);
  }
  // El acuse no es requisito para la Fase 4: el oficio se firma en físico (QA 14-12).
  assert(notificado.gates.puedeCerrar);
  assert(!(await http<Formalizacion>('GET', f4)).gates.faseHabilitada);
  const cerrada = await http<Adjudicacion>('POST', `${cd}/fase-3/cerrar`);
  assert(cerrada.cerradaAt);
  assert(cerrada.gates.puedeCargarAcuse);
  // El Panel de Expedientes recibe la fase en curso de CD para el porcentaje (QA 14-12).
  const { data: detalle } = await http<{ data: { codigoNomenclatura: string } }>(
    'GET',
    `/expedientes/${id}`,
  );
  const listado = await http<{
    data: { id: string; avanceDirecta?: { fase: number; contratoGenerado: boolean } }[];
  }>('GET', `/expedientes?search=${encodeURIComponent(detalle.codigoNomenclatura)}&limit=50`);
  assert.deepEqual(
    listado.data.find((e) => e.id === id)?.avanceDirecta?.fase,
    4,
    'listado: con la Fase 3 cerrada va en la Fase 4',
  );
  const ganadorSinAcuse = cerrada.oferentes.find((o) => o.evaluacionId === primero);
  assert.equal(ganadorSinAcuse?.acuse?.pendiente, true);
  let fase4Cd = await http<Formalizacion>('GET', f4);
  assert(fase4Cd.gates.faseHabilitada);
  let enFase4 = fase4Cd.oferentes.find((o) => o.evaluacionId === primero);
  assert.equal(enFase4?.acusePendiente, true);
  assert.equal(enFase4?.fechaNotificacion?.slice(0, 10), '2026-11-14', 'día cero = oficio');
  await http(
    'POST',
    `${cd}/fase-3/notificaciones/${primero}/acuse`,
    archivo(pdf, { fecha: manana }),
    400,
  );
  await http(
    'POST',
    `${cd}/fase-3/notificaciones/${primero}/acuse`,
    archivo(pdf, { fecha: '2026-11-13' }),
    400,
  );
  // Con la Fase 3 cerrada, el acuse se carga cuando la empresa lo devuelve firmado.
  const acuse = await http<Adjudicacion>(
    'POST',
    `${cd}/fase-3/notificaciones/${primero}/acuse`,
    archivo(pdf, { fecha: '2026-11-16' }),
  );
  const aviso = acuse.documentos.find((d) => d.tipo === 'notificacion');
  assert(aviso?.acuseId);
  assert.equal(aviso.acuseMime, 'application/pdf');
  assert.deepEqual(
    await http<Buffer>('GET', `${cd}/documentos/${aviso.acuseId}`),
    Buffer.from(pdf),
  );
  fase4Cd = await http<Formalizacion>('GET', f4);
  enFase4 = fase4Cd.oferentes.find((o) => o.evaluacionId === primero);
  assert.equal(enFase4?.acusePendiente, false);
  assert.equal(enFase4?.fechaNotificacion?.slice(0, 10), '2026-11-16', 'día cero = acuse');
  // Sin contrato generado no se puede cerrar el procedimiento.
  await http('POST', `${f4}/cerrar`, undefined, 400);

  async function contratoDe(
    evaluacion: string,
    fechaFirma: string,
    rechazos: Record<string, string>[] = [],
  ) {
    const ruta = `${f4}/contratos/${evaluacion}`;
    const precarga = await http<Contrato>('GET', ruta);
    assert(precarga.clauses.length > 0, 'La precarga debe traer el modelo de Fase 1');
    const datosDirecta = {
      numeroContrato: `CONT-${marca}-${evaluacion.slice(0, 4)}`,
      fechaFirma,
      rncHabilitado: true,
      fechaConsultaRnc: fechaFirma,
      nombreRepresentante: 'Representante ficticio',
      cedulaRepresentante: 'V-12345678',
      cargoRepresentante: 'Representante legal',
      registroMercantil: 'Registro, tomo y folio de prueba',
    };
    await http(
      'POST',
      `${ruta}/generar`,
      { clauses: precarga.clauses, datosDirecta: { ...datosDirecta, rncHabilitado: false } },
      400,
    );
    for (const cambio of rechazos) {
      await http(
        'POST',
        `${ruta}/generar`,
        { clauses: precarga.clauses, datosDirecta: { ...datosDirecta, ...cambio } },
        400,
      );
    }
    await http('PUT', ruta, { clauses: precarga.clauses, datosDirecta });
    const contrato = await http<Contrato>('POST', `${ruta}/generar`, {
      clauses: precarga.clauses,
      datosDirecta,
    });
    assert(contrato.documentoId);
    const word = await http<Buffer>('GET', `${f4}/documentos/${contrato.documentoId}/download`);
    esWord(word);
    plantillaLlena(word, 'CONTRATO');
  }

  // Precarga: RNC de la Fase 2 (preselecciona SÍ) y supervisión de la Fase 1.
  const precargaPrimero = await http<Contrato>('GET', `${f4}/contratos/${primero}`);
  assert.equal(precargaPrimero.tokens.tipo_soporte_rnc_presentado_cd, 'HABILITADO');
  assert.equal(precargaPrimero.datosDirecta?.rncHabilitado, true);
  assert('supervision_contrato_cd' in precargaPrimero.tokens);
  // El decaimiento procede también con el contrato ya generado (QA 17-12).
  await contratoDe(primero, '2026-11-17');
  const formalizacion = await http<Formalizacion>('GET', f4);
  const adjudicado = formalizacion.oferentes.find((o) => o.evaluacionId === primero);
  assert.equal(adjudicado?.contrato?.estado, 'GENERADO');
  assert.equal(adjudicado?.puedeDeclararDecaimiento, true);
  assert.equal(formalizacion.gates.puedeDeclararDecaimiento, true);
  assert(adjudicado?.renglones?.length, 'Renglones adjudicados en la Fase 3');
  const enCurso = await http<Formalizacion>('POST', `${f4}/decaimientos`, {
    infractorEvaluacionId: primero,
  });
  assert.equal(enCurso.gates.contratosBloqueados, true);
  const ciclo = `${f4}/decaimientos/activo`;
  // Con un decaimiento en curso tampoco.
  await http('POST', `${f4}/cerrar`, undefined, 400);
  await http('PATCH', `${ciclo}/decision`, { decision: 'SUBSIGUIENTE' });
  const certificado = {
    fechaNotificacionAdjudicacionIncumplidor: '2026-11-16',
    fechaCertificacionIncumplimiento: '2026-11-18',
    causalDecaimiento: 'RECHAZO EXPRESO',
    numCertificacionIncumplimiento: `CERT-${marca}`,
    plazoEjecucionSubsiguiente: 35,
    plazoTipoSubsiguiente: 'HABILES',
    montoManoObraSubsiguiente: 300,
    aplicaEjecucionGarantiaMantenimiento: true,
  };
  // En CD el número de la certificación es obligatorio.
  await http(
    'PUT',
    `${ciclo}/certificado`,
    { ...certificado, numCertificacionIncumplimiento: undefined },
    400,
  );
  // La fecha de notificación del infractor es editable, pero no anterior al acuse.
  await http(
    'PUT',
    `${ciclo}/certificado`,
    { ...certificado, fechaNotificacionAdjudicacionIncumplidor: '2026-11-15' },
    400,
  );
  await http(
    'PUT',
    `${ciclo}/certificado`,
    { ...certificado, fechaCertificacionIncumplimiento: manana },
    400,
  );
  await http('PUT', `${ciclo}/certificado`, certificado);
  // Sin monto, el subsiguiente asume su propia oferta (OBS-63).
  const conCertificado = await http<{
    cicloActivo: { certificado: { montoReadjudicadoBs: number } };
  }>('GET', f4);
  assert.equal(conCertificado.cicloActivo.certificado.montoReadjudicadoBs, 980);
  await http('PUT', `${ciclo}/resolucion`, {
    numResolucionDecaimiento: `RES-DEC-${marca}`,
    fechaResolucionDecaimiento: '2026-11-19',
  });
  await http('POST', `${ciclo}/notificacion-infractor`, {
    numOficioNotificacionDecaimiento: `OF-DEC-${marca}`,
    fechaOficioNotificacionDecaimiento: '2026-11-20',
  });
  await http('POST', `${ciclo}/notificacion-subsiguiente`, {
    numNotificacionAdjudicacionSubsiguiente: `NOT-R-${marca}`,
    fechaNotificacionAdjudicacionSubsiguiente: '2026-11-23',
  });
  await http('POST', `${ciclo}/cerrar`, undefined, 409);
  await http(
    'POST',
    `${ciclo}/notificacion-subsiguiente/acuse`,
    archivo(pdf, { fecha: manana }),
    400,
  );
  await http(
    'POST',
    `${ciclo}/notificacion-subsiguiente/acuse`,
    archivo(pdf, { fecha: '2026-11-24' }),
  );
  const cerrado = await http<Formalizacion>('POST', `${ciclo}/cerrar`);
  assert(cerrado.oferentes.some((o) => o.evaluacionId === segundo && o.estatus === 'ADJUDICADO'));
  // El contrato del infractor queda como evidencia, desactualizado.
  const decaido = cerrado.oferentes.find((o) => o.evaluacionId === primero);
  assert.equal(decaido?.estatus, 'DECAIDO');
  assert.equal(decaido?.puedeDeclararDecaimiento, false);
  assert.equal(decaido?.contrato?.estaDesactualizado, true);
  // Los cuatro documentos del ciclo con subsiguiente salen de sus plantillas, llenos.
  const cicloCerrado = cerrado.ciclosCerrados[0];
  const pasos4 = ['certificado', 'resolucion', 'notificacionInfractor', 'notificacionSubsiguiente'];
  for (const paso of pasos4) {
    const id = (cicloCerrado[paso] as { documentoId?: string | null } | null)?.documentoId;
    assert(id, `El paso ${paso} del decaimiento debe tener su documento`);
    plantillaLlena(await http<Buffer>('GET', `${f4}/documentos/${id}/download`), paso);
  }
  // Acuse 24/11: el límite de firma es el 04/12; la consulta del RNC va entre acuse y firma (MAN-37).
  await contratoDe(segundo, '2026-11-25', [
    { fechaFirma: '2026-12-07', fechaConsultaRnc: '2026-12-07' },
    { fechaConsultaRnc: '2026-11-20' },
  ]);
  // El subsiguiente con contrato también puede decaer; al deshacerlo, vuelve a CONTRATADO.
  const contratado = await http<Formalizacion>('GET', f4);
  assert.equal(
    contratado.oferentes.find((o) => o.evaluacionId === segundo)?.puedeDeclararDecaimiento,
    true,
  );
  assert.equal(contratado.gates.puedeDeclararDecaimiento, true);
  const estatusActual = async () =>
    (await prisma.expedienteContratacion.findUniqueOrThrow({ where: { id } })).estatusProceso;
  assert.equal(await estatusActual(), 'CONTRATADO');
  await http('POST', `${f4}/decaimientos`, { infractorEvaluacionId: segundo });
  assert.equal(await estatusActual(), 'ADJUDICADO');
  await http('DELETE', ciclo);
  assert.equal(await estatusActual(), 'CONTRATADO');
  // La Fase 3 refleja el decaimiento y la readjudicación.
  const trasDecaimiento = await http<Adjudicacion>('GET', `${cd}/fase-3`);
  const decaimientoDe = (evaluacion: string) =>
    trasDecaimiento.oferentes.find((o) => o.evaluacionId === evaluacion)?.decaimiento;
  assert.equal(decaimientoDe(primero)?.decaido, true);
  assert.equal(decaimientoDe(segundo)?.readjudicado, true);
  // Cierre manual: el expediente pasa a CERRADO y la Fase 4 queda sellada.
  const antesDeCerrar = await http<
    Formalizacion & { gates: { puedeCerrarProcedimiento: boolean } }
  >('GET', f4);
  assert.equal(antesDeCerrar.gates.puedeCerrarProcedimiento, true);
  await http('POST', `${f4}/cerrar`);
  const sellado = await prisma.expedienteContratacion.findUniqueOrThrow({ where: { id } });
  assert.equal(sellado.estatusProceso, 'CERRADO');
  await http('POST', `${f4}/cerrar`, undefined, 409);
  await http('POST', `${f4}/decaimientos`, { infractorEvaluacionId: segundo }, 409);

  await verificarDesiertosFase2(unidad.id, pdf);
  await verificarDesiertoFase3(unidad.id, pdf);
  await verificarParcialNoFavorable(unidad.id, pdf);

  console.log(
    `Contratación Directa · ${pasos} llamadas HTTP verificadas, incluidos ZIP, prelación, acuses, RNC, readjudicación y cierres desiertos en las fases 2 y 3.`,
  );
}

void main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
