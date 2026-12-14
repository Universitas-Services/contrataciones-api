import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsArray, IsIn, IsOptional } from 'class-validator';

const MODALIDAD_SIMPLE = ['GENERAL', 'CONCURSO_ABIERTO', 'CONTRATACION_DIRECTA'];

/**
 * Campo `modalidad` de un solo valor, en desuso en los catálogos de
 * UNIVERSITAS. Se sigue aceptando mientras los fronts pasan a `modalidades`.
 */
export function ModalidadEnDesuso() {
  return applyDecorators(
    ApiPropertyOptional({
      enum: MODALIDAD_SIMPLE,
      deprecated: true,
      description: 'En desuso: usar `modalidades`. GENERAL = todas.',
    }),
    IsOptional(),
    IsIn(MODALIDAD_SIMPLE, {
      message: 'modalidad debe ser GENERAL, CONCURSO_ABIERTO o CONTRATACION_DIRECTA',
    }),
  );
}
import { listaDeModalidades, MODALIDADES_CATALOGO } from '../modalidad-catalogo.util';

/**
 * Campo `modalidades` de los catálogos de UNIVERSITAS. Lista vacía = todas.
 * Por ahora solo se aceptan CONCURSO_ABIERTO y CONTRATACION_DIRECTA; las demás
 * responden 400 hasta que se habiliten.
 */
export function CampoModalidades() {
  return applyDecorators(
    ApiPropertyOptional({
      enum: MODALIDADES_CATALOGO,
      isArray: true,
      example: ['CONCURSO_ABIERTO', 'CONTRATACION_DIRECTA'],
      description:
        'Modalidades a las que aplica. Vacía = todas. Habilitadas por ahora: CONCURSO_ABIERTO ' +
        'y CONTRATACION_DIRECTA. En multipart se acepta repetida, separada por comas o en JSON.',
    }),
    IsOptional(),
    Transform(({ value }) => listaDeModalidades(value)),
    IsArray({ message: 'modalidades debe ser una lista' }),
    IsIn(MODALIDADES_CATALOGO, {
      each: true,
      message: `Cada modalidad debe ser una de: ${MODALIDADES_CATALOGO.join(', ')}`,
    }),
  );
}
