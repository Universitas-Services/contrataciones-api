import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import type { ClausulaContrato } from '../types/fase4.types';

export class DatosContratoDirectaDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  numeroContrato?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fechaFirma?: string;

  @IsOptional()
  @IsBoolean()
  rncHabilitado?: boolean;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  fechaConsultaRnc?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombreRepresentante?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  cedulaRepresentante?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  cargoRepresentante?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  registroMercantil?: string;

  @IsOptional()
  @IsObject()
  variables?: Record<string, string>;
}

export class GuardarContratoDto {
  @ApiProperty({
    description:
      'Lista ordenada de cláusulas, en el mismo formato que el modelo de contrato de la Fase 1.',
    isArray: true,
    type: Object,
  })
  @IsArray()
  clauses!: ClausulaContrato[];

  @IsOptional()
  @ValidateNested()
  @Type(() => DatosContratoDirectaDto)
  datosDirecta?: DatosContratoDirectaDto;
}
