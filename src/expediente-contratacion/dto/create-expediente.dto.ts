import { IsString, IsNotEmpty, IsOptional, IsNumber, Min } from 'class-validator';
import { TopeObjeto } from './tope-objeto';

export class CreateExpedienteContratacionDto {
  @IsString()
  @IsNotEmpty()
  comisionId: string;

  @IsString()
  @IsNotEmpty()
  unidadUsuariaId: string;

  @IsString()
  @IsNotEmpty()
  autoridadId: string;

  @IsString()
  @IsNotEmpty()
  @TopeObjeto()
  descripcionObjeto: string;

  @IsString()
  @IsNotEmpty()
  codigoNomenclatura: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  totalPresupuesto?: number;
}
