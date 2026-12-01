import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import {
  AcuseFase3DirectaDto,
  CaracterDirectaDto,
  DesiertoFase3DirectaDto,
  DictamenDirectaDto,
  DocumentoFase3DirectaDto,
  TIPOS_DOCUMENTO_FASE3_DIRECTA,
  type TipoDocumentoFase3Directa,
} from './fase3.dto';
import { Fase3DirectaService } from './fase3.service';

@ApiTags('Contratación Directa · Fase 3')
@ApiBearerAuth('JWT-auth')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Controller('contratacion-directa/expedientes/:expedienteId/fase-3')
export class Fase3DirectaController {
  constructor(private readonly fase3: Fase3DirectaService) {}

  @Get()
  @Roles('ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR', 'UNIVERSITAS', 'SUPERVISOR')
  estado(@Param('expedienteId') expedienteId: string, @CurrentUser() user: UsuarioActual) {
    return this.fase3.getEstado(expedienteId, user);
  }

  @Put('caracter')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  caracter(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: CaracterDirectaDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase3.setCaracter(expedienteId, dto, user);
  }

  @Put('dictamenes/:evaluacionId')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  dictamen(
    @Param('expedienteId') expedienteId: string,
    @Param('evaluacionId') evaluacionId: string,
    @Body() dto: DictamenDirectaDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase3.guardarDictamen(expedienteId, evaluacionId, dto, user);
  }

  @Post('documentos/:tipo')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  emitir(
    @Param('expedienteId') expedienteId: string,
    @Param('tipo') tipo: TipoDocumentoFase3Directa,
    @Body() dto: DocumentoFase3DirectaDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    if (!TIPOS_DOCUMENTO_FASE3_DIRECTA.includes(tipo)) {
      throw new BadRequestException('Tipo de documento de adjudicación inválido.');
    }
    return this.fase3.emitir(expedienteId, tipo, dto, user);
  }

  @Post('notificaciones/:evaluacionId/acuse')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: 5 * 1024 * 1024 } }))
  acuse(
    @Param('expedienteId') expedienteId: string,
    @Param('evaluacionId') evaluacionId: string,
    @Body() dto: AcuseFase3DirectaDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase3.cargarAcuse(expedienteId, evaluacionId, dto.fecha, archivo, user);
  }

  @Get('documentos/:documentoId/download')
  @Roles('ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR', 'UNIVERSITAS', 'SUPERVISOR')
  async descargar(
    @Param('expedienteId') expedienteId: string,
    @Param('documentoId') documentoId: string,
    @CurrentUser() user: UsuarioActual,
    @Res({ passthrough: false }) response: Response,
  ) {
    const doc = await this.fase3.descargar(expedienteId, documentoId, user);
    response
      .type(doc.mimeType)
      .set('X-Content-Type-Options', 'nosniff')
      .attachment(doc.nombre)
      .send(doc.contenido);
  }

  @Post('cerrar')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  cerrar(@Param('expedienteId') expedienteId: string, @CurrentUser() user: UsuarioActual) {
    return this.fase3.cerrar(expedienteId, user);
  }

  @Post('desierto')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  desierto(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: DesiertoFase3DirectaDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase3.declararDesierto(expedienteId, dto, user);
  }
}
