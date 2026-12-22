import {
  acciones,
  causales,
  dimensiones,
  esquema2,
  evaluar2,
  panel2,
  resumen2,
  subsanaciones,
  totalOferta,
  validarLegal,
  validarTecnica,
  type Fase2Data,
} from './fase2';
import { ejemplo2 } from './fase2.fixture';
import type { ContextoME } from './tipos';

const dia = '2026-12-17';
const contexto: ContextoME = {
  expedienteId: 'exp1',
  enteId: 'ente1',
  codigo: 'ME-001',
  objeto: 'Consultoría',
  causal: 'ART5_SERVICIOS_PROFESIONALES',
  tipo: 'SERVICIOS',
  montoEstimadoBs: 500,
  valorUcau: 0,
  valorUcauBase: 0,
  ente: 'Ente',
  autoridad: 'Autoridad',
  unidad: 'Compras',
  fechas: { fecInicioProcedimientoMe: dia },
  instrumento: 'CONTRATO',
  adjudicaciones: [],
  ofertas: [],
  clausulas: [],
  garantias: [],
  renglones: [{ id: 'r1', descripcion: 'Servicio', unidad: 'mes', precio: 250, cantidad: 2 }],
  proveedores: [
    {
      id: 'p1',
      nombre: 'Proveedor 1',
      rif: 'J-12345678-9',
      tipo: 'PRIVADO',
      fechaEmision: '2026-12-16',
    },
  ],
  condiciones: {
    fechaRecepcion: dia,
    horaRecepcion: '14:00',
    diasHabiles: true,
    exigeEnsayos: false,
    diasFirma: 8,
    diasGarantias: 5,
    crs: 0,
    detalleCrs: '',
  },
  recaudos: [
    { id: 'r', nombre: 'RIF', esencial: true },
    { id: 's', nombre: 'Constancia', esencial: false, aplica: ['PRIVADO'] },
    { id: 'f', nombre: 'Firma', esencial: true, oportunidad: 'FORMALIZACION' },
  ],
  criterios: [{ id: 't', nombre: 'Experiencia', esencial: false }],
  rnc: true,
  exigeFinanciera: true,
  regimen: {
    inscripcion: 'EXIGIBLE',
    actualizacion: 'EXIGIBLE',
    calificacion: 'EXENTO',
    habilitacion: 'VERIFICACION',
    criterio: 'Revisar certificados',
  },
};

function cerrar(datos: Fase2Data, causal: (typeof causales)[number]) {
  datos.fallido = {
    codigo: 'F-001',
    fecha: dia,
    confirmado: true,
    causal,
    motivacion: 'Motivación consolidada.',
    accion: acciones[0],
    instrucciones: 'Archivar el expediente.',
  };
  return evaluar2(datos, contexto);
}

describe('Fase 2 de modalidades excluidas', () => {
  it('acepta borradores pero exige registros y no admite tipos, horas, montos o identificadores inválidos', () => {
    const d = esquema2.parse({});
    expect(evaluar2(d, contexto).errores.length).toBeGreaterThan(0);
    const o = ejemplo2(contexto).ofertas[0];
    for (const valor of [
      { presento: 'false' },
      { fecha: '2026-02-29' },
      { hora: '24:00' },
      { monto: -1 },
      { tributos: 0.999 },
      { plazo: 1.5 },
      { plazo: 'x'.repeat(151) },
      { vigencia: 0 },
    ]) {
      expect(
        esquema2.safeParse({ ofertas: [{ proveedorId: 'p1', recepcion: valor }] }).success,
      ).toBe(false);
    }
    expect(esquema2.safeParse({ ofertas: [o, o] }).success).toBe(false);
    expect(
      esquema2.safeParse({
        ofertas: [{ proveedorId: 'p1', legal: { respuestas: [{ id: 'x' }, { id: 'x' }] } }],
      }).success,
    ).toBe(false);
  });
  it('acepta una oferta al minuto límite, recalcula montos, evalúa y genera ambas actas sin mutar datos', () => {
    const d = ejemplo2(contexto);
    const r = d.ofertas[0].recepcion;
    r.monto = 0.1;
    r.tributos = 0.2;
    expect(totalOferta(r)).toBe(0.3);
    const original = structuredClone(d);
    const resultado = evaluar2(d, contexto);
    expect(resultado.errores).toEqual([]);
    expect(resultado.documentos.map((doc) => doc.clave)).toEqual([
      'constancia_verificacion_proveedor_me',
      'informe_conformidad_tecnica_me',
    ]);
    expect(resumen2(d, contexto)).toMatchObject({
      ofertas: [{ apto: true, total: 0.3, proveedorId: 'p1', fechaSnc: dia }],
      fechaInforme: dia,
    });
    expect(evaluar2(d, contexto)).toEqual(resultado);
    expect(d).toEqual(original);
  });
  it('excluye extemporáneas aunque se envíen dictámenes favorables y permite revertir la declaratoria antes del cierre', () => {
    const d = ejemplo2(contexto);
    d.ofertas[0].recepcion.hora = '14:01';
    expect(panel2(d, contexto).filas[0]).toMatchObject({
      recepcion: 'Extemporánea',
      legal: '—',
      tecnica: '—',
    });
    expect(resumen2(d, contexto).ofertas).toHaveLength(0);
    expect(cerrar(d, causales[1]).errores.length).toBeGreaterThan(0);
    const fallo = cerrar(d, causales[0]);
    expect(fallo.desierto).toBe(true);
    expect(fallo.documentos.map((doc) => doc.clave)).toContain('informe_procedimiento_fallido_me');
    d.fallido.confirmado = false;
    d.ofertas[0].recepcion.hora = '13:59';
    expect(evaluar2(d, contexto).errores).toEqual([]);
  });
  it('exige motivar la no presentación y acepta desistimiento institucional independiente', () => {
    const d = ejemplo2(contexto);
    const r = d.ofertas[0].recepcion;
    r.presento = false;
    expect(panel2(d, contexto).legalLista).toBe(false);
    r.motivo = 'Declinó por escrito';
    expect(panel2(d, contexto).causal).toBe(causales[0]);
    expect(cerrar(esquema2.parse({}), causales[3]).desierto).toBe(true);
  });
  it('omite el régimen RNC y la solvencia de entes públicos solo para esos oferentes y filtra por oportunidad y perfil', () => {
    const ctx = {
      ...contexto,
      proveedores: [
        ...contexto.proveedores,
        { ...contexto.proveedores[0], id: 'ente2', nombre: 'Ente 2', tipo: 'PUBLICO' as const },
      ],
    };
    const d = ejemplo2(ctx),
      p = d.ofertas[1];
    expect(p.legal.respuestas.map((r) => r.id)).toEqual(['r']);
    expect(p.legal.fechaSnc).toBe('');
    expect(p.legal.financiera).toBe('');
    expect(evaluar2(d, ctx).errores).toEqual([]);
    d.ofertas[0].legal.fechaSnc = '';
    expect(panel2(d, ctx).aptas.map((f) => f.proveedor.id)).toEqual(['ente2']);
    expect(evaluar2(d, ctx).errores.length).toBeGreaterThan(0);
  });
  it('impide subsanar esenciales y exige observaciones y orden cronológico antes de resolver un recaudo', () => {
    const d = ejemplo2(contexto),
      o = d.ofertas[0],
      l = o.legal;
    const validar = () => validarLegal(o, contexto.proveedores[0], contexto);
    l.respuestas[0].resultado = 'Subsanable';
    expect(validar()).toContain('esencial');
    l.respuestas[0].resultado = 'Cumple';
    l.respuestas[1].resultado = 'Subsanable';
    expect(validar()).toContain('observación');
    l.respuestas[1].observacion = 'Defecto formal';
    expect(validar()).toContain('solicitada');
    Object.assign(l.tramite, {
      solicitado: true,
      detalle: 'Aclare la firma',
      solicitud: '2026-12-16',
      limite: dia,
      resultado: subsanaciones[0],
    });
    expect(validar()).toContain('posterior');
    l.tramite.solicitud = dia;
    expect(panel2(d, contexto).filas[0]).toMatchObject({ legal: 'En subsanación', tecnica: '—' });
    expect(evaluar2(d, contexto).documentos).toHaveLength(0);
    l.tramite.resultado = subsanaciones[1];
    expect(evaluar2(d, contexto).errores).toEqual([]);
    l.tramite.resultado = subsanaciones[2];
    expect(cerrar(d, causales[1]).desierto).toBe(true);
  });
  it('la inhabilitación o el incumplimiento financiero detienen la evaluación legal', () => {
    const d = ejemplo2(contexto),
      l = d.ofertas[0].legal;
    // Lo exigido en la fase 1 no contradice el resultado de la consulta.
    l.inscripcion = dimensiones.inscripcion[1];
    expect(panel2(d, contexto).filas[0].legal).toBe('Apta');
    l.habilitacion = dimensiones.habilitacion[2];
    expect(panel2(d, contexto).filas[0].legal).toBe('Apta');
    l.habilitacion = dimensiones.habilitacion[3];
    expect(panel2(d, contexto).causal).toBe(causales[1]);
    l.habilitacion = dimensiones.habilitacion[0];
    l.financiera = 'No cumple';
    expect(panel2(d, contexto).causal).toBe(causales[1]);
    expect(resumen2(d, contexto).ofertas?.[0].apto).toBe(false);
  });
  it('incluye el proyecto y ensayos cuando aplican y espera la subsanación técnica', () => {
    const ctx: ContextoME = {
      ...contexto,
      actividades: {
        proyectoObras: true,
        numeroProyecto: 'PROY-001',
        numeroCdp: '',
        moneda: 'USD',
        autorizacionCentral: '',
      },
      condiciones: { ...contexto.condiciones!, exigeEnsayos: true },
    };
    const d = ejemplo2(ctx),
      o = d.ofertas[0],
      t = o.tecnica;
    expect(JSON.stringify(evaluar2(d, ctx).documentos)).toContain('USD');
    t.ensayos = '';
    expect(validarTecnica(o, ctx.proveedores[0], ctx)).toContain('ensayos');
    t.ensayos = 'Ensayos aprobados.';
    t.respuestas[0].resultado = 'Subsanable';
    t.respuestas[0].observacion = 'Documento ilegible';
    Object.assign(t.tramite, {
      solicitado: true,
      detalle: 'Reenvíe el soporte.',
      solicitud: dia,
      limite: dia,
      resultado: subsanaciones[0],
    });
    expect(panel2(d, ctx).filas[0].tecnica).toBe('En aclaratoria');
    expect(evaluar2(d, ctx).documentos).toHaveLength(1);
    t.tramite.resultado = subsanaciones[2];
    expect(panel2(d, ctx).causal).toBe(causales[2]);
    expect(cerrar(d, causales[2]).desierto).toBe(true);
  });
  it('admite plazo y vigencia escritos e imprime los textos del documento', () => {
    const d = ejemplo2(contexto),
      r = d.ofertas[0].recepcion;
    r.plazo = '45 días hábiles';
    const texto = JSON.stringify(evaluar2(d, contexto).documentos);
    expect(texto).toContain(
      'Plazo de ejecución — 45 días hábiles. Vigencia de la oferta — 15 días.',
    );
    expect(texto).toContain(
      'Inscripción — Verificada - Vigente. Actualización — Actualizada y Vigente.',
    );
    expect(texto).toContain('Dictamen legal — APTO LEGAL');
    expect(texto).toContain('Dictamen técnico — CONFORME TÉCNICAMENTE');
    expect(resumen2(d, contexto).ofertas?.[0]).toMatchObject({
      plazo: '45 días hábiles',
      vigencia: 15,
    });
    r.plazo = '';
    expect(evaluar2(d, contexto).documentos).toHaveLength(0);
  });
  it('no fecha el acta ni el informe antes de vencer los plazos de subsanación', () => {
    const d = ejemplo2(contexto),
      { legal, tecnica } = d.ofertas[0];
    const t = {
      solicitado: true,
      detalle: 'Aclare la firma',
      solicitud: dia,
      limite: '2026-12-20',
      resultado: subsanaciones[1],
    };
    Object.assign(legal.tramite, t);
    expect(evaluar2(d, contexto).errores.join()).toContain('subsanación (2026-12-20)');
    d.acta.fecha = d.informe.fecha = '2026-12-20';
    expect(evaluar2(d, contexto).errores).toEqual([]);
    Object.assign(tecnica.tramite, { ...t, limite: '2026-12-21' });
    expect(evaluar2(d, contexto).errores.join()).toContain('aclaratoria (2026-12-21)');
    d.informe.fecha = '2026-12-21';
    expect(evaluar2(d, contexto).errores).toEqual([]);
  });
  it('condiciona acta e informe a las fechas válidas, recomendaciones y firma completa del especialista', () => {
    const d = ejemplo2(contexto);
    d.acta.hora = '13:59';
    expect(evaluar2(d, contexto).documentos).toHaveLength(0);
    d.acta.hora = '14:00';
    d.informe.fecha = '2026-12-16';
    expect(evaluar2(d, contexto).documentos).toHaveLength(1);
    d.informe.fecha = dia;
    d.informe.especialista = true;
    expect(evaluar2(d, contexto).errores.join()).toContain('colegiatura');
    Object.assign(d.informe, { nombre: 'Ana Pérez', cargo: 'Ingeniera', colegiatura: 'CIV 123' });
    expect(JSON.stringify(evaluar2(d, contexto).documentos)).toContain('CIV 123');
    d.informe.recomendaciones = '';
    expect(evaluar2(d, contexto).errores.length).toBeGreaterThan(0);
  });
});
