import { IsDateString, IsOptional, Matches, ValidateNested } from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const MENSAJE_DIA = '$property debe tener el formato AAAA-MM-DD';

/** Hitos propios del cronograma de Contratación Directa, en orden cronológico. */
export class HitosDirectaDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DIA, { message: MENSAJE_DIA })
  fecEnvioInvitacionCd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DIA, { message: MENSAJE_DIA })
  fecRecepcionOfertaCd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DIA, { message: MENSAJE_DIA })
  fecLimiteAdjudicacionCd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DIA, { message: MENSAJE_DIA })
  fecLimiteNotificacionCd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DIA, { message: MENSAJE_DIA })
  fecLimiteGarantiasCd?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(DIA, { message: MENSAJE_DIA })
  fecLimiteFirmaContratoCd?: string;
}

export const HITOS_DIRECTA: readonly (keyof HitosDirectaDto)[] = [
  'fecEnvioInvitacionCd',
  'fecRecepcionOfertaCd',
  'fecLimiteAdjudicacionCd',
  'fecLimiteNotificacionCd',
  'fecLimiteGarantiasCd',
  'fecLimiteFirmaContratoCd',
];

/**
 * Valida que cada hito sea una fecha de calendario y que no preceda al anterior.
 * Devuelve un objeto plano, listo para la columna JSON.
 */
export function leerHitosDirecta(hitos: HitosDirectaDto): Record<string, string> {
  const resultado: Record<string, string> = {};
  let anterior: { campo: string; fecha: string } | null = null;
  for (const campo of HITOS_DIRECTA) {
    const fecha = hitos[campo];
    if (!fecha) continue;
    const dia = new Date(`${fecha}T00:00:00.000Z`);
    if (Number.isNaN(dia.getTime()) || !dia.toISOString().startsWith(fecha))
      throw new BadRequestException(`hitosDirecta.${campo} debe ser una fecha válida`);
    if (anterior && fecha < anterior.fecha)
      throw new BadRequestException(
        `hitosDirecta.${campo} no puede ser anterior a hitosDirecta.${anterior.campo}`,
      );
    resultado[campo] = fecha;
    anterior = { campo, fecha };
  }
  return resultado;
}

export class UpdateCronogramaExpedienteDto {
  @ApiProperty() @IsDateString() fechaLlamadoParticipar: string;
  @ApiProperty() @IsDateString() fechaInicioDisponibilidadPliego: string;
  @ApiProperty() @IsDateString() fechaFinDisponibilidadPliego: string;
  @ApiProperty() @IsDateString() fechaSolicitudAclaratorias: string;
  @ApiProperty() @IsDateString() fechaRespuestaAclaratorias: string;
  @ApiProperty() @IsDateString() fechaModificacionPliego: string;
  @ApiProperty() @IsDateString() fechaActoRecepcionAperturaSobres: string;
  @ApiProperty() @IsDateString() fechaLimiteEvaluacion: string;
  @ApiProperty() @IsDateString() fechaLimiteAdjudicacion: string;
  @ApiProperty() @IsDateString() fechaLimiteNotificacion: string;
  @ApiProperty() @IsDateString() fechaLimiteGarantias: string;
  @ApiProperty() @IsDateString() fechaLimiteFirmaContrato: string;

  /** Solo Contratación Directa: hitos propios, con los nombres del front. */
  @ApiPropertyOptional({ type: HitosDirectaDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => HitosDirectaDto)
  hitosDirecta?: HitosDirectaDto;
}
