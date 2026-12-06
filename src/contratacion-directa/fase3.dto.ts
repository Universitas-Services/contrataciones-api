import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CaracterDirectaDto {
  @IsIn(['TOTAL', 'PARCIAL'])
  caracter!: 'TOTAL' | 'PARCIAL';
}

export class DictamenDirectaDto {
  @IsBoolean()
  adjudicado!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  causaNoAdjudicacion?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2000)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  itemIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  reservas?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(50, { each: true })
  partidas?: string[];

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(9999999999999.99)
  montoBs?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(36500)
  plazoDias?: number;

  /** Tipo de días del plazo; si no viene, los documentos dicen "días continuos". */
  @IsOptional()
  @IsIn(['HABILES', 'CONTINUOS'])
  plazoTipo?: 'HABILES' | 'CONTINUOS';

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(9999999999999.99)
  manoObraBs?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  validacionGarantia?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  cumplimientoTecnico?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  capacidadOperativa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  justificacionMonto?: string;

  /** Ruta B: estado del RNC verificado al dictaminar. Si no viene, se usa el de la Fase 2. */
  @IsOptional()
  @IsIn(['HABILITADO', 'EN_TRAMITE'])
  rnc?: 'HABILITADO' | 'EN_TRAMITE';
}

export type TipoDocumentoFase3Directa =
  | 'informe'
  | 'remision'
  | 'opinion'
  | 'resolucion'
  | 'notificacion';

export const TIPOS_DOCUMENTO_FASE3_DIRECTA: readonly TipoDocumentoFase3Directa[] = [
  'informe',
  'remision',
  'opinion',
  'resolucion',
  'notificacion',
];

export class DocumentoFase3DirectaDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  numero!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha!: string;

  @IsOptional()
  @IsUUID()
  evaluacionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  analisisPrecios?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  justificacionEmergencia?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  motivoDesiertoParcial?: string;

  @IsOptional()
  @IsIn(['FAVORABLE', 'NO_FAVORABLE'])
  sentido?: 'FAVORABLE' | 'NO_FAVORABLE';

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  motivacion?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1500)
  justificacionApartamiento?: string;

  /** Solo en la resolución: fecha de notificación de la adjudicación (ancla de la Fase 4). */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fechaNotificacion?: string;
}

export class AcuseFase3DirectaDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fecha!: string;
}

export class DesiertoFase3DirectaDto {
  /** Causal del desierto: 2 (ofertas rechazadas) o 3 (perjuicio al contratante). */
  @IsOptional()
  @IsInt()
  @IsIn([2, 3])
  causal?: 2 | 3;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  motivacion!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  numeroInforme!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fechaInforme!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  numeroResolucion!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fechaResolucion!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  numeroNotificacion!: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fechaNotificacion!: string;
}
