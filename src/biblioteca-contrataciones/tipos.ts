import {
  AccionHistorialBiblioteca,
  ClaveArchivoBiblioteca,
  EstadoFlujoBiblioteca,
  TipoDocumentoBiblioteca,
} from '@prisma/client';

/**
 * Forma pública de la Biblioteca Legal de Contrataciones Públicas: es la misma que usa el
 * frontend (`bibliotecaContrataciones.types.ts`), en snake_case y con los valores en minúscula.
 * Los enums de Prisma van en mayúscula; `mapeo.ts` traduce entre ambos.
 */

export const ESTADOS_FLUJO = [
  'borrador',
  'pendiente_aprobacion',
  'observado',
  'publicado',
  'despublicado',
] as const;
export type EstadoFlujo = (typeof ESTADOS_FLUJO)[number];

export const TIPOS_DOCUMENTO = [
  'legislacion',
  'legislacion_internacional',
  'ordenanza',
  'instrumento_internacional',
  'sentencia',
  'sentencia_internacional',
  'doctrina_administrativa',
  'doctrina',
  'otro',
] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export const CLAVES_ARCHIVO = ['principal', 'ocr', 'traducido'] as const;
export type ClaveArchivo = (typeof CLAVES_ARCHIVO)[number];

export type AccionHistorial =
  | 'creado'
  | 'editado'
  | 'enviado_revision'
  | 'aprobado'
  | 'rechazado'
  | 'publicado'
  | 'despublicado'
  /** El sistema borró los PDF vencidos en «ocultos»; `cambios` guarda qué archivos eran. */
  | 'archivos_eliminados'
  /** El revisor deshizo una despublicación: vuelve a publicado sin otra revisión. */
  | 'restaurado';

export type RolBiblioteca = 'curador' | 'revisor';

export const CATALOGOS = [
  'tipo_instrumento',
  'tipo_corte',
  'paises',
  'ente_emisor_ordenanza',
  'tribunales',
  'tipo_doctrina_administrativa',
  'tipo_doctrina',
  'categorias',
  'idiomas',
  'temas',
] as const;
export type NombreCatalogo = (typeof CATALOGOS)[number];

export type ValorCampo = string | string[] | number | boolean | null;

export interface IndexacionDocumento {
  tema_principal: string;
  otros_temas: string[];
  categorias: string[];
  etiquetas: string[];
  resumen_descriptivo: string;
  resumen_corto: string;
  palabra_clave: string;
}

/** El PDF no trae URL: se pide un enlace firmado y temporal cuando se va a abrir. */
export interface ArchivoDocumento {
  nombre: string;
  tamano: number;
  tipoMime: string;
  subidoEn: string;
}

export interface UsuarioResumen {
  id: string;
  nombre: string;
  rol: RolBiblioteca;
}

export interface DocumentoBiblioteca {
  id: string;
  tipo_documento: TipoDocumento;
  estado_flujo: EstadoFlujo;
  version: number;
  titulo: string;
  campos: Record<string, ValorCampo>;
  indexacion: IndexacionDocumento;
  no_legible: boolean;
  legible_ocr: boolean | null;
  archivos: Partial<Record<ClaveArchivo, ArchivoDocumento>>;
  motivo_rechazo: string | null;
  motivo_despublicacion: string | null;
  despublicado_at: string | null;
  /**
   * Solo en el detalle: true si el revisor puede restaurarlo (despublicado, con sus PDF y sin
   * ediciones desde la despublicación).
   */
  restaurable?: boolean;
  /** Fecha en que se borraron los PDF de un despublicado (venció el plazo de «ocultos»). */
  archivos_eliminados_at: string | null;
  /** Cuándo se borrarán sus PDF si sigue despublicado; null si no aplica o si no se borran. */
  archivos_se_borran_el: string | null;
  creado_por: UsuarioResumen;
  actualizado_por: UsuarioResumen;
  created_at: string;
  updated_at: string;
  publicado_at: string | null;
}

export interface CambioCampo {
  campo: string;
  antes: unknown;
  despues: unknown;
}

export interface EventoHistorial {
  id: string;
  documento_id: string;
  version: number;
  accion: AccionHistorial;
  estado_anterior: EstadoFlujo | null;
  estado_nuevo: EstadoFlujo;
  motivo: string | null;
  cambios: CambioCampo[];
  /** null cuando actuó el sistema. */
  usuario: UsuarioResumen | null;
  created_at: string;
}

export interface Etiqueta {
  id: string;
  nombre: string;
  slug: string;
  activa: boolean;
  documentos: number;
  created_at: string;
}

export interface OpcionCatalogo {
  valor: string;
  personalizada?: boolean;
}

/** Lo que ven los usuarios de Pro y Express: sin historial, motivos ni datos de curaduría. */
export interface DocumentoPublicado {
  id: string;
  tipo_documento: TipoDocumento;
  titulo: string;
  titulo_corto: string;
  version: number;
  campos: Record<string, ValorCampo>;
  indexacion: Omit<IndexacionDocumento, 'etiquetas'> & {
    etiquetas: { id: string; nombre: string; slug: string }[];
  };
  no_legible: boolean;
  archivos: Partial<Record<ClaveArchivo, { nombre: string; tamano: number }>>;
  publicado_at: string | null;
}

export interface Paginado<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// --- Traducción entre la forma pública (minúscula) y los enums de Prisma (mayúscula) -------

export const aEstadoDb = (e: EstadoFlujo) => e.toUpperCase() as EstadoFlujoBiblioteca;
export const aTipoDb = (t: TipoDocumento) => t.toUpperCase() as TipoDocumentoBiblioteca;
export const aClaveDb = (c: ClaveArchivo) => c.toUpperCase() as ClaveArchivoBiblioteca;
export const aAccionDb = (a: AccionHistorial) => a.toUpperCase() as AccionHistorialBiblioteca;

export const deEstadoDb = (e: EstadoFlujoBiblioteca) => e.toLowerCase() as EstadoFlujo;
export const deTipoDb = (t: TipoDocumentoBiblioteca) => t.toLowerCase() as TipoDocumento;
export const deClaveDb = (c: ClaveArchivoBiblioteca) => c.toLowerCase() as ClaveArchivo;
export const deAccionDb = (a: AccionHistorialBiblioteca) => a.toLowerCase() as AccionHistorial;
