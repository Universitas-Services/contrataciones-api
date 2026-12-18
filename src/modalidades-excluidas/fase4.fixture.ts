import type { ContextoME } from './tipos';
import { esquema4, nuevoLote4, type Fase4Data } from './fase4';

export function ejemplo4Generado(ctx: ContextoME): Fase4Data {
  return esquema4.parse({
    lotes: ctx.adjudicaciones.map((a, i) => ({
      ...nuevoLote4(a, ctx),
      estado: 'GENERADO',
      numero: 'INST-' + (i + 1),
      fecha: ctx.fechaNotificacion || '2026-12-17',
      clausulas:
        ctx.instrumento === 'CONTRATO'
          ? [
              {
                titulo: 'Objeto',
                texto: ctx.objeto || 'Ejecutar las actividades según el Anexo I.',
              },
            ]
          : [],
      facturacion: 'Factura original y acta de conformidad.',
      penalidad: 0,
    })),
  });
}

export function ejemplo4(ctx: ContextoME): Fase4Data {
  const datos = ejemplo4Generado(ctx);
  for (const l of datos.lotes) {
    l.estado = 'FIRMADO';
    l.fechaFirma = l.fecha;
  }
  return datos;
}

export function ejemplo4Certificado(ctx: ContextoME): Fase4Data {
  const fecha = ctx.fechaNotificacion || '2026-12-17';
  return esquema4.parse({
    lotes: ctx.adjudicaciones.map((a, i) => ({
      proveedorId: a.proveedorId,
      estado: 'CERTIFICADO',
      certificado: {
        codigo: 'CERT-' + (i + 1),
        acuse: fecha,
        fecha,
        causal: 'DESISTIMIENTO',
        hechos: 'Desistimiento comunicado por escrito.',
        instruccion: 'Ejecutar la garantía.',
        reporte: true,
      },
    })),
  });
}

export function ejemplo4Decaimiento(ctx: ContextoME): Fase4Data {
  const datos = ejemplo4Certificado(ctx);
  const l = datos.lotes[0];
  l.estado = 'DECAIDO';
  l.cierre = {
    resolucion: 'DEC-001',
    fecha: l.certificado.fecha,
    motivo: 'Desistimiento certificado.',
    accion: 'ARCHIVO',
    oficio: 'NOT-DEC-001',
    fechaOficio: l.certificado.fecha,
    parcial: datos.lotes.length > 1,
  };
  return datos;
}
