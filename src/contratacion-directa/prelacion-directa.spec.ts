import { invitadoFixture } from './documentos/fases-documentos.fixture';
import { Fase2DirectaService } from './fase2-directa.service';

/** Base en memoria con lo que usa el recálculo de prelación. */
function base(invitados: ReturnType<typeof invitadoFixture>[]) {
  const posiciones = new Map<string, string | null>();
  const db = {
    contratacionDirectaInvitado: {
      findMany: jest.fn(() => Promise.resolve(invitados)),
      update: jest.fn(({ where, data }: { where: { id: string }; data: { prelacion: number } }) => {
        invitados.find((i) => i.id === where.id)!.prelacion = data.prelacion;
        return Promise.resolve();
      }),
      updateMany: jest.fn(({ where }: { where: { id: { in: string[] } } }) => {
        for (const i of invitados) if (where.id.in.includes(i.id)) i.prelacion = null;
        return Promise.resolve();
      }),
    },
    evaluacionResultados: {
      update: jest.fn(
        ({ where, data }: { where: { id: string }; data: { posicionPrelacion: string } }) => {
          posiciones.set(where.id, data.posicionPrelacion);
          return Promise.resolve();
        },
      ),
      updateMany: jest.fn(({ where }: { where: { id: { in: string[] } } }) => {
        for (const id of where.id.in) posiciones.set(id, null);
        return Promise.resolve();
      }),
    },
  };
  return { db, posiciones };
}

const recalcular = (db: unknown) =>
  (
    new Fase2DirectaService({} as never, {} as never) as unknown as {
      recalcularPrelacion: (db: unknown, id: string) => Promise<void>;
    }
  ).recalcularPrelacion(db, 'exp-1');

describe('Prelación de la Fase 2 de Contratación Directa (OBS-16)', () => {
  it('nadie tiene posición mientras quede una oferta por evaluar', async () => {
    const invitados = [
      invitadoFixture(1, { recepcion: { monto: 3300 }, prelacion: 1 }),
      invitadoFixture(2, { recepcion: { monto: 3000 }, resultado: 'PENDIENTE', prelacion: 2 }),
    ];
    const { db, posiciones } = base(invitados);
    await recalcular(db);
    expect(invitados.map((i) => i.prelacion)).toEqual([null, null]);
    expect(posiciones.get(invitados[0].evaluacionId!)).toBeNull();
  });

  it('al terminar la evaluación ordena por monto y deja sin posición al descalificado', async () => {
    const invitados = [
      invitadoFixture(1, { recepcion: { monto: 3300 } }),
      invitadoFixture(2, { recepcion: { monto: 3000 } }),
      invitadoFixture(3, { recepcion: { monto: 2000 }, resultado: 'DESCALIFICADO', prelacion: 1 }),
    ];
    const { db, posiciones } = base(invitados);
    await recalcular(db);
    expect(invitados.map((i) => i.prelacion)).toEqual([2, 1, null]);
    expect(posiciones.get(invitados[1].evaluacionId!)).toBe('Primera Opción');
    expect(posiciones.get(invitados[0].evaluacionId!)).toBe('Segunda Opción');
    expect(posiciones.get(invitados[2].evaluacionId!)).toBeNull();
  });
});
