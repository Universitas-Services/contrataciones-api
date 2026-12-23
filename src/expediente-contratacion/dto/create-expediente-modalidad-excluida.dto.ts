import { CAUSALES_ME } from '../../modalidades-excluidas/causales';
import {
  IsIn,
  IsEnum,
  IsNumber,
  IsPositive,
  IsString,
  IsOptional,
  IsDateString,
  IsUUID,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TipoContratacion } from '@prisma/client';
import { TopeObjeto } from './tope-objeto';

export class CreateExpedienteModalidadExcluidaDto {
  @ApiProperty({ enum: CAUSALES_ME })
  @IsIn(CAUSALES_ME, { message: 'Seleccione una causal válida del artículo 5.' })
  causalProcedenciaMe: string;

  @ApiProperty({ description: 'Objeto de la contratación' })
  @IsString()
  @TopeObjeto()
  descripcionObjeto: string;

  @ApiProperty({ description: 'Nomenclatura del proceso' })
  @IsString()
  codigoNomenclatura: string;

  @ApiProperty({ enum: TipoContratacion, description: 'Tipo: BIENES, SERVICIOS u OBRAS' })
  @IsEnum(TipoContratacion)
  tipoContratacion: TipoContratacion;

  @ApiProperty({ description: 'Monto estimado en bolívares' })
  @IsNumber()
  @IsPositive()
  montoEstimadoBs: number;

  @ApiProperty({ description: 'Monto equivalente en dólares' })
  @IsNumber()
  @IsPositive()
  montoEstimadoDolar: number;

  @ApiProperty({ description: 'Valor base de UCAU usado para el cálculo' })
  @IsNumber()
  @IsPositive()
  valorUcauBase: number;

  @ApiPropertyOptional({ description: 'ID de la Unidad Contratante; debe ser del mismo ente' })
  @IsUUID()
  @IsOptional()
  unidadContratanteId?: string;

  @ApiPropertyOptional({ description: 'Lo que vale 1 UCAU en Bs.', example: 40 })
  @IsNumber()
  @IsPositive()
  @IsOptional()
  valorUcau?: number;

  @ApiProperty({ description: 'Tasa referencial del BCV', required: false })
  @IsOptional()
  @IsNumber()
  @IsPositive()
  tasaReferencialBcv?: number;

  @ApiProperty({ description: 'Fecha del acta de inicio', example: '2026-03-31', required: false })
  @IsOptional()
  @IsDateString()
  fechaActaInicio?: string;
}
