import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '@prisma/client';
import { CreateEnteDto } from './dto/create-ente.dto';
import { CreateAdminEnteDto } from './dto/create-admin-ente.dto';
import { UpdateEnteDto } from './dto/update-ente.dto';
import { CreateEnteUsuarioDto } from './dto/create-ente-usuario.dto';
import { QueryEnteUsuariosDto } from './dto/query-ente-usuarios.dto';
import { UpdateEnteUsuarioDto } from './dto/update-ente-usuario.dto';
import { ManualesService } from '../manuales/manuales.service';

/** Roles que lista «Gestión de usuarios» del ente; coinciden con el conteo del tablero. */
export const ROLES_GESTION_ENTE = ['ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR'] as const;

@Injectable()
export class EntesService {
  constructor(
    private prisma: PrismaService,
    private manualesService: ManualesService,
  ) {}

  private async invalidarDocumentosExpedientes(enteId: string) {
    const expedientes = await this.prisma.expedienteContratacion.findMany({
      where: { enteId, deletedAt: null },
      select: { id: true },
    });
    const expIds = expedientes.map((e) => e.id);
    if (expIds.length === 0) return;

    await this.prisma.documentoGenerado.updateMany({
      where: { expedienteId: { in: expIds }, deletedAt: null },
      data: { estaDesactualizado: true },
    });
    await this.prisma.pliegoGenerado.updateMany({
      where: { expedienteId: { in: expIds }, deletedAt: null },
      data: { estaDesactualizado: true },
    });
  }

  async create(createEnteDto: CreateEnteDto, universitasId: string) {
    const { emailContacto, password, nombreAdmin, apellidoAdmin, ...enteData } = createEnteDto;

    // Verificar si el email ya existe
    const existingUser = await this.prisma.usuario.findUnique({
      where: { email: emailContacto },
    });

    if (existingUser) {
      throw new ConflictException('El email del administrador ya está registrado');
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    // Transacción para crear Ente y Usuario Admin
    return this.prisma.$transaction(async (tx) => {
      // 1. Determinar el universitasId correcto (Organización)
      // Si el usuario creador no está en la tabla Universitas, buscamos la organización principal
      let universitasOrgId = universitasId;
      const esUniversitas = await tx.universitas.findUnique({ where: { id: universitasId } });

      if (!esUniversitas) {
        const defaultUniversitas = await tx.universitas.findFirst();
        if (!defaultUniversitas) {
          throw new ConflictException(
            'No se encontró una organización Universitas principal para asociar el Ente.',
          );
        }
        universitasOrgId = defaultUniversitas.id;
      }

      // 2. Crear Ente
      // Construir objeto de datos solo con valores definidos
      const createData: Record<string, any> = {
        nombre: enteData.nombre,
        universitasId: universitasOrgId,
        createdBy: universitasId,
      };

      // Agregar campos opcionales solo si están definidos
      if (enteData.rif !== undefined && enteData.rif.trim() !== '') {
        createData.rif = enteData.rif;
      }
      if (enteData.siglas !== undefined) createData.siglas = enteData.siglas;
      if (enteData.logoUrl !== undefined) createData.logoUrl = enteData.logoUrl;
      if (enteData.direccionFiscal !== undefined)
        createData.direccionFiscal = enteData.direccionFiscal;
      if (enteData.estado !== undefined) createData.estado = enteData.estado;
      if (enteData.municipio !== undefined) createData.municipio = enteData.municipio;
      if (enteData.parroquia !== undefined) createData.parroquia = enteData.parroquia;
      if (enteData.ciudad !== undefined) createData.ciudad = enteData.ciudad;

      const ente = await tx.entePublico.create({
        data: createData as any,
      });

      // 3. Crear Usuario Admin Ente vinculado
      await tx.usuario.create({
        data: {
          enteId: ente.id,

          email: emailContacto,
          passwordHash: hashedPassword,

          nombre: nombreAdmin,

          apellido: apellidoAdmin,
          rol: 'ADMIN_ENTE',
          activo: true,
        },
      });

      return ente;
    });
  }

  async createAdmin(enteId: string, adminData: CreateAdminEnteDto) {
    // Verificar que el Ente existe
    const ente = await this.prisma.entePublico.findUnique({
      where: { id: enteId, deletedAt: null },
    });

    if (!ente) throw new NotFoundException('Ente no encontrado');

    // Verificar si el email ya existe
    const existingUser = await this.prisma.usuario.findUnique({
      where: { email: adminData.email },
    });

    if (existingUser) {
      throw new ConflictException('El email ya está registrado para otro usuario');
    }

    const hashedPassword = await bcrypt.hash(adminData.password, 10);

    return this.prisma.usuario.create({
      data: {
        enteId: ente.id,
        email: adminData.email,
        passwordHash: hashedPassword,
        nombre: adminData.nombre,
        apellido: adminData.apellido,
        rol: 'ADMIN_ENTE',
        activo: true,
      },
    });
  }

  async createUsuarioEnte(enteId: string, userData: CreateEnteUsuarioDto) {
    // Verificar que el Ente existe
    const ente = await this.prisma.entePublico.findUnique({
      where: { id: enteId, deletedAt: null },
    });

    if (!ente) throw new NotFoundException('Ente no encontrado');

    // Verificar si el email ya existe
    const existingUser = await this.prisma.usuario.findUnique({
      where: { email: userData.email }, // Buscar globalmente
    });

    if (existingUser) {
      throw new ConflictException('El email ya está registrado para otro usuario');
    }

    const hashedPassword = await bcrypt.hash(userData.password, 10);

    return this.prisma.usuario.create({
      data: {
        enteId: ente.id,
        email: userData.email,
        passwordHash: hashedPassword,
        nombre: userData.nombre,
        apellido: userData.apellido,
        rol: userData.rol,
        activo: true,
        cambioPasswordDefault: false,
      },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        email: true,
        rol: true,
        activo: true,
        createdAt: true,
      },
    });
  }

  async findAllUsuariosEnte(enteId: string, query: QueryEnteUsuariosDto) {
    const { page = 1, limit = 10, rol, busqueda } = query;
    const skip = (page - 1) * limit;

    const whereClause: Prisma.UsuarioWhereInput = {
      enteId,
      deletedAt: null,
      rol: {
        not: 'UNIVERSITAS',
      },
    };

    if (rol) {
      whereClause.rol = rol as any;
    }

    if (busqueda) {
      whereClause.OR = [
        { nombre: { contains: busqueda, mode: 'insensitive' } },
        { apellido: { contains: busqueda, mode: 'insensitive' } },
        { email: { contains: busqueda, mode: 'insensitive' } },
      ];
    }

    const [total, data] = await Promise.all([
      this.prisma.usuario.count({ where: whereClause }),
      this.prisma.usuario.findMany({
        where: whereClause,
        skip,
        take: limit,
        select: {
          id: true,
          nombre: true,
          apellido: true,
          email: true,
          rol: true,
          activo: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      metadata: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      data,
    };
  }

  async findAllOperativosEnte(enteId: string, query: QueryEnteUsuariosDto) {
    const { page = 1, limit = 10, rol, busqueda } = query;
    const skip = (page - 1) * limit;

    // Todos los usuarios del ente, administradores incluidos, para que el panel cuente igual
    // que el tablero (OBS-88).
    const whereClause: Prisma.UsuarioWhereInput = {
      enteId,
      deletedAt: null,
      rol: {
        in: [...ROLES_GESTION_ENTE],
      },
    };

    // Si el usuario pidió un rol específico, lo filtramos pero dentro del conjunto permitido
    if (rol && (ROLES_GESTION_ENTE as readonly string[]).includes(rol)) {
      whereClause.rol = rol as any;
    }

    if (busqueda) {
      whereClause.OR = [
        { nombre: { contains: busqueda, mode: 'insensitive' } },
        { apellido: { contains: busqueda, mode: 'insensitive' } },
        { email: { contains: busqueda, mode: 'insensitive' } },
      ];
    }

    const [total, data] = await Promise.all([
      this.prisma.usuario.count({ where: whereClause }),
      this.prisma.usuario.findMany({
        where: whereClause,
        skip,
        take: limit,
        select: {
          id: true,
          nombre: true,
          apellido: true,
          email: true,
          rol: true,
          activo: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      metadata: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
      data,
    };
  }

  async findOperativoEnte(enteId: string, usuarioId: string) {
    const user = await this.prisma.usuario.findFirst({
      where: {
        id: usuarioId,
        enteId,
        deletedAt: null,
        rol: { in: [...ROLES_GESTION_ENTE] },
      },
      select: {
        id: true,
        nombre: true,
        apellido: true,
        email: true,
        rol: true,
        activo: true,
        createdAt: true,
      },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado en este Ente');
    }

    return user;
  }

  async updateUsuarioEnte(enteId: string, usuarioId: string, updateDto: UpdateEnteUsuarioDto) {
    const user = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, enteId, deletedAt: null },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado en este Ente');
    }

    const dejaDeSerAdmin =
      (updateDto.rol !== undefined && updateDto.rol !== 'ADMIN_ENTE') || updateDto.activo === false;
    if (dejaDeSerAdmin) await this.conservarAdministrador(enteId, user);

    const dataToUpdate: Prisma.UsuarioUpdateInput = {
      ...updateDto,
    };

    if (updateDto.password) {
      dataToUpdate.passwordHash = await bcrypt.hash(updateDto.password, 10);
      // La pone el admin: el usuario debe cambiarla al entrar, como en change-user-password.
      dataToUpdate.cambioPasswordDefault = true;
      dataToUpdate.passwordPerdido = true;
      delete (dataToUpdate as any).password;
    }

    return this.prisma.usuario.update({
      where: { id: usuarioId },
      data: dataToUpdate,
      select: {
        id: true,
        nombre: true,
        apellido: true,
        email: true,
        rol: true,
        activo: true,
      },
    });
  }

  /**
   * El ente siempre conserva al menos un administrador activo: no se puede eliminar,
   * desactivar ni quitarle el rol al último (tampoco a uno mismo si es el único).
   */
  private async conservarAdministrador(
    enteId: string,
    usuario: { id: string; rol: string; activo: boolean },
  ) {
    if (usuario.rol !== 'ADMIN_ENTE' || !usuario.activo) return;
    const otros = await this.prisma.usuario.count({
      where: {
        enteId,
        rol: 'ADMIN_ENTE',
        activo: true,
        deletedAt: null,
        id: { not: usuario.id },
      },
    });
    if (!otros) {
      throw new ConflictException(
        'El ente debe conservar al menos un administrador activo. Registre otro administrador antes de eliminar, desactivar o cambiar el rol de este.',
      );
    }
  }

  async removeUsuarioEnte(enteId: string, usuarioId: string) {
    const user = await this.prisma.usuario.findFirst({
      where: { id: usuarioId, enteId, deletedAt: null },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado en este Ente');
    }

    await this.conservarAdministrador(enteId, user);

    return this.prisma.usuario.update({
      where: { id: usuarioId },
      data: {
        deletedAt: new Date(),
        activo: false,
      },
      select: {
        id: true,
        email: true,
        rol: true,
      },
    });
  }

  async findAll(user?: { rol: string; id?: string; enteId?: string }) {
    const whereClause: any = { deletedAt: null };

    if (user) {
      if (user.rol === 'SUPERVISOR' && user.id) {
        // Supervisor: Solo ve Entes asignados
        const asignaciones = await this.prisma.supervisorAsignacion.findMany({
          where: { supervisorId: user.id },
          select: { enteId: true },
        });

        const entesIds = asignaciones.map((a) => a.enteId);

        whereClause.id = { in: entesIds };
      } else if (user.rol !== 'UNIVERSITAS' && user.enteId) {
        // Otros roles: Solo ven su Ente

        whereClause.id = user.enteId;
      }
      // UNIVERSITAS: No agrega filtro (ve todos)
    }

    return this.prisma.entePublico.findMany({
      where: whereClause as Prisma.EntePublicoWhereInput,
      include: {
        _count: {
          select: {
            usuarios: true,
            expedientes: true,
            proveedores: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findAvailable() {
    return this.prisma.entePublico.findMany({
      where: {
        deletedAt: null,
        supervisoresAsignados: {
          none: {}, // Filtra Entes que NO tienen registros en la tabla pivote
        },
      },
      select: {
        id: true,
        nombre: true,
        rif: true,
        estado: true,
        municipio: true,
      },
      orderBy: {
        nombre: 'asc',
      },
    });
  }

  async findOne(id: string) {
    const ente = await this.prisma.entePublico.findFirst({
      where: { id, deletedAt: null },
      include: {
        usuarios: {
          where: { deletedAt: null },
          select: {
            id: true,
            nombre: true,
            apellido: true,
            email: true,
            rol: true,
            activo: true,
          },
        },
        maximasAutoridades: {
          where: { vigente: true, deletedAt: null },
        },
        comisiones: {
          where: { deletedAt: null },
          include: { miembros: true },
        },
      },
    });

    if (!ente) {
      throw new NotFoundException(`Ente con ID ${id} no encontrado`);
    }

    return ente;
  }

  async update(id: string, updateEnteDto: UpdateEnteDto, userId: string) {
    // Verificar que el Ente existe
    const ente = await this.findOne(id);

    let requiereInvalidacion = false;
    const criticos = [
      'nombre',
      'rif',
      'siglas',
      'direccionFiscal',
      'estado',
      'municipio',
      'ciudad',
      'paginaWeb',
      'nombreUnidadAdminFinanciera',
      'nombreUnidadContratante',
      'organoAdscripcion',
    ] as const;

    for (const key of criticos) {
      if (updateEnteDto[key] !== undefined && updateEnteDto[key] !== (ente as any)[key]) {
        requiereInvalidacion = true;
        break;
      }
    }

    const dataToUpdate: any = {
      ...updateEnteDto,
      datosConfirmados: true,
      updatedBy: userId,
    };

    if (updateEnteDto.rif === '') {
      dataToUpdate.rif = null;
    }

    const actualizado = await this.prisma.entePublico.update({
      where: { id },
      data: dataToUpdate,
    });

    if (requiereInvalidacion) {
      await this.invalidarDocumentosExpedientes(id);
      await this.manualesService.marcarManualDesactualizado(
        id,
        'Se actualizaron datos del Ente que afectan el manual',
      );
    }

    return actualizado;
  }

  async updateLogo(id: string, logoUrl: string, userId: string) {
    // Verificar que el Ente existe
    await this.findOne(id);

    const result = await this.prisma.entePublico.update({
      where: { id },
      data: {
        logoUrl,
        updatedBy: userId,
      },
    });

    await this.manualesService.marcarManualDesactualizado(id, 'Se actualizó el logo del Ente');

    return result;
  }

  async remove(id: string, userId: string) {
    return this.prisma.entePublico.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        updatedBy: userId,
      },
    });
  }

  async restore(id: string, userId: string) {
    return this.prisma.entePublico.update({
      where: { id },
      data: {
        deletedAt: null,
        updatedBy: userId,
      },
    });
  }

  async getUniversitasMetrics() {
    const [totalEntes, totalSupervisores, completados, porCompletar] = await Promise.all([
      // 1. Total de Entes
      this.prisma.entePublico.count({
        where: { deletedAt: null },
      }),
      // 2. Total de Supervisores (Usuarios con rol SUPERVISOR)
      this.prisma.usuario.count({
        where: {
          rol: 'SUPERVISOR',
          deletedAt: null,
        },
      }),
      // 3. Completados (Ente con datosConfirmados: true)
      this.prisma.entePublico.count({
        where: {
          datosConfirmados: true,
          deletedAt: null,
        },
      }),
      // 4. Por completar (Ente con datosConfirmados: false)
      this.prisma.entePublico.count({
        where: {
          datosConfirmados: false,
          deletedAt: null,
        },
      }),
    ]);

    return {
      totalEntes,
      totalSupervisores,
      completados,
      porCompletar,
    };
  }

  async getEnteOperationalMetrics(enteId: string) {
    const [
      usuariosTotal,
      usuariosEjecutores,
      usuariosVisualizadores,
      usuariosAdministradores,
      proveedoresTotal,
      expedientesCompliance,
    ] = await Promise.all([
      // 1. Usuarios del Ente
      this.prisma.usuario.count({
        where: { enteId, deletedAt: null },
      }),
      this.prisma.usuario.count({
        where: { enteId, rol: 'EJECUTOR', deletedAt: null },
      }),
      this.prisma.usuario.count({
        where: { enteId, rol: 'VISUALIZADOR', deletedAt: null },
      }),
      this.prisma.usuario.count({
        where: { enteId, rol: 'ADMIN_ENTE', deletedAt: null },
      }),
      // 2. Proveedores del Ente
      this.prisma.proveedor.count({
        where: { enteId, deletedAt: null },
      }),
      // 3. Expedientes auditados en el módulo de compliance
      this.prisma.expedienteCompliance.count({
        where: { enteId, deletedAt: null },
      }),
    ]);

    // 4. Expedientes en Proceso (Desglose por tipo)
    const statusEnProceso = { notIn: ['CONTRATADO', 'CERRADO', 'ANULADO'] } as any;
    const [procesoBienes, procesoObras, procesoServicios] = await Promise.all([
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: statusEnProceso,
          modalidad: { tipoContratacion: 'BIENES' },
        },
      }),
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: statusEnProceso,
          modalidad: { tipoContratacion: 'OBRAS' },
        },
      }),
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: statusEnProceso,
          modalidad: { tipoContratacion: 'SERVICIOS' },
        },
      }),
    ]);

    // 5. Expedientes Terminados (Desglose por tipo)
    const [terminadoBienes, terminadoObras, terminadoServicios] = await Promise.all([
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: { in: ['CONTRATADO', 'CERRADO'] },
          modalidad: { tipoContratacion: 'BIENES' },
        },
      }),
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: { in: ['CONTRATADO', 'CERRADO'] },
          modalidad: { tipoContratacion: 'OBRAS' },
        },
      }),
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: { in: ['CONTRATADO', 'CERRADO'] },
          modalidad: { tipoContratacion: 'SERVICIOS' },
        },
      }),
    ]);

    return {
      usuarios: {
        total: usuariosTotal,
        ejecutores: usuariosEjecutores,
        visualizadores: usuariosVisualizadores,
        administradores: usuariosAdministradores,
      },
      expedientesEnProceso: {
        total: procesoBienes + procesoObras + procesoServicios,
        bienes: procesoBienes,
        obras: procesoObras,
        servicios: procesoServicios,
      },
      expedientesTerminados: {
        total: terminadoBienes + terminadoObras + terminadoServicios,
        bienes: terminadoBienes,
        obras: terminadoObras,
        servicios: terminadoServicios,
      },
      proveedores: {
        total: proveedoresTotal,
      },
      compliance: {
        total: expedientesCompliance,
      },
    };
  }

  async getEnteEmployedMetrics(enteId: string) {
    const [proveedoresTotal, expedientesCompliance] = await Promise.all([
      // Proveedores del Ente
      this.prisma.proveedor.count({
        where: { enteId, deletedAt: null },
      }),
      // Expedientes auditados en el módulo de compliance
      this.prisma.expedienteCompliance.count({
        where: { enteId, deletedAt: null },
      }),
    ]);

    // Expedientes en Proceso (Desglose por tipo)
    const statusEnProceso = { notIn: ['CONTRATADO', 'CERRADO', 'ANULADO'] } as any;
    const [procesoBienes, procesoObras, procesoServicios] = await Promise.all([
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: statusEnProceso,
          modalidad: { tipoContratacion: 'BIENES' },
        },
      }),
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: statusEnProceso,
          modalidad: { tipoContratacion: 'OBRAS' },
        },
      }),
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: statusEnProceso,
          modalidad: { tipoContratacion: 'SERVICIOS' },
        },
      }),
    ]);

    // Expedientes Terminados (Desglose por tipo)
    const [terminadoBienes, terminadoObras, terminadoServicios] = await Promise.all([
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: { in: ['CONTRATADO', 'CERRADO'] },
          modalidad: { tipoContratacion: 'BIENES' },
        },
      }),
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: { in: ['CONTRATADO', 'CERRADO'] },
          modalidad: { tipoContratacion: 'OBRAS' },
        },
      }),
      this.prisma.expedienteContratacion.count({
        where: {
          enteId,
          deletedAt: null,
          estatusProceso: { in: ['CONTRATADO', 'CERRADO'] },
          modalidad: { tipoContratacion: 'SERVICIOS' },
        },
      }),
    ]);

    return {
      expedientesEnProceso: {
        total: procesoBienes + procesoObras + procesoServicios,
        bienes: procesoBienes,
        obras: procesoObras,
        servicios: procesoServicios,
      },
      expedientesTerminados: {
        total: terminadoBienes + terminadoObras + terminadoServicios,
        bienes: terminadoBienes,
        obras: terminadoObras,
        servicios: terminadoServicios,
      },
      proveedores: {
        total: proveedoresTotal,
      },
      compliance: {
        total: expedientesCompliance,
      },
    };
  }
}
