import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import type { UsuarioActual } from '../common/types/usuario-actual.type';

const expedienteInclude = {
  modalidad: true,
  cronograma: true,
} satisfies Prisma.ExpedienteContratacionInclude;
export type ExpedienteDirecta = Prisma.ExpedienteContratacionGetPayload<{
  include: typeof expedienteInclude;
}>;

@Injectable()
export class ContratacionDirectaAcceso {
  constructor(private readonly prisma: PrismaService) {}

  async assert(
    expedienteId: string,
    user: UsuarioActual,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const expediente = await db.expedienteContratacion.findFirst({
      where: { id: expedienteId, deletedAt: null },
      include: expedienteInclude,
    });
    if (!expediente || expediente.modalidad.modalidadSeleccion !== 'ADJUDICACION_DIRECTA') {
      throw new NotFoundException('Expediente de Contratación Directa no encontrado');
    }
    if (user.rol === 'UNIVERSITAS' || expediente.enteId === user.enteId) return expediente;
    if (user.rol === 'SUPERVISOR') {
      const asignacion = await db.supervisorAsignacion.findUnique({
        where: { supervisorId_enteId: { supervisorId: user.id, enteId: expediente.enteId } },
      });
      if (asignacion) return expediente;
    }
    throw new ForbiddenException('No tiene acceso a este expediente');
  }

  async transaccion<T>(
    expedienteId: string,
    user: UsuarioActual,
    ejecutar: (db: Prisma.TransactionClient, expediente: ExpedienteDirecta) => Promise<T>,
  ): Promise<T> {
    if (!['ADMIN_ENTE', 'EJECUTOR', 'UNIVERSITAS'].includes(user.rol)) {
      throw new ForbiddenException('El usuario solo dispone de acceso de lectura');
    }
    return this.prisma.$transaction(async (db) => {
      await this.assert(expedienteId, user, db);
      await db.$queryRaw`SELECT "id_expediente_au_au" FROM "tb_expediente_contratacion"
        WHERE "id_expediente_au_au" = ${expedienteId} FOR UPDATE`;
      const expediente = await this.assert(expedienteId, user, db);
      if (expediente.estatusProceso === 'ANULADO') {
        throw new ConflictException('El expediente está anulado');
      }
      return ejecutar(db, expediente);
    });
  }
}
