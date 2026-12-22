import type { Readable } from 'stream';
import type { TipoDocumento } from '../tipos';

/**
 * Dónde viven los PDF de la Biblioteca. Es una interfaz para poder cambiar de proveedor
 * sin tocar el flujo: `AlmacenamientoLocal` (disco, para desarrollo) y `AlmacenamientoGcs`
 * (bucket de Google Cloud Storage, para staging y producción).
 *
 * Las rutas son relativas al bucket o a la carpeta raíz: `<carpeta>/<idDocumento>/<archivo>.pdf`.
 */
export abstract class AlmacenamientoBiblioteca {
  abstract subir(ruta: string, contenido: Buffer, tipoMime: string): Promise<void>;
  abstract copiar(origen: string, destino: string): Promise<void>;
  /** No falla si el archivo ya no existe. */
  abstract borrar(ruta: string): Promise<void>;
  abstract leer(ruta: string): Promise<{ flujo: Readable; tamano: number }>;
  /** Enlace temporal para ver (inline) o descargar (attachment) el archivo. */
  abstract urlFirmada(ruta: string, opciones: OpcionesEnlace): Promise<string>;
}

export interface OpcionesEnlace {
  descarga: boolean;
  /** Nombre con el que se ofrece el archivo al usuario. */
  nombre: string;
  minutos: number;
}

/** Carpeta de todo lo que está en curaduría: borrador, pendiente, observado. */
export const CARPETA_PENDIENTE = 'pendiente';
/** Carpeta de los despublicados. Se vacía a los BIBLIOTECA_DIAS_OCULTOS días (o nunca). */
export const CARPETA_OCULTOS = 'ocultos';

/** Carpeta de destino de cada macro-tipo al aprobarse (sección 3.1 de la documentación). */
export const CARPETA_POR_TIPO: Record<TipoDocumento, string> = {
  legislacion: 'legislacion',
  legislacion_internacional: 'legislacion-internacional',
  ordenanza: 'ordenanzas',
  instrumento_internacional: 'instrumentos-internacionales',
  sentencia: 'sentencias',
  sentencia_internacional: 'sentencias-internacionales',
  doctrina_administrativa: 'doctrina-administrativa',
  doctrina: 'doctrina',
  otro: 'otros',
};

/** La misma ruta, cambiando solo la carpeta: `pendiente/<id>/x.pdf` → `legislacion/<id>/x.pdf`. */
export function rutaEnCarpeta(carpeta: string, ruta: string): string {
  const resto = ruta.split('/').slice(1).join('/');
  return `${carpeta}/${resto}`;
}

export const carpetaDe = (ruta: string) => ruta.split('/')[0];

/** `Content-Disposition` con el nombre original (acentos incluidos). */
export function disposicion(tipo: 'inline' | 'attachment', nombre: string): string {
  const ascii = nombre.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${tipo}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nombre)}`;
}

/** Minutos de validez de los enlaces firmados (BIBLIOTECA_MINUTOS_ENLACE, 10 por defecto). */
export function minutosEnlace(): number {
  const valor = Number(process.env.BIBLIOTECA_MINUTOS_ENLACE);
  return Number.isFinite(valor) && valor > 0 ? valor : 10;
}

/**
 * Días que un despublicado conserva sus PDF en «ocultos» (BIBLIOTECA_DIAS_OCULTOS, 30 por
 * defecto). `null` con BIBLIOTECA_DIAS_OCULTOS=nunca: los archivos no se borran jamás.
 */
export function diasOcultos(): number | null {
  const crudo = (process.env.BIBLIOTECA_DIAS_OCULTOS ?? '').trim().toLowerCase();
  if (crudo === 'nunca') return null;
  const valor = Number(crudo);
  return crudo !== '' && Number.isFinite(valor) && valor >= 0 ? valor : 30;
}

/** Fecha en que se borrarán los PDF de un despublicado; null si no se borran. */
export function fechaBorradoOcultos(despublicadoAt: Date): Date | null {
  const dias = diasOcultos();
  return dias === null ? null : new Date(despublicadoAt.getTime() + dias * 24 * 60 * 60 * 1000);
}
