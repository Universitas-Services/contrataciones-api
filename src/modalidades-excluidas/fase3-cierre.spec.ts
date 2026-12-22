import type { ContextoME } from './tipos';
import { esquema3, evaluar3, oficio3, remanentes3, resumen3, resumenEconomico3 } from './fase3';
import { ejemplo3 } from './fase3.fixture';
import { ejemplo4Generado, ejemplo4Certificado, ejemplo4Decaimiento } from './fase4.fixture';
import {
  emite4,
  esquema4,
  evaluar4,
  marcarInstrumentos4,
  validarCambio4,
  vencimiento4,
} from './fase4';

function base(n = 1): ContextoME {
  const proveedores = Array.from({ length: n }, (_, k) => ({
    id: 'p' + k,
    nombre: 'Proveedor ' + k,
    rif: 'J-12345678-' + k,
    tipo: 'PRIVADO' as const,
  }));
  return {
    expedienteId: 'e',
    enteId: 'ente',
    codigo: 'ME',
    objeto: 'Servicio',
    causal: 'ART5_SERVICIOS_PROFESIONALES',
    tipo: 'SERVICIOS',
    montoEstimadoBs: 100,
    valorUcauBase: 10,
    valorUcau: 10,
    ente: 'Ente',
    autoridad: 'Firma',
    unidad: 'Compras',
    fechas: {},
    instrumento: 'CONTRATO',
    recaudos: [],
    criterios: [],
    rnc: false,
    garantias: [],
    clausulas: [],
    adjudicaciones: [],
    fechaInforme: '2026-12-17',
    proveedores,
    ofertas: proveedores.map((p) => ({
      proveedorId: p.id,
      monto: 100,
      tributos: 16,
      total: 116,
      plazo: 15,
      vigencia: 30,
      apto: true,
    })),
    renglones: [{ id: 'r', cantidad: 2, precio: 50, unidad: 'Unidad', descripcion: 'Servicio' }],
  };
}
function parcial(n: number) {
  const ctx = base(n);
  const d = ejemplo3(ctx);
  d.caracter = 'PARCIAL';
  d.decisiones = ctx.proveedores.map((p) => ({
    ...d.decisiones[0],
    proveedorId: p.id,
    alcance: 'Una unidad',
    renglones: [{ id: 'r', cantidad: 1, precio: 50 }],
    tributos: 8,
  }));
  d.informe.motivoSin = 'Solo se necesita una unidad.';
  return { ctx, d };
}
function formalizar(n = 1) {
  const { ctx, d } = parcial(n);
  return { ...ctx, ...resumen3(d, ctx) };
}
describe('Adjudicación directa de modalidades excluidas', () => {
  it('permite abrir borradores y rechaza cantidades y fechas inválidas', () => {
    const ctx = base();
    expect(evaluar3(esquema3.parse({}), ctx).errores).not.toHaveLength(0);
    const d = ejemplo3(ctx);
    d.decisiones[0].renglones[0].cantidad = -1;
    d.informe.fecha = '2026-02-29';
    expect(esquema3.safeParse(d).success).toBe(false);
  });
  it('no elige por el usuario el carácter ni la remisión, y conserva las dos preguntas del informe', () => {
    const vacio = esquema3.parse({});
    expect(vacio).not.toHaveProperty('caracter');
    expect(vacio.resolucion).not.toHaveProperty('medio');
    const ctx = base(),
      d = ejemplo3(ctx);
    delete d.caracter;
    expect(evaluar3(d, ctx).errores.join()).toMatch(/carácter/);
    d.caracter = 'TOTAL';
    delete d.resolucion.medio;
    expect(evaluar3(d, ctx).errores.join()).toMatch(/remisión/);
    const informe = { renglonesSinAdjudicar: false, firmaAnalista: true };
    expect(esquema3.parse({ informe }).informe).toMatchObject(informe);
  });
  it('mide la desviación con tributos e imprime montos en letras, UCAU y garantías', () => {
    const ctx = base();
    Object.assign(ctx, {
      renglones: [{ ...ctx.renglones[0], cantidad: 1, precio: 10000 }],
      presupuesto: { subtotal: 9482.76, iva: 1517.24, total: 11000 },
      garantias: ['Fiel cumplimiento (20 %)', 'Anticipo (30 %)'],
      topes: { gastos: 4, utilidad: 15, desviacion: 5 },
    });
    ctx.ofertas[0].tributos = 1600;
    ctx.ofertas[0].total = 11600;
    const d = ejemplo3(ctx);
    expect(resumenEconomico3(d, ctx)).toMatchObject({ total: 11600, desv: 5.45, ucau: 1160 });
    const texto = JSON.stringify(evaluar3(d, ctx).documentos);
    for (const esperado of [
      'Desviación 5,45 % · ALERTA: EXCEDE DESVIACIÓN REFERENCIAL',
      'ONCE MIL SEISCIENTOS BOLÍVARES CON 00/100',
      '1.160,00 UCAU',
      'Fiel cumplimiento (20 %) · Bs. 2.320,00',
      'Anticipo (30 %) · Bs. 3.000,00 (TRES MIL BOLÍVARES CON 00/100)',
      'Gastos administrativos 5 % · EXCEDE REFERENCIA',
      'Utilidad 10 % · CONFORME A REFERENCIA',
    ])
      expect(texto).toContain(esperado);
  });
  it('toma de la fase 1 la autorización de la APN que no se escribió en la resolución', () => {
    const ctx = base(),
      d = ejemplo3(ctx);
    ctx.causal = 'ART5_SEGURIDAD_DEFENSA_INTELIGENCIA';
    Object.assign(d.resolucion, { estadoApn: '', numeroApn: '', fechaApn: '', organo: '' });
    expect(evaluar3(d, ctx).errores.join()).toMatch(/APN/);
    ctx.actividades = {
      proyectoObras: false,
      numeroProyecto: '',
      numeroCdp: '',
      moneda: 'Bs.',
      autorizacionCentral: 'OTORGADA',
      numeroAutorizacion: 'APN-MM1',
      fechaAutorizacion: '2026-12-10',
      organoAutoriza: 'Vicepresidencia',
    };
    const r = evaluar3(d, ctx);
    expect(r.errores).toEqual([]);
    expect(JSON.stringify(r.documentos)).toContain('APN-MM1 del 2026-12-10 · Vicepresidencia');
  });
  it('acepta adjudicar toda la contratación a un único proveedor apto', () => {
    const ctx = base(2),
      d = ejemplo3(ctx);
    expect(evaluar3(d, ctx).errores).toEqual([]);
    expect(evaluar3(d, ctx).documentos.map((doc) => doc.clave)).toEqual([
      'me-31',
      'me-32',
      'me-33-1',
    ]);
    ctx.ofertas[0].apto = false;
    expect(evaluar3(d, ctx).documentos).toEqual([]);
  });
  it('impide repartir un total y rechaza las cantidades incompletas', () => {
    const { ctx, d } = parcial(2);
    d.caracter = 'TOTAL';
    expect(evaluar3(d, ctx).errores.join()).toMatch(/único/);
    d.decisiones.pop();
    expect(evaluar3(d, ctx).errores.join()).toMatch(/todas/);
  });
  it('permite adjudicación parcial con una sola oferta y exige motivar los saldos', () => {
    const { ctx, d } = parcial(1);
    expect(remanentes3(d, ctx)[0].cantidad).toBe(1);
    expect(evaluar3(d, ctx).errores).toEqual([]);
    d.informe.motivoSin = '';
    expect(evaluar3(d, ctx).errores.join()).toMatch(/pendientes/);
  });
  it('no duplica cantidades al repartir renglones entre adjudicatarios', () => {
    const { ctx, d } = parcial(2);
    expect(oficio3(d, 'p0')).toBe('NOT-001-01');
    expect(oficio3(d, 'p1')).toBe('NOT-001-02');
    expect(evaluar3(d, ctx).documentos).toHaveLength(4);
    d.decisiones[1].renglones[0].cantidad = 1.005;
    expect(esquema3.safeParse(d).success).toBe(false);
    expect(evaluar3(d, ctx).errores.join()).toMatch(/cantidades/);
    d.decisiones[1].renglones[0].cantidad = 2;
    expect(evaluar3(d, ctx).errores.join()).toMatch(/encima/);
  });
  it('reparte cantidades decimales y toma la cédula del proveedor si falta en el dictamen', () => {
    const { ctx, d } = parcial(2);
    ctx.renglones[0].cantidad = 2.5;
    d.decisiones[0].renglones[0].cantidad = 1.25;
    d.decisiones[1].renglones[0].cantidad = 1.25;
    d.informe.monto = 1000;
    d.decisiones[0].cedula = '';
    expect(remanentes3(d, ctx)).toEqual([]);
    expect(evaluar3(d, ctx).errores.join()).toMatch(/cédula/);
    ctx.proveedores[0].cedulaRepresentante = 'V-12345678';
    expect(evaluar3(d, ctx).errores).toEqual([]);
    expect(resumen3(d, ctx).adjudicaciones?.[0].cedula).toBe('V-12345678');
  });
  it('exige cobertura presupuestaria y respeta el orden del informe, APN y resolución', () => {
    const ctx = base(),
      d = ejemplo3(ctx);
    d.informe.monto = 115.99;
    expect(evaluar3(d, ctx).errores.join()).toMatch(/CDP/);
    d.informe.monto = 116;
    d.informe.fecha = '2026-12-16';
    expect(evaluar3(d, ctx).errores.join()).toMatch(/fecha/);
    d.informe.fecha = '2026-12-17';
    ctx.causal = 'ART5_SEGURIDAD_DEFENSA_INTELIGENCIA';
    d.resolucion.estadoApn = 'PENDIENTE';
    expect(evaluar3(d, ctx).errores.join()).toMatch(/APN/);
    expect(evaluar3(d, ctx).documentos).toHaveLength(1);
    d.resolucion.estadoApn = 'OTORGADA';
    d.decisiones[0].notificado = false;
    expect(evaluar3(d, ctx).documentos).toHaveLength(2);
  });
});
describe('Formalización por lote de modalidades excluidas', () => {
  it('formalizar es generar el instrumento, que sigue editable; «Firmado» se lee como generado', () => {
    const ctx = formalizar(),
      inicial = esquema4.parse({}),
      generado = ejemplo4Generado(ctx);
    const firmado = esquema4.parse({
      lotes: generado.lotes.map((l) => ({ ...l, estado: 'FIRMADO', fechaFirma: l.fecha })),
    });
    expect(firmado).toEqual(generado);
    expect(validarCambio4(inicial, generado, ctx)).toBeUndefined();
    expect(evaluar4(generado, ctx)).toMatchObject({ errores: [], formalizado: true });
    expect(emite4(inicial, generado)).toBe(true);
    const editado = structuredClone(generado);
    editado.lotes[0].numero = 'OTRO';
    expect(validarCambio4(generado, editado, ctx)).toBeUndefined();
    expect(emite4(generado, editado)).toBe(false);
    expect(validarCambio4(generado, inicial, ctx)).toBeUndefined();
  });
  it('permite el decaimiento con el contrato generado y lo deja sin efecto', () => {
    const ctx = formalizar(),
      generado = ejemplo4Generado(ctx),
      [cert, decae] = [ejemplo4Certificado(ctx), ejemplo4Decaimiento(ctx)];
    for (const d of [cert, decae]) Object.assign(d.lotes[0], { numero: 'INST-1' });
    expect(validarCambio4(generado, cert, ctx)).toBeUndefined();
    const certificado = marcarInstrumentos4(generado, cert);
    const final = marcarInstrumentos4(certificado, decae);
    expect(final.lotes[0].instrumentoGenerado).toBe(true);
    expect(validarCambio4(certificado, final, ctx)).toBeUndefined();
    const { documentos } = evaluar4(final, ctx);
    expect(JSON.stringify(documentos)).toContain('Queda sin efecto');
    expect(documentos.some((d) => d.clave === 'me-41a-1')).toBe(false);
    expect(JSON.stringify(evaluar4(decae, ctx).documentos)).not.toContain('Queda sin efecto');
  });
  it('editar la adjudicación no impide guardar otros lotes, pero sí emitir el que ya no cuadra', () => {
    const ctx = { ...formalizar(2), instrumento: 'ORDEN_COMPRA' as const };
    const datos = ejemplo4Generado(ctx);
    const menor = structuredClone(ctx);
    menor.adjudicaciones[0].total -= 1;
    const otro = esquema4.parse(datos);
    otro.lotes[1].observaciones = 'Entrega en la sede.';
    expect(validarCambio4(datos, otro, menor)).toBeUndefined();
    const r = evaluar4(otro, menor);
    expect(r.errores).toHaveLength(1);
    expect(r.errores[0]).toMatch(/Proveedor 0/);
    expect(r.documentos.map((d) => d.clave)).toEqual(['me-41b-2']);
    menor.adjudicaciones.shift();
    expect(validarCambio4(datos, { lotes: [datos.lotes[1]] }, menor)).toBeUndefined();
  });
  it('rechaza marcadores incompletos o contratos sin cláusulas activas', () => {
    const ctx = formalizar(),
      datos = ejemplo4Generado(ctx);
    datos.lotes[0].clausulas[0].texto = '[PENDIENTE]';
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/marcadores/);
    datos.lotes[0].clausulas[0].activa = false;
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/cláusula/);
  });
  it.each(['ORDEN_COMPRA', 'ORDEN_SERVICIO'] as const)(
    'verifica renglones y tributos en %s',
    (instrumento) => {
      const ctx = { ...formalizar(), instrumento };
      const datos = ejemplo4Generado(ctx);
      expect(evaluar4(datos, ctx).errores).toEqual([]);
      expect(evaluar4(datos, ctx).documentos[0].clave).toBe('me-41b-1');
      datos.lotes[0].lineas[0].tributos += 0.01;
      expect(evaluar4(datos, ctx).errores.join()).toMatch(/coincidir/);
    },
  );
  it('respeta fines de semana, feriados anuales y días no laborables del ente', () => {
    const ctx = { ...formalizar(), feriados: ['12-24', '12-25', '2026-12-28'] };
    expect(vencimiento4('2026-12-23', 1, ctx)).toBe('2026-12-29');
    const datos = ejemplo4Certificado(ctx);
    datos.lotes[0].certificado.causal = 'GARANTIAS';
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/no se le exigen/);
    ctx.garantias = ['Fiel cumplimiento (20 %)'];
    // Sin plazo en la fase 1 no se supone ninguno.
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/plazo de formalización/);
    ctx.condiciones = { diasHabiles: true, diasGarantias: 5, diasFirma: 8 } as never;
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/posterior/);
  });
  it('no supone el canal, pide la comunicación si existe e imprime los textos del documento', () => {
    const ctx = formalizar(),
      datos = ejemplo4Decaimiento(ctx),
      c = datos.lotes[0].certificado;
    ctx.condiciones = { diasHabiles: false, diasGarantias: 5, diasFirma: 8 } as never;
    expect(
      esquema4.parse({ lotes: [{ proveedorId: 'p' }] }).lotes[0].certificado,
    ).not.toHaveProperty('canal');
    const { canal } = c;
    delete c.canal;
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/canal/);
    c.canal = canal;
    c.existeComunicacion = true;
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/comunicación/);
    c.refComunicacion = 'Carta 12 del 17-12.';
    const { errores, documentos } = evaluar4(datos, ctx);
    expect(errores).toEqual([]);
    expect(documentos.map((d) => d.titulo.split(' · ')[0])).toEqual([
      '4.2 Certificación Administrativa de Incumplimiento de Formalización',
      '4.3 Resolución Motivada de Decaimiento de Adjudicación Directa y Terminación del Procedimiento',
      '4.4 Oficio de Notificación de Decaimiento y Cierre del Expediente',
    ]);
    const [certificacion, resolucion, oficio] = documentos.map((d) => JSON.stringify(d));
    expect(certificacion).toContain('Entrega presencial / física con acuse firmado y sellado');
    expect(certificacion).toContain('posterior a la adjudicación directa');
    expect(certificacion).toContain('plazo de formalización · 2026-12-25 (8 días continuos)');
    for (const doc of [certificacion, resolucion]) expect(doc).toContain('Carta 12 del 17-12.');
    expect(oficio).toContain('Art. 94 LOPA');
  });
  it('lleva a la fase 4 el carácter y los datos de cada adjudicatario', () => {
    const { ctx, d } = parcial(1);
    Object.assign(ctx.proveedores[0], { direccion: 'Calle 1', representante: 'Ana Pérez' });
    ctx.garantias = ['Fiel cumplimiento (20 %)'];
    ctx.garantiasExigidas = {
      fielCumplimiento: 20,
      retencionFielCumplimiento: false,
      laboral: null,
      retencionLaboral: false,
      mantenimiento: null,
      anticipo: null,
      responsabilidadCivil: null,
      montoResponsabilidadCivil: null,
    };
    expect(resumen3(d, ctx)).toMatchObject({
      caracter: 'PARCIAL',
      adjudicaciones: [
        {
          domicilio: 'Calle 1',
          representante: 'Ana Pérez',
          base: 50,
          tributos: 8,
          total: 58,
          montosGarantias: { fielCumplimiento: 11.6 },
          garantias: [expect.stringContaining('Bs. 11,60')],
        },
      ],
    });
  });
  it('el contrato no exige fecha y completa las marcas del modelo que conoce', () => {
    const ctx = formalizar(),
      datos = ejemplo4Generado(ctx),
      l = datos.lotes[0];
    l.fecha = '';
    l.clausulas[0].texto =
      '[MONTO CONTRATO EN LETRAS] (Bs. [MONTO CONTRATO EN NUMEROS]) [PARTIDAS PRESUPUESTARIAS] [PLAZO EJECUCION DIAS] {nom_ente_contratante}';
    const { errores, documentos } = evaluar4(datos, ctx);
    expect(errores).toEqual([]);
    expect(documentos[0].titulo).toContain('4.1A Contrato Definitivo / Convenio');
    expect(JSON.stringify(documentos)).toContain(
      'CINCUENTA Y OCHO BOLÍVARES CON 00/100 (Bs. 58,00) 403.01.01.00 15 Ente',
    );
    l.fecha = '2026-12-01';
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/anterior a la notificación/);
  });
  it('la orden ajusta precio, cantidad, IVA y descripción sin cambiar el total adjudicado', () => {
    const ctx = {
      ...formalizar(),
      instrumento: 'ORDEN_COMPRA' as const,
      fechaResolucion: '2026-12-15',
      fechaNotificacion: '2026-12-18',
    };
    ctx.renglones = [
      { ...ctx.renglones[0], partida: '403.01.01.00' },
      { ...ctx.renglones[0], id: 's' },
    ];
    ctx.adjudicaciones = [
      {
        ...ctx.adjudicaciones[0],
        total: 266,
        tributos: 16,
        renglones: [
          { id: 'r', cantidad: 1, precio: 100 },
          { id: 's', cantidad: 3, precio: 50 },
        ],
      },
    ];
    const datos = ejemplo4Generado(ctx),
      l = datos.lotes[0];
    l.lineas = [
      { id: 'r', cantidad: 2.5, precio: 40, tributos: 16, iva: 16, descripcion: 'Papel carta' },
      { id: 's', precio: 50, tributos: 0, iva: 0 },
    ];
    l.fecha = '2026-12-16';
    const { errores, documentos } = evaluar4(datos, ctx);
    expect(errores).toEqual([]);
    const texto = JSON.stringify(documentos);
    expect(texto).toContain(
      'Papel carta · Partida 403.01.01.00 · 2,5 Unidad × Bs. 40,00 · IVA 16 %',
    );
    expect(texto).toContain('Base Bs. 250,00 · IVA Bs. 16,00 · Total Bs. 266,00');
    l.lineas[0].cantidad = 3;
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/coincidir/);
    l.lineas[0].cantidad = 2.5;
    l.fecha = '2026-12-14';
    expect(evaluar4(datos, ctx).errores.join()).toMatch(/posterior a la resolución/);
  });
  it('certifica, resuelve y cierra por decaimiento sin readjudicar', () => {
    const ctx = formalizar(),
      cert = ejemplo4Certificado(ctx),
      decae = ejemplo4Decaimiento(ctx);
    expect(validarCambio4(esquema4.parse({}), decae, ctx)).toMatch(/certificación/);
    expect(validarCambio4(cert, decae, ctx)).toBeUndefined();
    const resultado = evaluar4(decae, ctx);
    expect(resultado.decaimiento).toBe(true);
    expect(resultado.documentos.map((d) => d.clave)).toEqual(['me-42-1', 'me-43-1', 'me-44-1']);
  });
  it('mantiene activo el otro lote cuando el primero decae y permite el cierre mixto', () => {
    const ctx = formalizar(2),
      cert = ejemplo4Certificado(ctx),
      decae = ejemplo4Decaimiento(ctx);
    cert.lotes.pop();
    decae.lotes.pop();
    expect(validarCambio4(cert, decae, ctx)).toBeUndefined();
    expect(evaluar4(decae, ctx).decaimiento).toBe(false);
    expect(validarCambio4(decae, { lotes: [] }, ctx)).toMatch(/decaimiento/);
    expect(validarCambio4(cert, { lotes: [] }, ctx)).toMatch(/certificación/);
    const corregido = structuredClone(decae);
    corregido.lotes[0].cierre.motivo = 'Motivo corregido.';
    expect(validarCambio4(decae, corregido, ctx)).toBeUndefined();
    const parcial = { lotes: [...decae.lotes, ejemplo4Generado(ctx).lotes[1]] };
    expect(validarCambio4(decae, parcial, ctx)).toBeUndefined();
    expect(evaluar4(parcial, ctx)).toMatchObject({
      errores: [],
      decaimiento: false,
      formalizado: true,
    });
  });
});
