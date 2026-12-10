import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import type { Response } from 'express';
import { AuthGuard } from '@nestjs/passport';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiTags,
  ApiBearerAuth,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
} from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { FormalizacionFase4Service } from './formalizacion-fase4.service';
import { DecaimientoService } from './decaimiento.service';
import { DocumentosFase4Service } from './documentos-fase4.service';
import { enviarDocumentoDocx } from '../generador-documentos/descarga.util';
import { GuardarContratoDto } from './dto/contrato.dto';
import { AcuseFase3DirectaDto } from '../contratacion-directa/fase3.dto';
import {
  CertificadoIncumplimientoDto,
  CierreDesiertoDto,
  DeclararDecaimientoDto,
  DecisionDecaimientoDto,
  NotificacionInfractorDto,
  NotificacionSubsiguienteDto,
  ResolucionDecaimientoDto,
} from './dto/decaimiento.dto';

@ApiTags('📜 Fase 4 — Formalización (Gestión)')
@ApiBearerAuth('JWT-auth')
@Controller('formalizacion-fase4/expediente/:expedienteId')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@ApiParam({ name: 'expedienteId' })
export class FormalizacionFase4Controller {
  constructor(
    private readonly fase4: FormalizacionFase4Service,
    private readonly decaimiento: DecaimientoService,
    private readonly documentos: DocumentosFase4Service,
  ) {}

  // ── Estado ──────────────────────────────────────────────────────────

  @Get()
  @Roles('ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR', 'UNIVERSITAS', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Estado completo de la Fase 4',
    description:
      'Carácter, compuertas, oferentes con su estatus y contrato, ciclo activo, historial de ciclos, candidatos a siguiente opción y participantes para el cierre.',
  })
  getEstado(@Param('expedienteId') expedienteId: string, @CurrentUser() user: UsuarioActual) {
    return this.fase4.getEstado(expedienteId, user);
  }

  // ── Contratos ───────────────────────────────────────────────────────

  @Get('contratos/:evaluacionId')
  @Roles('ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR', 'UNIVERSITAS', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Precarga del contrato de un adjudicado',
    description:
      'Si todavía no existe, clona el modelo de contrato de la Fase 1 y resuelve las variables. Devuelve también el diccionario `tokens` ya resuelto.',
  })
  getContrato(
    @Param('expedienteId') expedienteId: string,
    @Param('evaluacionId') evaluacionId: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase4.getContrato(expedienteId, evaluacionId, user);
  }

  @Put('contratos/:evaluacionId')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({ summary: 'Guardar borrador del contrato' })
  guardarBorrador(
    @Param('expedienteId') expedienteId: string,
    @Param('evaluacionId') evaluacionId: string,
    @Body() dto: GuardarContratoDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase4.guardarBorrador(expedienteId, evaluacionId, dto, user);
  }

  @Post('contratos/:evaluacionId/generar')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({ summary: 'Generar el contrato definitivo' })
  generarContrato(
    @Param('expedienteId') expedienteId: string,
    @Param('evaluacionId') evaluacionId: string,
    @Body() dto: GuardarContratoDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase4.generarContrato(expedienteId, evaluacionId, dto, user);
  }

  // ── Decaimiento ─────────────────────────────────────────────────────

  @Post('decaimientos')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({ summary: 'Declarar el decaimiento de una adjudicación' })
  declarar(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: DeclararDecaimientoDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.decaimiento.declarar(expedienteId, dto, user);
  }

  @Delete('decaimientos/activo')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({
    summary: 'Deshacer el ciclo activo',
    description: 'Solo mientras no se haya emitido el certificado de incumplimiento.',
  })
  deshacer(@Param('expedienteId') expedienteId: string, @CurrentUser() user: UsuarioActual) {
    return this.decaimiento.deshacer(expedienteId, user);
  }

  @Patch('decaimientos/activo/decision')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({ summary: 'Elegir siguiente opción o procedimiento desierto' })
  elegirDecision(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: DecisionDecaimientoDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.decaimiento.elegirDecision(expedienteId, dto, user);
  }

  @Put('decaimientos/activo/certificado')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({
    summary: 'Paso 1 — certificado de incumplimiento',
    description:
      'Los vencimientos de garantías (5 días hábiles) y de firma (8 días hábiles) los recalcula el servidor con los días no laborables del ente.',
  })
  certificado(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: CertificadoIncumplimientoDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.decaimiento.guardarCertificado(expedienteId, dto, user);
  }

  @Put('decaimientos/activo/resolucion')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({ summary: 'Paso 2 — resolución de decaimiento' })
  resolucion(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: ResolucionDecaimientoDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.decaimiento.guardarResolucion(expedienteId, dto, user);
  }

  @Post('decaimientos/activo/notificacion-infractor')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({ summary: 'Paso 3 — notificar el decaimiento al infractor' })
  notificarInfractor(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: NotificacionInfractorDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.decaimiento.notificarInfractor(expedienteId, dto, user);
  }

  @Post('decaimientos/activo/notificacion-subsiguiente')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({ summary: 'Paso 4A — notificar la adjudicación a la siguiente opción' })
  notificarSubsiguiente(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: NotificacionSubsiguienteDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.decaimiento.notificarSubsiguiente(expedienteId, dto, user);
  }

  @Post('decaimientos/activo/notificacion-subsiguiente/acuse')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: 5 * 1024 * 1024 } }))
  registrarAcuseSubsiguiente(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: AcuseFase3DirectaDto,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.decaimiento.registrarAcuseSubsiguiente(expedienteId, dto.fecha, archivo, user);
  }

  @Post('cerrar')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({
    summary: 'Contratación Directa — cerrar el procedimiento (pasa a ejecución)',
    description:
      'Deja el expediente CERRADO y sellado. Exige al menos un contrato generado de un adjudicado vigente y ningún decaimiento en curso; si no, 400. Ver gates.puedeCerrarProcedimiento.',
  })
  cerrarProcedimiento(
    @Param('expedienteId') expedienteId: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase4.cerrarProcedimiento(expedienteId, user);
  }

  @Post('decaimientos/activo/cerrar')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({ summary: 'Paso 4A — cerrar el ciclo y habilitar el nuevo contrato' })
  cerrar(@Param('expedienteId') expedienteId: string, @CurrentUser() user: UsuarioActual) {
    return this.decaimiento.cerrarCiclo(expedienteId, user);
  }

  @Post('decaimientos/activo/cierre-desierto')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({
    summary: 'Paso 4B — aviso de fin de procedimiento y sellado del expediente',
    description:
      'Genera un único aviso público de fin de procedimiento, cierra el ciclo y sella la Fase 4 salvo que queden otros adjudicados. Después del sellado, toda escritura responde 409.',
  })
  cierreDesierto(
    @Param('expedienteId') expedienteId: string,
    @Body() dto: CierreDesiertoDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.decaimiento.cierreDesierto(expedienteId, dto, user);
  }

  @Delete('sellado')
  @Roles('UNIVERSITAS', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Deshacer el sellado de la Fase 4',
    description:
      'Salida de emergencia para un desierto declarado por error. No está en el brief del frontend.',
  })
  desellar(@Param('expedienteId') expedienteId: string, @CurrentUser() user: UsuarioActual) {
    return this.decaimiento.desellar(expedienteId, user);
  }

  // ── Documentos ──────────────────────────────────────────────────────

  @Get('documentos/:documentoId/preview')
  @Roles('ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR', 'UNIVERSITAS', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Vista previa de un documento de la Fase 4',
    description:
      'Sirve para el contrato y para todos los documentos del ciclo: usa el `documentoId` que devuelve el estado. Responde 409 si el archivo aún no se ha generado.',
  })
  async previewDocumento(
    @Param('expedienteId') expedienteId: string,
    @Param('documentoId') documentoId: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    await this.fase4.cargarExpediente(expedienteId, user);
    return this.documentos.preview(expedienteId, documentoId);
  }

  @Get('documentos/:documentoId/download')
  @Roles('ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR', 'UNIVERSITAS', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Descargar un documento de la Fase 4',
    description: 'Responde 409 si el archivo aún no se ha generado.',
  })
  async descargarDocumento(
    @Param('expedienteId') expedienteId: string,
    @Param('documentoId') documentoId: string,
    @CurrentUser() user: UsuarioActual,
    @Res({ passthrough: false }) res: Response,
  ) {
    await this.fase4.cargarExpediente(expedienteId, user);
    const archivo = await this.documentos.descarga(expedienteId, documentoId);
    return enviarDocumentoDocx(archivo, res);
  }

  @Post('documentos/regenerar-pendientes')
  @Roles('ADMIN_ENTE', 'EJECUTOR')
  @ApiOperation({
    summary: 'Generar los archivos que quedaron pendientes',
    description:
      'Reintenta los documentos del ciclo sin archivo y los contratos generados sin documento. Devuelve cuántos se generaron y cuántos siguen pendientes.',
  })
  regenerarPendientes(
    @Param('expedienteId') expedienteId: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase4.regenerarPendientes(expedienteId, user);
  }

  // ── Utilidades ──────────────────────────────────────────────────────

  @Get('calcular-vencimientos')
  @Roles('ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR', 'UNIVERSITAS', 'SUPERVISOR')
  @ApiOperation({
    summary: 'Vista previa de los vencimientos del certificado',
    description:
      'El frontend lo usa para pintar las fechas mientras se llena el formulario, con el mismo cálculo que después va al documento.',
  })
  @ApiQuery({ name: 'fechaNotificacion', example: '2026-10-13' })
  calcularVencimientos(
    @Param('expedienteId') expedienteId: string,
    @Query('fechaNotificacion') fechaNotificacion: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.decaimiento.calcularVencimientos(expedienteId, fechaNotificacion, user);
  }
}
