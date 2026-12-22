import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import {
  crearDocxDirecta,
  crearPdfDirecta,
  disposicionDirecta,
  MIME_DOCX,
} from '../contratacion-directa/contratacion-directa.documento';
import { ModalidadesExcluidasService } from './modalidades-excluidas.service';

const escritura = ['ADMIN_ENTE', 'EJECUTOR', 'UNIVERSITAS'] as const;
const lectura = [...escritura, 'SUPERVISOR', 'VISUALIZADOR'] as const;
@ApiTags('Modalidades Excluidas')
@ApiBearerAuth('JWT-auth')
@Controller('modalidades-excluidas/expedientes/:id/fases/:fase')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class ModalidadesExcluidasController {
  constructor(private readonly servicio: ModalidadesExcluidasService) {}
  @Get()
  @Roles(...lectura)
  leer(
    @Param('id') id: string,
    @Param('fase', ParseIntPipe) fase: number,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.servicio.leer(id, fase, user);
  }
  @Put()
  @Roles(...escritura)
  guardar(
    @Param('id') id: string,
    @Param('fase', ParseIntPipe) fase: number,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.servicio.guardar(id, fase, body, user);
  }
  @Get('documentos/:clave/:formato')
  @Roles(...lectura)
  async documento(
    @Param('id') id: string,
    @Param('fase', ParseIntPipe) fase: number,
    @Param('clave') clave: string,
    @Param('formato') formato: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    if (!['pdf', 'docx'].includes(formato)) throw new BadRequestException('Formato inválido');
    const doc = await this.servicio.documento(id, fase, clave, user);
    const pdf = formato === 'pdf';
    const contenido = pdf
      ? await crearPdfDirecta([doc])
      : crearDocxDirecta(doc.titulo, doc.secciones);
    const nombre = doc.titulo.replace(/[\\/:*?"<>|\p{Cc}]/gu, '-').slice(0, 135);
    return new StreamableFile(contenido, {
      type: pdf ? 'application/pdf' : MIME_DOCX,
      disposition: disposicionDirecta(nombre + '.' + formato, true),
    });
  }
  @Post('archivos')
  @Roles(...escritura)
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: 25 * 1024 * 1024, files: 1 } }))
  subir(
    @Param('id') id: string,
    @Param('fase', ParseIntPipe) fase: number,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.servicio.subir(id, fase, archivo, user);
  }
  @Get('archivos/:archivoId')
  @Roles(...lectura)
  async archivo(
    @Param('id') id: string,
    @Param('fase', ParseIntPipe) fase: number,
    @Param('archivoId') archivoId: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    const archivo = await this.servicio.archivo(id, fase, archivoId, user);
    return new StreamableFile(archivo.contenido, {
      type: archivo.mime,
      disposition: disposicionDirecta(archivo.nombre, true),
    });
  }
}
