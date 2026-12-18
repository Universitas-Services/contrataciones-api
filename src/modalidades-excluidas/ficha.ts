import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { BusinessDaysUtil as Dias } from '../common/utils/business-days.util';
import type { UpdateCronogramaExpedienteDto } from '../expediente-contratacion/dto/update-cronograma.dto';

export const avanceMe = {
  select: { faseActual: true, revision: true, bloqueo: true, sellada: true, finalizado: true },
} as const;

export async function bloquearFilaME(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT "id_expediente_au_au" FROM "tb_expediente_contratacion"
    WHERE "id_expediente_au_au" = ${id} FOR UPDATE`;
}

export async function comprobarFichaME(tx: Prisma.TransactionClient, id: string) {
  await bloquearFilaME(tx, id);
  const actual = await tx.expedienteContratacion.findUniqueOrThrow({
    where: { id },
    select: { deletedAt: true, estatusProceso: true, flujoMe: avanceMe },
  });
  if (
    actual.deletedAt ||
    ['ANULADO', 'CERRADO', 'CONTRATADO', 'DESIERTO'].includes(actual.estatusProceso) ||
    actual.flujoMe?.bloqueo ||
    actual.flujoMe?.sellada ||
    actual.flujoMe?.finalizado
  )
    throw new ConflictException(
      'Este expediente está bloqueado. Solo puede consultar su historial.',
    );
}

export async function revisarDesdeFichaME(
  tx: Prisma.TransactionClient,
  expedienteId: string,
  updatedBy: string,
) {
  await tx.modalidadExcluida.upsert({
    where: { expedienteId },
    create: { expedienteId, updatedBy, revision: 1 },
    update: { faseActual: 1, updatedBy, revision: { increment: 1 } },
  });
  await tx.faseExcluida.updateMany({
    where: { expedienteId },
    data: { cerradaAt: null, updatedBy },
  });
  await tx.expedienteContratacion.updateMany({
    where: { id: expedienteId, estatusProceso: { not: 'BORRADOR' } },
    data: { estatusProceso: 'EN_PREPARACION', updatedBy },
  });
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
