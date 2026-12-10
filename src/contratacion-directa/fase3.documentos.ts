import { BadRequestException } from '@nestjs/common';
import type { DocumentoFase3DirectaDto, TipoDocumentoFase3Directa } from './fase3.dto';

/** Lo último que se escribió en un documento de la Fase 3 (OBS-56). */
export interface UltimosDatosDocumento {
  numero: string;
  fecha: string;
  datos?: DocumentoFase3DirectaDto;
}

/**
 * Lo escrito en los documentos emitidos, por tipo (y por adjudicado en las notificaciones),
 * para precargar el formulario cuando un cambio de dictamen obliga a emitirlos de nuevo.
 */
export function ultimosDatosDe(
  documentos: Pick<
    DocumentoEmitidoFase3Directa,
    'tipo' | 'evaluacionId' | 'numero' | 'fecha' | 'datos'
  >[],
): Record<string, UltimosDatosDocumento> {
  return Object.fromEntries(
    documentos.map((d) => [
      d.evaluacionId ? `${d.tipo}:${d.evaluacionId}` : d.tipo,
      { numero: d.numero, fecha: d.fecha, ...(d.datos && { datos: d.datos }) },
    ]),
  );
}

export interface SeccionDocumentoDirecta {
  titulo: string;
  lineas: string[];
}

export interface DocumentoEmitidoFase3Directa {
  id: string;
  tipo: TipoDocumentoFase3Directa | 'informe-desierto' | 'resolucion-desierto' | 'notificacion-fin';
  evaluacionId?: string;
  numero: string;
  fecha: string;
  /** Resolución: fecha de notificación de la adjudicación. */
  fechaNotificacion?: string;
  /** Desierto: causal 2 o 3. */
  causal?: number;
  sentido?: 'FAVORABLE' | 'NO_FAVORABLE';
  secciones: SeccionDocumentoDirecta[];
  datos?: DocumentoFase3DirectaDto;
  acuseId?: string;
  acuseMime?: string;
  fechaEfectiva?: string;
}

export const TITULOS_FASE3_DIRECTA: Record<TipoDocumentoFase3Directa, string> = {
  informe: 'Informe de Verificación y Recomendación',
  remision: 'Oficio de Remisión del Expediente a la Comisión de Contrataciones',
  opinion: 'Informe de Opinión Técnica de la Comisión de Contrataciones',
  resolucion: 'Acto Motivado de Resolución de Adjudicación',
  notificacion: 'Oficio de Notificación de Adjudicación',
};

export const PREFIJO_DOCUMENTO_FASE3_DIRECTA = 'DIRECTA_F3_';

export function formatoAcuse(archivo: Express.Multer.File) {
  const binario = archivo.buffer;
  if (binario.subarray(0, 5).toString() === '%PDF-')
    return { mimeType: 'application/pdf', extension: 'pdf' };
  if (binario.subarray(0, 3).equals(Buffer.from([255, 216, 255])))
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  if (binario.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { mimeType: 'image/png', extension: 'png' };
  }
  throw new BadRequestException('El acuse debe ser PDF, PNG o JPEG.');
}

export function documentosFase3Directa(value: unknown): DocumentoEmitidoFase3Directa[] {
  return Array.isArray(value) ? (value as DocumentoEmitidoFase3Directa[]) : [];
}

export function avisoAdjudicacionDirecta(
  documentos: DocumentoEmitidoFase3Directa[],
  evaluacionId: string,
) {
  return documentos.find((d) => d.tipo === 'notificacion' && d.evaluacionId === evaluacionId);
}
