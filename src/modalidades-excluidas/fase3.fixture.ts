import type { ContextoME } from './tipos';
import { esquema3, medios3, ofertas3, type Fase3Data } from './fase3';

export function ejemplo3(ctx: ContextoME): Fase3Data {
  const oferta = ofertas3(ctx)[0];
  const fecha = ctx.fechaInforme || '2026-12-17';
  return esquema3.parse({
    caracter: 'TOTAL',
    decisiones: [
      {
        proveedorId: oferta.proveedorId,
        decision: 'ADJUDICADO',
        renglones: ctx.renglones,
        cedula: 'V-10000000',
        partidas: '403.01.01.00',
        tributos: oferta.tributos,
        plazo: typeof oferta.plazo === 'number' ? oferta.plazo + ' días' : oferta.plazo,
        analisis: 'Precios contrastados con el presupuesto base.',
        gastos: 5,
        utilidad: 10,
        manoObra: 0,
        garantiaMantenimiento:
          ctx.garantias.some((g) => /mantenimiento/i.test(g)) &&
          ctx.proveedores.find((p) => p.id === oferta.proveedorId)?.tipo !== 'PUBLICO'
            ? 'GM-001'
            : '',
        notificado: true,
      },
    ],
    informe: {
      cdp: 'CDP-001',
      fechaCdp: fecha,
      partidas: '403.01.01.00',
      monto: oferta.total,
      motivacion: 'Oferta ajustada a los requisitos operativos.',
      articulo5: ctx.causal || 'Servicios profesionales',
      mercado: 'Referencias vigentes y precios razonables.',
      codigo: 'REC-001',
      fecha,
      generado: true,
    },
    resolucion: {
      estadoApn: 'OTORGADA',
      numeroApn: 'APN-001',
      fechaApn: fecha,
      organo: 'Oficina central',
      codigo: 'RES-001',
      fecha,
      motivacion: 'Procede por conveniencia técnica y económica.',
      medio: medios3[0],
      oficio: 'NOT-001',
      fechaOficio: fecha,
      generada: true,
    },
  });
}
