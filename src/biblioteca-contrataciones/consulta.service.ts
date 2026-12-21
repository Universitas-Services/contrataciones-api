import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AlmacenamientoBiblioteca, minutosEnlace } from './almacenamiento/almacenamiento';
import type { ListarPublicadosQueryDto } from './dto/biblioteca.dto';
import { aPublicado, INCLUIR_PUBLICADO } from './mapeo';
import {
  aClaveDb,
  aTipoDb,
  deTipoDb,
  type ClaveArchivo,
  type DocumentoPublicado,
  type Paginado,
  type TipoDocumento,
} from './tipos';

/** Quién consulta la biblioteca y qué puede hacer con los PDF. */
export interface ConsumidorBiblioteca {
  /** `usuario`: alguien con sesión en este API (Pro, Admin). `express`: un usuario de Express. */
  tipo: 'usuario' | 'express';
  /** Pro y Admin: sí. Express: nunca. */
  puedeDescargar: boolean;
  /** Correo del usuario de Express, para los registros. */
  email?: string;
}

const PUBLICADO: Prisma.BibDocumentoWhereInput = { estadoFlujo: 'PUBLICADO', deletedAt: null };

/**
 * Consulta de la Biblioteca para todos los usuarios: solo documentos publicados y sin datos de
 * curaduría (historial, motivos, quién lo cargó). Pro puede ver y descargar, también la versión
 * con OCR; en Express solo se ve el documento.
 */
@Injectable()
export class ConsultaBibliotecaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly almacenamiento: AlmacenamientoBiblioteca,
  ) {}

  async listar(
    query: ListarPublicadosQueryDto,
    quien: ConsumidorBiblioteca,
  ): Promise<Paginado<DocumentoPublicado>> {
    const limit = query.limit ?? 12;
    const where: Prisma.BibDocumentoWhereInput = {
      ...PUBLICADO,
      ...(query.tipo && { tipoDocumento: aTipoDb(query.tipo) }),
      ...(query.categoria && { categorias: { has: query.categoria } }),
      ...(query.etiqueta && {
        etiquetas: { some: { etiqueta: { slug: query.etiqueta, activa: true } } },
      }),
    };
    const termino = query.search?.trim();
    if (termino) {
      where.OR = [
        { titulo: { contains: termino, mode: 'insensitive' } },
        { palabraClave: { contains: termino, mode: 'insensitive' } },
        { resumenDescriptivo: { contains: termino, mode: 'insensitive' } },
        { temaPrincipal: { contains: termino, mode: 'insensitive' } },
      ];
    }
    const total = await this.prisma.bibDocumento.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(Math.max(1, query.page ?? 1), totalPages);
    const docs = await this.prisma.bibDocumento.findMany({
      where,
      include: INCLUIR_PUBLICADO,
      orderBy: [{ publicadoAt: 'desc' }, { titulo: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      data: docs.map((d) => aPublicado(d, { sinOcr: quien.tipo === 'express' })),
      total,
      page,
      limit,
      totalPages,
    };
  }

  /** Conteos para armar los filtros: tipos, etiquetas y categorías con documentos publicados. */
  async filtros() {
    const [porTipo, etiquetas, categorias] = await Promise.all([
      this.prisma.bibDocumento.groupBy({
        by: ['tipoDocumento'],
        where: PUBLICADO,
        _count: { _all: true },
      }),
      this.prisma.bibEtiqueta.findMany({
        where: { activa: true, documentos: { some: { documento: PUBLICADO } } },
        select: {
          id: true,
          nombre: true,
          slug: true,
          _count: { select: { documentos: { where: { documento: PUBLICADO } } } },
        },
        orderBy: { nombre: 'asc' },
      }),
      this.prisma.bibDocumento.findMany({ where: PUBLICADO, select: { categorias: true } }),
    ]);
    const conteoCategorias = new Map<string, number>();
    for (const doc of categorias) {
      for (const c of doc.categorias) conteoCategorias.set(c, (conteoCategorias.get(c) ?? 0) + 1);
    }
    const tipos: Partial<Record<TipoDocumento, number>> = {};
    for (const fila of porTipo) tipos[deTipoDb(fila.tipoDocumento)] = fila._count._all;
    return {
      tipos,
      etiquetas: etiquetas.map((e) => ({
        id: e.id,
        nombre: e.nombre,
        slug: e.slug,
        documentos: e._count.documentos,
      })),
      categorias: [...conteoCategorias.entries()]
        .map(([nombre, documentos]) => ({ nombre, documentos }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    };
  }

  async obtener(id: string, quien: ConsumidorBiblioteca): Promise<DocumentoPublicado> {
    return aPublicado(await this.publicado(id), { sinOcr: quien.tipo === 'express' });
  }

  /** Enlace temporal para el visor (inline) o para descargar. Express no recibe enlaces. */
  async enlace(id: string, clave: ClaveArchivo, descarga: boolean, quien: ConsumidorBiblioteca) {
    if (quien.tipo !== 'usuario') {
      throw new ForbiddenException('Desde Express los documentos solo se pueden ver.');
    }
    if (descarga && !quien.puedeDescargar) {
      throw new ForbiddenException('No tienes permiso para descargar documentos.');
    }
    const archivo = await this.archivo(id, clave);
    const minutos = minutosEnlace();
    const url = await this.almacenamiento.urlFirmada(archivo.ruta, {
      descarga,
      nombre: archivo.nombre,
      minutos,
    });
    return { url, expira_en: new Date(Date.now() + minutos * 60_000).toISOString() };
  }

  /**
   * El PDF en sí, sin entregar un enlace (lo usa el servidor de Express). `descarga` lo marca
   * para guardarse: solo quien puede descargar.
   */
  async contenido(id: string, clave: ClaveArchivo, descarga: boolean, quien: ConsumidorBiblioteca) {
    if (descarga && !quien.puedeDescargar) {
      throw new ForbiddenException('No tienes permiso para descargar documentos.');
    }
    if (clave === 'ocr' && quien.tipo === 'express') {
      throw new ForbiddenException('La versión con OCR está disponible en GCP Pro.');
    }
    const archivo = await this.archivo(id, clave);
    const { flujo, tamano } = await this.almacenamiento.leer(archivo.ruta);
    return { flujo, tamano, nombre: archivo.nombre, tipoMime: archivo.tipoMime };
  }

  private async publicado(id: string) {
    const doc = await this.prisma.bibDocumento.findFirst({
      where: { id, ...PUBLICADO },
      include: INCLUIR_PUBLICADO,
    });
    if (!doc) throw new NotFoundException('El documento no existe o no está publicado.');
    return doc;
  }

  private async archivo(id: string, clave: ClaveArchivo) {
    const archivo = await this.prisma.bibArchivo.findFirst({
      where: { documentoId: id, clave: aClaveDb(clave), documento: PUBLICADO },
    });
    if (!archivo) throw new NotFoundException('El documento no tiene ese archivo publicado.');
    return archivo;
  }
}
