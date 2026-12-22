import {
  canales,
  dimensiones,
  esquema2,
  requisitos,
  requiereFinanciera,
  type Fase2Data,
} from './fase2';
import type { ContextoME, RecaudoME } from './tipos';

export function ejemplo2(ctx: ContextoME): Fase2Data {
  const fecha =
    ctx.condiciones?.fechaRecepcion || ctx.fechas.fecInicioProcedimientoMe || '2026-12-17';
  const hora = ctx.condiciones?.horaRecepcion || '14:00';
  const monto =
    Math.round(ctx.renglones.reduce((s, r) => s + Math.round(r.cantidad * r.precio * 100), 0)) /
      100 || 100;
  const respuestas = (lista: RecaudoME[]) => lista.map((r) => ({ id: r.id, resultado: 'Cumple' }));
  const ofertas = ctx.proveedores.map((p) => ({
    proveedorId: p.id,
    recepcion: {
      registrada: true,
      presento: true,
      fecha,
      hora,
      canal: canales[0],
      persona: p.representante || p.nombre,
      monto,
      tributos: Math.round(monto * 16) / 100,
      plazo: 30,
      vigencia: 15,
    },
    legal: {
      registrada: true,
      ...(p.tipo !== 'PUBLICO'
        ? {
            fechaSnc: fecha,
            inscripcion: dimensiones.inscripcion[0],
            actualizacion: dimensiones.actualizacion[0],
            calificacion: dimensiones.calificacion[1],
            habilitacion: dimensiones.habilitacion[1],
          }
        : {}),
      ...(requiereFinanciera(ctx, p)
        ? {
            financiera: 'Cumple',
            analisisFinanciero: 'Suficiencia verificada con los soportes requeridos.',
          }
        : {}),
      respuestas: respuestas(requisitos(ctx.recaudos, p)),
      tramite: { solicitado: false },
      motivacion: 'Recaudos exigidos completos y vigentes.',
    },
    tecnica: {
      registrada: true,
      anexo: 'Cumple',
      analisis: 'Cubre todos los requerimientos.',
      plazo: 'Cumple',
      logistica: 'Entrega conforme al plazo.',
      obra: ctx.actividades?.proyectoObras ? 'Proyecto verificado.' : '',
      ensayos: ctx.condiciones?.exigeEnsayos ? 'Ensayos conformes.' : '',
      respuestas: respuestas(requisitos(ctx.criterios, p)),
      tramite: { solicitado: false },
      motivacion: 'Oferta ajustada a los términos del Anexo I.',
    },
  }));
  return esquema2.parse({
    ofertas,
    acta: { codigo: 'ACT-VER-001', fecha, hora },
    informe: {
      codigo: 'INF-TEC-001',
      fecha,
      recomendaciones: 'Control mensual de los entregables.',
      especialista: false,
    },
  });
}
