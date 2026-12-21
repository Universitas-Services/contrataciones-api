import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TAMANO_MAXIMO_PDF } from './campos-por-tipo';
import { ClaveArchivoPipe } from './clave-archivo.pipe';
import { DocumentosService, type Operador } from './documentos.service';
import { CatalogosService, EtiquetasService } from './etiquetas-catalogos.service';
import {
  DespublicarDocumentoDto,
  RestaurarDocumentoDto,
  EnlaceArchivoQueryDto,
  GuardarDocumentoDto,
  ListarDocumentosQueryDto,
  ListarEtiquetasQueryDto,
  NombreEtiquetaDto,
  OpcionCatalogoDto,
  RechazarDocumentoDto,
} from './dto/biblioteca.dto';
import { CLAVES_ARCHIVO, CATALOGOS, type ClaveArchivo } from './tipos';

/**
 * Biblioteca Legal de Contrataciones Públicas (curaduría). El CURADOR carga y corrige
 * documentos; el REVISOR los aprueba (se publican) o los devuelve con observaciones.
 * No confundir con `/biblioteca/*`, que es la normativa y las cláusulas del ente.
 */
@ApiTags('📚 Biblioteca Legal de Contrataciones')
@ApiBearerAuth('JWT-auth')
@Controller('biblioteca-contrataciones')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('CURADOR', 'REVISOR')
export class BibliotecaContratacionesController {
  constructor(
    private readonly documentos: DocumentosService,
    private readonly etiquetas: EtiquetasService,
    private readonly catalogos: CatalogosService,
  ) {}

  // ---- Panel ------------------------------------------------------------------------------

  @Get('dashboard')
  @ApiOperation({
    summary: 'Panel de trabajo',
    description:
      'Conteos por estado y por tipo, y actividad reciente. El curador solo ve lo suyo; ' +
      '`pendientesAccion` son sus observados (curador) o los pendientes de aprobación (revisor).',
  })
  dashboard(@CurrentUser() op: Operador) {
    return this.documentos.dashboard(op);
  }

  // ---- Documentos -------------------------------------------------------------------------

  @Get('documentos')
  @ApiOperation({ summary: 'Listar documentos (paginado, por estado, tipo y búsqueda)' })
  listar(@Query() query: ListarDocumentosQueryDto, @CurrentUser() op: Operador) {
    return this.documentos.listar(query, op);
  }

  @Get('documentos/:id')
  @ApiOperation({ summary: 'Consultar un documento' })
  obtener(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() op: Operador) {
    return this.documentos.obtener(id, op);
  }

  @Get('documentos/:id/historial')
  @ApiOperation({ summary: 'Historial del documento (del más antiguo al más reciente)' })
  historial(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() op: Operador) {
    return this.documentos.historial(id, op);
  }

  @Post('documentos')
  @Roles('CURADOR')
  @ApiOperation({
    summary: 'Crear un documento (borrador)',
    description: 'Guardar un borrador no valida los obligatorios; eso pasa al enviarlo a revisión.',
  })
  crear(@Body() dto: GuardarDocumentoDto, @CurrentUser() op: Operador) {
    return this.documentos.crear(dto, op);
  }

  @Put('documentos/:id')
  @Roles('CURADOR')
  @ApiOperation({
    summary: 'Editar un documento',
    description:
      'No se puede editar mientras está pendiente de aprobación. Si está observado o publicado ' +
      'exige `motivo`; editar uno publicado sube la versión y sigue publicado.',
  })
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GuardarDocumentoDto,
    @CurrentUser() op: Operador,
  ) {
    return this.documentos.actualizar(id, dto, op);
  }

  @Post('documentos/:id/archivos/:clave')
  @Roles('CURADOR')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: TAMANO_MAXIMO_PDF } }))
  @ApiOperation({
    summary: 'Adjuntar o reemplazar un PDF (principal, ocr o traducido)',
    description: 'Solo PDF, máximo 25 MB. Acepta el token corto de subida.',
  })
  @ApiParam({ name: 'clave', enum: CLAVES_ARCHIVO })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  subirArchivo(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clave', ClaveArchivoPipe) clave: ClaveArchivo,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @CurrentUser() op: Operador,
  ) {
    return this.documentos.subirArchivo(id, clave, archivo, op);
  }

  @Delete('documentos/:id/archivos/:clave')
  @Roles('CURADOR')
  @ApiOperation({ summary: 'Quitar un PDF del documento' })
  @ApiParam({ name: 'clave', enum: CLAVES_ARCHIVO })
  quitarArchivo(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clave', ClaveArchivoPipe) clave: ClaveArchivo,
    @CurrentUser() op: Operador,
  ) {
    return this.documentos.quitarArchivo(id, clave, op);
  }

  @Get('documentos/:id/archivos/:clave/url')
  @ApiOperation({
    summary: 'Enlace temporal para ver o descargar un PDF',
    description:
      'Devuelve una URL firmada que vence a los BIBLIOTECA_MINUTOS_ENLACE minutos (10). ' +
      'Con `descarga=true` el navegador descarga el archivo; si no, lo muestra.',
  })
  @ApiParam({ name: 'clave', enum: CLAVES_ARCHIVO })
  enlaceArchivo(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('clave', ClaveArchivoPipe) clave: ClaveArchivo,
    @Query() query: EnlaceArchivoQueryDto,
    @CurrentUser() op: Operador,
  ) {
    return this.documentos.enlaceArchivo(id, clave, query.descarga ?? false, op);
  }

  @Post('documentos/:id/enviar')
  @Roles('CURADOR')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Enviar a revisión',
    description:
      'Valida los obligatorios del tipo, los PDF y la indexación. Si falta algo responde 400 ' +
      'con `detalles` (campo → mensaje).',
  })
  @ApiResponse({ status: 400, description: 'Faltan datos obligatorios' })
  enviar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() op: Operador) {
    return this.documentos.enviarARevision(id, op);
  }

  @Post('documentos/:id/aprobar')
  @Roles('REVISOR')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Aprobar (publica el documento)' })
  aprobar(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() op: Operador) {
    return this.documentos.aprobar(id, op);
  }

  @Post('documentos/:id/rechazar')
  @Roles('REVISOR')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rechazar con observaciones (el motivo es obligatorio)' })
  rechazar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RechazarDocumentoDto,
    @CurrentUser() op: Operador,
  ) {
    return this.documentos.rechazar(id, dto.motivo, op);
  }

  @Post('documentos/:id/despublicar')
  @Roles('REVISOR')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Despublicar (el motivo es obligatorio)',
    description:
      'Retira el documento de la biblioteca. Sus PDF pasan a la carpeta «ocultos» y se borran ' +
      'a los BIBLIOTECA_DIAS_OCULTOS días (30; «nunca» los conserva) si el curador no lo ' +
      'corrige y lo reenvía. El documento trae la fecha en archivos_se_borran_el.',
  })
  despublicar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DespublicarDocumentoDto,
    @CurrentUser() op: Operador,
  ) {
    return this.documentos.despublicar(id, dto.motivo, op);
  }

  @Post('documentos/:id/restaurar')
  @Roles('REVISOR')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Restaurar un despublicado (el motivo es obligatorio)',
    description:
      'Deshace una despublicación: el documento vuelve a publicado y sus PDF salen de «ocultos» ' +
      'a la carpeta de su tipo, sin otra revisión. Solo si nadie lo editó desde que se ' +
      'despublicó y sus PDF no se borraron; si no, el curador debe reenviarlo a revisión.',
  })
  restaurar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RestaurarDocumentoDto,
    @CurrentUser() op: Operador,
  ) {
    return this.documentos.restaurar(id, dto.motivo, op);
  }

  // ---- Etiquetas --------------------------------------------------------------------------

  @Get('etiquetas')
  @ApiOperation({
    summary: 'Listar etiquetas activas',
    description: 'Paginado con búsqueda y número de documentos. Con `todas=true`, sin paginar.',
  })
  listarEtiquetas(@Query() query: ListarEtiquetasQueryDto) {
    return this.etiquetas.listar(query);
  }

  @Post('etiquetas')
  @Roles('CURADOR')
  @ApiOperation({
    summary: 'Crear etiqueta',
    description:
      'Si ya existe (sin mayúsculas ni acentos) devuelve la existente con `existente: true`.',
  })
  crearEtiqueta(@Body() dto: NombreEtiquetaDto, @CurrentUser() op: Operador) {
    return this.etiquetas.crear(dto.nombre, op);
  }

  @Put('etiquetas/:id')
  @Roles('CURADOR')
  @ApiOperation({ summary: 'Renombrar etiqueta (se refleja en todos los documentos)' })
  renombrarEtiqueta(@Param('id', ParseUUIDPipe) id: string, @Body() dto: NombreEtiquetaDto) {
    return this.etiquetas.renombrar(id, dto.nombre);
  }

  @Delete('etiquetas/:id')
  @Roles('CURADOR')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Eliminar etiqueta (borrado lógico; se quita de los documentos)' })
  eliminarEtiqueta(@Param('id', ParseUUIDPipe) id: string) {
    return this.etiquetas.eliminar(id);
  }

  // ---- Catálogos --------------------------------------------------------------------------

  @Get('catalogos/:nombre')
  @ApiOperation({ summary: 'Opciones de un catálogo del formulario' })
  @ApiParam({ name: 'nombre', enum: CATALOGOS })
  catalogo(@Param('nombre') nombre: string) {
    return this.catalogos.obtener(nombre);
  }

  @Post('catalogos/:nombre')
  @Roles('CURADOR')
  @ApiOperation({ summary: '«[+] Agregar» una opción (si ya existe, devuelve la existente)' })
  @ApiParam({ name: 'nombre', enum: CATALOGOS })
  agregarOpcion(
    @Param('nombre') nombre: string,
    @Body() dto: OpcionCatalogoDto,
    @CurrentUser() op: Operador,
  ) {
    return this.catalogos.agregar(nombre, dto.valor, op);
  }
}
