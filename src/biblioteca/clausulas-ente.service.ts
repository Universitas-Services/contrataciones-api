import { marcasDeDirecta, pildorasAMarcas } from '../formalizacion-fase4/pildoras.util';
import { marcasDeExcluida, sinMarcasDeExcluida } from '../modalidades-excluidas/marcas';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { type ModalidadCatalogoContratacion, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateClausulaDto, UpdateClausulaDto, QueryClausulaDto } from './dto/clausula.dto';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { TokensService } from './tokens.service';

/**
 * tb_biblioteca_clausulas_ente — cláusulas que cada ente guarda en su propia
 * biblioteca para reutilizarlas al armar el modelo de contrato.
 */
@Injectable()
export class ClausulasEnteService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
  ) {}

  /**
   * Verifica que todos los datos entre corchetes existan en el catálogo. Si
   * se colara uno inválido, el documento final saldría con el corchete crudo
   * sin que nadie lo note.
   */
  private assertTokensValidos(cuerpo: string | undefined, excluidas: boolean) {
    if (!cuerpo) return;
    const marcas = pildorasAMarcas(cuerpo);
    // Las marcas propias de Modalidades Excluidas no están en el catálogo de CA y CD.
    const resultado = this.tokens.validar(excluidas ? sinMarcasDeExcluida(marcas) : marcas);
    if (!resultado.valido) {
      throw new BadRequestException({
        message: 'La cláusula contiene datos entre corchetes que no existen.',
        errores: resultado.errores,
      });
    }
  }

  private assertAccesoEnte(enteId: string, user: UsuarioActual) {
    const accesoGlobal = user.rol === 'UNIVERSITAS' || user.rol === 'SUPERVISOR';
    if (!accesoGlobal && enteId !== user.enteId) {
      throw new ForbiddenException('No tiene acceso a las cláusulas de este ente');
    }
  }

  /** La API expone `titulo` y `cuerpo`; la tabla usa nombres con sufijo. */
  private formatear(c: {
    id: string;
    enteId: string;
    tituloClausulaBib: string;
    cuerpoClausulaBib: string;
    modalidad: ModalidadCatalogoContratacion;
    fechaGuardadoClausulaBib: Date;
    updatedAt: Date;
  }) {
    return {
      id: c.id,
      enteId: c.enteId,
      titulo: c.tituloClausulaBib,
      cuerpo: c.cuerpoClausulaBib,
      origen: 'biblioteca' as const,
      modalidad: c.modalidad,
      fechaGuardado: c.fechaGuardadoClausulaBib,
      updatedAt: c.updatedAt,
    };
  }

  private async obtener(id: string, user: UsuarioActual) {
    const clausula = await this.prisma.clausulaBibliotecaEnte.findFirst({
      where: { id, deletedAt: null },
    });
    if (!clausula) throw new NotFoundException(`Cláusula ${id} no encontrada`);

    this.assertAccesoEnte(clausula.enteId, user);
    return clausula;
  }

  async findAll(enteId: string, query: QueryClausulaDto, user: UsuarioActual) {
    this.assertAccesoEnte(enteId, user);

    const { page = 1, limit = 10, search, modalidad } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.ClausulaBibliotecaEnteWhereInput = {
      enteId,
      deletedAt: null,
      ...(modalidad && { modalidad: { in: ['GENERAL', modalidad] } }),
      ...(search && {
        OR: [
          { tituloClausulaBib: { contains: search, mode: 'insensitive' } },
          { cuerpoClausulaBib: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [total, data] = await Promise.all([
      this.prisma.clausulaBibliotecaEnte.count({ where }),
      this.prisma.clausulaBibliotecaEnte.findMany({
        where,
        skip,
        take: limit,
        orderBy: { fechaGuardadoClausulaBib: 'desc' },
      }),
    ]);

    return {
      data: data.map((c) => {
        const clausula = this.formatear(c);
        return modalidad === 'CONTRATACION_DIRECTA'
          ? { ...clausula, cuerpo: marcasDeDirecta(clausula.cuerpo) }
          : modalidad === 'MODALIDADES_EXCLUIDAS'
            ? { ...clausula, cuerpo: marcasDeExcluida(clausula.cuerpo) }
            : clausula;
      }),
      meta: { total, page, lastPage: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user: UsuarioActual) {
    const clausula = await this.obtener(id, user);
    return this.formatear(clausula);
  }

  async create(enteId: string, dto: CreateClausulaDto, user: UsuarioActual) {
    this.assertTokensValidos(dto.cuerpo, dto.modalidad === 'MODALIDADES_EXCLUIDAS');

    this.assertAccesoEnte(enteId, user);

    const clausula = await this.prisma.clausulaBibliotecaEnte.create({
      data: {
        enteId,
        tituloClausulaBib: dto.titulo,
        cuerpoClausulaBib: pildorasAMarcas(dto.cuerpo),
        modalidad: dto.modalidad,
        createdBy: user.id,
        updatedBy: user.id,
      },
    });

    return this.formatear(clausula);
  }

  async update(id: string, dto: UpdateClausulaDto, user: UsuarioActual) {
    const actual = await this.obtener(id, user);
    this.assertTokensValidos(
      dto.cuerpo,
      (dto.modalidad ?? actual.modalidad) === 'MODALIDADES_EXCLUIDAS',
    );

    const clausula = await this.prisma.clausulaBibliotecaEnte.update({
      where: { id },
      data: {
        ...(dto.titulo !== undefined && { tituloClausulaBib: dto.titulo }),
        ...(dto.cuerpo !== undefined && { cuerpoClausulaBib: pildorasAMarcas(dto.cuerpo) }),
        ...(dto.modalidad !== undefined && { modalidad: dto.modalidad }),
        updatedBy: user.id,
      },
    });

    return this.formatear(clausula);
  }

  async remove(id: string, user: UsuarioActual) {
    await this.obtener(id, user);

    await this.prisma.clausulaBibliotecaEnte.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: user.id },
    });

    return { message: 'Cláusula eliminada de la biblioteca del ente' };
  }
}
