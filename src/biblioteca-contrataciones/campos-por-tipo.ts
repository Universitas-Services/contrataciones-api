/**
 * COPIA de `Gestor-de-Contrataciones-Publicas/src/lib/biblioteca-contrataciones/camposPorTipo.ts`.
 * El frontend arma el formulario con estas definiciones y el API valida con las mismas: si se
 * cambia un campo, hay que cambiarlo en los dos repositorios.
 */
import type { NombreCatalogo, TipoDocumento, ValorCampo } from './tipos';

/**
 * Definición declarativa del bloque «Parametrización» de cada macrotipo (sección 6 de la
 * especificación). El formulario y la validación se generan a partir de aquí: para cambiar un
 * campo se toca solo este archivo.
 */

export type TipoCampo =
  | 'texto'
  | 'textarea'
  | 'fecha'
  | 'numero'
  /** Lista fija de opciones. */
  | 'select'
  /** Opciones de un catálogo del API; con `permiteAgregar` muestra «[+] Agregar». */
  | 'catalogo'
  | 'catalogo_multi'
  /** Estado y municipio vienen del API territorial (SDK de Universitas). */
  | 'estado'
  | 'municipio'
  /** Varios valores libres (p. ej. autores). */
  | 'lista';

export interface CampoDef {
  clave: string;
  etiqueta: string;
  tipo: TipoCampo;
  requerido?: boolean;
  opciones?: readonly string[];
  catalogo?: NombreCatalogo;
  permiteAgregar?: boolean;
  placeholder?: string;
  ayuda?: string;
  /** Ocupa toda la fila del formulario. */
  completo?: boolean;
  /** El campo solo aplica (y solo se valida) cuando devuelve true. */
  visibleSi?: (campos: Record<string, ValorCampo>) => boolean;
  /** Requerido solo cuando devuelve true (además de `requerido`). */
  requeridoSi?: (campos: Record<string, ValorCampo>) => boolean;
}

export interface ArchivosTipo {
  /** Rótulo del PDF principal. */
  principal: string;
  /** Admite el PDF con OCR cuando el principal no es legible (siempre opcional). */
  ocr: boolean;
  /** Admite el PDF traducido (opcional). */
  traducido: boolean;
}

export interface DefinicionTipo {
  tipo: TipoDocumento;
  numero: string;
  nombre: string;
  descripcion: string;
  campos: CampoDef[];
  archivos: ArchivosTipo;
  /** Categorías que se proponen por defecto al elegir el tipo. */
  categoriasPorDefecto?: string[];
}

export const TIPOS_NORMA_NACIONAL = [
  'Ley especial',
  'Ley orgánica',
  'Ley ordinaria',
  'Código',
  'Decreto ley',
  'Reglamento',
  'Norma general',
  'Ley constitucional',
  'Resolución',
  'Providencia',
  'Decreto',
] as const;

export const TIPOS_TRIBUNAL = [
  'Tribunal Supremo de Justicia',
  'Cortes de lo Contencioso Administrativo',
  'Corte de Apelaciones',
  'Tribunales Nacionales',
  'Tribunales Superiores',
  'Tribunales de Primera Instancia',
  'Tribunales de Municipio',
] as const;

export const SALAS_TSJ = [
  'Sala Plena',
  'Sala Constitucional',
  'Sala Político-Administrativa',
  'Sala Electoral',
  'Sala de Casación Civil',
  'Sala de Casación Penal',
  'Sala de Casación Social',
] as const;

const TSJ = TIPOS_TRIBUNAL[0];
const TRIBUNAL_MUNICIPIO = 'Tribunales de Municipio';

const esTSJ = (c: Record<string, ValorCampo>) => c.tipo_tribunal === TSJ;
const conTribunalNoTSJ = (c: Record<string, ValorCampo>) =>
  Boolean(c.tipo_tribunal) && c.tipo_tribunal !== TSJ;

const titulos = (corto = 'titulo_corto', etiquetaCorto = 'Título corto'): CampoDef[] => [
  {
    clave: 'titulo_integro',
    etiqueta: 'Título íntegro',
    tipo: 'texto',
    requerido: true,
    completo: true,
  },
  { clave: corto, etiqueta: etiquetaCorto, tipo: 'texto', requerido: true, completo: true },
];

export const DEFINICIONES_TIPO: Record<TipoDocumento, DefinicionTipo> = {
  legislacion: {
    tipo: 'legislacion',
    numero: '6.1',
    nombre: 'Legislación',
    descripcion: 'Leyes, decretos, reglamentos y demás normas nacionales o estadales.',
    archivos: { principal: 'PDF de la Gaceta', ocr: true, traducido: false },
    campos: [
      {
        clave: 'tipo_norma_nacional',
        etiqueta: 'Tipo de norma',
        tipo: 'select',
        opciones: TIPOS_NORMA_NACIONAL,
        requerido: true,
      },
      {
        clave: 'ambito_territorial',
        etiqueta: 'Ámbito territorial',
        tipo: 'select',
        opciones: ['Nacional', 'Estadal'],
        requerido: true,
      },
      ...titulos(),
      { clave: 'ente_emisor', etiqueta: 'Ente emisor', tipo: 'texto', requerido: true },
      {
        clave: 'fecha_publicacion',
        etiqueta: 'Fecha de publicación',
        tipo: 'fecha',
        requerido: true,
      },
      {
        clave: 'numero_gaceta',
        etiqueta: 'N° de gaceta',
        tipo: 'texto',
        requerido: true,
        placeholder: 'Ej. 6.154',
      },
    ],
  },
  legislacion_internacional: {
    tipo: 'legislacion_internacional',
    numero: '6.2',
    nombre: 'Legislación internacional',
    descripcion: 'Normas de otros países, para derecho comparado.',
    archivos: { principal: 'PDF de la norma', ocr: true, traducido: true },
    categoriasPorDefecto: ['Derecho comparado'],
    campos: [
      { clave: 'tipo_norma', etiqueta: 'Tipo de norma', tipo: 'texto', requerido: true },
      {
        clave: 'pais',
        etiqueta: 'País',
        tipo: 'catalogo',
        catalogo: 'paises',
        permiteAgregar: true,
        requerido: true,
      },
      ...titulos(),
      { clave: 'ente_emisor', etiqueta: 'Ente emisor', tipo: 'texto', requerido: true },
      {
        clave: 'fecha_publicacion',
        etiqueta: 'Fecha de publicación',
        tipo: 'fecha',
        requerido: true,
      },
      {
        clave: 'datos_publicacion',
        etiqueta: 'Datos de publicación',
        tipo: 'texto',
        requerido: true,
        placeholder: 'Boletín, diario oficial, número…',
      },
    ],
  },
  ordenanza: {
    tipo: 'ordenanza',
    numero: '6.3',
    nombre: 'Ordenanzas',
    descripcion: 'Ordenanzas municipales.',
    archivos: { principal: 'PDF de la Gaceta municipal', ocr: true, traducido: false },
    campos: [
      {
        clave: 'ente_emisor',
        etiqueta: 'Ente emisor',
        tipo: 'catalogo',
        catalogo: 'ente_emisor_ordenanza',
        permiteAgregar: true,
        requerido: true,
      },
      ...titulos(),
      { clave: 'estado', etiqueta: 'Estado', tipo: 'estado', requerido: true },
      { clave: 'municipio', etiqueta: 'Municipio', tipo: 'municipio', requerido: true },
      {
        clave: 'fecha_publicacion',
        etiqueta: 'Fecha de publicación',
        tipo: 'fecha',
        requerido: true,
      },
      { clave: 'numero_gaceta', etiqueta: 'N° de gaceta', tipo: 'texto', requerido: true },
    ],
  },
  instrumento_internacional: {
    tipo: 'instrumento_internacional',
    numero: '6.4',
    nombre: 'Instrumentos internacionales',
    descripcion: 'Pactos, convenciones, cartas y declaraciones.',
    archivos: { principal: 'PDF del instrumento', ocr: true, traducido: true },
    campos: [
      {
        clave: 'tipo_instrumento',
        etiqueta: 'Tipo de instrumento',
        tipo: 'catalogo',
        catalogo: 'tipo_instrumento',
        permiteAgregar: true,
      },
      ...titulos(),
      {
        clave: 'organismo_emisor',
        etiqueta: 'Organismo emisor',
        tipo: 'texto',
        requerido: true,
      },
      {
        clave: 'fecha_publicacion',
        etiqueta: 'Fecha de publicación',
        tipo: 'fecha',
        requerido: true,
      },
      { clave: 'depositario', etiqueta: 'Depositario', tipo: 'texto' },
      { clave: 'numero', etiqueta: 'Número', tipo: 'texto' },
      { clave: 'siglas', etiqueta: 'Siglas', tipo: 'texto' },
      { clave: 'lugar_adopcion', etiqueta: 'Lugar de adopción', tipo: 'texto' },
      { clave: 'fecha_adopcion', etiqueta: 'Fecha de adopción', tipo: 'fecha' },
      { clave: 'fecha_firma', etiqueta: 'Fecha de firma', tipo: 'fecha' },
      { clave: 'fecha_ratificacion', etiqueta: 'Fecha de ratificación', tipo: 'fecha' },
      { clave: 'fecha_entrada_vigor', etiqueta: 'Fecha de entrada en vigor', tipo: 'fecha' },
      {
        clave: 'estados_partes',
        etiqueta: 'Estados partes',
        tipo: 'catalogo_multi',
        catalogo: 'paises',
        permiteAgregar: true,
        completo: true,
      },
      {
        clave: 'idiomas_oficiales',
        etiqueta: 'Idiomas oficiales',
        tipo: 'catalogo_multi',
        catalogo: 'idiomas',
        permiteAgregar: true,
        completo: true,
      },
      { clave: 'instrumento_principal', etiqueta: 'Instrumento principal', tipo: 'texto' },
      { clave: 'numero_decision', etiqueta: 'N° de decisión', tipo: 'texto' },
    ],
  },
  sentencia: {
    tipo: 'sentencia',
    numero: '6.5',
    nombre: 'Sentencias',
    descripcion: 'Jurisprudencia de tribunales venezolanos.',
    archivos: { principal: 'PDF de la sentencia', ocr: true, traducido: false },
    campos: [
      {
        clave: 'tipo_tribunal',
        etiqueta: 'Tipo de tribunal',
        tipo: 'select',
        opciones: TIPOS_TRIBUNAL,
        requerido: true,
      },
      {
        clave: 'sala',
        etiqueta: 'Sala',
        tipo: 'select',
        opciones: SALAS_TSJ,
        requerido: true,
        visibleSi: esTSJ,
      },
      { clave: 'magistrado', etiqueta: 'Magistrado ponente', tipo: 'texto', visibleSi: esTSJ },
      {
        clave: 'estado',
        etiqueta: 'Estado',
        tipo: 'estado',
        requerido: true,
        visibleSi: conTribunalNoTSJ,
      },
      {
        clave: 'municipio',
        etiqueta: 'Municipio',
        tipo: 'municipio',
        requerido: true,
        visibleSi: (c) => c.tipo_tribunal === TRIBUNAL_MUNICIPIO,
      },
      {
        clave: 'tribunal',
        etiqueta: 'Tribunal',
        tipo: 'catalogo',
        catalogo: 'tribunales',
        permiteAgregar: true,
        requerido: true,
        visibleSi: conTribunalNoTSJ,
        completo: true,
      },
      { clave: 'caso', etiqueta: 'Caso', tipo: 'texto', requerido: true, completo: true },
      {
        clave: 'titulo_corto',
        etiqueta: 'Título corto',
        tipo: 'texto',
        requerido: true,
        completo: true,
      },
      { clave: 'fecha', etiqueta: 'Fecha', tipo: 'fecha' },
      { clave: 'numero_sentencia', etiqueta: 'N° de sentencia', tipo: 'texto' },
      { clave: 'numero_expediente', etiqueta: 'N° de expediente', tipo: 'texto' },
      { clave: 'partes', etiqueta: 'Partes', tipo: 'texto', requerido: true },
      { clave: 'materia', etiqueta: 'Materia', tipo: 'texto', requerido: true },
      {
        clave: 'decision',
        etiqueta: 'Decisión',
        tipo: 'textarea',
        requerido: true,
        completo: true,
      },
    ],
  },
  sentencia_internacional: {
    tipo: 'sentencia_internacional',
    numero: '6.6',
    nombre: 'Sentencias internacionales',
    descripcion: 'Jurisprudencia de cortes extranjeras o internacionales.',
    archivos: { principal: 'PDF de la sentencia', ocr: true, traducido: true },
    campos: [
      {
        clave: 'tipo_corte',
        etiqueta: 'Tipo de corte',
        tipo: 'catalogo',
        catalogo: 'tipo_corte',
        permiteAgregar: true,
        requerido: true,
      },
      {
        clave: 'organismo_internacional',
        etiqueta: 'Organismo internacional',
        tipo: 'texto',
        requerido: true,
      },
      { clave: 'sala', etiqueta: 'Sala', tipo: 'texto' },
      {
        clave: 'pais',
        etiqueta: 'País',
        tipo: 'catalogo',
        catalogo: 'paises',
        permiteAgregar: true,
        requerido: true,
      },
      { clave: 'caso', etiqueta: 'Caso', tipo: 'texto', requerido: true, completo: true },
      {
        clave: 'titulo_breve',
        etiqueta: 'Título breve',
        tipo: 'texto',
        requerido: true,
        completo: true,
      },
      { clave: 'demandante', etiqueta: 'Demandante', tipo: 'texto', requerido: true },
      { clave: 'demandado', etiqueta: 'Demandado', tipo: 'texto', requerido: true },
      { clave: 'fecha', etiqueta: 'Fecha', tipo: 'fecha' },
      { clave: 'numero_sentencia', etiqueta: 'N° de sentencia', tipo: 'texto' },
      { clave: 'numero_expediente', etiqueta: 'N° de expediente', tipo: 'texto' },
    ],
  },
  doctrina_administrativa: {
    tipo: 'doctrina_administrativa',
    numero: '6.7',
    nombre: 'Doctrina administrativa',
    descripcion: 'Memorandos, providencias y resoluciones de órganos administrativos.',
    archivos: { principal: 'PDF del documento', ocr: true, traducido: false },
    campos: [
      {
        clave: 'tipo',
        etiqueta: 'Tipo',
        tipo: 'catalogo',
        catalogo: 'tipo_doctrina_administrativa',
        permiteAgregar: true,
        requerido: true,
      },
      { clave: 'ente_emisor', etiqueta: 'Ente emisor', tipo: 'texto', requerido: true },
      ...titulos(),
      { clave: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', requerido: true },
      {
        clave: 'numero_documento',
        etiqueta: 'N° de documento',
        tipo: 'texto',
        requerido: true,
      },
      { clave: 'asunto', etiqueta: 'Asunto', tipo: 'textarea', requerido: true, completo: true },
    ],
  },
  doctrina: {
    tipo: 'doctrina',
    numero: '6.8',
    nombre: 'Doctrina',
    descripcion: 'Libros, artículos, ponencias e investigaciones.',
    archivos: { principal: 'PDF de la obra', ocr: true, traducido: false },
    campos: [
      {
        clave: 'tipo_doctrina',
        etiqueta: 'Tipo de doctrina',
        tipo: 'catalogo',
        catalogo: 'tipo_doctrina',
        permiteAgregar: true,
        requerido: true,
      },
      ...titulos(),
      {
        clave: 'autores',
        etiqueta: 'Autores',
        tipo: 'lista',
        requerido: true,
        completo: true,
        ayuda: 'Escribe un nombre y pulsa Enter para agregarlo.',
      },
      { clave: 'isbn', etiqueta: 'ISBN', tipo: 'texto' },
      { clave: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', requerido: true },
      {
        clave: 'edicion_volumenes',
        etiqueta: 'Edición / volúmenes',
        tipo: 'texto',
        requerido: true,
      },
      { clave: 'editorial', etiqueta: 'Editorial', tipo: 'texto', requerido: true },
      {
        clave: 'numero_paginas',
        etiqueta: 'N° de páginas',
        tipo: 'numero',
        requerido: true,
      },
      { clave: 'numero_tomos', etiqueta: 'N° de tomos', tipo: 'numero' },
      { clave: 'tomo', etiqueta: 'Tomo', tipo: 'texto' },
    ],
  },
  otro: {
    tipo: 'otro',
    numero: '6.9',
    nombre: 'Otro',
    descripcion: 'Documentos que no encajan en los demás tipos.',
    archivos: { principal: 'PDF del documento', ocr: true, traducido: false },
    campos: [
      {
        clave: 'tipo_documento_otro',
        etiqueta: 'Tipo de documento',
        tipo: 'texto',
        requerido: true,
      },
      {
        clave: 'ambito',
        etiqueta: 'Ámbito',
        tipo: 'select',
        opciones: ['Nacional', 'Internacional'],
        requerido: true,
      },
      ...titulos(),
      { clave: 'ente_emisor', etiqueta: 'Ente emisor', tipo: 'texto', requerido: true },
      { clave: 'fecha', etiqueta: 'Fecha', tipo: 'fecha', requerido: true },
      {
        clave: 'datos_publicacion',
        etiqueta: 'Datos de publicación',
        tipo: 'texto',
        requerido: true,
        completo: true,
      },
    ],
  },
};

export const LISTA_TIPOS = Object.values(DEFINICIONES_TIPO);

export function nombreTipo(tipo: TipoDocumento): string {
  return DEFINICIONES_TIPO[tipo].nombre;
}

/** Campos que aplican con los valores actuales (respeta `visibleSi`). */
export function camposVisibles(
  tipo: TipoDocumento,
  campos: Record<string, ValorCampo>,
): CampoDef[] {
  return DEFINICIONES_TIPO[tipo].campos.filter((c) => !c.visibleSi || c.visibleSi(campos));
}

/** Título que identifica al documento en listados. */
export function tituloDocumento(campos: Record<string, ValorCampo>): string {
  const candidato =
    campos.titulo_integro || campos.caso || campos.titulo_corto || campos.titulo_breve;
  return typeof candidato === 'string' && candidato.trim() ? candidato.trim() : 'Sin título';
}

export const TAMANO_MAXIMO_PDF = 25 * 1024 * 1024;
