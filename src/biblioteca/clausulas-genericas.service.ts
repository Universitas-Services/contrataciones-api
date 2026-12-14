import { marcasDeDirecta, pildorasAMarcas } from '../formalizacion-fase4/pildoras.util';
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { type ModalidadCatalogoContratacion, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import {
  CreateClausulaGenericaDto,
  UpdateClausulaGenericaDto,
  QueryClausulaDto,
} from './dto/clausula.dto';
import { filtroModalidad, modalidadesDesdeDto, modalidadLegada } from './modalidad-catalogo.util';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { TokensService } from './tokens.service';

/**
 * tb_clausulas_genericas_ente — cláusulas modelo que administra UNIVERSITAS y
 * quedan disponibles para todos los entes al armar el modelo de contrato.
 */
@Injectable()
export class ClausulasGenericasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
  ) {}

  /**
   * Verifica que todos los datos entre corchetes existan en el catálogo. Si
   * se colara uno inválido, el documento final saldría con el corchete crudo
   * sin que nadie lo note.
   */
  private assertTokensValidos(cuerpo?: string) {
    if (!cuerpo) return;
    const resultado = this.tokens.validar(cuerpo);
    if (!resultado.valido) {
      throw new BadRequestException({
        message: 'La cláusula contiene datos entre corchetes que no existen.',
        errores: resultado.errores,
      });
    }
  }

  private async resolverAdminUniversitas(): Promise<string> {
    const admin = await this.prisma.universitas.findFirst({
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!admin) {
      throw new BadRequestException(
        'No hay una instancia de Universitas registrada para asociar la cláusula.',
      );
    }
    return admin.id;
  }

  /** La API expone `titulo` y `cuerpo`; la tabla usa nombres con sufijo. */
  private formatear(c: {
    id: string;
    tituloClausulaGenerica: string;
    cuerpoClausulaGenerica: string;
    modalidades: ModalidadCatalogoContratacion[];
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: c.id,
      titulo: c.tituloClausulaGenerica,
      cuerpo: c.cuerpoClausulaGenerica,
      origen: 'generica' as const,
      modalidades: c.modalidades,
      /** En desuso: un solo valor para los fronts que aún no leen `modalidades`. */
      modalidad: modalidadLegada(c.modalidades),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }

  async findAll(query: QueryClausulaDto) {
    const { page = 1, limit = 10, search, modalidad } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.ClausulaGenericaWhereInput = {
      deletedAt: null,
      ...filtroModalidad(modalidad),
      ...(search && {
        OR: [
          { tituloClausulaGenerica: { contains: search, mode: 'insensitive' } },
          { cuerpoClausulaGenerica: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [total, data] = await Promise.all([
      this.prisma.clausulaGenerica.count({ where }),
      this.prisma.clausulaGenerica.findMany({
        where,
        skip,
        take: limit,
        // El orden de la documentación; las nuevas sin orden quedan al final.
        orderBy: [{ orden: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      }),
    ]);

    return {
      data: data.map((c) => {
        const clausula = this.formatear(c);
        return modalidad === 'CONTRATACION_DIRECTA'
          ? { ...clausula, cuerpo: marcasDeDirecta(clausula.cuerpo) }
          : clausula;
      }),
      meta: { total, page, lastPage: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string) {
    const clausula = await this.prisma.clausulaGenerica.findFirst({
      where: { id, deletedAt: null },
    });
    if (!clausula) throw new NotFoundException(`Cláusula genérica ${id} no encontrada`);
    return this.formatear(clausula);
  }

  async create(dto: CreateClausulaGenericaDto, user: UsuarioActual) {
    this.assertTokensValidos(dto.cuerpo && pildorasAMarcas(dto.cuerpo));
    const modalidades = modalidadesDesdeDto(dto) ?? [];

    const adminUniversitasId = await this.resolverAdminUniversitas();

    const clausula = await this.prisma.clausulaGenerica.create({
      data: {
        tituloClausulaGenerica: dto.titulo,
        cuerpoClausulaGenerica: pildorasAMarcas(dto.cuerpo),
        modalidades,
        adminUniversitasId,
        updatedBy: user.id,
      },
    });

    return this.formatear(clausula);
  }

  async update(id: string, dto: UpdateClausulaGenericaDto, user: UsuarioActual) {
    this.assertTokensValidos(dto.cuerpo && pildorasAMarcas(dto.cuerpo));
    const modalidades = modalidadesDesdeDto(dto);

    await this.findOne(id);

    const clausula = await this.prisma.clausulaGenerica.update({
      where: { id },
      data: {
        ...(dto.titulo !== undefined && { tituloClausulaGenerica: dto.titulo }),
        ...(dto.cuerpo !== undefined && { cuerpoClausulaGenerica: pildorasAMarcas(dto.cuerpo) }),
        ...(modalidades !== undefined && { modalidades }),
        updatedBy: user.id,
      },
    });

    return this.formatear(clausula);
  }

  async remove(id: string, user: UsuarioActual) {
    await this.findOne(id);

    await this.prisma.clausulaGenerica.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: user.id },
    });

    return { message: 'Cláusula genérica eliminada' };
  }
}
