import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { NormativaGlobalService } from './normativa-global.service';
import { ClausulasGenericasService } from './clausulas-genericas.service';
import { DocumentosEjemploService } from '../documentos-ejemplo/documentos-ejemplo.service';
import { CreateDocumentoEjemploDto } from '../documentos-ejemplo/dto/documento-ejemplo.dto';
import { CreateNormativaGlobalDto } from './dto/normativa.dto';
import { Fase1Service } from '../fase1/fase1.service';

const usuario = { id: 'u1', rol: 'UNIVERSITAS' } as never;
const filtroCd = {
  AND: [
    {
      OR: [{ modalidades: { isEmpty: true } }, { modalidades: { has: 'CONTRATACION_DIRECTA' } }],
    },
  ],
};

function prismaFalso(tabla: string, fila: Record<string, unknown>) {
  const modelo = {
    count: jest.fn().mockResolvedValue(1),
    findMany: jest.fn().mockResolvedValue([fila]),
    findFirst: jest.fn().mockResolvedValue(fila),
    findUnique: jest.fn().mockResolvedValue(null),
    create: jest.fn(({ data }) => Promise.resolve({ ...fila, ...data })),
    update: jest.fn(({ data }) => Promise.resolve({ ...fila, ...data })),
    aggregate: jest.fn().mockResolvedValue({ _max: { orden: 3 } }),
  };
  return {
    modelo,
    prisma: {
      [tabla]: modelo,
      universitas: { findFirst: jest.fn().mockResolvedValue({ id: 'univ' }) },
    } as never,
  };
}

describe('catálogos de UNIVERSITAS por modalidad', () => {
  describe('normativa global', () => {
    const fila = { id: 'n1', textoNormativaCompleto: 'Ley', modalidades: [] };

    it('filtra el listado por modalidad y sin ella trae todo', async () => {
      const { prisma, modelo } = prismaFalso('normativaGlobal', fila);
      const service = new NormativaGlobalService(prisma);
      await service.findAll({ modalidad: 'CONTRATACION_DIRECTA' });
      expect(modelo.findMany.mock.calls[0][0].where).toMatchObject(filtroCd);
      await service.findAll({});
      expect(modelo.findMany.mock.calls[1][0].where.AND).toBeUndefined();
    });

    it('guarda la lista de modalidades, vacía si no llega', async () => {
      const { prisma, modelo } = prismaFalso('normativaGlobal', fila);
      const service = new NormativaGlobalService(prisma);
      await service.create(
        {
          textoNormativaCompleto: 'Ley',
          modalidades: ['CONTRATACION_DIRECTA', 'CONCURSO_ABIERTO'],
        },
        usuario,
      );
      expect(modelo.create.mock.calls[0][0].data.modalidades).toEqual([
        'CONCURSO_ABIERTO',
        'CONTRATACION_DIRECTA',
      ]);
      await service.create({ textoNormativaCompleto: 'Ley' }, usuario);
      expect(modelo.create.mock.calls[1][0].data.modalidades).toEqual([]);
    });

    it('rechaza una modalidad bloqueada', async () => {
      const { prisma } = prismaFalso('normativaGlobal', fila);
      const service = new NormativaGlobalService(prisma);
      await expect(
        service.update('n1', { modalidades: ['CONCURSO_CERRADO'] }, usuario),
      ).rejects.toThrow(BadRequestException);
    });

    it('el DTO valida que cada modalidad exista', async () => {
      const dto = plainToInstance(CreateNormativaGlobalDto, {
        textoNormativaCompleto: 'Ley',
        modalidades: ['CONTRATACION_DIRECTA', 'OTRA'],
      });
      const errores = await validate(dto);
      expect(errores.map((e) => e.property)).toEqual(['modalidades']);
    });
  });

  describe('cláusulas genéricas', () => {
    const fila = {
      id: 'c1',
      tituloClausulaGenerica: 'Objeto',
      cuerpoClausulaGenerica: 'Texto',
      modalidades: ['CONTRATACION_DIRECTA'],
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const tokens = { validar: () => ({ valido: true, errores: [] }) } as never;

    it('filtra por modalidad y devuelve modalidades y el modalidad antiguo', async () => {
      const { prisma, modelo } = prismaFalso('clausulaGenerica', fila);
      const service = new ClausulasGenericasService(prisma, tokens);
      const r = await service.findAll({ modalidad: 'CONTRATACION_DIRECTA' });
      expect(modelo.findMany.mock.calls[0][0].where).toMatchObject(filtroCd);
      expect(r.data[0]).toMatchObject({
        modalidades: ['CONTRATACION_DIRECTA'],
        modalidad: 'CONTRATACION_DIRECTA',
      });
    });

    it('acepta el modalidad antiguo al crear (GENERAL = todas)', async () => {
      const { prisma, modelo } = prismaFalso('clausulaGenerica', fila);
      const service = new ClausulasGenericasService(prisma, tokens);
      await service.create({ titulo: 'A', cuerpo: 'B', modalidad: 'GENERAL' }, usuario);
      expect(modelo.create.mock.calls[0][0].data.modalidades).toEqual([]);
    });

    it('al editar sin modalidades no las cambia', async () => {
      const { prisma, modelo } = prismaFalso('clausulaGenerica', fila);
      const service = new ClausulasGenericasService(prisma, tokens);
      await service.update('c1', { titulo: 'Nuevo' }, usuario);
      expect(modelo.update.mock.calls[0][0].data).not.toHaveProperty('modalidades');
    });
  });

  it('la Fase 1 solo cuenta como vigente la normativa de la modalidad del expediente', async () => {
    const findMany = jest.fn().mockResolvedValue([{ id: 'n1' }]);
    const prisma = {
      expedienteContratacion: {
        findUnique: jest.fn().mockResolvedValue({
          modalidad: { tipoContratacion: 'BIENES', modalidadSeleccion: 'LICITACION_PUBLICA' },
        }),
      },
      presupuestoItem: { count: jest.fn().mockResolvedValue(1) },
      normativaGlobal: { findMany },
    };
    const servicio = new Fase1Service(prisma as never, { assertAcceso: jest.fn() } as never);
    const contexto = await (
      servicio as unknown as {
        contextoValidacion(id: string): Promise<{ idsNormativaGeneral: Set<string> }>;
      }
    ).contextoValidacion('exp-1');
    expect(findMany.mock.calls[0][0].where).toMatchObject({
      indActivo: true,
      AND: [
        {
          OR: [{ modalidades: { isEmpty: true } }, { modalidades: { has: 'CONCURSO_ABIERTO' } }],
        },
      ],
    });
    expect([...contexto.idsNormativaGeneral]).toEqual(['n1']);
  });

  describe('documentos de ejemplo', () => {
    const fila = { id: 'd1', codigo: 'documento-01', modalidades: [] };

    it('lee modalidades de multipart separadas por comas', async () => {
      const dto = plainToInstance(CreateDocumentoEjemploDto, {
        nombre: 'Guía',
        modalidades: 'CONCURSO_ABIERTO,CONTRATACION_DIRECTA',
      });
      expect(await validate(dto)).toEqual([]);
      expect(dto.modalidades).toEqual(['CONCURSO_ABIERTO', 'CONTRATACION_DIRECTA']);
    });

    it('al editar guarda la lista sin pasar el modalidad antiguo a la tabla', async () => {
      const { prisma, modelo } = prismaFalso('documentoEjemplo', fila);
      const service = new DocumentosEjemploService(prisma, {} as never);
      const r = await service.update('d1', { modalidad: 'CONTRATACION_DIRECTA' }, usuario);
      const data = modelo.update.mock.calls[0][0].data;
      expect(data.modalidades).toEqual(['CONTRATACION_DIRECTA']);
      expect(data).not.toHaveProperty('modalidad');
      expect(r.modalidad).toBe('CONTRATACION_DIRECTA');
    });
  });
});
