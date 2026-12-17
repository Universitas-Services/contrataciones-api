import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Put,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { conUrlPublica, origenSolicitud } from './modelos-recaudo';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiConsumes,
  ApiBody,
} from '@nestjs/swagger';
import { DocumentosEjemploService } from './documentos-ejemplo.service';
import {
  CreateDocumentoEjemploDto,
  ModalidadDocumentoEjemploDto,
  UpdateDocumentoEjemploDto,
  QueryDocumentoEjemploDto,
} from './dto/documento-ejemplo.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { TIPOS_IMAGEN_PDF_O_WORD } from '../common/utils/tipos-archivo.util';

const ROLES_LECTURA = [
  'ADMIN_ENTE',
  'EJECUTOR',
  'UNIVERSITAS',
  'VISUALIZADOR',
  'SUPERVISOR',
] as const;

@ApiTags('🖼️ Documentos de Ejemplo')
@ApiBearerAuth('JWT-auth')
@Controller('documentos-ejemplo')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class DocumentosEjemploController {
  constructor(private readonly service: DocumentosEjemploService) {}

  @Get()
  @Roles(...ROLES_LECTURA)
  @ApiOperation({
    summary: 'Listar los documentos de ejemplo',
    description:
      'Guías visuales que carga UNIVERSITAS para que los entes vean cómo debe quedar cada ' +
      'documento. Admite paginación, búsqueda y filtro por estado.',
  })
  @ApiResponse({ status: 200, description: 'Listado obtenido exitosamente' })
  async findAll(@Query() query: QueryDocumentoEjemploDto, @Req() req: Request) {
    const resultado = await this.service.findAll(query);
    const origen = origenSolicitud(req);
    return { ...resultado, data: resultado.data.map((doc) => conUrlPublica(doc, origen)) };
  }

  @Get(':codigo')
  @Roles(...ROLES_LECTURA)
  @ApiOperation({
    summary: 'Consultar un documento de ejemplo',
    description:
      'Acepta el código legible (documento-01) o el UUID. El frontend usa el código para ' +
      'pedir directamente la imagen que corresponde a cada pantalla.',
  })
  @ApiResponse({ status: 200, description: 'Documento encontrado' })
  @ApiResponse({ status: 404, description: 'No existe un documento con ese código' })
  async findOne(
    @Param('codigo') codigo: string,
    @Query() query: ModalidadDocumentoEjemploDto,
    @Req() req: Request,
  ) {
    return conUrlPublica(await this.service.findOne(codigo, query.modalidad), origenSolicitud(req));
  }

  @Post()
  @Roles('UNIVERSITAS')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Cargar un documento de ejemplo',
    description:
      'Sube el nombre y el archivo en una sola llamada (JPG, PNG, WEBP, PDF o DOCX, máximo 10 MB). ' +
      'Si no se envía código, se asigna el siguiente de la serie: documento-01, documento-02…',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['nombre', 'file'],
      properties: {
        nombre: { type: 'string', example: 'Modelo de acta de inicio' },
        codigo: { type: 'string', example: 'documento-01' },
        descripcion: { type: 'string' },
        orden: { type: 'integer', example: 1 },
        modalidades: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['CONCURSO_ABIERTO', 'CONTRATACION_DIRECTA'],
          },
          description:
            'Modalidades a las que aplica; vacía = todas. Se puede repetir el campo, separar ' +
            'por comas o enviar un JSON.',
        },
        modalidad: {
          type: 'string',
          enum: ['GENERAL', 'CONCURSO_ABIERTO', 'CONTRATACION_DIRECTA'],
          deprecated: true,
          description: 'En desuso: usar modalidades.',
        },
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiResponse({ status: 201, description: 'Documento cargado exitosamente' })
  create(
    @Body() dto: CreateDocumentoEjemploDto,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 1024 * 1024 * 10 }), // 10MB
          new FileTypeValidator({ fileType: TIPOS_IMAGEN_PDF_O_WORD }),
        ],
      }),
    )
    file: Express.Multer.File,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.service.create(dto, file, user);
  }

  @Patch(':id')
  @Roles('UNIVERSITAS')
  @ApiOperation({ summary: 'Actualizar los datos de un documento de ejemplo' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateDocumentoEjemploDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.service.update(id, dto, user);
  }

  @Put(':id/imagen')
  @Roles('UNIVERSITAS')
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Reemplazar el archivo de un documento de ejemplo',
    description:
      'Conserva el código y los datos; sólo cambia el archivo (JPG, PNG, WEBP, PDF o DOCX, máximo 10 MB).',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  reemplazarImagen(
    @Param('id') id: string,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 1024 * 1024 * 10 }), // 10MB
          new FileTypeValidator({ fileType: TIPOS_IMAGEN_PDF_O_WORD }),
        ],
      }),
    )
    file: Express.Multer.File,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.service.reemplazarImagen(id, file, user);
  }

  @Delete(':id')
  @Roles('UNIVERSITAS')
  @ApiOperation({ summary: 'Eliminar un documento de ejemplo (borrado lógico)' })
  remove(@Param('id') id: string, @CurrentUser() user: UsuarioActual) {
    return this.service.remove(id, user);
  }
}
