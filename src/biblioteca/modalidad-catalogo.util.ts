import { BadRequestException } from '@nestjs/common';
import { ModalidadCatalogoContratacion, ModalidadSeleccion, type Prisma } from '@prisma/client';

/**
 * Modalidades de los catálogos de UNIVERSITAS (normativa global, cláusulas
 * genéricas y documentos de ejemplo). Cada registro guarda una lista: vacía
 * significa que aplica a todas, también a las que se habiliten más adelante.
 */
export const MODALIDADES_CATALOGO = [
  'CONCURSO_ABIERTO',
  'CONCURSO_CERRADO',
  'CONSULTA_PRECIOS',
  'CONTRATACION_DIRECTA',
  'MODALIDADES_EXCLUIDAS',
] as const satisfies readonly ModalidadCatalogoContratacion[];

/** Las que el super admin ya puede marcar; las demás se ven bloqueadas. */
export const MODALIDADES_CATALOGO_HABILITADAS: readonly ModalidadCatalogoContratacion[] = [
  'CONCURSO_ABIERTO',
  'CONTRATACION_DIRECTA',
  'MODALIDADES_EXCLUIDAS',
];

const NOMBRES: Record<string, string> = {
  CONCURSO_ABIERTO: 'Concurso Abierto',
  CONCURSO_CERRADO: 'Concurso Cerrado',
  CONSULTA_PRECIOS: 'Consulta de Precios',
  CONTRATACION_DIRECTA: 'Contratación Directa',
  MODALIDADES_EXCLUIDAS: 'Modalidades Excluidas',
};

/**
 * Lo que aplica a una modalidad: los registros para todas (lista vacía) y los
 * que la incluyen. Sin modalidad (o GENERAL) no filtra: es el listado del
 * super admin. Va dentro de un `AND` para no chocar con el `OR` de la búsqueda.
 */
export function filtroModalidad(modalidad?: ModalidadCatalogoContratacion | null) {
  if (!modalidad || modalidad === 'GENERAL') return {};
  return {
    AND: [{ OR: [{ modalidades: { isEmpty: true } }, { modalidades: { has: modalidad } }] }],
  };
}

/**
 * ME tiene redacción propia para casi todas las cláusulas: la general del mismo título no se
 * ofrece dos veces. Va junto a `filtroModalidad`.
 */
export async function sinGeneralesRepetidas(
  db: { clausulaGenerica: Pick<Prisma.ClausulaGenericaDelegate, 'findMany'> },
  modalidad?: ModalidadCatalogoContratacion | null,
): Promise<Prisma.ClausulaGenericaWhereInput> {
  if (modalidad !== 'MODALIDADES_EXCLUIDAS') return {};
  const propias = await db.clausulaGenerica.findMany({
    where: { deletedAt: null, modalidades: { has: modalidad } },
    select: { tituloClausulaGenerica: true },
  });
  return {
    NOT: {
      modalidades: { isEmpty: true },
      tituloClausulaGenerica: { in: propias.map((c) => c.tituloClausulaGenerica) },
    },
  };
}

/** La modalidad del expediente expresada como modalidad de catálogo. */
export function modalidadCatalogoDeExpediente(
  modalidad?: ModalidadSeleccion | null,
): ModalidadCatalogoContratacion | null {
  switch (modalidad) {
    case 'LICITACION_PUBLICA':
      return 'CONCURSO_ABIERTO';
    case 'ADJUDICACION_DIRECTA':
      return 'CONTRATACION_DIRECTA';
    case 'CONCURSO_CERRADO':
    case 'CONSULTA_PRECIOS':
    case 'MODALIDADES_EXCLUIDAS':
      return modalidad;
    default:
      return null;
  }
}

/**
 * Lista a guardar a partir del DTO. `modalidades` manda; el `modalidad` de un
 * solo valor se sigue aceptando mientras los fronts migran (GENERAL = todas).
 * Devuelve undefined si no llegó ninguno de los dos (en una edición, no cambia).
 */
export function modalidadesDesdeDto(dto: {
  modalidades?: ModalidadCatalogoContratacion[];
  modalidad?: ModalidadCatalogoContratacion;
}): ModalidadCatalogoContratacion[] | undefined {
  let lista: ModalidadCatalogoContratacion[] | undefined;
  if (dto.modalidades !== undefined) lista = dto.modalidades;
  else if (dto.modalidad !== undefined) lista = dto.modalidad === 'GENERAL' ? [] : [dto.modalidad];
  if (lista === undefined) return undefined;

  const unicas = [...new Set(lista.filter((m) => m !== 'GENERAL'))];
  const bloqueada = unicas.find((m) => !MODALIDADES_CATALOGO_HABILITADAS.includes(m));
  if (bloqueada) {
    throw new BadRequestException(
      `La modalidad ${NOMBRES[bloqueada] ?? bloqueada} aún no está habilitada para los catálogos.`,
    );
  }
  // Orden estable, el mismo del selector.
  return MODALIDADES_CATALOGO.filter((m) => unicas.includes(m));
}

/** Valor de un solo campo para los fronts que aún leen `modalidad`. */
export function modalidadLegada(
  modalidades: ModalidadCatalogoContratacion[],
): ModalidadCatalogoContratacion {
  return modalidades.length === 1 ? modalidades[0] : 'GENERAL';
}

/** Agrega `modalidad` (legado) a un registro con `modalidades`. */
export function conModalidadLegada<T extends { modalidades: ModalidadCatalogoContratacion[] }>(
  registro: T,
): T & { modalidad: ModalidadCatalogoContratacion } {
  return { ...registro, modalidad: modalidadLegada(registro.modalidades) };
}

/**
 * `modalidades` desde query string o multipart: arreglo, repetido
 * (`modalidades[]=A&modalidades[]=B`), separado por comas o JSON.
 */
export function listaDeModalidades(valor: unknown): unknown {
  if (valor === undefined || valor === null) return undefined;
  if (Array.isArray(valor)) return valor.flatMap((v) => listaDeModalidades(v) as unknown[]);
  if (typeof valor !== 'string') return valor;
  const texto = valor.trim();
  if (texto === '') return [];
  if (texto.startsWith('[')) {
    try {
      return listaDeModalidades(JSON.parse(texto));
    } catch {
      return [texto];
    }
  }
  return texto
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}
