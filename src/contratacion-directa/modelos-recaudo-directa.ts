import type { Prisma } from '@prisma/client';
import { MODELOS_RECAUDO_CD } from '../documentos-ejemplo/modelos-recaudo';
import { filtroModalidad } from '../biblioteca/modalidad-catalogo.util';
import type { DatosDirecta, ModulosDirecta } from './contratacion-directa.reglas';

/** Ids del catálogo de los modelos de recaudo de CD, por código, en una sola consulta. */
export async function catalogoModelosRecaudo(
  db: Prisma.TransactionClient,
): Promise<Map<string, string>> {
  const filas = await db.documentoEjemplo.findMany({
    where: {
      codigo: { in: MODELOS_RECAUDO_CD.map((modelo) => modelo.codigo) },
      activo: true,
      deletedAt: null,
      ...filtroModalidad('CONTRATACION_DIRECTA'),
    },
    select: { id: true, codigo: true },
  });
  return new Map(filas.map((fila) => [fila.codigo, fila.id]));
}

/**
 * Asigna a cada recaudo legal su formato en blanco (botón [Ver modelo], doc. p. 85-90) sin
 * que el usuario lo elija. Respeta el modelo que el usuario eligió o subió. El RIF y el RNC
 * solo lo llevan si las Condiciones permiten la declaración jurada; si se desactiva después,
 * se quita el modelo automático.
 */
export function asignarModelosRecaudo(
  datos: DatosDirecta,
  catalogo: Map<string, string>,
): DatosDirecta {
  if (!Array.isArray(datos.criterios) || !catalogo.size) return datos;
  const criterios = (datos.criterios as unknown[]).map((valor) => {
    if (!valor || typeof valor !== 'object') return valor;
    const criterio = valor as Record<string, unknown>;
    const modelo = MODELOS_RECAUDO_CD.find((m) => m.criterio === criterio.id);
    const id = modelo && catalogo.get(modelo.codigo);
    if (!modelo || !id) return criterio;
    const aplica = !('declaracion' in modelo) || datos[modelo.declaracion] === true;
    if (!aplica) {
      if (criterio.modeloEjemploId !== id) return criterio;
      const sinModelo = { ...criterio };
      delete sinModelo.modeloEjemploId;
      return sinModelo;
    }
    if (criterio.modeloEjemploId || criterio.soporteId || criterio.modeloId) return criterio;
    return { ...criterio, modeloEjemploId: id };
  });
  return { ...datos, criterios };
}

/** Los módulos con los modelos de recaudo asignados en la Calificación legal. */
export async function conModelosRecaudo(
  db: Prisma.TransactionClient,
  modulos: ModulosDirecta,
): Promise<ModulosDirecta> {
  const legal = modulos['calificacion-legal'];
  if (!legal || !Array.isArray(legal.datos.criterios)) return modulos;
  const catalogo = await catalogoModelosRecaudo(db);
  return {
    ...modulos,
    'calificacion-legal': { ...legal, datos: asignarModelosRecaudo(legal.datos, catalogo) },
  };
}
