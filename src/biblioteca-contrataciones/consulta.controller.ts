import {
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AlmacenamientoBiblioteca, disposicion } from './almacenamiento/almacenamiento';
import { EnlacesFirmados } from './almacenamiento/enlaces-firmados';
import { ClaveArchivoPipe } from './clave-archivo.pipe';
import { ConsultaBibliotecaGuard, type RequestBiblioteca } from './consulta.guard';
import { ConsultaBibliotecaService, type ConsumidorBiblioteca } from './consulta.service';
import { EnlaceArchivoQueryDto, ListarPublicadosQueryDto } from './dto/biblioteca.dto';
import { CLAVES_ARCHIVO, type ClaveArchivo } from './tipos';

const consumidor = (req: RequestBiblioteca): ConsumidorBiblioteca =>
  req.consumidorBiblioteca ?? { tipo: 'usuario', puedeDescargar: true };

/**
 * Consulta de la Biblioteca Legal para Pro y Express: solo documentos publicados.
 * Pro entra con su JWT (cualquier rol) y puede ver y descargar. Express entra desde su servidor
 * con la clave de servicio y la sesión del usuario: solo ve el documento (y su traducción), sin
 * enlaces, sin descarga y sin la versión con OCR, tampoco para su admin.
 */
@ApiTags('📚 Biblioteca Legal · Consulta')
@ApiBearerAuth('JWT-auth')
@Controller('biblioteca-contrataciones/publicados')
@UseGuards(ConsultaBibliotecaGuard)
export class ConsultaBibliotecaController {
  constructor(private readonly consulta: ConsultaBibliotecaService) {}

  @Get()
  @ApiOperation({ summary: 'Documentos publicados, con búsqueda y filtros' })
  listar(@Query() query: ListarPublicadosQueryDto, @Req() req: RequestBiblioteca) {
    return this.consulta.listar(query, consumidor(req));
  }

  @Get('filtros')
  @ApiOperation({ summary: 'Tipos, etiquetas y categorías con documentos publicados' })
  filtros() {
    return this.consulta.filtros();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de un documento publicado' })
  obtener(@Param('id', ParseUUIDPipe) id: string, @Req() req: RequestBiblioteca) {
    return this.consulta.obtener(id, consumidor(req));
  }

  @Get(':id/archivos/:clave/url')
  @ApiOperation({
    summary: 'Enlace temporal del PDF (solo usuarios con sesión)',
    description:
      'URL firmada que vence a los BIBLIOTECA_MINUTOS_ENLACE minutos (10). `descarga=true` ' +
      'descarga el archivo. Con la clave de Express responde 403: Express usa `contenido`.',
  })
  @ApiParam({ name: 'clave', enum: CLAVES_ARCHIVO })
  enlace(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clave', ClaveArchivoPipe) clave: ClaveArchivo,
    @Query() query: EnlaceArchivoQueryDto,
    @Req() req: RequestBiblioteca,
  ) {
    return this.consulta.enlace(id, clave, query.descarga ?? false, consumidor(req));
  }

  @Get(':id/archivos/:clave/contenido')
  @ApiOperation({
    summary: 'El PDF en sí, sin entregar un enlace',
    description:
      'Lo usa el servidor de Express. Sin `descarga` se muestra (inline); con `descarga=true` ' +
      'se descarga. Desde Express, `descarga=true` y la clave `ocr` responden 403.',
  })
  @ApiParam({ name: 'clave', enum: CLAVES_ARCHIVO })
  async contenido(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clave', ClaveArchivoPipe) clave: ClaveArchivo,
    @Query() query: EnlaceArchivoQueryDto,
    @Req() req: RequestBiblioteca,
    @Res({ passthrough: true }) res: Response,
  ) {
    const descarga = query.descarga ?? false;
    const archivo = await this.consulta.contenido(id, clave, descarga, consumidor(req));
    res.set({
      'Content-Type': archivo.tipoMime || 'application/pdf',
      'Content-Length': String(archivo.tamano),
      'Content-Disposition': disposicion(descarga ? 'attachment' : 'inline', archivo.nombre),
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(archivo.flujo);
  }
}

/**
 * Sirve los enlaces firmados del almacenamiento local. No pide sesión: la firma del enlace es
 * el permiso, y vence a los pocos minutos. Con Google Cloud Storage esta ruta no se usa,
 * porque los enlaces apuntan directo al bucket.
 */
@ApiTags('📚 Biblioteca Legal · Consulta')
@Controller('biblioteca-contrataciones/archivos')
export class ArchivosFirmadosController {
  constructor(
    private readonly enlaces: EnlacesFirmados,
    @Inject(AlmacenamientoBiblioteca) private readonly almacenamiento: AlmacenamientoBiblioteca,
  ) {}

  @Get('firmado')
  @ApiOperation({ summary: 'Abrir un PDF con un enlace firmado (almacenamiento local)' })
  @ApiQuery({ name: 't', description: 'Token del enlace' })
  async firmado(@Query('t') token: string, @Res({ passthrough: true }) res: Response) {
    const enlace = this.enlaces.verificar(token);
    const { flujo, tamano } = await this.almacenamiento.leer(enlace.r);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Length': String(tamano),
      'Content-Disposition': disposicion(enlace.d ? 'attachment' : 'inline', enlace.n),
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(flujo);
  }
}
