import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsISO8601,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Causales del Art. 110 LCP. */
export const CAUSALES_DECAIMIENTO = [
  'NO CONSIGNÓ GARANTÍAS',
  'NO FIRMÓ CONTRATO',
  'RECHAZO EXPRESO',
  'INFORMACIÓN FALSA',
  'RNC NO HABILITADO',
] as const;

/** Texto de cada causal según el documento de Contratación Directa (p. 242-243). */
export const TEXTO_CAUSAL_DECAIMIENTO: Record<(typeof CAUSALES_DECAIMIENTO)[number], string> = {
  'NO CONSIGNÓ GARANTÍAS':
    'la no consignación de las Garantías Contractuales exigidas dentro del plazo perentorio de cinco (05) días hábiles ni la comparecencia a la suscripción del contrato',
  'NO FIRMÓ CONTRATO':
    'la negativa o incomparecencia injustificada a suscribir el contrato definitivo dentro del plazo máximo de ocho (08) días hábiles',
  'RECHAZO EXPRESO':
    'la manifestación expresa de desistimiento o no sostenimiento de la oferta presentada',
  'INFORMACIÓN FALSA':
    'el suministro de información falsa o falta de habilitación vigente ante el Registro Nacional de Contratistas (RNC) para el momento de la firma',
  'RNC NO HABILITADO':
    'el suministro de información falsa o falta de habilitación vigente ante el Registro Nacional de Contratistas (RNC) para el momento de la firma',
};

export function textoCausalDecaimiento(causal: string | null | undefined) {
  return causal
    ? (TEXTO_CAUSAL_DECAIMIENTO[causal as (typeof CAUSALES_DECAIMIENTO)[number]] ?? causal)
    : null;
}

/** Modalidades degradadas del Art. 114 LCP. */
export const MODALIDADES_DEGRADADAS = [
  'Concurso Cerrado (Art. 85 LCP)',
  'Consulta de Precios (Art. 96 LCP)',
  'Contratación Directa (Art. 101.12 LCP)',
] as const;

export class DeclararDecaimientoDto {
  @ApiProperty({ description: 'Adjudicado que incumplió' })
  @IsUUID()
  infractorEvaluacionId!: string;
}

export class DecisionDecaimientoDto {
  @ApiProperty({ enum: ['SUBSIGUIENTE', 'DESIERTO'] })
  @IsEnum(['SUBSIGUIENTE', 'DESIERTO'])
  decision!: 'SUBSIGUIENTE' | 'DESIERTO';
}

export class CertificadoIncumplimientoDto {
  @ApiProperty({
    example: '2026-10-13',
    description: 'Fecha en que se le notificó la adjudicación',
  })
  @IsISO8601()
  fechaNotificacionAdjudicacionIncumplidor!: string;

  @ApiProperty({ example: '2026-10-23' })
  @IsISO8601()
  fechaCertificacionIncumplimiento!: string;

  @ApiProperty({ enum: CAUSALES_DECAIMIENTO })
  @IsEnum(CAUSALES_DECAIMIENTO)
  causalDecaimiento!: (typeof CAUSALES_DECAIMIENTO)[number];

  @ApiPropertyOptional({ description: 'Número de la certificación de incumplimiento' })
  @IsOptional()
  @IsString()
  @MaxLength(50)
  numCertificacionIncumplimiento?: string;

  // ── SUBSIGUIENTE ────────────────────────────────────────────────────
  @ApiPropertyOptional({
    description: 'PARCIAL: lo elige el usuario. TOTAL: lo calcula el backend',
  })
  @IsOptional()
  @IsUUID()
  subsiguienteEvaluacionId?: string;

  @ApiPropertyOptional({ description: 'PARCIAL: renglones que asume el subsiguiente' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  alcanceReadjudicacionParcial?: string;

  @ApiPropertyOptional({ description: 'PARCIAL: monto que se readjudica' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  montoReadjudicadoParcialBs?: number;

  @ApiPropertyOptional({
    description: 'TOTAL: monto que asume el subsiguiente. En CD, si falta, se toma su oferta.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  montoReadjudicadoBs?: number;

  @ApiPropertyOptional({ description: 'Plazo de ejecución del subsiguiente, en días' })
  @IsOptional()
  @IsInt()
  @Min(1)
  plazoEjecucionSubsiguiente?: number;

  @ApiPropertyOptional({
    enum: ['HABILES', 'CONTINUOS'],
    description: 'CD: tipo de días del plazo del subsiguiente. Si no viene, continuos',
  })
  @IsOptional()
  @IsIn(['HABILES', 'CONTINUOS'])
  plazoTipoSubsiguiente?: 'HABILES' | 'CONTINUOS';

  @ApiPropertyOptional({
    description: 'CD: costo de mano de obra del subsiguiente. Obligatorio con fianza laboral',
  })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999999.99)
  montoManoObraSubsiguiente?: number;

  @ApiPropertyOptional({
    description:
      'CD: ordenar la ejecución de la garantía de mantenimiento de la oferta del infractor',
  })
  @IsOptional()
  @IsBoolean()
  aplicaEjecucionGarantiaMantenimiento?: boolean;

  // ── DESIERTO ────────────────────────────────────────────────────────
  @ApiPropertyOptional({ enum: MODALIDADES_DEGRADADAS })
  @IsOptional()
  @IsEnum(MODALIDADES_DEGRADADAS)
  modalidadDegradadaSugerida?: (typeof MODALIDADES_DEGRADADAS)[number];

  @ApiPropertyOptional({ description: 'PARCIAL desierto: renglones que quedan sin adjudicar' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  renglonesAfectadosDecaimiento?: string;
}

export class ResolucionDecaimientoDto {
  @ApiProperty({ example: 'RESOL-045-2026' })
  @IsString()
  @IsNotEmpty()
  numResolucionDecaimiento!: string;

  @ApiProperty({ example: '2026-10-23' })
  @IsISO8601()
  fechaResolucionDecaimiento!: string;
}

export class NotificacionInfractorDto {
  @ApiProperty({ example: 'OF-112-2026' })
  @IsString()
  @IsNotEmpty()
  numOficioNotificacionDecaimiento!: string;

  @ApiProperty({ example: '2026-10-28' })
  @IsISO8601()
  fechaOficioNotificacionDecaimiento!: string;
}

export class NotificacionSubsiguienteDto {
  @ApiProperty({ example: 'NOT-045-2026' })
  @IsString()
  @IsNotEmpty()
  numNotificacionAdjudicacionSubsiguiente!: string;

  @ApiProperty({ example: '2026-10-29' })
  @IsISO8601()
  fechaNotificacionAdjudicacionSubsiguiente!: string;
}

export class CierreDesiertoDto {
  @ApiProperty({ example: 'AVISO-012-2026' })
  @IsString()
  @IsNotEmpty()
  numNotificacionFinProceso!: string;

  @ApiProperty({ example: '2026-10-29' })
  @IsISO8601()
  fechaNotificacionFinProceso!: string;
}
