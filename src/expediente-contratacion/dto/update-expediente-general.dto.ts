import { CAUSALES_ME } from '../../modalidades-excluidas/causales';
import {
  IsIn,
  IsEnum,
  IsNumber,
  IsPositive,
  IsString,
  IsOptional,
  IsDateString,
  IsBoolean,
  IsUUID,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { TipoContratacion, ModalidadSeleccion } from '@prisma/client';
import { TopeObjeto } from './tope-objeto';

export class UpdateExpedienteGeneralDto {
  @ApiPropertyOptional({ enum: CAUSALES_ME })
  @IsOptional()
  @IsIn(CAUSALES_ME, { message: 'Seleccione una causal válida del artículo 5.' })
  causalProcedenciaMe?: string;

  // --- DATOS BÁSICOS (EXPEDIENTE) ---
  @ApiPropertyOptional({ description: 'Objeto de la contratación' })
  @IsString()
  @IsOptional()
  @TopeObjeto()
  descripcionObjeto?: string;

  @ApiPropertyOptional({ description: 'Nomenclatura del proceso' })
  @IsString()
  @IsOptional()
  codigoNomenclatura?: string;

  // --- DATOS DE LA MODALIDAD ---
  @ApiPropertyOptional({ enum: TipoContratacion, description: 'Tipo de Obras, Bienes o Servicios' })
  @IsEnum(TipoContratacion)
  @IsOptional()
  tipoContratacion?: TipoContratacion;

  @ApiPropertyOptional({ description: 'Monto estimado en bolívares' })
  @IsNumber()
  @IsPositive()
  @IsOptional()
  montoEstimadoBs?: number;

  @ApiPropertyOptional({ description: 'Monto equivalente en dólares' })
  @IsNumber()
  @IsPositive()
  @IsOptional()
  montoEstimadoDolar?: number;

  @ApiPropertyOptional({ description: 'Valor base de UCAU usado para el cálculo' })
  @IsNumber()
  @IsPositive()
  @IsOptional()
  valorUcauBase?: number;

  @ApiPropertyOptional({ description: 'Lo que vale 1 UCAU en Bs.', example: 40 })
  @IsNumber()
  @IsPositive()
  @IsOptional()
  valorUcau?: number;

  @ApiPropertyOptional({
    enum: ModalidadSeleccion,
    description: 'Modalidad sugerida confirmada por el usuario',
  })
  @IsEnum(ModalidadSeleccion)
  @IsOptional()
  modalidadSeleccion?: ModalidadSeleccion;

  // --- ACTORES DEL EXPEDIENTE ---
  @ApiPropertyOptional({ description: 'ID de la Máxima Autoridad' })
  @IsString()
  @IsOptional()
  autoridadId?: string;

  @ApiPropertyOptional({ description: 'ID de la Comisión de Contrataciones' })
  @IsString()
  @IsOptional()
  comisionId?: string;

  @ApiPropertyOptional({ description: 'ID de la Unidad Usuaria' })
  @IsString()
  @IsOptional()
  unidadUsuariaId?: string;

  @ApiPropertyOptional({ description: 'ID de la Unidad Contratante; debe ser del mismo ente' })
  @IsUUID()
  @IsOptional()
  unidadContratanteId?: string;

  @ApiPropertyOptional({
    description:
      'Indica si el firmante seleccionado para este expediente es el Delegado en vez del Principal',
  })
  @IsBoolean()
  @IsOptional()
  autoridadFirmaComoDelegado?: boolean;

  // --- FECHA BASE DEL CRONOGRAMA ---
  @ApiPropertyOptional({
    description:
      'Fecha central del cronograma (Llamado a Participar). Ingresarla recalculará el cronograma.',
    example: '2026-03-02',
  })
  @IsDateString()
  @IsOptional()
  fechaLlamadoParticipar?: string;

  // --- TASA REFERENCIAL BCV ---
  @ApiPropertyOptional({ description: 'Tasa referencial del BCV' })
  @IsNumber()
  @IsPositive()
  @IsOptional()
  tasaReferencialBcv?: number;

  // --- FECHA ACTA INICIO ---
  @ApiPropertyOptional({ description: 'Fecha del acta de inicio', example: '2026-03-31' })
  @IsDateString()
  @IsOptional()
  fechaActaInicio?: string;
}
