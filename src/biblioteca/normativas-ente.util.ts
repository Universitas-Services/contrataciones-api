import type { Prisma } from '@prisma/client';
import { normalizarEtiqueta } from './constants/tokens-contrato.constants';

/** Clave para comparar normativas sin que importen mayúsculas, tildes ni el punto final. */
export function claveNormativa(texto: string): string {
  return normalizarEtiqueta(texto).replace(/[.\s]+$/, '');
}

/**
 * Registra en la biblioteca del ente las normativas sectoriales que el usuario escribió y que
 * aún no tiene, comparando con `claveNormativa` para no duplicarlas. La usan CA (aspectos
 * generales) y CD (aspectos generales de las condiciones). Devuelve cuántas creó.
 */
export async function registrarNormativasEnte(
  db: Prisma.TransactionClient,
  enteId: string,
  textos: string[],
  userId: string,
): Promise<number> {
  const limpias = textos.map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (!limpias.length) return 0;
  const existentes = await db.normativaEnte.findMany({
    where: { enteId, deletedAt: null },
    select: { textoNormativaCompleto: true },
  });
  const vistas = new Set(existentes.map((n) => claveNormativa(n.textoNormativaCompleto)));
  const nuevas: string[] = [];
  for (const texto of limpias) {
    const clave = claveNormativa(texto);
    if (vistas.has(clave)) continue;
    vistas.add(clave);
    nuevas.push(texto);
  }
  if (!nuevas.length) return 0;
  await db.normativaEnte.createMany({
    data: nuevas.map((texto) => ({
      enteId,
      textoNormativaCompleto: texto,
      createdBy: userId,
      updatedBy: userId,
    })),
  });
  return nuevas.length;
}

/** CD guarda las normativas sectoriales como texto, una por línea (viñetas opcionales). */
export function normativasPorLinea(texto: unknown): string[] {
  if (typeof texto !== 'string') return [];
  return texto
    .split(/\r?\n/)
    .map((linea) => linea.replace(/^\s*(?:[-•*·]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
}
