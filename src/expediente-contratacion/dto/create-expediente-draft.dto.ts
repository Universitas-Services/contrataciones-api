import { IsEnum, IsNumber, IsPositive, IsString, IsOptional, IsDateString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TipoContratacion, ModalidadSeleccion } from '@prisma/client';
import { TopeObjeto } from './tope-objeto';

export class CreateExpedienteDraftDto {
  // Datos del Expediente
  @ApiProperty({ description: 'Objeto de la contratación' })
  @IsString()
  @TopeObjeto()
  descripcionObjeto: string;

  @ApiProperty({ description: 'Nomenclatura del proceso' })
  @IsString()
  codigoNomenclatura: string;

  // Datos de la Modalidad
  @ApiProperty({ enum: TipoContratacion, description: 'Tipo de Obras, Bienes o Servicios' })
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

  @ApiPropertyOptional({ description: 'Lo que vale 1 UCAU en Bs.', example: 40 })
  @IsNumber()
  @IsPositive()
  @IsOptional()
  valorUcau?: number;

  @ApiProperty({
    enum: ModalidadSeleccion,
    description: 'Modalidad sugerida confirmada por el usuario',
  })
  @IsEnum(ModalidadSeleccion)
  modalidadSeleccion: ModalidadSeleccion;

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
