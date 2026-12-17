import type { Prisma } from '@prisma/client';
import PizZip from 'pizzip';
import { renderizarPlantillaDirecta, SIN_DATO } from './plantilla-directa';
import {
  cargoConEnte,
  datosInformeDesierto,
  datosNotificacionDesierto,
  datosResolucionDesierto,
  destinatariosDesierto,
  motivoDescalificacion,
  type DesiertoFase2Guardado,
} from './fase2-documentos.mapper';
import { contextoDirecta, invitadoFixture } from './fases-documentos.fixture';

function texto(plantilla: string, datos: Record<string, unknown>) {
  const xml = new PizZip(renderizarPlantillaDirecta(plantilla, datos))
    .file('word/document.xml')!
    .asText();
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [])
    .map((p) =>
      (p.match(/<w:t[^>]*>([^<]*)<\/w:t>/g) ?? []).map((t) => t.replace(/<[^>]+>/g, '')).join(''),
    )
    .join('\n');
}

const desierto = (causal: number): DesiertoFase2Guardado => ({
  causal,
  justificacion: 'No hubo ofertas válidas en el lapso.',
  informe: { numero: 'INF-1', fecha: '2026-11-25' },
  resolucion: { numero: 'RES-1', fecha: '2026-11-26' },
  notificacion: causal === 1 ? null : { numero: 'NOT-1', fecha: '2026-11-27' },
});

const descalificado = (n: number, evaluacion: Prisma.JsonObject) =>
  invitadoFixture(n, { resultado: 'DESCALIFICADO', evaluacion });

describe('Documentos del desierto de la Fase 2 de Contratación Directa', () => {
  it('el motivo sale de la primera etapa que no cumplió', () => {
    const ctx = contextoDirecta();
    const legal = motivoDescalificacion(
      ctx,
      descalificado(1, { LEGAL: { resultado: 'NO_CUMPLE', observaciones: 'RIF vencido.' } }),
    );
    expect(legal).toEqual({
      estatus_evaluacion_legible_cd: 'DESCALIFICADO EN FASE LEGAL (Art. 66.12 LCP)',
      motivo_consolidado_descalificacion_cd: 'RIF vencido',
    });
    const tecnica = motivoDescalificacion(
      ctx,
      descalificado(1, {
        LEGAL: { resultado: 'CUMPLE' },
        FINANCIERA: { resultado: 'CUMPLE' },
        TECNICA: { resultado: 'NO_CUMPLE', observacionesCriterio: { a: 'Sin experiencia' } },
      }),
    );
    expect(tecnica.estatus_evaluacion_legible_cd).toContain('IDONEIDAD TÉCNICA (Art. 68 RLCP)');
    expect(tecnica.motivo_consolidado_descalificacion_cd).toBe('Sin experiencia');
  });

  it('en la razonabilidad económica concatena cada incumplimiento', () => {
    const ctx = contextoDirecta();
    const i = descalificado(1, {
      ECONOMICA: { resultado: 'NO_CUMPLE', gastosAdministrativos: 15, utilidadNeta: 31 },
    });
    // Presupuesto con IVA 3.485,80 y margen del 10 %: el máximo es 3.834,38.
    i.recepcion = { monto: 4000 };
    const { estatus_evaluacion_legible_cd: estatus, motivo_consolidado_descalificacion_cd: m } =
      motivoDescalificacion(ctx, i);
    expect(estatus).toContain('RAZONABILIDAD ECONÓMICA (Art. 21 Normas SUNAI)');
    expect(m).toContain('Gastos Administrativos (Ofertó: 15,00% vs. tope legal de 12,50%)');
    expect(m).toContain('Utilidad Neta (Ofertó: 31,00% vs. tope legal de 30,00%)');
    expect(m).toContain('El monto ofertado (Bs. 4.000,00) supera el margen máximo');
    expect(m).toContain('(10,00%) respecto al Presupuesto Base estimado (Bs. 3.485,80)');
    expect(m.endsWith('.')).toBe(false);
  });

  it('el informe muestra solo el bloque de su causal', () => {
    const ctx = contextoDirecta();
    ctx.participantes = [
      invitadoFixture(1, { estadoRecepcion: 'DECLINADA', recepcion: { motivo: 'Sin stock.' } }),
      invitadoFixture(2, { estadoRecepcion: 'NO_RESPONDIO', recepcion: {} }),
    ];
    const uno = texto('cd-f2-informe-desierto.docx', datosInformeDesierto(ctx, desierto(1)));
    expect(uno).toContain('NO SE RECIBIÓ OFERTA ALGUNA');
    expect(uno).toContain('Motivo asentado en el expediente: Sin stock.');
    expect(uno).toContain('Motivo asentado en el expediente: No consignó respuesta.');
    expect(uno).not.toContain('TODAS LAS OFERTAS RESULTARON');
    expect(uno).toContain('numeral 1 del Decreto');
    expect(uno).toContain('“Ninguna oferta haya sido presentada”');
    // Con la causal 1 no hay oficio: ni el informe ni la resolución ordenan notificar.
    expect(uno).not.toContain('TERCERO');
    const resUno = texto(
      'cd-f2-resolucion-desierto.docx',
      datosResolucionDesierto(ctx, desierto(1)),
    );
    expect(resUno).toContain('SEGUNDO');
    expect(resUno).not.toContain('TERCERO');
    expect(uno).not.toMatch(/V-\s*V-|\{|\}/);

    ctx.participantes = [
      invitadoFixture(1),
      invitadoFixture(2, { razonSocial: 'Beta C.A.', rif: 'J-2' }),
    ];
    const tres = texto('cd-f2-informe-desierto.docx', datosInformeDesierto(ctx, desierto(3)));
    expect(tres).toContain('(Proveedor 1 C.A. - RIF: J-00000001-0; Beta C.A. - RIF: J-2)');
    expect(tres).not.toContain('NO SE RECIBIÓ OFERTA ALGUNA');
    expect(tres).toContain('TERCERO: ORDENAR la notificación');
  });

  it('OBS-103: «Dentro del lapso establecido» solo si las ofertas llegaron en el lapso', () => {
    const ctx = contextoDirecta();
    ctx.participantes = [invitadoFixture(1, { recepcion: { monto: 3000, fecha: '2026-11-20' } })];
    const enLapso = texto('cd-f2-informe-desierto.docx', datosInformeDesierto(ctx, desierto(2)));
    expect(enLapso).toContain('Dentro del lapso establecido se recibió propuesta');
    ctx.participantes = [invitadoFixture(1, { recepcion: { monto: 3000, fecha: '2026-11-10' } })];
    const fuera = texto('cd-f2-informe-desierto.docx', datosInformeDesierto(ctx, desierto(2)));
    expect(fuera).not.toContain('Dentro del lapso');
    expect(fuera).toContain('Se recibió propuesta de la(s) empresa(s) invitada(s)');
  });

  it('OBS-109: la causal 3 sin ofertas no cita las actuaciones de los participantes', () => {
    const ctx = contextoDirecta();
    ctx.participantes = [invitadoFixture(1, { estadoRecepcion: 'NO_RESPONDIO', recepcion: {} })];
    const tres = texto('cd-f2-informe-desierto.docx', datosInformeDesierto(ctx, desierto(3)));
    expect(tres).not.toContain('habiéndose recibido');
    expect(tres).toContain(
      'En el marco de la sustanciación del procedimiento, se determinó técnica y jurídicamente',
    );
    expect(tres).not.toMatch(/\{|\}/);
  });

  it('el cargo del firmante no repite el ente que ya nombra', () => {
    const ente = 'Gobernación del Estado Miranda';
    expect(cargoConEnte('Gobernador del Estado Miranda', ente)).toBe(
      'Gobernador del Estado Miranda',
    );
    expect(cargoConEnte('Secretario General de Gobernación del Estado Miranda', ente)).toBe(
      'Secretario General de Gobernación del Estado Miranda',
    );
    expect(cargoConEnte('Director General', ente)).toBe(
      'Director General de Gobernación del Estado Miranda',
    );
    expect(cargoConEnte('Alcaldesa del Municipio Sucre', 'Alcaldía del Municipio Sucre')).toBe(
      'Alcaldesa del Municipio Sucre',
    );
    expect(cargoConEnte(SIN_DATO, ente)).toBe(`${SIN_DATO} de ${ente}`);

    const ctx = contextoDirecta('obras');
    ctx.ente = { ...ctx.ente, nombre: ente };
    ctx.autoridad = { ...ctx.autoridad!, cargoOficialDelegado: 'Gobernador del Estado Miranda' };
    const res = texto('cd-f2-resolucion-desierto.docx', datosResolucionDesierto(ctx, desierto(2)));
    expect(res).toContain('Gobernador del Estado Miranda');
    expect(res).not.toContain('Miranda de Gobernación');
  });

  it('la resolución fecha en texto y firma la autoridad o su delegado', () => {
    const ctx = contextoDirecta('obras');
    const res = texto('cd-f2-resolucion-desierto.docx', datosResolucionDesierto(ctx, desierto(2)));
    expect(res).toContain('a los 26 días del mes de noviembre del año 2026');
    expect(res).toContain('Pedro Díaz');
    expect(res).toContain('C.I. N° V-1.234.567');
    // La línea de firma también es de guiones bajos: se busca un dato faltante exacto.
    expect(res).not.toMatch(new RegExp(`(?<!_)${SIN_DATO}(?!_)`));
  });

  it('el oficio sale uno por destinatario con su propio motivo', () => {
    const ctx = contextoDirecta();
    ctx.participantes = [
      descalificado(1, { LEGAL: { resultado: 'NO_CUMPLE', observaciones: 'RIF vencido' } }),
      invitadoFixture(2, { estadoRecepcion: 'DECLINADA', recepcion: { motivo: 'No' } }),
    ];
    expect(destinatariosDesierto(ctx, 1)).toHaveLength(2);
    expect(destinatariosDesierto(ctx, 2).map((i) => i.razonSocial)).toEqual(['Proveedor 1 C.A.']);
    const oficio = texto(
      'cd-f2-notificacion-desierto.docx',
      datosNotificacionDesierto(ctx, desierto(2), ctx.participantes[0]),
    );
    expect(oficio).toContain('Representante 1');
    expect(oficio).toContain('resultó DESCALIFICADO EN FASE LEGAL');
    expect(oficio).toContain('razones: RIF vencido.');
    expect(oficio).toContain('Acto Motivado N° RES-1 de fecha 26/11/2026');

    const sinMotivo = texto(
      'cd-f2-notificacion-desierto.docx',
      datosNotificacionDesierto(ctx, desierto(1), ctx.participantes[1]),
    );
    expect(sinMotivo).not.toContain('resultó');
    // Con la causal 3 y sin ofertas, se notifica a todos los invitados.
    ctx.participantes = [ctx.participantes[1]];
    expect(destinatariosDesierto(ctx, 3)).toHaveLength(1);
  });
});
