import { CronogramaEnteService } from './cronograma-ente.service';
import type { PrismaService } from '../database/prisma.service';

describe('Calendario del ente para los formularios', () => {
  it('cuenta una sola vez los feriados al cruzar de año y respeta la descripción del ente', async () => {
    const findMany = jest
      .fn()
      .mockResolvedValue([
        { esRecurrente: true, fechaRecurrente: '12-31', descripcion: 'Fin de año' },
      ]);
    const servicio = new CronogramaEnteService({
      diaNoLaborableEnte: { findMany },
    } as unknown as PrismaService);
    const calendario = await servicio.getDiasNoLaborables('ente', '2026-12-30', '2027-01-05');
    expect(findMany).toHaveBeenCalledWith({
      where: { enteId: 'ente', activo: true, deletedAt: null },
    });
    expect(calendario.diasNoLaborables.map((d) => [d.fecha, d.descripcion])).toEqual([
      ['2026-12-31', 'Fin de año'],
      ['2027-01-01', 'Feriado nacional'],
    ]);
    expect(calendario.resumen).toMatchObject({
      totalDiasNoLaborables: 4,
      totalDiasHabiles: 3,
      totalFestivosEnte: 1,
      totalFestivosNacionales: 1,
    });
  });
  it('excluye los feriados móviles aunque el ente no haya cargado días propios', async () => {
    const servicio = new CronogramaEnteService({
      diaNoLaborableEnte: { findMany: async () => [] },
    } as unknown as PrismaService);
    const calendario = await servicio.getDiasNoLaborables('ente', '2026-02-16', '2026-02-18');
    expect(calendario.diasNoLaborables.map((d) => d.fecha)).toEqual(['2026-02-16', '2026-02-17']);
    expect(calendario.resumen.totalDiasHabiles).toBe(1);
  });
});
