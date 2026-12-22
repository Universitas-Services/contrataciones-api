import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { BusinessDaysUtil as Dias } from '../common/utils/business-days.util';
import type { UpdateCronogramaExpedienteDto } from '../expediente-contratacion/dto/update-cronograma.dto';

export const avanceMe = {
  select: {
    faseActual: true,
    revision: true,
    bloqueo: true,
    sellada: true,
    finalizado: true,
    motivoCierre: true,
    fases: {
      select: { fase: true, cerradaAt: true, documentosDesactualizados: true },
      orderBy: { fase: 'asc' },
    },
  },
} as const;

/** Solo el cierre deja el expediente en consulta; formalizar (CONTRATADO) no lo cierra. */
export const ESTATUS_CERRADOS_ME = ['ANULADO', 'CERRADO', 'DESIERTO'];

/** Documentos de la Fase 1 que dependen de las fechas del cronograma. */
const delCronograma = (clave: string) => /^(condiciones|acta|invitacion-.+)$/.test(clave);

export async function bloquearFilaME(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT "id_expediente_au_au" FROM "tb_expediente_contratacion"
    WHERE "id_expediente_au_au" = ${id} FOR UPDATE`;
}

export async function comprobarFichaME(
  tx: Prisma.TransactionClient,
  id: string,
  cerrados: readonly string[] = ESTATUS_CERRADOS_ME,
) {
  await bloquearFilaME(tx, id);
  const actual = await tx.expedienteContratacion.findUniqueOrThrow({
    where: { id },
    select: { deletedAt: true, estatusProceso: true, flujoMe: avanceMe },
  });
  if (
    actual.deletedAt ||
    cerrados.includes(actual.estatusProceso) ||
    actual.flujoMe?.bloqueo ||
    actual.flujoMe?.finalizado
  )
    throw new ConflictException(
      'Este expediente está bloqueado. Solo puede consultar su historial.',
    );
}

/**
 * Editar la ficha no reabre fases ni cambia el avance: marca los documentos ya emitidos que hay
 * que regenerar. Los datos y actores salen en todos; el cronograma, en los de sus fechas.
 * Devuelve las claves marcadas. La revisión sube para que una pantalla abierta no guarde encima.
 */
export async function revisarDesdeFichaME(
  tx: Prisma.TransactionClient,
  expedienteId: string,
  updatedBy: string,
  soloCronograma = false,
) {
  await tx.modalidadExcluida.upsert({
    where: { expedienteId },
    create: { expedienteId, updatedBy, revision: 1 },
    update: { updatedBy, revision: { increment: 1 } },
  });
  const fases = await tx.faseExcluida.findMany({
    where: { expedienteId, documentosEmitidos: { isEmpty: false } },
    select: { fase: true, documentosEmitidos: true, documentosDesactualizados: true },
    orderBy: { fase: 'asc' },
  });
  const marcadas: string[] = [];
  for (const f of fases) {
    const cambian = soloCronograma
      ? f.documentosEmitidos.filter(delCronograma)
      : f.documentosEmitidos;
    if (!cambian.length) continue;
    marcadas.push(...cambian);
    await tx.faseExcluida.update({
      where: { expedienteId_fase: { expedienteId, fase: f.fase } },
      data: {
        documentosDesactualizados: [...new Set([...f.documentosDesactualizados, ...cambian])],
      },
    });
  }
  return marcadas;
}

export function validarFechasME(dto: UpdateCronogramaExpedienteDto, feriados: string[]) {
  const [inicio, revision, adjudicacion, garantias, firma] = [
    dto.fechaLlamadoParticipar,
    dto.fechaActoRecepcionAperturaSobres,
    dto.fechaLimiteAdjudicacion,
    dto.fechaLimiteGarantias,
    dto.fechaLimiteFirmaContrato,
  ].map((valor) => {
    const fecha = new Date(valor + 'T00:00:00Z');
    if (
      !Number.isFinite(fecha.getTime()) ||
      fecha.toISOString().slice(0, 10) !== valor ||
      !Dias.isBusinessDay(fecha, feriados)
    )
      throw new BadRequestException('Seleccione días hábiles válidos para todos los hitos.');
    return fecha;
  });
  if (revision <= inicio || revision > Dias.addBusinessDays(inicio, 2, feriados))
    throw new BadRequestException(
      'La verificación debe realizarse de uno a dos días hábiles después de la recepción.',
    );
  if (adjudicacion <= revision)
    throw new BadRequestException('La adjudicación debe ser posterior a la verificación.');
  if (garantias < adjudicacion || garantias > Dias.addBusinessDays(adjudicacion, 5, feriados))
    throw new BadRequestException(
      'Las garantías deben consignarse desde la adjudicación y hasta cinco días hábiles después.',
    );
  if (firma < adjudicacion || firma > Dias.addBusinessDays(adjudicacion, 8, feriados))
    throw new BadRequestException(
      'La firma debe realizarse desde la adjudicación y hasta ocho días hábiles después.',
    );
}
