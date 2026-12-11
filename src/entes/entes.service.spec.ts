import { Test, TestingModule } from '@nestjs/testing';
import { EntesService } from './entes.service';
import { PrismaService } from '../database/prisma.service';
import { NotFoundException } from '@nestjs/common';

import { ManualesService } from '../manuales/manuales.service';

describe('EntesService', () => {
  let service: EntesService;

  const mockPrismaService = {
    entePublico: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    usuario: {
      create: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
    },
    supervisorAsignacion: {
      findMany: jest.fn(),
    },
  };

  const mockManualesService = {
    marcarManualDesactualizado: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EntesService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: ManualesService, useValue: mockManualesService },
      ],
    }).compile();

    service = module.get<EntesService>(EntesService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('findAll', () => {
    it('debe retornar todos los Entes para UNIVERSITAS', async () => {
      const mockUser = { id: 'user-id', rol: 'UNIVERSITAS', enteId: undefined };
      const mockEntes = [
        { id: 'ente-1', nombre: 'Alcaldía A', siglas: 'AA', rif: 'G-123' },
        { id: 'ente-2', nombre: 'Ministerio B', siglas: 'MB', rif: 'G-456' },
      ];

      mockPrismaService.entePublico.findMany.mockResolvedValue(mockEntes);

      const result = await service.findAll(mockUser);

      expect(result).toEqual(mockEntes);
      expect(mockPrismaService.entePublico.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { deletedAt: null },
        }),
      );
    });

    it('debe retornar solo Entes asignados para SUPERVISOR', async () => {
      const mockUser = { id: 'supervisor-id', rol: 'SUPERVISOR', enteId: undefined };
      const mockAsignaciones = [{ enteId: 'ente-1' }, { enteId: 'ente-2' }];
      const mockEntes = [
        { id: 'ente-1', nombre: 'Alcaldía A' },
        { id: 'ente-2', nombre: 'Ministerio B' },
      ];

      mockPrismaService.supervisorAsignacion.findMany.mockResolvedValue(mockAsignaciones);
      mockPrismaService.entePublico.findMany.mockResolvedValue(mockEntes);

      const result = await service.findAll(mockUser);

      expect(result).toEqual(mockEntes);
      expect(mockPrismaService.supervisorAsignacion.findMany).toHaveBeenCalledWith({
        where: { supervisorId: mockUser.id },
        select: { enteId: true },
      });
    });

    it('debe retornar solo su Ente para roles de Ente (ADMIN_ENTE, EJECUTOR)', async () => {
      const mockUser = { id: 'user-id', rol: 'ADMIN_ENTE', enteId: 'ente-1' };
      const mockEntes = [{ id: 'ente-1', nombre: 'Mi Ente' }];

      mockPrismaService.entePublico.findMany.mockResolvedValue(mockEntes);

      const result = await service.findAll(mockUser);

      expect(result).toEqual(mockEntes);
      expect(mockPrismaService.entePublico.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: mockUser.enteId,
            deletedAt: null,
          }),
        }),
      );
    });
  });

  describe('findOne', () => {
    it('debe retornar un Ente por ID', async () => {
      const mockEnte = {
        id: 'ente-uuid',
        nombre: 'Alcaldía Test',
        siglas: 'AT',
        rif: 'G-20001234-5',
      };

      mockPrismaService.entePublico.findFirst.mockResolvedValue(mockEnte);

      const result = await service.findOne('ente-uuid');

      expect(result).toEqual(mockEnte);
      expect(mockPrismaService.entePublico.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'ente-uuid', deletedAt: null },
        }),
      );
    });

    it('debe lanzar NotFoundException si Ente no existe', async () => {
      mockPrismaService.entePublico.findFirst.mockResolvedValue(null);

      await expect(service.findOne('invalid-id')).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('debe hacer soft delete del Ente', async () => {
      const mockUpdatedEnte = {
        id: 'ente-uuid',
        nombre: 'Ente a eliminar',
        deletedAt: new Date(),
      };

      mockPrismaService.entePublico.update.mockResolvedValue(mockUpdatedEnte);

      const result = await service.remove('ente-uuid', 'user-id');

      expect(result.deletedAt).not.toBeNull();
      expect(mockPrismaService.entePublico.update).toHaveBeenCalledWith({
        where: { id: 'ente-uuid' },
        data: {
          deletedAt: expect.any(Date),
          updatedBy: 'user-id',
        },
      });
    });
  });

  describe('Gestión de usuarios (OBS-88)', () => {
    it('lista también a los administradores, como cuenta el tablero', async () => {
      mockPrismaService.usuario.count.mockResolvedValue(6);
      mockPrismaService.usuario.findMany.mockResolvedValue([]);
      await service.findAllOperativosEnte('ente-1', {});
      const where = mockPrismaService.usuario.findMany.mock.calls[0][0].where;
      expect(where.rol).toEqual({ in: ['ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR'] });
      expect(mockPrismaService.usuario.count.mock.calls[0][0].where).toEqual(where);
    });

    it('filtra por administrador cuando se pide ese rol', async () => {
      mockPrismaService.usuario.count.mockResolvedValue(2);
      mockPrismaService.usuario.findMany.mockResolvedValue([]);
      await service.findAllOperativosEnte('ente-1', { rol: 'ADMIN_ENTE' });
      expect(mockPrismaService.usuario.findMany.mock.calls[0][0].where.rol).toBe('ADMIN_ENTE');
    });

    it('muestra el detalle de un administrador del ente', async () => {
      mockPrismaService.usuario.findFirst.mockResolvedValue({ id: 'u1', rol: 'ADMIN_ENTE' });
      await expect(service.findOperativoEnte('ente-1', 'u1')).resolves.toEqual({
        id: 'u1',
        rol: 'ADMIN_ENTE',
      });
      expect(mockPrismaService.usuario.findFirst.mock.calls[0][0].where.rol).toEqual({
        in: ['ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR'],
      });
    });
  });

  describe('el ente conserva al menos un administrador activo', () => {
    const admin = { id: 'a1', enteId: 'ente-1', rol: 'ADMIN_ENTE', activo: true, deletedAt: null };
    const ejecutor = { ...admin, id: 'e1', rol: 'EJECUTOR' };
    const mensaje = 'al menos un administrador activo';

    beforeEach(() => mockPrismaService.usuario.update.mockResolvedValue({}));

    it('no elimina, desactiva ni cambia de rol al último administrador', async () => {
      mockPrismaService.usuario.findFirst.mockResolvedValue(admin);
      mockPrismaService.usuario.count.mockResolvedValue(0);
      await expect(service.removeUsuarioEnte('ente-1', 'a1')).rejects.toThrow(mensaje);
      await expect(service.updateUsuarioEnte('ente-1', 'a1', { activo: false })).rejects.toThrow(
        mensaje,
      );
      await expect(service.updateUsuarioEnte('ente-1', 'a1', { rol: 'EJECUTOR' })).rejects.toThrow(
        mensaje,
      );
      expect(mockPrismaService.usuario.update).not.toHaveBeenCalled();
      expect(mockPrismaService.usuario.count.mock.calls[0][0].where).toEqual({
        enteId: 'ente-1',
        rol: 'ADMIN_ENTE',
        activo: true,
        deletedAt: null,
        id: { not: 'a1' },
      });
    });

    it('permite eliminar a un administrador si queda otro activo', async () => {
      mockPrismaService.usuario.findFirst.mockResolvedValue(admin);
      mockPrismaService.usuario.count.mockResolvedValue(1);
      await service.removeUsuarioEnte('ente-1', 'a1');
      expect(mockPrismaService.usuario.update).toHaveBeenCalled();
    });

    it('editar datos del último administrador o tocar a otro rol no pide la regla', async () => {
      mockPrismaService.usuario.findFirst.mockResolvedValue(admin);
      await service.updateUsuarioEnte('ente-1', 'a1', { nombre: 'Ana', rol: 'ADMIN_ENTE' });
      mockPrismaService.usuario.findFirst.mockResolvedValue(ejecutor);
      await service.removeUsuarioEnte('ente-1', 'e1');
      expect(mockPrismaService.usuario.count).not.toHaveBeenCalled();
      expect(mockPrismaService.usuario.update).toHaveBeenCalledTimes(2);
    });
  });
});
