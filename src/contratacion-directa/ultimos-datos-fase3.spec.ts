import { ultimosDatosDe } from './fase3.documentos';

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
