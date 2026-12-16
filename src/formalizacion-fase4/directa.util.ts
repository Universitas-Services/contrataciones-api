import { BadRequestException } from '@nestjs/common';
import {
  avisoAdjudicacionDirecta,
  documentosFase3Directa,
} from '../contratacion-directa/fase3.documentos';
import { cedula } from '../contratacion-directa/documentos/fase1-documentos.mapper';
import type { DatosContratoDirectaDto } from './dto/contrato.dto';
import { corchetesAPildoras, extraerTokenIds } from './pildoras.util';
import { IDS_BLOQUES } from './bloques-contrato';
import { rangoPrelacion } from './prelacion-fase4.util';
import { fechaLarga } from './tokens-contrato.resolver';
import { formatDateToSpanishLong, formatToDDMMYYYY } from '../common/utils/date-formatter.util';
import type { ClausulaContrato } from './types/fase4.types';

export function fechaDirecta(value?: string): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < '1900-01-01') return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || !date.toISOString().startsWith(value) ? null : date;
}

export function notificacionEfectivaDirecta(
  documentos: unknown,
  evaluacionId: string,
  ciclos: {
    subsiguienteEvaluacionId: string | null;
    acuseSubsiguienteDirectaId: string | null;
    fechaEfectivaSubsiguienteDirecta: Date | null;
  }[],
): Date | null {
  const ultima = ciclos.findLast((c) => c.subsiguienteEvaluacionId === evaluacionId);
  if (ultima)
    return ultima.acuseSubsiguienteDirectaId ? ultima.fechaEfectivaSubsiguienteDirecta : null;
  const aviso = avisoAdjudicacionDirecta(documentosFase3Directa(documentos), evaluacionId);
  if (!aviso) return null;
  // «Día cero» de la Fase 4: la recepción del acuse si ya se cargó; si no, la fecha del
  // oficio de notificación (micromódulo 3.3), que queda en blanco para la firma física.
  return fechaDirecta(aviso.acuseId ? aviso.fechaEfectiva : aviso.fecha);
}

/** El oficio de notificación de la Fase 3 está emitido pero aún sin acuse firmado. */
export function acusePendienteDirecta(documentos: unknown, evaluacionId: string): boolean {
  const aviso = avisoAdjudicacionDirecta(documentosFase3Directa(documentos), evaluacionId);
  return !!aviso && !aviso.acuseId;
}

export function datosContratoDirecta(value: unknown): DatosContratoDirectaDto {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as DatosContratoDirectaDto)
    : {};
}

function limpiarVariables(variables: DatosContratoDirectaDto['variables']) {
  const registro = Object.create(null) as Record<string, string>;
  const entradas = Object.entries(variables ?? {});
  if (entradas.length > 200)
    throw new BadRequestException('El contrato contiene demasiadas variables.');
  for (const [k, v] of entradas) {
    if (!/^[a-z][a-z0-9_]{0,119}$/.test(k) || typeof v !== 'string' || v.length > 2000) {
      throw new BadRequestException(
        'Las variables del contrato deben ser textos válidos de hasta 2000 caracteres.',
      );
    }
    if (v.trim()) registro[k] = v.trim();
  }
  return registro;
}

export function prepararDatosContratoDirecta(dto: DatosContratoDirectaDto) {
  for (const value of [dto.fechaFirma, dto.fechaConsultaRnc]) {
    if (value && !fechaDirecta(value))
      throw new BadRequestException('Indique una fecha válida para el contrato.');
  }
  return {
    numeroContrato: dto.numeroContrato?.trim() || null,
    fechaFirma: dto.fechaFirma ?? null,
    rncHabilitado: dto.rncHabilitado ?? null,
    fechaConsultaRnc: dto.fechaConsultaRnc ?? null,
    nombreRepresentante: dto.nombreRepresentante?.trim() || null,
    cedulaRepresentante: dto.cedulaRepresentante?.trim() || null,
    cargoRepresentante: dto.cargoRepresentante?.trim() || null,
    registroMercantil: dto.registroMercantil?.trim() || null,
    variables: limpiarVariables(dto.variables),
  };
}

export function tokensContratoDirecta(
  base: Record<string, string | null>,
  datos: DatosContratoDirectaDto,
): Record<string, string | null> {
  const tokens: Record<string, string | null> = { ...datos.variables, ...base };
  // El modelo genérico contiene datos sin rellenar. Sus valores manuales se
  // aplican solo cuando no existe un valor autoritativo del expediente.
  for (const [id, valor] of Object.entries(datos.variables ?? {})) {
    if (!base[id]) tokens[id] = valor;
  }
  for (const [id, valor] of Object.entries(base)) {
    if (id.endsWith('_au_au') && valor) {
      tokens[`${id.slice(0, -6)}_cd`] = valor;
    }
  }
  const firma = fechaDirecta(datos.fechaFirma);
  const rnc = fechaDirecta(datos.fechaConsultaRnc);
  return {
    ...tokens,
    monto_fiel_cumplimiento_numeros_cd: base.monto_garantia_fiel_cumplimiento_numeros_au_au ?? null,
    monto_fiel_cumplimiento_letras_cd: base.monto_garantia_fiel_cumplimiento_letras_au_au ?? null,
    num_contrato_cd: datos.numeroContrato ?? null,
    fec_suscripcion_contrato_cd: firma ? fechaLarga(firma) : null,
    // El cierre del contrato dice "a los 20 días del mes de noviembre del año 2026".
    fec_suscripcion_contrato_texto_cd: firma ? formatDateToSpanishLong(firma) : null,
    confirma_rnc_habilitado_firma_cd: datos.rncHabilitado ? 'Habilitado' : null,
    fec_consulta_rnc_firma_cd: rnc ? fechaLarga(rnc) : null,
    representante_contratista_au_au:
      datos.nombreRepresentante ?? tokens.representante_contratista_au_au ?? null,
    cedula_representante_au_au: datos.cedulaRepresentante
      ? cedula(datos.cedulaRepresentante)
      : (tokens.cedula_representante_au_au ?? null),
    registro_mercantil_au_au: datos.registroMercantil ?? tokens.registro_mercantil_au_au ?? null,
    nombre_rep_legal_adjudicado_cd: datos.nombreRepresentante ?? null,
    cedula_rep_legal_adjudicado_cd: datos.cedulaRepresentante
      ? cedula(datos.cedulaRepresentante)
      : null,
    cargo_rep_legal_adjudicado_cd: datos.cargoRepresentante ?? null,
    datos_registro_mercantil_adjudicado_cd: datos.registroMercantil ?? null,
  };
}

const PILDORA_NUM_CONTRATO =
  '<span class="contract-pill" data-token-id="num_contrato_cd">[NÚMERO OFICIAL DEL CONTRATO CD]</span>';

const PILDORA_TIPO_PLAZO =
  '<span class="contract-pill" data-token-id="tipo_plazo_cd">[TIPO DE DÍAS DEL PLAZO CD]</span>';

/**
 * Ajustes de las cláusulas genéricas al contrato de CD, también en los modelos ya guardados:
 * - "este Contrato N° {código del procedimiento}" cita el número del contrato (OBS-66);
 * - "días (hábiles/continuos)" lleva el tipo de días del plazo adjudicado.
 */
export function numeroDeContratoEnClausula(html: string): string {
  return corchetesAPildoras(html)
    .replace(/días\s*\(hábiles\/continuos\)/gi, `días ${PILDORA_TIPO_PLAZO}`)
    .replace(
      /(Contrato\s+N[°º]\s*)<span\b[^>]*data-token-id=["'](?:cod_)?nomenclatura_proceso_(?:au_au|cd)["'][^>]*>[\s\S]*?<\/span>/gi,
      `$1${PILDORA_NUM_CONTRATO}`,
    )
    .replace(
      /(Contrato\s+N[°º]\s*)\{cod_nomenclatura_proceso_(?:au_au|cd)\}/gi,
      `$1${PILDORA_NUM_CONTRATO}`,
    );
}

/**
 * El front de CD guarda algunas variables con sufijo `_cd` (evento_inicio_plazo_cd) y las
 * cláusulas genéricas las marcan con `_au_au`: son el mismo dato y se completan entre sí (N7).
 */
export function tokensConAliasDirecta(
  tokens: Record<string, string | null>,
): Record<string, string | null> {
  const completos = { ...tokens };
  for (const [id, valor] of Object.entries(tokens)) {
    if (!valor?.trim()) continue;
    const par = id.endsWith('_cd')
      ? id.replace(/_cd$/, '_au_au')
      : id.endsWith('_au_au')
        ? id.replace(/_au_au$/, '_cd')
        : null;
    if (par && !completos[par]?.trim()) completos[par] = valor;
  }
  return completos;
}

export function variablesContratoDirecta(
  clauses: ClausulaContrato[],
  tokens: Record<string, string | null>,
): string[] {
  // Una variable operativa marcada en el modelo debe resolverse antes de emitir.
  // Los campos identificativos se muestran en su grupo estructurado.
  const identificacion = new Set([
    'num_contrato_cd',
    'fec_suscripcion_contrato_cd',
    'confirma_rnc_habilitado_firma_cd',
    'fec_consulta_rnc_firma_cd',
    'nombre_rep_legal_adjudicado_cd',
    'cedula_rep_legal_adjudicado_cd',
    'cargo_rep_legal_adjudicado_cd',
    'datos_registro_mercantil_adjudicado_cd',
  ]);
  const completos = tokensConAliasDirecta(tokens);
  // Los bloques de garantías no son preguntas: se arman con la tarjeta de Aspectos Generales
  // (Misael 14-12 veía «retencion fiel cumplimiento» y «modelo anticipo contrato» por llenar).
  return [...new Set(clauses.flatMap((c) => extraerTokenIds(c.cuerpoHtml ?? '')))].filter(
    (id) => !completos[id]?.trim() && !identificacion.has(id) && !IDS_BLOQUES.has(id),
  );
}

export function exigirContratoDirectaCompleto(
  datos: DatosContratoDirectaDto,
  fechaNotificacion: Date | null,
  faltantes: string[],
  limiteFirma: Date | null = null,
) {
  const firma = fechaDirecta(datos.fechaFirma);
  const consulta = fechaDirecta(datos.fechaConsultaRnc);
  if (!fechaNotificacion)
    throw new BadRequestException('Falta la notificación de la adjudicación.');
  if (!datos.numeroContrato || !firma)
    throw new BadRequestException('Indique el número y la fecha de firma.');
  if (datos.rncHabilitado !== true || !consulta) {
    throw new BadRequestException(
      'Confirme la habilitación en el RNC y la fecha de consulta. Si no está habilitado, tramite el decaimiento.',
    );
  }
  if (firma < fechaNotificacion) {
    throw new BadRequestException(
      `La fecha de suscripción no puede ser anterior a la notificación (${formatToDDMMYYYY(fechaNotificacion)}).`,
    );
  }
  // Lapso de 8 días hábiles del Art. 117 LCP: vencido, corresponde el decaimiento.
  if (limiteFirma && firma > limiteFirma) {
    throw new BadRequestException(
      `La fecha de suscripción no puede ser posterior al límite de firma (${formatToDDMMYYYY(limiteFirma)}).`,
    );
  }
  if (consulta < fechaNotificacion || consulta > firma) {
    throw new BadRequestException(
      'La consulta del RNC debe estar entre la notificación de la adjudicación y la suscripción.',
    );
  }
  if (
    !datos.nombreRepresentante ||
    !datos.cedulaRepresentante ||
    !datos.cargoRepresentante ||
    !datos.registroMercantil
  ) {
    throw new BadRequestException(
      'Confirme nombre, cédula, cargo y registro mercantil de la representación.',
    );
  }
  if (faltantes.length)
    throw new BadRequestException(`Complete las variables del contrato: ${faltantes.join(', ')}.`);
  // MAN-39: la garantía post-ejecución exige un lapso mayor que 0 (Arts. 116.5 y 149 LCP).
  for (const id of ['lapso_minimo_garantia_post_cd', 'lapso_minimo_garantia_post_au_au']) {
    const valor = datos.variables?.[id]?.trim();
    if (valor && !(Number.parseInt(valor, 10) > 0)) {
      throw new BadRequestException(
        'El lapso mínimo de la garantía post-ejecución debe ser un número entero mayor que 0.',
      );
    }
  }
}

export function reservasDirectaParcial(
  dictamenes: unknown,
  infractorId: string,
  ciclos: {
    infractorEvaluacionId: string;
    subsiguienteEvaluacionId: string | null;
    decision: string | null;
  }[],
): Set<string> {
  const actuales = new Map<string, string[][]>();
  if (!dictamenes || typeof dictamenes !== 'object' || Array.isArray(dictamenes)) return new Set();
  const datos = dictamenes as Record<string, { adjudicado?: boolean; reservas?: string[] }>;
  for (const [id, dictamen] of Object.entries(datos)) {
    if (dictamen.adjudicado) actuales.set(id, [dictamen.reservas ?? []]);
  }
  for (const ciclo of ciclos) {
    const lotes = actuales.get(ciclo.infractorEvaluacionId) ?? [];
    actuales.delete(ciclo.infractorEvaluacionId);
    if (ciclo.decision === 'SUBSIGUIENTE' && ciclo.subsiguienteEvaluacionId) {
      actuales.set(ciclo.subsiguienteEvaluacionId, [
        ...(actuales.get(ciclo.subsiguienteEvaluacionId) ?? []),
        ...lotes,
      ]);
    }
  }
  // Un único adjudicatario subsiguiente debe poder asumir todos los lotes liberados.
  const lotes = actuales.get(infractorId) ?? [];
  return new Set(
    (lotes.at(0) ?? []).filter((id) => lotes.every((reservas) => reservas.includes(id))),
  );
}

export function enPrelacionDirecta(posicion: string | null) {
  return rangoPrelacion(posicion) <= 3;
}
