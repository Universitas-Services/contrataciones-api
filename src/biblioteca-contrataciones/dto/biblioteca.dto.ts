import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  Max,
  ValidateNested,
} from 'class-validator';
import { ESTADOS_FLUJO, TIPOS_DOCUMENTO } from '../tipos';
import type { EstadoFlujo, TipoDocumento, ValorCampo } from '../tipos';

export class IndexacionDto {
  @ApiPropertyOptional({
    example: 'Contrataciones Públicas',
    description: 'Si no se envía, se conserva el que tenga el documento.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  tema_principal?: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  otros_temas: string[];

  @ApiProperty({ type: [String], example: ['Derecho Administrativo'] })
  @IsArray()
  @IsString({ each: true })
  categorias: string[];

  @ApiProperty({ type: [String], description: 'Ids del catálogo de etiquetas.' })
  @IsArray()
  @IsString({ each: true })
  etiquetas: string[];

  @ApiProperty()
  @IsString()
  resumen_descriptivo: string;

  @ApiProperty()
  @IsString()
  resumen_corto: string;

  @ApiProperty({ example: 'Contratación pública, concurso abierto' })
  @IsString()
  @MaxLength(255)
  palabra_clave: string;
}

export class GuardarDocumentoDto {
  @ApiProperty({ enum: TIPOS_DOCUMENTO })
  @IsIn(TIPOS_DOCUMENTO)
  tipo_documento: TipoDocumento;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Campos propios del tipo («Parametrización»).',
    example: { titulo_integro: 'Ley de Contrataciones Públicas', numero_gaceta: '6.154' },
  })
  @IsObject()
  campos: Record<string, ValorCampo>;

  @ApiProperty({ type: IndexacionDto })
  @ValidateNested()
  @Type(() => IndexacionDto)
  indexacion: IndexacionDto;

  @ApiProperty()
  @IsBoolean()
  no_legible: boolean;

  @ApiPropertyOptional({ description: 'Casilla «Legibilidad OCR» del PDF procesado.' })
  @IsOptional()
  @IsBoolean()
  legible_ocr?: boolean | null;

  @ApiPropertyOptional({
    description: 'Obligatorio al editar un documento observado, publicado o despublicado.',
  })
  @IsOptional()
  @IsString()
  motivo?: string;
}

export class RechazarDocumentoDto {
  @ApiProperty({ example: 'El PDF es solo imagen: adjunta la versión con OCR.' })
  @IsString()
  motivo: string;
}

const aEntero = ({ value }: { value: unknown }) =>
  value === undefined || value === '' ? undefined : Number(value);

export class ListarDocumentosQueryDto {
  @ApiPropertyOptional({ enum: ESTADOS_FLUJO })
  @IsOptional()
  @IsIn(ESTADOS_FLUJO)
  estado?: EstadoFlujo;

  @ApiPropertyOptional({ enum: TIPOS_DOCUMENTO })
  @IsOptional()
  @IsIn(TIPOS_DOCUMENTO)
  tipo?: TipoDocumento;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Transform(aEntero)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Transform(aEntero)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

/** Motivo obligatorio para restaurar un despublicado. */
export class RestaurarDocumentoDto {
  @ApiProperty({ example: 'Se despublicó por error; el documento estaba correcto.' })
  @IsString()
  motivo: string;
}

/** Motivo obligatorio para despublicar. */
export class DespublicarDocumentoDto {
  @ApiProperty({ example: 'La ley fue derogada por una reforma posterior.' })
  @IsString()
  motivo: string;
}

export class EnlaceArchivoQueryDto {
  @ApiPropertyOptional({ description: 'true: el enlace descarga el PDF; false: lo muestra.' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  descarga?: boolean;
}

/** Filtros de la consulta pública (Pro y Express). Solo devuelve publicados. */
export class ListarPublicadosQueryDto {
  @ApiPropertyOptional({ enum: TIPOS_DOCUMENTO })
  @IsOptional()
  @IsIn(TIPOS_DOCUMENTO)
  tipo?: TipoDocumento;

  @ApiPropertyOptional({ description: 'Texto en título, palabras clave o resumen.' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Slug de una etiqueta.' })
  @IsOptional()
  @IsString()
  etiqueta?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  categoria?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Transform(aEntero)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 12 })
  @IsOptional()
  @Transform(aEntero)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class ListarEtiquetasQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Transform(aEntero)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Transform(aEntero)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: 'true: devuelve todas las activas, sin paginar.' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '')
  @IsBoolean()
  todas?: boolean;
}

export class NombreEtiquetaDto {
  @ApiProperty({ example: 'Licitación' })
  @IsString()
  @IsNotEmpty()
  nombre: string;
}

export class OpcionCatalogoDto {
  @ApiProperty({ example: 'Tribunal Superior Primero en lo Civil' })
  @IsString()
  @IsNotEmpty()
  valor: string;
}
