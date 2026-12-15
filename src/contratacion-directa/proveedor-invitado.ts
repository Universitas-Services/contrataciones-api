import type { Prisma, TipoPersona } from '@prisma/client';

/** Tipo de persona según la letra del RIF; J y C son jurídicas, G es un órgano o ente público. */
function tipoPersonaDeRif(rif: string): TipoPersona {
  if (/^[VEP]/.test(rif)) return 'NATURAL';
  if (rif.startsWith('G')) return 'ORGANO_ENTE_PUBLICO';
  return 'JURIDICA';
}

/**
 * Registro rápido del oferente invitado en el Registro de Proveedores del ente, como hace CA al
 * registrar un oferente (QA 14-12). Busca por RIF con y sin guiones para no duplicarlo; si no
 * existe lo crea con la razón social, el representante y el correo real que CD sí pide. Los
 * demás datos quedan pendientes y se completan desde el módulo de Proveedores.
 */
export async function registrarProveedorInvitado(
  db: Prisma.TransactionClient,
  datos: {
    enteId: string;
    /** Normalizado: J-12345678-9. */
    rif: string;
    nombre: string;
    representante: string;
    correo: string;
    userId: string;
  },
): Promise<{ id: string; yaExistia: boolean }> {
  const variantes = [datos.rif, datos.rif.replace(/-/g, '')];
  const existente = await db.proveedor.findFirst({
    where: {
      enteId: datos.enteId,
      deletedAt: null,
      OR: variantes.map((rif) => ({ rif: { equals: rif, mode: 'insensitive' as const } })),
    },
    select: { id: true },
  });
  if (existente) return { id: existente.id, yaExistia: true };
  const nuevo = await db.proveedor.create({
    data: {
      enteId: datos.enteId,
      rif: datos.rif,
      nombre: datos.nombre,
      correo: datos.correo,
      tipoPersona: tipoPersonaDeRif(datos.rif),
      nombreRepLegal: datos.representante,
      estatusValidacion: 'PENDIENTE',
      createdBy: datos.userId,
    },
    select: { id: true },
  });
  return { id: nuevo.id, yaExistia: false };
}
