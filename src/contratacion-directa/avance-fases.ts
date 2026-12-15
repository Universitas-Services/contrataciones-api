import { ConflictException } from '@nestjs/common';
import type { Prisma, TipoDocumento } from '@prisma/client';
import { PREFIJO_DOCUMENTO_FASE3_DIRECTA } from './fase3.documentos';

type Db = Prisma.TransactionClient;

/**
 * Las fases de CD ya no quedan en solo lectura al avanzar (QA 14-12): cerrar una fase marca el
 * avance y habilita la siguiente, pero la anterior sigue editable. Solo los estatus terminales
 * bloquean la edición.
 */
export const ESTATUS_TERMINALES_CD = ['ANULADO', 'DESIERTO', 'CONTRATADO', 'CERRADO'];

export function esTerminalCd(estatus: string) {
  return ESTATUS_TERMINALES_CD.includes(estatus);
}

const DOCUMENTOS_FASE4: TipoDocumento[] = [
  'CONTRATO',
  'CERTIFICADO_INCUMPLIMIENTO',
  'RESOLUCION_DECAIMIENTO',
  'NOTIFICACION_DECAIMIENTO',
  'NOTIFICACION_ADJUDICACION_SUBSIGUIENTE',
  'NOTIFICACION_FIN_PROCEDIMIENTO',
];

/**
 * Un cambio en una fase ya cerrada deja desactualizados los documentos ya generados de las
 * fases posteriores, que leen esos datos. Los acuses firmados no se tocan: son de la empresa.
 * Devuelve las fases con documentos desactualizados, para que el front avise.
 */
export async function invalidarFasesPosteriores(
  db: Db,
  expedienteId: string,
  fase: 1 | 2 | 3,
): Promise<number[]> {
  const afectadas: number[] = [];
  if (fase < 3) {
    const fase3 = await db.contratacionDirectaDocumento.updateMany({
      where: {
        expedienteId,
        estaDesactualizado: false,
        tipo: {
          startsWith: PREFIJO_DOCUMENTO_FASE3_DIRECTA,
          not: `${PREFIJO_DOCUMENTO_FASE3_DIRECTA}ACUSE`,
        },
      },
      data: { estaDesactualizado: true },
    });
    if (fase3.count) afectadas.push(3);
  }
  const fase4 = await db.documentoGenerado.updateMany({
    where: {
      expedienteId,
      deletedAt: null,
      estaDesactualizado: false,
      tipoDocumento: { in: DOCUMENTOS_FASE4 },
    },
    data: { estaDesactualizado: true },
  });
  if (fase4.count) afectadas.push(4);
  return afectadas;
}

/** La Fase 3 ya tiene dictámenes o documentos: cambiar lo evaluado rompería la adjudicación. */
export async function exigirSinAdjudicacion(db: Db, expedienteId: string, accion: string) {
  const fase3 = await db.contratacionDirectaFase3.findUnique({
    where: { expedienteId },
    select: { dictamenes: true, documentos: true },
  });
  const dictamenes =
    fase3?.dictamenes && typeof fase3.dictamenes === 'object' ? Object.keys(fase3.dictamenes) : [];
  const documentos = Array.isArray(fase3?.documentos) ? fase3.documentos : [];
  if (dictamenes.length || documentos.length) {
    throw new ConflictException(
      `No se puede ${accion}: la Fase 3 ya tiene dictámenes o documentos de adjudicación.`,
    );
  }
}
