/** Integración contra una API local y una base de pruebas ya migrada, con la semilla de desarrollo. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { hash } from 'bcrypt';
import PizZip from 'pizzip';
import { ejemplo1 } from '../../src/modalidades-excluidas/fase1.fixture';
import { ejemplo2 } from '../../src/modalidades-excluidas/fase2.fixture';
import { ejemplo3 } from '../../src/modalidades-excluidas/fase3.fixture';
import {
  ejemplo4,
  ejemplo4Generado,
  ejemplo4Certificado,
  ejemplo4Decaimiento,
} from '../../src/modalidades-excluidas/fase4.fixture';
import { acciones, causales } from '../../src/modalidades-excluidas/fase2';
import { crearPdfDirecta } from '../../src/contratacion-directa/contratacion-directa.documento';
import type { ArchivoME, ContextoME } from '../../src/modalidades-excluidas/tipos';

const base = new URL(process.env.ME_TEST_API_URL ?? 'http://127.0.0.1:4345');
const local = (url: URL) => ['localhost', '127.0.0.1'].includes(url.hostname);
assert(
  local(base) && local(new URL(process.env.DATABASE_URL!)),
  'Solo se admiten entornos locales.',
);
const db = new PrismaClient();
let token = '',
  pasos = 0;
async function http<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  esperado?: number,
): Promise<T> {
  const multi = body instanceof FormData;
  const res = await fetch(new URL(path, base), {
    method,
    headers: {
      ...(token && { Authorization: 'Bearer ' + token }),
      ...(body !== undefined && !multi && { 'Content-Type': 'application/json' }),
    },
    body: multi ? body : JSON.stringify(body),
  });
  pasos++;
  if (esperado ? esperado !== res.status : !res.ok)
    throw new Error(
      method + ' ' + path + ' HTTP ' + res.status + ' ' + (await res.text()).slice(0, 500),
    );
  return (
    res.headers.get('content-type')?.includes('json')
      ? res.json()
      : Buffer.from(await res.arrayBuffer())
  ) as Promise<T>;
}
const fecha = '2026-12-14';
const cronograma = {
  fechaLlamadoParticipar: fecha,
  fechaInicioDisponibilidadPliego: fecha,
  fechaFinDisponibilidadPliego: '2026-12-16',
  fechaSolicitudAclaratorias: fecha,
  fechaRespuestaAclaratorias: '2026-12-16',
  fechaModificacionPliego: '2026-12-16',
  fechaActoRecepcionAperturaSobres: '2026-12-16',
  fechaLimiteEvaluacion: '2026-12-17',
  fechaLimiteAdjudicacion: '2026-12-17',
  fechaLimiteNotificacion: '2026-12-17',
  fechaLimiteGarantias: '2026-12-23',
  fechaLimiteFirmaContrato: '2026-12-30',
};
type Lectura = {
  ctx: ContextoME;
  datos: unknown;
  revision: number;
  faseActual: number;
  readOnly: boolean;
  cerrada: boolean;
  finalizado: boolean;
};

async function probarPermisos(
  enteId: string,
  ruta: (fase: number) => string,
  revision: number,
  archivo: ArchivoME,
  adjunto: FormData,
) {
  const original = token;
  const sobre = { revision, cerrar: false, datos: {} };
  const doc = ruta(2) + '/documentos/informe_conformidad_tecnica_me/pdf';
  const anexo = ruta(1) + '/archivos/' + archivo.id;
  try {
    const visor = await http<{ access_token: string }>('POST', '/auth/login', {
      email: process.env.ME_TEST_VIEWER_EMAIL ?? 'visualizador@miranda.gob.ve',
      password: process.env.ME_TEST_VIEWER_PASSWORD ?? 'miranda123',
    });
    token = visor.access_token;
    assert((await http<Lectura>('GET', ruta(2))).readOnly);
    for (const url of [doc, anexo]) {
      assert.equal((await http<Buffer>('GET', url)).subarray(0, 5).toString(), '%PDF-');
    }
    await http('PUT', ruta(2), sobre, 403);
    await http('POST', ruta(2) + '/archivos', adjunto, 403);

    // El segundo ente de la semilla no tiene usuarios. El ejecutor de prueba solo vive
    // durante esta comprobación y no modifica usuarios ni permisos preexistentes.
    const otro = await db.entePublico.findFirstOrThrow({
      where: { id: { not: enteId }, deletedAt: null },
      select: { id: true },
    });
    const password = randomUUID();
    const actor = await db.usuario.create({
      data: {
        enteId: otro.id,
        nombre: 'Ejecutor',
        apellido: 'Prueba',
        rol: 'EJECUTOR',
        activo: true,
        cambioPasswordDefault: true,
        email: 'qa-me-' + randomUUID() + '@example.org',
        passwordHash: await hash(password, 10),
      },
      select: { id: true, email: true },
    });
    try {
      const externo = await http<{ access_token: string }>('POST', '/auth/login', {
        email: actor.email,
        password,
      });
      token = externo.access_token;
      for (const url of [ruta(2), doc, anexo]) await http('GET', url, undefined, 403);
      await http('PUT', ruta(2), sobre, 403);
    } finally {
      await db.usuario.delete({ where: { id: actor.id } });
    }
  } finally {
    token = original;
  }
  assert.equal((await http<Lectura>('GET', ruta(2))).revision, revision);
}

async function probarAislamientoModalidad(id: string) {
  const ficha = '/expedientes/' + id;
  const fase1 = ficha + '/fase-preparatoria';
  // El mismo ejecutor sí tiene acceso a ME. Ninguna ruta de las demás
  // modalidades debe crear datos de fases, ofertas, pliegos o adjudicaciones.
  await http('GET', fase1 + '/progreso', undefined, 409);
  await http('POST', fase1 + '/actividades-previas/reabrir', undefined, 409);
  await http('PATCH', '/fase-preparatoria/' + id, { detallesTecnicosCalidad: 'Prueba' }, 409);
  await http('DELETE', fase1 + '/especificaciones-tecnicas', undefined, 409);
  await http(
    'POST',
    ficha + '/presupuesto-items',
    {
      descripcionItem: 'Servicio de prueba',
      codigoPartida: '4.03.01.01.00',
      unidadMedida: 'SERVICIO',
      cantidadRequerida: 1,
      precioUnitarioEstimado: 50,
    },
    409,
  );
  await http('POST', '/adquiriente-pliego/generar', { expedienteId: id }, 409);
  await http('POST', '/generador-documentos/generar/pliego-condiciones/' + id, undefined, 404);
  await http(
    'POST',
    '/ofertas-presentadas',
    {
      expedienteId: id,
      rifProveedorOferente: 'J-12345678-9',
      nombreProveedorOferente: 'Proveedor',
      nombreRepLegalOferente: 'Representante',
      cedulaRepLegalOferente: 'V-12345678',
      numeroSobresEntregados: 1,
      montoOfertaBs: 100,
    },
    409,
  );
  await http('POST', '/evaluacion-fase3/informe/' + id, {}, 409);
  await http(
    'PUT',
    '/evaluacion-fase3/expediente/' + id + '/gestion-adjudicacion/caracter',
    { caracterAdjudicacion: 'TOTAL' },
    409,
  );
  await http(
    'POST',
    ficha + '/adjudicacion',
    {
      montoAdjudicadoBs: 100,
      partidaPresupuestariaGasto: '4.03.01.01.00',
      montoCrsBs: 0,
      referenciaRecomendacion: 'R1',
    },
    409,
  );
  await http('POST', '/formalizacion-fase4/expediente/' + id + '/cerrar', undefined, 409);
}

async function recorrido() {
  const login = await http<{ access_token: string; user: { ente: { id: string } } }>(
    'POST',
    '/auth/login',
    {
      email: process.env.ME_TEST_EMAIL ?? 'ejecutor@miranda.gob.ve',
      password: process.env.ME_TEST_PASSWORD ?? 'miranda123',
    },
  );
  token = login.access_token;
  const enteId = login.user.ente.id;
  const where = { enteId, deletedAt: null };
  const autoridadId = (await db.maximaAutoridad.findFirstOrThrow({ where })).id;
  const unidadUsuariaId = (await db.unidadUsuaria.findFirstOrThrow({ where })).id;
  const pdf = new Uint8Array(await crearPdfDirecta([{ titulo: 'Anexo de prueba', secciones: [] }]));
  const adjuntar = (bytes: Uint8Array<ArrayBuffer>) => {
    const form = new FormData();
    form.append('archivo', new Blob([bytes], { type: 'application/pdf' }), 'anexo.pdf');
    return form;
  };
  let otro: ArchivoME | undefined;
  for (const caso of [
    'contrato',
    'orden',
    'compra',
    'decaimiento',
    'fallido',
    'rechazado',
    'revision',
    'parcial',
  ]) {
    const borrador = {
      codigoNomenclatura: 'ME-' + caso + '-' + randomUUID().slice(0, 6),
      descripcionObjeto: 'Servicios de asesoría y acompañamiento técnico',
      tipoContratacion: 'SERVICIOS',
      causalProcedenciaMe:
        caso === 'orden' ? 'ART5_CONTRATACION_ENTES_ESTADO' : 'ART5_SERVICIOS_PROFESIONALES',
      montoEstimadoBs: 100,
      montoEstimadoDolar: 10,
      valorUcauBase: 2.5,
      valorUcau: 40,
      tasaReferencialBcv: 10,
    };
    const crear = '/expedientes/borrador/modalidad-excluida';
    await http('POST', crear, { ...borrador, causalProcedenciaMe: 'ART4_PATROCINIO' }, 400);
    const id = (await http<{ data: { expediente: { id: string } } }>('POST', crear, borrador)).data
      .expediente.id;
    const ficha = '/expedientes/' + id;
    const ruta = (fase: number) => '/modalidades-excluidas/expedientes/' + id + '/fases/' + fase;
    const leer = (fase: number) => http<Lectura>('GET', ruta(fase));
    const guardar = (
      fase: number,
      revision: number,
      datos: unknown,
      cerrar: boolean,
      status?: number,
    ) => http<Lectura>('PUT', ruta(fase), { revision, datos, cerrar }, status);
    await http('PATCH', ficha, { autoridadId, unidadUsuariaId });
    await http(
      'PUT',
      ficha + '/cronograma',
      { ...cronograma, fechaActoRecepcionAperturaSobres: '2026-12-17' },
      400,
    );
    await http('PUT', ficha + '/cronograma', cronograma);
    const uno = await leer(1);
    assert.equal(uno.ctx.causal, borrador.causalProcedenciaMe);
    assert.equal(uno.ctx.fechas.fecVerificacionRecaudosMe, '2026-12-16');
    await http('GET', ruta(2), undefined, 409);
    await guardar(1, uno.revision, {}, true, 400);
    await http('POST', ruta(1) + '/archivos', adjuntar(new Uint8Array([1, 2, 3])), 400);
    const archivo = await http<ArchivoME>('POST', ruta(1) + '/archivos', adjuntar(pdf));
    const d = ejemplo1(uno.ctx);
    if (caso === 'parcial')
      d.proveedores.push({
        ...d.proveedores[0],
        id: 'p2',
        nombre: 'Segunda asesoría de prueba',
        rif: 'J-22345678-9',
        codigo: 'INV-002',
        correo: 'segunda@example.org',
        representante: 'Segunda representante',
      });
    if (otro) await guardar(1, uno.revision, { ...d, anexo: otro }, false, 400);
    d.anexo = archivo;
    otro = archivo;
    if (caso === 'orden') d.instrumento = 'ORDEN_SERVICIO';
    if (caso === 'compra') d.instrumento = 'ORDEN_COMPRA';
    if (caso === 'contrato') {
      d.clausulas.push({
        titulo: borrador.codigoNomenclatura,
        texto: 'Condiciones para el ente',
        alcance: 'MODALIDAD',
      });
    }
    if (caso === 'rechazado') {
      await guardar(1, uno.revision, { ...d, decision: 'NO_AUTORIZADO' }, false);
      assert((await leer(1)).readOnly);
      await http('PATCH', ficha, { descripcionObjeto: 'No permitido' }, 409);
      console.log(caso, id);
      continue;
    }
    const draft = await guardar(1, uno.revision, { ...d, decision: 'DEVUELTO' }, false);
    await guardar(1, uno.revision, d, true, 409);
    const avance = await guardar(1, draft.revision, d, true);
    assert.equal(avance.faseActual, 2);
    const doc = ruta(1) + '/documentos/condiciones/';
    assert(new PizZip(await http<Buffer>('GET', doc + 'docx')).file('word/document.xml'));
    assert.equal((await http<Buffer>('GET', doc + 'pdf')).subarray(0, 5).toString(), '%PDF-');
    if (caso === 'contrato') {
      const consulta = await http<{ biblioteca: { titulo: string }[] }>('GET', ruta(1));
      assert(consulta.biblioteca.some((c) => c.titulo === borrador.codigoNomenclatura));
      assert(
        !consulta.biblioteca.some(
          (c) => c.titulo === 'Objeto' && 'texto' in c && c.texto === borrador.descripcionObjeto,
        ),
      );
    }
    const dos = await leer(2);
    const cotizacion = ejemplo2(dos.ctx);
    if (caso === 'fallido') {
      const datos = {
        ...cotizacion,
        fallido: {
          confirmado: true,
          causal: causales[3],
          codigo: 'DES-01',
          fecha,
          accion: acciones[0],
          motivacion: 'Cesó la necesidad.',
          instrucciones: 'Archivar.',
        },
      };
      const fallido = await guardar(2, dos.revision, datos, false);
      const revertido = await guardar(2, fallido.revision, cotizacion, false);
      assert((await guardar(2, revertido.revision, datos, true)).finalizado);
      await http('GET', ruta(3), undefined, 409);
      console.log(caso, id);
      continue;
    }
    const tres = await guardar(2, dos.revision, cotizacion, true);
    const sinCambio = await guardar(1, tres.revision, d, false);
    assert.equal(sinCambio.revision, tres.revision);
    const adjudicar = ejemplo3((await leer(3)).ctx);
    if (caso === 'parcial') {
      await probarPermisos(enteId, ruta, tres.revision, archivo, adjuntar(pdf));
      await probarAislamientoModalidad(id);
      assert.equal((await leer(3)).revision, tres.revision);
      // Un mismo renglón de dos unidades se reparte entre ambas ofertas.
      adjudicar.caracter = 'PARCIAL';
      const plantilla = adjudicar.decisiones[0];
      adjudicar.decisiones = cotizacion.ofertas.map((o, index) => ({
        ...plantilla,
        proveedorId: o.proveedorId,
        alcance: 'Unidad ' + (index + 1),
        cedula: 'V-1000000' + index,
        tributos: o.recepcion.tributos! / 2,
        renglones: plantilla.renglones.map((r) => ({ ...r, cantidad: 1 })),
      }));
      const exceso = structuredClone(adjudicar);
      exceso.decisiones[1].renglones[0].cantidad = 2;
      await guardar(3, tres.revision, exceso, true, 400);
      await guardar(3, tres.revision, adjudicar, true);
      const cuatro = await leer(4);
      const { ctx } = cuatro;
      assert.deepEqual(
        ctx.adjudicaciones.map((a) => [a.proveedorId, a.renglones[0].cantidad, a.total]),
        [
          ['p1', 1, 58],
          ['p2', 1, 58],
        ],
      );
      assert.notEqual(ctx.adjudicaciones[0].notificacion, ctx.adjudicaciones[1].notificacion);
      const preparar = {
        lotes: [ejemplo4Certificado(ctx).lotes[0], ejemplo4Generado(ctx).lotes[1]],
      };
      const preparado = await guardar(4, cuatro.revision, preparar, false);
      const decaido = ejemplo4Decaimiento(ctx).lotes[0];
      const parcial = { lotes: [decaido, preparar.lotes[1]] };
      const incorrecto = structuredClone(parcial);
      incorrecto.lotes[0].cierre.parcial = false;
      await guardar(4, preparado.revision, incorrecto, false, 409);
      await guardar(4, preparado.revision, parcial, true, 400);
      const pendiente = await guardar(4, preparado.revision, parcial, false);
      assert(!pendiente.finalizado);
      assert((await leer(3)).readOnly);
      assert(!(await leer(4)).readOnly);
      await guardar(3, pendiente.revision, adjudicar, false, 409);
      await guardar(4, pendiente.revision, preparar, false, 409);
      const firmado = ejemplo4(ctx).lotes[1];
      const fin = await guardar(4, pendiente.revision, { lotes: [decaido, firmado] }, true);
      assert(fin.finalizado);
      const consulta = await leer(4);
      assert(consulta.readOnly);
      assert.deepEqual(
        (consulta.datos as typeof parcial).lotes.map((l) => l.estado),
        ['DECAIDO', 'FIRMADO'],
      );
      for (const [clave, nombre] of [
        ['me-43-1', d.proveedores[0].nombre],
        ['me-41a-2', d.proveedores[1].nombre],
      ]) {
        const bytes = await http<Buffer>('GET', ruta(4) + '/documentos/' + clave + '/docx');
        assert(new PizZip(bytes).file('word/document.xml')?.asText().includes(nombre));
      }
      await http('GET', ruta(4) + '/documentos/me-41a-1/docx', undefined, 404);
      assert.equal(await db.emisionExcluida.count({ where: { expedienteId: id } }), 4);
      console.log(caso, id);
      continue;
    }
    await guardar(3, tres.revision, adjudicar, true);
    const cuatro = await leer(4);
    if (caso === 'revision') {
      await guardar(1, cuatro.revision, { ...d, necesidad: 'Nuevo alcance previsto' }, false);
      await http('GET', ruta(4), undefined, 409);
      assert.equal((await leer(1)).faseActual, 1);
      console.log(caso, id);
      continue;
    }
    const decae = caso === 'decaimiento';
    const previo = decae ? ejemplo4Certificado(cuatro.ctx) : ejemplo4Generado(cuatro.ctx);
    const cierre = decae ? ejemplo4Decaimiento(cuatro.ctx) : ejemplo4(cuatro.ctx);
    await guardar(4, cuatro.revision, cierre, true, 409);
    const generado = await guardar(4, cuatro.revision, previo, false);
    const fin = await guardar(4, generado.revision, cierre, true);
    assert(fin.finalizado);
    assert((await leer(1)).readOnly);
    await http('PATCH', ficha, { codigoNomenclatura: 'No debe cambiar' }, 409);
    await http('PUT', ficha + '/cronograma', cronograma, 409);
    await guardar(3, fin.revision, adjudicar, false, 409);
    assert.equal(await db.emisionExcluida.count({ where: { expedienteId: id } }), 4);
    console.log(caso, id);
  }
  console.log(pasos, 'peticiones verificadas');
}
recorrido()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
