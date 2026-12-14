import { BadRequestException } from '@nestjs/common';
import {
  filtroModalidad,
  listaDeModalidades,
  modalidadCatalogoDeExpediente,
  modalidadesDesdeDto,
  modalidadLegada,
} from './modalidad-catalogo.util';

describe('modalidad de los catálogos de UNIVERSITAS', () => {
  it('filtra por lo que aplica a todas o incluye la modalidad', () => {
    expect(filtroModalidad('CONTRATACION_DIRECTA')).toEqual({
      AND: [
        {
          OR: [
            { modalidades: { isEmpty: true } },
            { modalidades: { has: 'CONTRATACION_DIRECTA' } },
          ],
        },
      ],
    });
    expect(filtroModalidad(undefined)).toEqual({});
    expect(filtroModalidad('GENERAL')).toEqual({});
  });

  it('traduce la modalidad del expediente', () => {
    expect(modalidadCatalogoDeExpediente('LICITACION_PUBLICA')).toBe('CONCURSO_ABIERTO');
    expect(modalidadCatalogoDeExpediente('ADJUDICACION_DIRECTA')).toBe('CONTRATACION_DIRECTA');
    expect(modalidadCatalogoDeExpediente('CONSULTA_PRECIOS')).toBe('CONSULTA_PRECIOS');
    expect(modalidadCatalogoDeExpediente(null)).toBeNull();
  });

  it('arma la lista desde modalidades o desde el modalidad antiguo', () => {
    expect(modalidadesDesdeDto({ modalidades: [] })).toEqual([]);
    expect(
      modalidadesDesdeDto({
        modalidades: ['CONTRATACION_DIRECTA', 'CONCURSO_ABIERTO', 'CONCURSO_ABIERTO'],
      }),
    ).toEqual(['CONCURSO_ABIERTO', 'CONTRATACION_DIRECTA']);
    expect(modalidadesDesdeDto({ modalidad: 'GENERAL' })).toEqual([]);
    expect(modalidadesDesdeDto({ modalidad: 'CONTRATACION_DIRECTA' })).toEqual([
      'CONTRATACION_DIRECTA',
    ]);
    // modalidades manda sobre el campo antiguo
    expect(
      modalidadesDesdeDto({ modalidades: ['CONCURSO_ABIERTO'], modalidad: 'CONTRATACION_DIRECTA' }),
    ).toEqual(['CONCURSO_ABIERTO']);
    expect(modalidadesDesdeDto({})).toBeUndefined();
  });

  it('rechaza las modalidades que aún no están habilitadas', () => {
    expect(() => modalidadesDesdeDto({ modalidades: ['CONCURSO_CERRADO'] })).toThrow(
      BadRequestException,
    );
    expect(() => modalidadesDesdeDto({ modalidad: 'CONSULTA_PRECIOS' })).toThrow(
      'Consulta de Precios aún no está habilitada',
    );
  });

  it('devuelve el modalidad antiguo para los fronts que aún lo leen', () => {
    expect(modalidadLegada([])).toBe('GENERAL');
    expect(modalidadLegada(['CONTRATACION_DIRECTA'])).toBe('CONTRATACION_DIRECTA');
    expect(modalidadLegada(['CONCURSO_ABIERTO', 'CONTRATACION_DIRECTA'])).toBe('GENERAL');
  });

  it('lee modalidades de multipart: repetida, con comas, JSON o vacía', () => {
    expect(listaDeModalidades(['CONCURSO_ABIERTO', 'CONTRATACION_DIRECTA'])).toEqual([
      'CONCURSO_ABIERTO',
      'CONTRATACION_DIRECTA',
    ]);
    expect(listaDeModalidades('CONCURSO_ABIERTO, CONTRATACION_DIRECTA')).toEqual([
      'CONCURSO_ABIERTO',
      'CONTRATACION_DIRECTA',
    ]);
    expect(listaDeModalidades('["CONTRATACION_DIRECTA"]')).toEqual(['CONTRATACION_DIRECTA']);
    expect(listaDeModalidades('')).toEqual([]);
    expect(listaDeModalidades('[]')).toEqual([]);
    expect(listaDeModalidades(undefined)).toBeUndefined();
  });
});
