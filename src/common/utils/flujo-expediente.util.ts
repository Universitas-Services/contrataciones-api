import { ConflictException } from '@nestjs/common';
import type { ModalidadSeleccion, Prisma } from '@prisma/client';

/** Las modalidades excluidas conservan su expediente, documentos y cierre en su flujo propio. */
export function exigirNoExcluido(
  expediente: { modalidad?: { modalidadSeleccion: ModalidadSeleccion } } | null | undefined,
) {
  if (expediente?.modalidad?.modalidadSeleccion === 'MODALIDADES_EXCLUIDAS') {
    throw new ConflictException('Use el flujo de Modalidades Excluidas del expediente.');
  }
}

/** Filtro para relaciones de Prisma en el flujo de concurso y los servicios heredados. */
export const SIN_EXCLUIDAS = {
  modalidad: { modalidadSeleccion: { not: 'MODALIDADES_EXCLUIDAS' } },
} as const;
export const FLUJO_EVALUACION_GENERAL = {
  modalidad: { modalidadSeleccion: { notIn: ['ADJUDICACION_DIRECTA', 'MODALIDADES_EXCLUIDAS'] } },
} satisfies Prisma.ExpedienteContratacionWhereInput;
