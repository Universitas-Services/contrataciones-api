import { CAUSALES_ME } from './causales';
import { ejemplo1 } from './fase1.fixture';
import {
  avance1,
  esquema1,
  evaluar1,
  errorModulo1,
  modulos1,
  numeral1,
  presupuesto1,
  resumen1,
  sugerirCrs1,
} from './fase1';
import type { ContextoME } from './tipos';

const ctx: ContextoME = {
  expedienteId: 'exp',
  enteId: 'ente',
  codigo: 'ME-001',
  objeto: 'Servicios de asesoría',
  causal: CAUSALES_ME[0],
  tipo: 'SERVICIOS',
  montoEstimadoBs: 25000,
  valorUcau: 10,
  valorUcauBase: 2500,
  ente: 'Ente',
  autoridad: 'Autoridad',
  unidad: 'Unidad',
  fechas: { fecInicioProcedimientoMe: '2026-12-17' },
  instrumento: 'CONTRATO',
  proveedores: [],
  renglones: [],
  recaudos: [],
  criterios: [],
  rnc: false,
  garantias: [],
  clausulas: [],
  ofertas: [],
  adjudicaciones: [],
};

describe('Preparación de modalidades excluidas', () => {
  it.each(CAUSALES_ME)('admite %s con sus exigencias específicas', (causal) => {
    const contexto = { ...ctx, causal },
      d = ejemplo1(contexto),
      r = evaluar1(d, contexto);
    expect(numeral1(contexto)).toBe(CAUSALES_ME.indexOf(causal) + 1);
    expect(r.errores).toEqual([]);
    expect(r.documentos.map((doc) => doc.clave)).toEqual([
      'actividades',
      'justificacion',
      'punto-cuenta',
      'modelo',
      'condiciones',
      'acta',
      'invitacion-p1',
    ]);
  });
  it('acepta borradores pero no permite cerrar con marcas de completado vacías', () => {
    const d = esquema1.parse({ completados: modulos1 });
    expect(d.aplicaGastos).toBeNull();
    expect(d.exigeFinanciera).toBeNull();
    expect(evaluar1(d, ctx).documentos).toHaveLength(0);
    expect(evaluar1(d, ctx).errores.length).toBeGreaterThan(0);
    expect(avance1(d, ctx).habilitado(3)).toBe(false);
    expect(esquema1.safeParse({ aplicaUtilidad: 'false' }).success).toBe(false);
    expect(esquema1.safeParse({ anexo: { id: 'a', nombre: 'a.js' } }).success).toBe(false);
    expect(esquema1.safeParse({ fechaInforme: '2026-02-30' }).success).toBe(false);
    expect(errorModulo1(1, ejemplo1(ctx), { ...ctx, causal: 'ART4_PATROCINIO' })).toContain(
      'artículo 5',
    );
  });
  it('exige oficio de la APN y certificación de desabastecimiento según el numeral', () => {
    const c = { ...ctx, causal: CAUSALES_ME[13] },
      d = ejemplo1(c);
    expect(errorModulo1(1, { ...d, numeroDesabastecimiento: '' }, c)).toContain(
      'desabastecimiento',
    );
    expect(errorModulo1(1, { ...d, numeroAutorizacion: '' }, c)).toContain('Oficio');
    expect(errorModulo1(1, { ...d, fechaEstudio: '2026-12-18' }, c)).toContain('estudio');
    expect(resumen1(d, c).actividades?.numeroAutorizacion).toBe('APN-001');
  });
  it('solo la negativa definitiva bloquea y mantiene consultable el punto de cuenta', () => {
    const d = ejemplo1(ctx);
    for (const decision of ['DEVUELTO', 'PENDIENTE', 'NO_AUTORIZADO'] as const) {
      const e = { ...d, decision },
        r = evaluar1(e, ctx);
      expect(!!r.bloqueo).toBe(decision === 'NO_AUTORIZADO');
      expect(avance1(e, ctx).habilitado(4)).toBe(false);
      expect(r.documentos.some((doc) => doc.clave === 'punto-cuenta')).toBe(true);
      expect(r.documentos.some((doc) => doc.clave === 'acta')).toBe(false);
    }
    expect(errorModulo1(3, { ...d, fechaActa: '2026-12-16' }, ctx)).toContain('acta');
  });
  it('calcula el presupuesto en centavos y exige marcarlo antes de generar las condiciones', () => {
    const d = ejemplo1(ctx);
    Object.assign(d.renglones[0], { precio: 0.1, cantidad: 3, alicuotaIva: 0 });
    expect(presupuesto1(d)).toBe(0.3);
    d.completados = d.completados.filter((m) => m !== 6);
    expect(evaluar1(d, ctx).documentos.some((x) => x.clave === 'condiciones')).toBe(false);
    d.renglones[0].precio = 25000;
    d.renglones[0].cantidad = 1;
    expect(sugerirCrs1(d, ctx)).toBe(false);
    d.renglones[0].precio += 0.01;
    expect(sugerirCrs1(d, ctx)).toBe(true);
  });
  it('admite cantidades decimales e IVA por renglón, con 16 % por defecto', () => {
    const d = ejemplo1(ctx);
    const [r] = d.renglones;
    Object.assign(r, { cantidad: 2.5, precio: 100 });
    expect(r.alicuotaIva).toBe(16);
    expect(resumen1(d, ctx).presupuesto).toEqual({ subtotal: 250, iva: 40, total: 290 });
    expect(presupuesto1(d)).toBe(290);
    const { documentos } = evaluar1(d, ctx);
    for (const clave of ['actividades', 'condiciones']) {
      const texto = JSON.stringify(documentos.find((x) => x.clave === clave));
      for (const cifra of ['2,5 Servicio', 'Subtotal · Bs. 250,00', 'IVA · Bs. 40,00', '290,00'])
        expect(texto).toContain(cifra);
    }
    d.renglones.push(
      { ...r, id: 'r2', cantidad: 1, alicuotaIva: 8 },
      { ...r, id: 'r3', alicuotaIva: 0 },
    );
    expect(resumen1(d, ctx).presupuesto).toEqual({ subtotal: 600, iva: 48, total: 648 });
    expect(esquema1.safeParse({ renglones: [{ ...r, cantidad: 1.005 }] }).success).toBe(false);
    expect(esquema1.safeParse({ renglones: [{ ...r, alicuotaIva: 12 }] }).success).toBe(false);
  });
  it('pasa a la Fase 3 el CDP, las garantías exigidas y la cédula del representante', () => {
    const d = ejemplo1(ctx);
    Object.assign(d, {
      cdp: true,
      numeroCdp: 'CDP-1',
      fechaCdp: '2026-12-17',
      partida: '403.01.01.00',
      montoCdp: 116,
      exigeGarantias: true,
      fiel: true,
      pctFiel: 20,
      anticipo: true,
      pctAnticipo: 30,
    });
    d.proveedores[0].cedulaRepresentante = 'V-12345678';
    const r = resumen1(d, ctx);
    expect(r.actividades).toMatchObject({
      numeroCdp: 'CDP-1',
      fechaCdp: '2026-12-17',
      partidaCdp: '403.01.01.00',
      montoCdp: 116,
    });
    expect(r.garantiasExigidas).toMatchObject({
      fielCumplimiento: 20,
      anticipo: 30,
      laboral: null,
    });
    expect(r.proveedores?.[0].cedulaRepresentante).toBe('V-12345678');
  });
  it('descarta el modelo de contrato en ambas órdenes y no exige RNC a una entidad pública', () => {
    const d = ejemplo1(ctx);
    d.completados = d.completados.filter((m) => m !== 5 && m !== 7);
    d.proveedores[0].tipo = 'PUBLICO';
    d.proveedores[0].fechaRnc = '';
    for (const instrumento of ['ORDEN_COMPRA', 'ORDEN_SERVICIO'] as const) {
      const copia = { ...d, instrumento };
      expect(evaluar1(copia, ctx).errores).toEqual([]);
      expect(resumen1(copia, ctx)).toMatchObject({ rnc: false, clausulas: [], instrumento });
      expect(evaluar1(copia, ctx).documentos.some((x) => x.clave === 'modelo')).toBe(false);
    }
  });
  it('admite personas naturales y descarta los proveedores no recomendados en las fases siguientes', () => {
    const d = ejemplo1(ctx);
    const p = d.proveedores[0];
    d.proveedores.push({ ...p, id: 'p2', rif: 'V-12345678-0', tipo: 'NATURAL', codigo: 'INV-002' });
    p.resultado = 'NO_RECOMENDADO';
    expect(evaluar1(d, ctx).errores).toEqual([]);
    expect(resumen1(d, ctx).proveedores?.map((x) => x.id)).toEqual(['p2']);
    expect(
      evaluar1(d, ctx)
        .documentos.filter((x) => x.clave.startsWith('invitacion'))
        .map((x) => x.clave),
    ).toEqual(['invitacion-p2']);
    d.proveedores[1].rif = 'j123456789';
    expect(evaluar1(d, ctx).errores.join()).toContain('RIF');
  });
  it('verifica garantías, plazos y matriz financiera', () => {
    const d = ejemplo1(ctx);
    expect(errorModulo1(9, { ...d, exigeFinanciera: true }, ctx)).toContain('financiera');
    const garantias = {
      ...d,
      exigeGarantias: true,
      fiel: true,
      pctFiel: 20,
      retencionFiel: false,
      laboral: false,
      mantenimiento: false,
      anticipo: false,
      civil: false,
      diasGarantias: 5,
    };
    expect(errorModulo1(4, garantias, ctx)).toBe('');
    expect(errorModulo1(4, { ...garantias, diasGarantias: 9 }, ctx)).toContain('garantías');
    expect(errorModulo1(4, { ...garantias, pctFiel: 19 }, ctx)).toContain('20');
    expect(errorModulo1(4, { ...d, evento: 'ANTICIPO' }, ctx)).toContain('anticipo');
  });
  it('requiere respuestas explícitas y valida los tres topes definidos en la reunión', () => {
    const d = ejemplo1(ctx);
    expect(errorModulo1(10, { ...d, aplicaGastos: null }, ctx)).not.toBe('');
    const topes = {
      ...d,
      aplicaGastos: true,
      gastos: 12.5,
      aplicaUtilidad: true,
      utilidad: 30,
      aplicaDesviacion: true,
      desviacion: 100,
    };
    expect(errorModulo1(10, { ...topes, desviacion: 25 }, ctx)).toBe('');
    expect(errorModulo1(10, { ...topes, desviacion: 0 }, ctx)).not.toBe('');
    expect(errorModulo1(10, topes, ctx)).toBe('');
    for (const k of ['gastos', 'utilidad', 'desviacion'] as const)
      expect(errorModulo1(10, { ...topes, [k]: topes[k] + 0.01 }, ctx)).not.toBe('');
    expect(resumen1(topes, ctx).topes).toEqual({ gastos: 12.5, utilidad: 30, desviacion: 100 });
  });
  it('no emite invitaciones sin sus datos y evita el reuso de un mismo correlativo', () => {
    const d = ejemplo1(ctx);
    d.proveedores.push({ ...d.proveedores[0], id: 'p2', rif: 'J-12345678-1' });
    expect(evaluar1(d, ctx).errores.join()).toContain('correlativo');
    d.proveedores[1].codigo = 'INV-002';
    d.proveedores[1].correo = '';
    expect(evaluar1(d, ctx).documentos.some((x) => x.clave === 'invitacion-p2')).toBe(false);
  });
});
