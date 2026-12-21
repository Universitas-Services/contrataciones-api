import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { RolUsuario } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../database/prisma.service';
import { CrearUsuarioBibliotecaDto } from './dto/usuarios-biblioteca.dto';

export const ROLES_BIBLIOTECA = [RolUsuario.CURADOR, RolUsuario.REVISOR] as const;

const CAMPOS = {
  id: true,
  nombre: true,
  apellido: true,
  email: true,
  rol: true,
  activo: true,
  createdAt: true,
} as const;

/**
 * Cuentas de curador y revisor de la Biblioteca Legal. Las administra UNIVERSITAS desde el
 * Admin; no pertenecen a ningún ente. Nunca se borran (conservan su historial de curaduría):
 * se desactivan.
 */
@Injectable()
export class UsuariosBibliotecaService {
  constructor(private readonly prisma: PrismaService) {}

  listar() {
    return this.prisma.usuario.findMany({
      where: { rol: { in: [...ROLES_BIBLIOTECA] }, deletedAt: null },
      select: CAMPOS,
      orderBy: [{ rol: 'asc' }, { nombre: 'asc' }],
    });
  }

  async crear(dto: CrearUsuarioBibliotecaDto) {
    const email = dto.email.trim().toLowerCase();
    const existente = await this.prisma.usuario.findUnique({ where: { email } });
    if (existente) throw new ConflictException('Ya existe un usuario con ese correo.');
    return this.prisma.usuario.create({
      data: {
        email,
        nombre: dto.nombre.trim(),
        apellido: dto.apellido.trim(),
        rol: dto.rol,
        enteId: null,
        activo: true,
        passwordHash: await bcrypt.hash(dto.password, 10),
      },
      select: CAMPOS,
    });
  }

  async cambiarEstado(id: string, activo: boolean) {
    const usuario = await this.prisma.usuario.findFirst({
      where: { id, rol: { in: [...ROLES_BIBLIOTECA] }, deletedAt: null },
    });
    if (!usuario) throw new NotFoundException('El usuario no existe.');
    return this.prisma.usuario.update({ where: { id }, data: { activo }, select: CAMPOS });
  }
}
