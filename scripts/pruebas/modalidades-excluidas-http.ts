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
  motivoCierre: string | null;
  documentosDesactualizados: string[];
  fasesIncompletas: number[];
};
type Ficha = { data: { estatusProceso: string; flujoMe: { motivoCierre: string | null } } };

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
  // Los usuarios de prueba solo viven durante esta comprobación y no tocan los que ya existen.
  const password = randomUUID();
  const passwordHash = await hash(password, 10);
  const usuario = (enteId: string, rol: 'EJECUTOR' | 'VISUALIZADOR') =>
    db.usuario.create({
      data: {
        enteId,
        nombre: 'Usuario',
        apellido: 'Prueba',
        rol,
        activo: true,
        cambioPasswordDefault: true,
        email: 'qa-me-' + randomUUID() + '@example.org',
        passwordHash,
      },
      select: { id: true, email: true },
    });
  const lector = await usuario(enteId, 'VISUALIZADOR');
  try {
    const visor = await http<{ access_token: string }>('POST', '/auth/login', {
      email: lector.email,
      password,
    });
    token = visor.access_token;
    assert((await http<Lectura>('GET', ruta(2))).readOnly);
    for (const url of [doc, anexo]) {
      assert.equal((await http<Buffer>('GET', url)).subarray(0, 5).toString(), '%PDF-');
    }
    await http('PUT', ruta(2), sobre, 403);
    await http('POST', ruta(2) + '/archivos', adjunto, 403);

    const otro = await db.entePublico.findFirstOrThrow({
      where: { id: { not: enteId }, deletedAt: null },
      select: { id: true },
    });
    const actor = await usuario(otro.id, 'EJECUTOR');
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
    await db.usuario.delete({ where: { id: lector.id } });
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
  const unidadContratanteId = (
    await db.unidadContratante.findFirstOrThrow({ where: { ...where, activa: true } })
  ).id;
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
    const comprobarEstatus = async (estatus: string, motivo: string | null = null) => {
      const { data } = await http<Ficha>('GET', ficha);
      assert.deepEqual([data.estatusProceso, data.flujoMe.motivoCierre], [estatus, motivo]);
    };
    await http('PATCH', ficha, { autoridadId, unidadUsuariaId });
    // Una unidad que no es del ente se rechaza; la propia vuelve en el GET y sale en los documentos.
    await http('PATCH', ficha, { unidadContratanteId: randomUUID() }, 400);
    await http('PATCH', ficha, { unidadContratanteId });
    assert.equal(
      (await http<{ data: { unidadContratanteId: string } }>('GET', ficha)).data
        .unidadContratanteId,
      unidadContratanteId,
    );
    await http(
      'PUT',
      ficha + '/cronograma',
      { ...cronograma, fechaActoRecepcionAperturaSobres: '2026-12-17' },
      400,
    );
    await http('PUT', ficha + '/cronograma', cronograma);
    const uno = await leer(1);
    assert.equal(uno.ctx.causal, borrador.causalProcedenciaMe);
    assert(uno.ctx.unidadContratante?.nombre);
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
        html: '<p>Condiciones <strong>para [OBJETO]</strong></p><ul><li><p>Primera</p></li></ul>',
        alcance: 'MODALIDAD',
      });
      const catalogo = await http<{ data: { titulo: string; cuerpo: string }[] }>(
        'GET',
        '/biblioteca/clausulas-genericas?modalidad=MODALIDADES_EXCLUIDAS&limit=100',
      );
      assert.equal(catalogo.data.length, 22);
      assert(!/[{}]/.test(JSON.stringify(catalogo.data.map((c) => c.cuerpo))));
      assert.equal(new Set(catalogo.data.map((c) => c.titulo)).size, 22);
      d.clausulas.push(
        ...catalogo.data.map((c) => ({
          titulo: c.titulo,
          texto: c.cuerpo,
          alcance: 'EXPEDIENTE' as const,
        })),
      );
    }
    if (caso === 'rechazado') {
      await guardar(1, uno.revision, { ...d, decision: 'NO_AUTORIZADO' }, false);
      const cerrado = await leer(1);
      assert(cerrado.readOnly);
      assert.equal(cerrado.motivoCierre, 'NO_AUTORIZADO');
      await comprobarEstatus('CERRADO', 'NO_AUTORIZADO');
      assert.equal(await db.emisionExcluida.count({ where: { expedienteId: id } }), 1);
      await http('GET', ruta(1) + '/documentos/punto-cuenta/docx');
      await http('PATCH', ficha, { descripcionObjeto: 'No permitido' }, 409);
      await guardar(1, cerrado.revision, d, false, 409);
      console.log(caso, id);
      continue;
    }
    const draft = await guardar(1, uno.revision, { ...d, decision: 'DEVUELTO' }, false);
    await guardar(1, uno.revision, d, true, 409);
    const avance = await guardar(1, draft.revision, d, true);
    assert.equal(avance.faseActual, 2);
    const doc = ruta(1) + '/documentos/condiciones/';
    assert(
      new PizZip(await http<Buffer>('GET', doc + 'docx'))
        .file('word/document.xml')
        ?.asText()
        .includes(uno.ctx.unidadContratante.nombre),
    );
    assert.equal((await http<Buffer>('GET', doc + 'pdf')).subarray(0, 5).toString(), '%PDF-');
    if (caso === 'contrato') {
      const consulta = await http<{ biblioteca: { titulo: string; html: string }[] }>(
        'GET',
        ruta(1),
      );
      // Guardada con su marca y su formato, no con los datos de este expediente.
      assert(
        consulta.biblioteca
          .find((c) => c.titulo === borrador.codigoNomenclatura)
          ?.html.includes('<strong>para [OBJETO]</strong>'),
      );
      const word = new PizZip(await http<Buffer>('GET', ruta(1) + '/documentos/modelo/docx'))
        .file('word/document.xml')!
        .asText();
      assert(
        word.includes('<w:b/></w:rPr><w:t xml:space="preserve">para ' + borrador.descripcionObjeto),
      );
      assert(word.includes('<w:t>•</w:t>') && word.includes('no se exige la constitución'));
      assert(
        !consulta.biblioteca.some(
          (c) => c.titulo === 'Objeto' && 'texto' in c && c.texto === borrador.descripcionObjeto,
        ),
      );
    }
    const dos = await leer(2);
    const cotizacion = ejemplo2(dos.ctx);
    cotizacion.ofertas[0].recepcion.plazo = '45 días hábiles';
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
      // Confirmar el procedimiento fallido es definitivo aunque la fase no se mande cerrar.
      const fallido = await guardar(2, dos.revision, datos, false);
      assert(fallido.finalizado);
      await guardar(2, fallido.revision, cotizacion, false, 409);
      await guardar(1, fallido.revision, d, false, 409);
      await http('GET', ruta(3), undefined, 409);
      await comprobarEstatus('CERRADO', 'CERRADO_FALLIDO_FASE2');
      await http('GET', ruta(2) + '/documentos/informe_procedimiento_fallido_me/docx');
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
      assert.equal(ctx.caracter, 'PARCIAL');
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
      const pendiente = await guardar(4, preparado.revision, parcial, false);
      assert(!pendiente.finalizado);
      await comprobarEstatus('CONTRATADO');
      // Con un lote formalizado y otro decaído, todo sigue editable.
      assert(!(await leer(3)).readOnly);
      assert(!(await leer(4)).readOnly);
      assert.equal(
        (await guardar(3, pendiente.revision, adjudicar, false)).revision,
        pendiente.revision,
      );
      await guardar(4, pendiente.revision, preparar, false, 409);
      await http('DELETE', ficha, undefined, 409);
      // El front todavía manda «Firmado» al cerrar: se guarda como instrumento generado.
      const firmado = {
        ...preparar.lotes[1],
        estado: 'FIRMADO',
        fechaFirma: preparar.lotes[1].fecha,
      };
      const fin = await guardar(4, pendiente.revision, { lotes: [decaido, firmado] }, true);
      assert(fin.finalizado);
      await comprobarEstatus('CERRADO', 'EXPEDIENTE_EN_EJECUCION');
      const consulta = await leer(4);
      assert(consulta.readOnly);
      assert.deepEqual(
        (consulta.datos as typeof parcial).lotes.map((l) => l.estado),
        ['DECAIDO', 'GENERADO'],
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
      const lote = ejemplo4Generado(cuatro.ctx);
      const generado = await guardar(4, cuatro.revision, lote, false);
      await comprobarEstatus('CONTRATADO');
      // Editar la ficha y el cronograma no reabre nada: solo marca documentos.
      await http('PUT', ficha + '/cronograma', {
        ...cronograma,
        fechaLimiteFirmaContrato: '2026-12-29',
      });
      let primera = await leer(1);
      assert.deepEqual([primera.faseActual, primera.cerrada], [4, true]);
      assert.deepEqual(primera.documentosDesactualizados, ['condiciones', 'acta', 'invitacion-p1']);
      assert.deepEqual((await leer(3)).documentosDesactualizados, []);
      await http('PATCH', ficha, { descripcionObjeto: 'Servicios de asesoría ampliados' });
      assert.equal((await leer(3)).documentosDesactualizados.length, 3);
      assert.deepEqual((await leer(4)).documentosDesactualizados, ['me-41a-1']);
      await comprobarEstatus('CONTRATADO');
      await guardar(4, generado.revision, lote, false, 409);
      // Volver a cerrar regenera y limpia la marca, aunque los datos sean los mismos.
      primera = await leer(1);
      const emitida = await guardar(1, primera.revision, d, true);
      assert.deepEqual((await leer(1)).documentosDesactualizados, []);
      assert.equal(emitida.faseActual, 4);
      const word = await http<Buffer>('GET', doc + 'docx');
      assert(new PizZip(word).file('word/document.xml')?.asText().includes('asesoría ampliados'));
      // Una fase cerrada que queda incompleta sigue cerrada, pero frena emisiones y cierres.
      const rota = await guardar(1, emitida.revision, { ...d, necesidad: '' }, false);
      primera = await leer(1);
      assert.deepEqual([primera.cerrada, primera.fasesIncompletas], [true, [1]]);
      assert(primera.documentosDesactualizados.includes('condiciones'));
      assert.deepEqual((await leer(4)).fasesIncompletas, [1]);
      await guardar(4, rota.revision, lote, true, 409);
      await http('GET', ruta(4) + '/documentos/me-41a-1/docx', undefined, 409);
      await comprobarEstatus('CONTRATADO');
      const sana = await guardar(1, rota.revision, d, true);
      // El contrato generado admite el decaimiento, y el último decaimiento cierra solo.
      const conDatos = (origen: typeof lote) => ({
        lotes: origen.lotes.map((l) => ({
          ...l,
          numero: lote.lotes[0].numero,
          fecha: lote.lotes[0].fecha,
        })),
      });
      const cert = await guardar(
        4,
        sana.revision,
        conDatos(ejemplo4Certificado(cuatro.ctx)),
        false,
      );
      await comprobarEstatus('ADJUDICADO');
      const decaida = conDatos(ejemplo4Decaimiento(cuatro.ctx));
      assert((await guardar(4, cert.revision, decaida, false)).finalizado);
      await comprobarEstatus('CERRADO', 'CERRADO_DECAIMIENTO_FASE4');
      const resolucion = await http<Buffer>('GET', ruta(4) + '/documentos/me-43-1/docx');
      assert(new PizZip(resolucion).file('word/document.xml')?.asText().includes('sin efecto'));
      console.log(caso, id);
      continue;
    }
    const decae = caso === 'decaimiento';
    const previo = decae ? ejemplo4Certificado(cuatro.ctx) : ejemplo4Generado(cuatro.ctx);
    const cierre = decae ? ejemplo4Decaimiento(cuatro.ctx) : previo;
    if (decae) {
      await guardar(4, cuatro.revision, cierre, true, 409);
      const sinCanal = structuredClone(previo);
      delete sinCanal.lotes[0].certificado.canal;
      await guardar(4, cuatro.revision, sinCanal, false, 409);
    }
    // El contrato se guarda sin fecha: se escribe a mano al firmar.
    if (caso === 'contrato') previo.lotes[0].fecha = '';
    const generado = await guardar(4, cuatro.revision, previo, false);
    assert(!generado.finalizado);
    const fin = await guardar(4, generado.revision, cierre, true);
    assert(fin.finalizado);
    await comprobarEstatus(
      'CERRADO',
      decae ? 'CERRADO_DECAIMIENTO_FASE4' : 'EXPEDIENTE_EN_EJECUCION',
    );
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
