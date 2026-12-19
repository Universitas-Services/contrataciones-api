import { Prisma } from '@prisma/client';
import { fechaBorradoOcultos } from './almacenamiento/almacenamiento';
import {
  deAccionDb,
  deClaveDb,
  deEstadoDb,
  deTipoDb,
  type ArchivoDocumento,
  type CambioCampo,
  type ClaveArchivo,
  type DocumentoBiblioteca,
  type DocumentoPublicado,
  type EventoHistorial,
  type RolBiblioteca,
  type UsuarioResumen,
  type ValorCampo,
} from './tipos';

const USUARIO = { select: { id: true, nombre: true, apellido: true, rol: true } } as const;

/** Lo que hay que traer de la BD para armar un documento completo. */
export const INCLUIR_DOCUMENTO = {
  archivos: true,
  etiquetas: { where: { etiqueta: { activa: true } }, select: { etiquetaId: true } },
  creadoPor: USUARIO,
  actualizadoPor: USUARIO,
} satisfies Prisma.BibDocumentoInclude;

export const INCLUIR_HISTORIAL = { usuario: USUARIO } satisfies Prisma.BibHistorialInclude;

/** Lo que se trae para la consulta pública (Pro y Express). */
export const INCLUIR_PUBLICADO = {
  archivos: { select: { clave: true, nombre: true, tamanoBytes: true } },
  etiquetas: {
    where: { etiqueta: { activa: true } },
    select: { etiqueta: { select: { id: true, nombre: true, slug: true } } },
  },
} satisfies Prisma.BibDocumentoInclude;

export type PublicadoDb = Prisma.BibDocumentoGetPayload<{ include: typeof INCLUIR_PUBLICADO }>;

export type DocumentoDb = Prisma.BibDocumentoGetPayload<{ include: typeof INCLUIR_DOCUMENTO }>;
export type HistorialDb = Prisma.BibHistorialGetPayload<{ include: typeof INCLUIR_HISTORIAL }>;

type UsuarioDb = { id: string; nombre: string; apellido: string; rol: string };

export function aUsuarioResumen(u: UsuarioDb): UsuarioResumen {
  return {
    id: u.id,
    nombre: `${u.nombre} ${u.apellido}`.trim(),
    rol: u.rol.toLowerCase() as RolBiblioteca,
  };
}

export function aDocumento(doc: DocumentoDb): DocumentoBiblioteca {
  const archivos: Partial<Record<ClaveArchivo, ArchivoDocumento>> = {};
  for (const a of doc.archivos) {
    archivos[deClaveDb(a.clave)] = {
      nombre: a.nombre,
      tamano: a.tamanoBytes,
      tipoMime: a.tipoMime,
      subidoEn: a.subidoAt.toISOString(),
    };
  }
  return {
    id: doc.id,
    tipo_documento: deTipoDb(doc.tipoDocumento),
    estado_flujo: deEstadoDb(doc.estadoFlujo),
    version: doc.version,
    titulo: doc.titulo,
    campos: (doc.campos ?? {}) as Record<string, ValorCampo>,
    indexacion: {
      tema_principal: doc.temaPrincipal,
      otros_temas: doc.otrosTemas,
      categorias: doc.categorias,
      etiquetas: doc.etiquetas.map((e) => e.etiquetaId),
      resumen_descriptivo: doc.resumenDescriptivo,
      resumen_corto: doc.resumenCorto,
      palabra_clave: doc.palabraClave,
    },
    no_legible: doc.noLegible,
    legible_ocr: doc.legibleOcr,
    archivos,
    motivo_rechazo: doc.motivoRechazo,
    motivo_despublicacion: doc.motivoDespublicacion,
    despublicado_at: doc.despublicadoAt?.toISOString() ?? null,
    archivos_eliminados_at: doc.archivosEliminadosAt?.toISOString() ?? null,
    archivos_se_borran_el:
      doc.estadoFlujo === 'DESPUBLICADO' && doc.despublicadoAt && !doc.archivosEliminadosAt
        ? (fechaBorradoOcultos(doc.despublicadoAt)?.toISOString() ?? null)
        : null,
    creado_por: aUsuarioResumen(doc.creadoPor),
    actualizado_por: aUsuarioResumen(doc.actualizadoPor),
    created_at: doc.createdAt.toISOString(),
    updated_at: doc.updatedAt.toISOString(),
    publicado_at: doc.publicadoAt?.toISOString() ?? null,
  };
}

export function aEvento(h: HistorialDb): EventoHistorial {
  return {
    id: h.id,
    documento_id: h.documentoId,
    version: h.version,
    accion: deAccionDb(h.accion),
    estado_anterior: h.estadoAnterior ? deEstadoDb(h.estadoAnterior) : null,
    estado_nuevo: deEstadoDb(h.estadoNuevo),
    motivo: h.motivo,
    cambios: (h.cambios ?? []) as unknown as CambioCampo[],
    // El rol con el que actuó, no el que tiene hoy. Sin usuario: lo hizo el sistema.
    usuario:
      h.usuario && h.rol
        ? { ...aUsuarioResumen(h.usuario), rol: h.rol.toLowerCase() as RolBiblioteca }
        : null,
    created_at: h.createdAt.toISOString(),
  };
}

/** `sinOcr`: Express solo muestra el documento; la versión con OCR es de Pro. */
export function aPublicado(doc: PublicadoDb, { sinOcr = false } = {}): DocumentoPublicado {
  const campos = (doc.campos ?? {}) as Record<string, ValorCampo>;
  const corto = campos.titulo_corto ?? campos.titulo_breve;
  const archivos: DocumentoPublicado['archivos'] = {};
  for (const a of doc.archivos) {
    if (sinOcr && a.clave === 'OCR') continue;
    archivos[deClaveDb(a.clave)] = { nombre: a.nombre, tamano: a.tamanoBytes };
  }
  return {
    id: doc.id,
    tipo_documento: deTipoDb(doc.tipoDocumento),
    titulo: doc.titulo,
    titulo_corto: typeof corto === 'string' && corto.trim() ? corto : doc.titulo,
    version: doc.version,
    campos,
    indexacion: {
      tema_principal: doc.temaPrincipal,
      otros_temas: doc.otrosTemas,
      categorias: doc.categorias,
      etiquetas: doc.etiquetas.map((e) => e.etiqueta),
      resumen_descriptivo: doc.resumenDescriptivo,
      resumen_corto: doc.resumenCorto,
      palabra_clave: doc.palabraClave,
    },
    no_legible: doc.noLegible,
    archivos,
    publicado_at: doc.publicadoAt?.toISOString() ?? null,
  };
}
