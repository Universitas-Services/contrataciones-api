import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import type { ListarEtiquetasQueryDto } from './dto/biblioteca.dto';
import type { Operador } from './documentos.service';
import { limpiarEspacios, LONGITUD_MAXIMA_ETIQUETA, normalizarTexto, slugificar } from './reglas';
import {
  CATALOGOS,
  type Etiqueta,
  type NombreCatalogo,
  type OpcionCatalogo,
  type Paginado,
} from './tipos';

const CON_CONTEO = {
  _count: { select: { documentos: { where: { documento: { deletedAt: null } } } } },
} satisfies Prisma.BibEtiquetaInclude;

type EtiquetaDb = Prisma.BibEtiquetaGetPayload<{ include: typeof CON_CONTEO }>;

function aEtiqueta(e: EtiquetaDb): Etiqueta {
  return {
    id: e.id,
    nombre: e.nombre,
    slug: e.slug,
    activa: e.activa,
    documentos: e._count.documentos,
    created_at: e.createdAt.toISOString(),
  };
}

function validarNombre(nombre: string) {
  const limpio = limpiarEspacios(nombre ?? '');
  if (!limpio) throw new BadRequestException('Escribe el nombre de la etiqueta.');
  if (limpio.length > LONGITUD_MAXIMA_ETIQUETA) {
    throw new BadRequestException(
      `La etiqueta no puede tener más de ${LONGITUD_MAXIMA_ETIQUETA} caracteres.`,
    );
  }
  return limpio;
}

@Injectable()
export class EtiquetasService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(query: ListarEtiquetasQueryDto): Promise<Paginado<Etiqueta> | Etiqueta[]> {
    const termino = query.search ? slugificar(query.search) : '';
    const where: Prisma.BibEtiquetaWhereInput = {
      activa: true,
      // El slug no tiene mayúsculas ni acentos: «licitacion» encuentra «Licitación».
      ...(termino && { slug: { contains: termino } }),
    };
    if (query.todas) {
      const todas = await this.prisma.bibEtiqueta.findMany({
        where,
        include: CON_CONTEO,
        orderBy: { nombre: 'asc' },
      });
      return todas.map(aEtiqueta);
    }
    const limit = query.limit ?? 10;
    const total = await this.prisma.bibEtiqueta.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(Math.max(1, query.page ?? 1), totalPages);
    const filas = await this.prisma.bibEtiqueta.findMany({
      where,
      include: CON_CONTEO,
      orderBy: { nombre: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data: filas.map(aEtiqueta), total, page, limit, totalPages };
  }

  /** Si ya existe (sin mayúsculas ni acentos) devuelve esa; si estaba borrada, la reactiva. */
  async crear(nombre: string, op: Operador) {
    const limpio = validarNombre(nombre);
    const slug = slugificar(limpio);
    const existente = await this.prisma.bibEtiqueta.findUnique({ where: { slug } });
    if (existente) {
      const etiqueta = await this.prisma.bibEtiqueta.update({
        where: { id: existente.id },
        data: { activa: true },
        include: CON_CONTEO,
      });
      return { etiqueta: aEtiqueta(etiqueta), existente: true };
    }
    const etiqueta = await this.prisma.bibEtiqueta.create({
      data: { nombre: limpio, slug, creadoPorId: op.id },
      include: CON_CONTEO,
    });
    return { etiqueta: aEtiqueta(etiqueta), existente: false };
  }

  /** Los documentos guardan el id: el nuevo nombre se ve en todos sin tocarlos. */
  async renombrar(id: string, nombre: string) {
    const limpio = validarNombre(nombre);
    const etiqueta = await this.prisma.bibEtiqueta.findFirst({ where: { id, activa: true } });
    if (!etiqueta) throw new NotFoundException('La etiqueta no existe.');
    const slug = slugificar(limpio);
    const choque = await this.prisma.bibEtiqueta.findFirst({ where: { slug, id: { not: id } } });
    if (choque) throw new ConflictException(`Ya existe la etiqueta «${choque.nombre}».`);
    const actualizada = await this.prisma.bibEtiqueta.update({
      where: { id },
      data: { nombre: limpio, slug },
      include: CON_CONTEO,
    });
    return aEtiqueta(actualizada);
  }

  /** Borrado lógico: se desactiva y se quita de los documentos. */
  async eliminar(id: string) {
    const etiqueta = await this.prisma.bibEtiqueta.findFirst({ where: { id, activa: true } });
    if (!etiqueta) throw new NotFoundException('La etiqueta no existe.');
    await this.prisma.$transaction([
      this.prisma.bibDocumentoEtiqueta.deleteMany({ where: { etiquetaId: id } }),
      this.prisma.bibEtiqueta.update({ where: { id }, data: { activa: false } }),
    ]);
  }
}

@Injectable()
export class CatalogosService {
  constructor(private readonly prisma: PrismaService) {}

  private validar(nombre: string): NombreCatalogo {
    if (!(CATALOGOS as readonly string[]).includes(nombre)) {
      throw new NotFoundException(`El catálogo «${nombre}» no existe.`);
    }
    return nombre as NombreCatalogo;
  }

  async obtener(nombre: string): Promise<OpcionCatalogo[]> {
    const catalogo = this.validar(nombre);
    const opciones = await this.prisma.bibCatalogoOpcion.findMany({
      where: { catalogo, activa: true },
      orderBy: [{ personalizada: 'asc' }, { valor: 'asc' }],
    });
    return opciones.map((o) =>
      o.personalizada ? { valor: o.valor, personalizada: true } : { valor: o.valor },
    );
  }

  /** «[+] Agregar». Si ya existe (sin mayúsculas ni acentos) devuelve la existente. */
  async agregar(nombre: string, valor: string, op: Operador): Promise<OpcionCatalogo> {
    const catalogo = this.validar(nombre);
    const limpio = limpiarEspacios(valor ?? '');
    if (!limpio) throw new BadRequestException('Escribe la opción que quieres agregar.');
    if (limpio.length > 255) throw new BadRequestException('La opción es demasiado larga.');
    const valorNormalizado = normalizarTexto(limpio);
    const existente = await this.prisma.bibCatalogoOpcion.findUnique({
      where: { catalogo_valorNormalizado: { catalogo, valorNormalizado } },
    });
    if (existente) {
      if (!existente.activa) {
        await this.prisma.bibCatalogoOpcion.update({
          where: { id: existente.id },
          data: { activa: true },
        });
      }
      return existente.personalizada
        ? { valor: existente.valor, personalizada: true }
        : { valor: existente.valor };
    }
    const opcion = await this.prisma.bibCatalogoOpcion.create({
      data: { catalogo, valor: limpio, valorNormalizado, personalizada: true, creadoPorId: op.id },
    });
    return { valor: opcion.valor, personalizada: true };
  }
}
