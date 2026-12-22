import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EstadoFlujoBiblioteca, Prisma, RolUsuario } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import {
  AlmacenamientoBiblioteca,
  CARPETA_OCULTOS,
  CARPETA_PENDIENTE,
  CARPETA_POR_TIPO,
  carpetaDe,
  minutosEnlace,
  rutaEnCarpeta,
} from './almacenamiento/almacenamiento';
import { tituloDocumento } from './campos-por-tipo';
import type { GuardarDocumentoDto, ListarDocumentosQueryDto } from './dto/biblioteca.dto';
import {
  aDocumento,
  aEvento,
  INCLUIR_DOCUMENTO,
  INCLUIR_HISTORIAL,
  type DocumentoDb,
} from './mapeo';
import {
  puedeDespublicar,
  puedeEditar,
  puedeEnviarARevision,
  puedeRevisar,
  requiereMotivoEdicion,
  subeVersionAlEnviar,
  validarArchivoPdf,
  validarParaEnvio,
} from './reglas';
import {
  aAccionDb,
  aClaveDb,
  aEstadoDb,
  aTipoDb,
  deEstadoDb,
  deTipoDb,
  ESTADOS_FLUJO,
  type AccionHistorial,
  type CambioCampo,
  type ClaveArchivo,
  type DocumentoBiblioteca,
  type EstadoFlujo,
  type Paginado,
  type TipoDocumento,
  type ValorCampo,
} from './tipos';

/** Quien opera, tal como lo deja el JWT en `request.user`. */
export interface Operador {
  id: string;
  rol: string;
}

type Tx = Prisma.TransactionClient;

const NO_EXISTE = 'El documento no existe o no tienes acceso.';
const EN_REVISION = 'El documento está en revisión y no se puede editar.';

@Injectable()
export class DocumentosService {
  private readonly logger = new Logger(DocumentosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly almacenamiento: AlmacenamientoBiblioteca,
  ) {}

  // ---------------------------------------------------------------------------------------
  // Visibilidad: el curador solo ve lo que cargó; el revisor ve toda la biblioteca.
  // ---------------------------------------------------------------------------------------

  private visibles(op: Operador): Prisma.BibDocumentoWhereInput {
    return op.rol === 'CURADOR' ? { deletedAt: null, creadoPorId: op.id } : { deletedAt: null };
  }

  private async buscar(id: string, op: Operador, tx: Tx = this.prisma): Promise<DocumentoDb> {
    const doc = await tx.bibDocumento.findFirst({
      where: { id, ...this.visibles(op) },
      include: INCLUIR_DOCUMENTO,
    });
    // Para el curador, los documentos ajenos no existen.
    if (!doc) throw new NotFoundException(NO_EXISTE);
    return doc;
  }

  private async registrar(
    tx: Tx,
    doc: { id: string; version: number; estadoFlujo: EstadoFlujoBiblioteca },
    accion: AccionHistorial,
    estadoAnterior: EstadoFlujo | null,
    op: Operador,
    motivo: string | null = null,
    cambios: CambioCampo[] = [],
  ) {
    await tx.bibHistorial.create({
      data: {
        documentoId: doc.id,
        version: doc.version,
        accion: aAccionDb(accion),
        estadoAnterior: estadoAnterior ? aEstadoDb(estadoAnterior) : null,
        estadoNuevo: doc.estadoFlujo,
        motivo,
        cambios: cambios as unknown as Prisma.InputJsonValue,
        usuarioId: op.id,
        rol: op.rol as RolUsuario,
      },
    });
  }

  /** Solo se guardan etiquetas que existen y están activas. */
  private async etiquetasValidas(tx: Tx, ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const activas = await tx.bibEtiqueta.findMany({
      where: { id: { in: [...new Set(ids)] }, activa: true },
      select: { id: true },
    });
    const validas = new Set(activas.map((e) => e.id));
    return ids.filter((id, i) => validas.has(id) && ids.indexOf(id) === i);
  }

  private datosDocumento(dto: GuardarDocumentoDto) {
    return {
      tipoDocumento: aTipoDb(dto.tipo_documento),
      titulo: tituloDocumento(dto.campos).slice(0, 500),
      campos: dto.campos as Prisma.InputJsonValue,
      categorias: dto.indexacion.categorias,
      // undefined: Prisma no toca la columna.
      temaPrincipal: dto.indexacion.tema_principal?.trim(),
      otrosTemas: dto.indexacion.otros_temas,
      resumenDescriptivo: dto.indexacion.resumen_descriptivo,
      resumenCorto: dto.indexacion.resumen_corto,
      palabraClave: dto.indexacion.palabra_clave,
      noLegible: dto.no_legible,
      legibleOcr: dto.legible_ocr ?? null,
    };
  }

  // ---------------------------------------------------------------------------------------
  // Lectura
  // ---------------------------------------------------------------------------------------

  async listar(
    query: ListarDocumentosQueryDto,
    op: Operador,
  ): Promise<Paginado<DocumentoBiblioteca>> {
    const limit = query.limit ?? 10;
    const where: Prisma.BibDocumentoWhereInput = {
      ...this.visibles(op),
      ...(query.estado && { estadoFlujo: aEstadoDb(query.estado) }),
      ...(query.tipo && { tipoDocumento: aTipoDb(query.tipo) }),
    };
    const termino = query.search?.trim();
    if (termino) {
      where.OR = [
        { titulo: { contains: termino, mode: 'insensitive' } },
        { palabraClave: { contains: termino, mode: 'insensitive' } },
        { campos: { path: ['titulo_corto'], string_contains: termino } },
        { campos: { path: ['titulo_breve'], string_contains: termino } },
      ];
    }
    const total = await this.prisma.bibDocumento.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(Math.max(1, query.page ?? 1), totalPages);
    const docs = await this.prisma.bibDocumento.findMany({
      where,
      include: INCLUIR_DOCUMENTO,
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });
    return { data: docs.map(aDocumento), total, page, limit, totalPages };
  }

  async obtener(id: string, op: Operador) {
    const doc = await this.buscar(id, op);
    return { ...aDocumento(doc), restaurable: (await this.porQueNoRestaurable(doc)) === null };
  }

  /**
   * Por qué un documento no se puede restaurar, o null si se puede. Restaurar publica sin otra
   * revisión, así que solo vale para un despublicado intacto: con sus PDF y sin ediciones
   * desde la despublicación (lo último en su historial es la despublicación).
   */
  private async porQueNoRestaurable(doc: DocumentoDb, tx: Tx = this.prisma) {
    if (doc.estadoFlujo !== 'DESPUBLICADO') return 'Solo se restaura un documento despublicado.';
    if (doc.archivosEliminadosAt || !doc.archivos.some((a) => a.clave === 'PRINCIPAL')) {
      return 'Sus PDF ya se borraron: el curador debe adjuntarlos y reenviarlo a revisión.';
    }
    const ultimo = await tx.bibHistorial.findFirst({
      where: { documentoId: doc.id },
      orderBy: { createdAt: 'desc' },
      select: { accion: true },
    });
    if (ultimo?.accion !== 'DESPUBLICADO') {
      return 'Se editó después de despublicarlo: el curador debe reenviarlo a revisión.';
    }
    return null;
  }

  async historial(id: string, op: Operador) {
    await this.buscar(id, op);
    const eventos = await this.prisma.bibHistorial.findMany({
      where: { documentoId: id },
      include: INCLUIR_HISTORIAL,
      orderBy: { createdAt: 'asc' },
    });
    return eventos.map(aEvento);
  }

  async dashboard(op: Operador) {
    const where = this.visibles(op);
    const [porEstado, porTipoDb, recientes] = await Promise.all([
      this.prisma.bibDocumento.groupBy({ by: ['estadoFlujo'], where, _count: { _all: true } }),
      this.prisma.bibDocumento.groupBy({ by: ['tipoDocumento'], where, _count: { _all: true } }),
      this.prisma.bibHistorial.findMany({
        where: { documento: where },
        include: { ...INCLUIR_HISTORIAL, documento: { select: { titulo: true } } },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
    ]);
    const conteos = Object.fromEntries(ESTADOS_FLUJO.map((e) => [e, 0])) as Record<
      EstadoFlujo,
      number
    >;
    for (const fila of porEstado) conteos[deEstadoDb(fila.estadoFlujo)] = fila._count._all;
    const porTipo: Partial<Record<TipoDocumento, number>> = {};
    for (const fila of porTipoDb) porTipo[deTipoDb(fila.tipoDocumento)] = fila._count._all;
    return {
      conteos,
      pendientesAccion: op.rol === 'CURADOR' ? conteos.observado : conteos.pendiente_aprobacion,
      porTipo,
      actividadReciente: recientes.map((h) => ({ ...aEvento(h), titulo: h.documento.titulo })),
    };
  }

  // ---------------------------------------------------------------------------------------
  // Curador: carga y edición
  // ---------------------------------------------------------------------------------------

  /** Crea en borrador. Guardar un borrador no valida los obligatorios. */
  async crear(dto: GuardarDocumentoDto, op: Operador) {
    const id = await this.prisma.$transaction(async (tx) => {
      const etiquetas = await this.etiquetasValidas(tx, dto.indexacion.etiquetas);
      const datos = this.datosDocumento(dto);
      const doc = await tx.bibDocumento.create({
        data: {
          ...datos,
          creadoPorId: op.id,
          actualizadoPorId: op.id,
          etiquetas: { create: etiquetas.map((etiquetaId) => ({ etiquetaId })) },
        },
      });
      await this.registrar(tx, doc, 'creado', null, op);
      return doc.id;
    });
    return this.obtener(id, op);
  }

  async actualizar(id: string, dto: GuardarDocumentoDto, op: Operador) {
    await this.prisma.$transaction(async (tx) => {
      const doc = await this.buscar(id, op, tx);
      const estado = deEstadoDb(doc.estadoFlujo);
      if (!puedeEditar(estado)) throw new ConflictException(EN_REVISION);
      const motivo = dto.motivo?.trim() || null;
      if (requiereMotivoEdicion(estado) && !motivo) {
        throw new BadRequestException({
          statusCode: 400,
          message: 'Indica el motivo de la edición.',
          detalles: { motivo: 'Indica el motivo de la edición.' },
        });
      }
      if (estado === 'publicado' && aTipoDb(dto.tipo_documento) !== doc.tipoDocumento) {
        // Sus PDF ya están en la carpeta del tipo: cambiarlo exige despublicar y reenviar.
        throw new BadRequestException(
          'Un documento publicado no puede cambiar de tipo. Pídele al revisor que lo despublique.',
        );
      }
      const etiquetas = await this.etiquetasValidas(tx, dto.indexacion.etiquetas);
      const cambios = calcularCambios(aDocumento(doc), { ...dto, etiquetas });
      if (cambios.length === 0) return;

      const datos = this.datosDocumento(dto);
      const actualizado = await tx.bibDocumento.update({
        where: { id },
        data: {
          ...datos,
          actualizadoPorId: op.id,
          // Editar un documento publicado crea una versión nueva; sigue publicado.
          version: estado === 'publicado' ? { increment: 1 } : undefined,
          etiquetas: {
            deleteMany: {},
            create: etiquetas.map((etiquetaId) => ({ etiquetaId })),
          },
        },
      });
      await this.registrar(tx, actualizado, 'editado', estado, op, motivo, cambios);
    });
    return this.obtener(id, op);
  }

  async subirArchivo(
    id: string,
    clave: ClaveArchivo,
    archivo: Express.Multer.File | undefined,
    op: Operador,
  ) {
    if (!archivo) throw new BadRequestException('Adjunta el archivo PDF.');
    const error = validarArchivoPdf({
      name: archivo.originalname,
      size: archivo.size,
      type: archivo.mimetype,
    });
    if (error) throw new BadRequestException(error);

    const doc = await this.buscar(id, op);
    if (!puedeEditar(deEstadoDb(doc.estadoFlujo))) throw new ConflictException(EN_REVISION);

    const anterior = doc.archivos.find((a) => a.clave === aClaveDb(clave));
    // Lo publicado vive en la carpeta de su tipo; todo lo demás, en «pendiente».
    const carpeta =
      doc.estadoFlujo === 'PUBLICADO'
        ? CARPETA_POR_TIPO[deTipoDb(doc.tipoDocumento)]
        : CARPETA_PENDIENTE;
    const ruta = `${carpeta}/${doc.id}/${clave}-${Date.now()}.pdf`;
    const tipoMime = archivo.mimetype || 'application/pdf';
    await this.almacenamiento.subir(ruta, archivo.buffer, tipoMime);
    const nombre = nombreArchivo(archivo.originalname);

    try {
      await this.guardarArchivo(
        id,
        clave,
        { nombre, tamano: archivo.size, tipoMime, ruta },
        doc,
        op,
        anterior?.nombre ?? null,
      );
    } catch (error) {
      await this.borrarDelAlmacenamiento(ruta);
      throw error;
    }
    if (anterior) await this.borrarDelAlmacenamiento(anterior.ruta);
    return this.obtener(id, op);
  }

  private async guardarArchivo(
    id: string,
    clave: ClaveArchivo,
    archivo: { nombre: string; tamano: number; tipoMime: string; ruta: string },
    doc: DocumentoDb,
    op: Operador,
    nombreAnterior: string | null,
  ) {
    const { nombre, tamano, tipoMime, ruta } = archivo;
    await this.prisma.$transaction(async (tx) => {
      await tx.bibArchivo.upsert({
        where: { documentoId_clave: { documentoId: id, clave: aClaveDb(clave) } },
        update: {
          nombre,
          tamanoBytes: tamano,
          tipoMime,
          ruta,
          subidoPorId: op.id,
          subidoAt: new Date(),
        },
        create: {
          documentoId: id,
          clave: aClaveDb(clave),
          nombre,
          tamanoBytes: tamano,
          tipoMime,
          ruta,
          subidoPorId: op.id,
        },
      });
      const actualizado = await tx.bibDocumento.update({
        where: { id },
        data: { actualizadoPorId: op.id },
      });
      await this.registrar(tx, actualizado, 'editado', deEstadoDb(doc.estadoFlujo), op, null, [
        { campo: `archivo.${clave}`, antes: nombreAnterior, despues: nombre },
      ]);
    });
  }

  async quitarArchivo(id: string, clave: ClaveArchivo, op: Operador) {
    const doc = await this.buscar(id, op);
    if (!puedeEditar(deEstadoDb(doc.estadoFlujo))) throw new ConflictException(EN_REVISION);
    const anterior = doc.archivos.find((a) => a.clave === aClaveDb(clave));
    if (!anterior) return aDocumento(doc);

    await this.prisma.$transaction(async (tx) => {
      await tx.bibArchivo.delete({ where: { id: anterior.id } });
      const actualizado = await tx.bibDocumento.update({
        where: { id },
        data: { actualizadoPorId: op.id },
      });
      await this.registrar(tx, actualizado, 'editado', deEstadoDb(doc.estadoFlujo), op, null, [
        { campo: `archivo.${clave}`, antes: anterior.nombre, despues: null },
      ]);
    });
    await this.borrarDelAlmacenamiento(anterior.ruta);
    return this.obtener(id, op);
  }

  /** Enlace temporal para abrir un PDF del documento desde el Admin. */
  async enlaceArchivo(id: string, clave: ClaveArchivo, descarga: boolean, op: Operador) {
    const doc = await this.buscar(id, op);
    const archivo = doc.archivos.find((a) => a.clave === aClaveDb(clave));
    if (!archivo) throw new NotFoundException('El documento no tiene ese archivo.');
    const minutos = minutosEnlace();
    const url = await this.almacenamiento.urlFirmada(archivo.ruta, {
      descarga,
      nombre: archivo.nombre,
      minutos,
    });
    return { url, expira_en: new Date(Date.now() + minutos * 60_000).toISOString() };
  }

  /**
   * Borrador, observado o despublicado → pendiente de aprobación. Aquí sí se validan los
   * obligatorios. Un despublicado trae de vuelta sus PDF de «ocultos» a «pendiente».
   */
  async enviarARevision(id: string, op: Operador) {
    const doc = await this.buscar(id, op);
    const estado = deEstadoDb(doc.estadoFlujo);
    if (!puedeEnviarARevision(estado)) {
      throw new ConflictException('Este documento no se puede enviar a revisión.');
    }
    const errores = validarParaEnvio(aDocumento(doc));
    if (Object.keys(errores).length > 0) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'Faltan datos obligatorios para enviar a revisión.',
        detalles: errores,
      });
    }
    await this.moverYActualizar(doc, CARPETA_PENDIENTE, async (tx) => {
      const actual = await this.buscar(id, op, tx);
      const estadoActual = deEstadoDb(actual.estadoFlujo);
      if (!puedeEnviarARevision(estadoActual)) {
        throw new ConflictException('Este documento no se puede enviar a revisión.');
      }
      const actualizado = await tx.bibDocumento.update({
        where: { id },
        data: {
          estadoFlujo: 'PENDIENTE_APROBACION',
          actualizadoPorId: op.id,
          version: subeVersionAlEnviar(estadoActual) ? { increment: 1 } : undefined,
          despublicadoAt: null,
          archivosEliminadosAt: null,
        },
      });
      await this.registrar(tx, actualizado, 'enviado_revision', estadoActual, op);
    });
    return this.obtener(id, op);
  }

  // ---------------------------------------------------------------------------------------
  // Revisor
  // ---------------------------------------------------------------------------------------

  /**
   * Aprobar publica el documento y mueve sus PDF de «pendiente» a la carpeta de su tipo, en una
   * sola operación: si el movimiento falla, el documento no cambia a publicado.
   */
  async aprobar(id: string, op: Operador) {
    const doc = await this.pendiente(id, op, this.prisma);
    const carpeta = CARPETA_POR_TIPO[deTipoDb(doc.tipoDocumento)];
    await this.moverYActualizar(doc, carpeta, async (tx) => {
      const actual = await this.pendiente(id, op, tx);
      const actualizado = await tx.bibDocumento.update({
        where: { id },
        data: {
          estadoFlujo: 'PUBLICADO',
          motivoRechazo: null,
          motivoDespublicacion: null,
          publicadoAt: new Date(),
          revisadoPorId: op.id,
        },
      });
      await this.registrar(tx, actualizado, 'aprobado', deEstadoDb(actual.estadoFlujo), op);
    });
    return this.obtener(id, op);
  }

  /** El revisor retira un publicado: sus PDF pasan a «ocultos» y se borran al vencer el plazo. */
  async despublicar(id: string, motivo: string, op: Operador) {
    if (op.rol !== 'REVISOR') throw new ForbiddenException('Solo el revisor despublica.');
    const limpio = motivo?.trim();
    if (!limpio) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'El motivo de la despublicación es obligatorio.',
        detalles: { motivo: 'El motivo de la despublicación es obligatorio.' },
      });
    }
    const doc = await this.buscar(id, op);
    if (!puedeDespublicar(deEstadoDb(doc.estadoFlujo))) {
      throw new ConflictException('Solo se despublica un documento publicado.');
    }
    await this.moverYActualizar(doc, CARPETA_OCULTOS, async (tx) => {
      const actual = await this.buscar(id, op, tx);
      if (!puedeDespublicar(deEstadoDb(actual.estadoFlujo))) {
        throw new ConflictException('Solo se despublica un documento publicado.');
      }
      const actualizado = await tx.bibDocumento.update({
        where: { id },
        data: {
          estadoFlujo: 'DESPUBLICADO',
          motivoDespublicacion: limpio,
          despublicadoAt: new Date(),
          revisadoPorId: op.id,
        },
      });
      await this.registrar(tx, actualizado, 'despublicado', 'publicado', op, limpio);
    });
    return this.obtener(id, op);
  }

  /**
   * El revisor deshace una despublicación: el documento vuelve a publicado (misma versión y
   * fecha de publicación) y sus PDF pasan de «ocultos» a la carpeta de su tipo.
   */
  async restaurar(id: string, motivo: string, op: Operador) {
    if (op.rol !== 'REVISOR') throw new ForbiddenException('Solo el revisor restaura.');
    const limpio = motivo?.trim();
    if (!limpio) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'El motivo de la restauración es obligatorio.',
        detalles: { motivo: 'El motivo de la restauración es obligatorio.' },
      });
    }
    const doc = await this.buscar(id, op);
    const impedimento = await this.porQueNoRestaurable(doc);
    if (impedimento) throw new ConflictException(impedimento);
    await this.moverYActualizar(doc, CARPETA_POR_TIPO[deTipoDb(doc.tipoDocumento)], async (tx) => {
      const actual = await this.buscar(id, op, tx);
      const otroImpedimento = await this.porQueNoRestaurable(actual, tx);
      if (otroImpedimento) throw new ConflictException(otroImpedimento);
      const actualizado = await tx.bibDocumento.update({
        where: { id },
        data: {
          estadoFlujo: 'PUBLICADO',
          motivoDespublicacion: null,
          despublicadoAt: null,
          revisadoPorId: op.id,
        },
      });
      await this.registrar(tx, actualizado, 'restaurado', 'despublicado', op, limpio);
    });
    return this.obtener(id, op);
  }

  async rechazar(id: string, motivo: string, op: Operador) {
    const limpio = motivo?.trim();
    if (!limpio) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'El motivo del rechazo es obligatorio.',
        detalles: { motivo: 'El motivo del rechazo es obligatorio.' },
      });
    }
    await this.prisma.$transaction(async (tx) => {
      const doc = await this.pendiente(id, op, tx);
      const actualizado = await tx.bibDocumento.update({
        where: { id },
        data: { estadoFlujo: 'OBSERVADO', motivoRechazo: limpio, revisadoPorId: op.id },
      });
      await this.registrar(tx, actualizado, 'rechazado', deEstadoDb(doc.estadoFlujo), op, limpio);
    });
    return this.obtener(id, op);
  }

  private async pendiente(id: string, op: Operador, tx: Tx) {
    if (op.rol !== 'REVISOR') throw new ForbiddenException('Solo el revisor aprueba o rechaza.');
    const doc = await this.buscar(id, op, tx);
    if (!puedeRevisar(deEstadoDb(doc.estadoFlujo))) {
      throw new ConflictException('El documento no está pendiente de aprobación.');
    }
    return doc;
  }

  /**
   * Copia los PDF del documento a `carpeta`, actualiza las rutas y aplica `actualizar` en una
   * transacción. Si algo falla se borran las copias y nada cambia; si sale bien, se borran los
   * originales. Así el estado y la ubicación de los archivos nunca quedan desincronizados.
   */
  private async moverYActualizar(
    doc: DocumentoDb,
    carpeta: string,
    actualizar: (tx: Tx) => Promise<void>,
  ) {
    const movidos: { id: string; origen: string; destino: string }[] = [];
    try {
      for (const archivo of doc.archivos) {
        if (carpetaDe(archivo.ruta) === carpeta) continue;
        const destino = rutaEnCarpeta(carpeta, archivo.ruta);
        try {
          await this.almacenamiento.copiar(archivo.ruta, destino);
        } catch (error) {
          this.logger.error(`No se pudo mover ${archivo.ruta}: ${(error as Error).message}`);
          throw new InternalServerErrorException(
            'No se pudo mover el archivo en el almacenamiento. El documento no cambió de estado.',
          );
        }
        movidos.push({ id: archivo.id, origen: archivo.ruta, destino });
      }
      await this.prisma.$transaction(async (tx) => {
        for (const m of movidos) {
          await tx.bibArchivo.update({ where: { id: m.id }, data: { ruta: m.destino } });
        }
        await actualizar(tx);
      });
    } catch (error) {
      await Promise.all(movidos.map((m) => this.borrarDelAlmacenamiento(m.destino)));
      throw error;
    }
    await Promise.all(movidos.map((m) => this.borrarDelAlmacenamiento(m.origen)));
  }

  private async borrarDelAlmacenamiento(ruta: string) {
    try {
      await this.almacenamiento.borrar(ruta);
    } catch (error) {
      // El registro ya cambió: un archivo huérfano no debe tumbar la operación.
      this.logger.warn(`No se pudo borrar ${ruta}: ${(error as Error).message}`);
    }
  }
}

function igual(a: unknown, b: unknown) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Diferencias entre lo guardado y lo recibido, para el historial. */
function calcularCambios(
  doc: DocumentoBiblioteca,
  dto: GuardarDocumentoDto & { etiquetas: string[] },
): CambioCampo[] {
  const cambios: CambioCampo[] = [];
  const campos: Record<string, ValorCampo> = dto.campos;
  for (const clave of new Set([...Object.keys(doc.campos), ...Object.keys(campos)])) {
    if (!igual(doc.campos[clave], campos[clave])) {
      cambios.push({ campo: clave, antes: doc.campos[clave], despues: campos[clave] });
    }
  }
  const nueva = {
    ...dto.indexacion,
    tema_principal: dto.indexacion.tema_principal?.trim() ?? doc.indexacion.tema_principal,
    etiquetas: dto.etiquetas,
  };
  for (const clave of Object.keys(nueva) as (keyof typeof nueva)[]) {
    const antes = doc.indexacion[clave];
    const despues = nueva[clave];
    const distintos =
      clave === 'etiquetas'
        ? !igual([...doc.indexacion.etiquetas].sort(), [...dto.etiquetas].sort())
        : !igual(antes, despues);
    if (distintos) cambios.push({ campo: `indexacion.${clave}`, antes, despues });
  }
  if (doc.no_legible !== dto.no_legible) {
    cambios.push({ campo: 'no_legible', antes: doc.no_legible, despues: dto.no_legible });
  }
  const legibleOcr = dto.legible_ocr ?? null;
  if (doc.legible_ocr !== legibleOcr) {
    cambios.push({ campo: 'legible_ocr', antes: doc.legible_ocr, despues: legibleOcr });
  }
  if (doc.tipo_documento !== dto.tipo_documento) {
    cambios.push({
      campo: 'tipo_documento',
      antes: doc.tipo_documento,
      despues: dto.tipo_documento,
    });
  }
  return cambios;
}

/** Multer entrega el nombre en latin1; se recupera el UTF-8 original (acentos). */
function nombreArchivo(original: string): string {
  const utf8 = Buffer.from(original, 'latin1').toString('utf8');
  const nombre = utf8.includes('�') ? original : utf8;
  return nombre.slice(0, 255);
}
