import { camposVisibles, DEFINICIONES_TIPO, TAMANO_MAXIMO_PDF } from './campos-por-tipo';
import type {
  ClaveArchivo,
  EstadoFlujo,
  IndexacionDocumento,
  TipoDocumento,
  ValorCampo,
} from './tipos';

/**
 * Reglas del flujo de la Biblioteca. Son las mismas de
 * `Gestor-de-Contrataciones-Publicas/src/lib/biblioteca-contrataciones/reglas.ts`: el frontend
 * las usa para guiar la interfaz y el API las vuelve a aplicar.
 */

export interface DocumentoValidable {
  tipo_documento: TipoDocumento;
  campos: Record<string, ValorCampo>;
  indexacion: IndexacionDocumento;
  archivos: Partial<Record<ClaveArchivo, unknown>>;
}

function vacio(valor: ValorCampo | undefined): boolean {
  if (valor === null || valor === undefined) return true;
  if (typeof valor === 'string') return valor.trim() === '';
  if (Array.isArray(valor)) return valor.length === 0;
  if (typeof valor === 'number') return Number.isNaN(valor);
  return false;
}

/** AAAA-MM-DD de un día que existe (31/02 no). */
function esFecha(valor: ValorCampo | undefined): boolean {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().startsWith(valor);
}

/** Errores por campo para «Enviar a revisión» (guardar un borrador no valida nada). */
export function validarParaEnvio(doc: DocumentoValidable): Record<string, string> {
  const errores: Record<string, string> = {};
  const definicion = DEFINICIONES_TIPO[doc.tipo_documento];

  for (const campo of camposVisibles(doc.tipo_documento, doc.campos)) {
    const requerido = campo.requerido || campo.requeridoSi?.(doc.campos);
    const valor = doc.campos[campo.clave];
    if (requerido && vacio(valor)) {
      errores[campo.clave] = `${campo.etiqueta} es obligatorio.`;
      continue;
    }
    if (campo.tipo === 'fecha' && !vacio(valor) && !esFecha(valor)) {
      errores[campo.clave] = `${campo.etiqueta}: escribe la fecha como día/mes/año.`;
    }
    if (campo.tipo === 'numero' && !vacio(valor)) {
      const n = Number(valor);
      if (!Number.isInteger(n) || n <= 0) {
        errores[campo.clave] = `${campo.etiqueta} debe ser un número entero mayor que cero.`;
      }
    }
  }

  if (!doc.archivos.principal) {
    errores['archivo.principal'] = `Adjunta el ${definicion.archivos.principal}.`;
  }

  const ix = doc.indexacion;
  if (ix.categorias.length === 0)
    errores['indexacion.categorias'] = 'Elige al menos una categoría.';
  if (ix.etiquetas.length === 0) errores['indexacion.etiquetas'] = 'Elige al menos una etiqueta.';
  if (!ix.resumen_descriptivo.trim()) {
    errores['indexacion.resumen_descriptivo'] = 'El resumen descriptivo es obligatorio.';
  }
  if (!ix.palabra_clave.trim()) {
    errores['indexacion.palabra_clave'] = 'La palabra clave (SEO) es obligatoria.';
  }
  return errores;
}

/** Mensaje de error del archivo, o null si es un PDF válido. */
export function validarArchivoPdf(archivo: { name: string; size: number; type: string }) {
  const esPdf = archivo.type === 'application/pdf' || /\.pdf$/i.test(archivo.name);
  if (!esPdf) return 'Solo se admiten archivos PDF.';
  if (archivo.size > TAMANO_MAXIMO_PDF) return 'El archivo supera el máximo de 25 MB.';
  return null;
}

/** El curador edita todo menos lo que está en revisión. */
export const puedeEditar = (estado: EstadoFlujo) => estado !== 'pendiente_aprobacion';
/** El despublicado vuelve al flujo cuando el curador lo corrige y lo reenvía. */
export const puedeEnviarARevision = (estado: EstadoFlujo) =>
  estado === 'borrador' || estado === 'observado' || estado === 'despublicado';
export const puedeRevisar = (estado: EstadoFlujo) => estado === 'pendiente_aprobacion';
export const puedeDespublicar = (estado: EstadoFlujo) => estado === 'publicado';
/** Editar algo ya enviado (observado, despublicado) o publicado exige explicar el motivo. */
export const requiereMotivoEdicion = (estado: EstadoFlujo) =>
  estado === 'observado' || estado === 'publicado' || estado === 'despublicado';
/** Reenviar tras una observación o una despublicación es una versión nueva. */
export const subeVersionAlEnviar = (estado: EstadoFlujo) =>
  estado === 'observado' || estado === 'despublicado';

/** Sin mayúsculas ni acentos, para comparar etiquetas y opciones de catálogo. */
export function normalizarTexto(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function slugificar(texto: string): string {
  return normalizarTexto(texto)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const limpiarEspacios = (texto: string) => texto.replace(/\s+/g, ' ').trim();

export const LONGITUD_MAXIMA_ETIQUETA = 80;
