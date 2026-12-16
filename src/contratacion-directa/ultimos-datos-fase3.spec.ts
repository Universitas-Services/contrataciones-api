import { mismosDatosDocumento, ultimosDatosDe } from './fase3.documentos';

/** OBS-56: lo escrito en los documentos sobrevive a un cambio de dictamen. */
describe('Últimos datos de los documentos de la Fase 3', () => {
  it('guarda número, fecha y datos por tipo, y por adjudicado en las notificaciones', () => {
    const datos = { numero: 'INF-1', fecha: '2026-12-09', justificacionEmergencia: 'Lo mínimo' };
    expect(
      ultimosDatosDe([
        { tipo: 'informe', numero: 'INF-1', fecha: '2026-12-09', datos: datos as never },
        { tipo: 'notificacion', evaluacionId: 'e1', numero: 'NOT-1', fecha: '2026-12-10' },
      ]),
    ).toEqual({
      informe: { numero: 'INF-1', fecha: '2026-12-09', datos },
      'notificacion:e1': { numero: 'NOT-1', fecha: '2026-12-10' },
    });
  });
});

/** Misael (QA 14-12): regenerar sin cambios no obliga a rehacer los documentos siguientes. */
describe('Regenerar un documento de la Fase 3 sin cambios', () => {
  const anterior = {
    id: 'doc-1',
    tipo: 'informe' as const,
    numero: 'INF-1',
    fecha: '2026-12-09',
    secciones: [],
    datos: { numero: 'INF-1', fecha: '2026-12-09', analisisPrecios: 'Precio razonable.' } as never,
  };

  it('reconoce los mismos datos aunque cambie el orden, los espacios o lleguen vacíos', () => {
    expect(
      mismosDatosDocumento(anterior, {
        analisisPrecios: ' Precio razonable. ',
        fecha: '2026-12-09',
        numero: 'INF-1',
        justificacionEmergencia: '',
      } as never),
    ).toBe(true);
  });

  it('detecta un cambio en cualquier dato', () => {
    expect(
      mismosDatosDocumento(anterior, {
        numero: 'INF-1',
        fecha: '2026-12-10',
        analisisPrecios: 'Precio razonable.',
      } as never),
    ).toBe(false);
  });

  it('sin documento anterior no hay nada que conservar', () => {
    expect(mismosDatosDocumento(undefined, { numero: 'INF-1' } as never)).toBe(false);
  });
});
