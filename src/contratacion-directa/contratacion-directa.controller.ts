import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ResolverClausulaDto } from '../fase1/dto/modulo-json.dto';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { ContratacionDirectaArchivos } from './contratacion-directa.archivos';
import { disposicionDirecta } from './contratacion-directa.documento';
import {
  DOCUMENTOS_FASE1,
  ETAPAS_DIRECTA,
  REQUISITOS_FASE1,
  USOS_ARCHIVO,
  objeto,
  opcion,
  textoOpcional,
  type ModuloDirecta,
} from './contratacion-directa.reglas';
import { Fase1DirectaService } from './fase1-directa.service';
import { Fase2DirectaService } from './fase2-directa.service';

const LECTURA = ['ADMIN_ENTE', 'EJECUTOR', 'VISUALIZADOR', 'SUPERVISOR', 'UNIVERSITAS'] as const;
const ESCRITURA = ['ADMIN_ENTE', 'EJECUTOR', 'UNIVERSITAS'] as const;

@ApiTags('Contratación Directa')
@ApiBearerAuth('JWT-auth')
@Controller('contratacion-directa/expedientes/:expedienteId')
@UseGuards(AuthGuard('jwt'), RolesGuard)
export class ContratacionDirectaController {
  constructor(
    private readonly fase1: Fase1DirectaService,
    private readonly fase2: Fase2DirectaService,
    private readonly archivos: ContratacionDirectaArchivos,
  ) {}

  @Get('fase-1')
  @Roles(...LECTURA)
  leerFase1(@Param('expedienteId') id: string, @CurrentUser() user: UsuarioActual) {
    return this.fase1.leer(id, user);
  }

  @Post('fase-1/modelo-contrato/resolver')
  @Roles(...ESCRITURA)
  @ApiOperation({
    summary: 'Vista previa de una cláusula con los datos del expediente',
    description:
      'Convierte las marcas {…_cd}, {…_au_au} y [ETIQUETA] en píldoras con su valor. No guarda ' +
      'nada. Lo que aún no existe en la Fase 1 (contratista, monto) queda con su etiqueta.',
  })
  @ApiBody({ type: ResolverClausulaDto })
  resolverClausula(
    @Param('expedienteId') id: string,
    @Body() dto: ResolverClausulaDto,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase1.resolverClausula(id, dto.cuerpoHtml, user);
  }

  @Put('fase-1/modulos/:modulo')
  @Roles(...ESCRITURA)
  guardarModulo(
    @Param('expedienteId') id: string,
    @Param('modulo') modulo: string,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    if (!Object.hasOwn(REQUISITOS_FASE1, modulo))
      throw new BadRequestException('Micromódulo inválido');
    const datos = objeto(body);
    return this.fase1.guardarModulo(
      id,
      modulo as ModuloDirecta,
      opcion(datos, 'estado', ['BORRADOR', 'COMPLETADO']),
      objeto(datos.datos),
      user,
    );
  }

  @Post('fase-1/invitados')
  @Roles(...ESCRITURA)
  registrarInvitado(
    @Param('expedienteId') id: string,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase1.guardarInvitado(id, null, objeto(body), user);
  }

  @Put('fase-1/invitados/:invitadoId')
  @Roles(...ESCRITURA)
  editarInvitado(
    @Param('expedienteId') id: string,
    @Param('invitadoId') invitadoId: string,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase1.guardarInvitado(id, invitadoId, objeto(body), user);
  }

  @Delete('fase-1/invitados/:invitadoId')
  @Roles(...ESCRITURA)
  eliminarInvitado(
    @Param('expedienteId') id: string,
    @Param('invitadoId') invitadoId: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase1.eliminarInvitado(id, invitadoId, user);
  }

  @Post('fase-1/presupuesto')
  @Roles(...ESCRITURA)
  agregarItem(
    @Param('expedienteId') id: string,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase1.guardarPresupuesto(id, null, objeto(body), user);
  }

  @Put('fase-1/presupuesto/:itemId')
  @Roles(...ESCRITURA)
  editarItem(
    @Param('expedienteId') id: string,
    @Param('itemId') itemId: string,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase1.guardarPresupuesto(id, itemId, objeto(body), user);
  }

  @Delete('fase-1/presupuesto/:itemId')
  @Roles(...ESCRITURA)
  eliminarItem(
    @Param('expedienteId') id: string,
    @Param('itemId') itemId: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase1.guardarPresupuesto(id, itemId, null, user);
  }

  @Post('fase-1/documentos/:tipo')
  @Roles(...ESCRITURA)
  generarDocumento(
    @Param('expedienteId') id: string,
    @Param('tipo') tipo: string,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    const clase = opcion({ tipo }, 'tipo', DOCUMENTOS_FASE1);
    return this.fase1.generar(id, clase, textoOpcional(objeto(body), 'invitadoId', 64), user);
  }

  @Get('fase-1/invitaciones.zip')
  @Roles(...LECTURA)
  async invitacionesZip(@Param('expedienteId') id: string, @CurrentUser() user: UsuarioActual) {
    const { nombre, contenido } = await this.fase1.invitacionesZip(id, user);
    return new StreamableFile(contenido, {
      type: 'application/zip',
      disposition: disposicionDirecta(nombre, true),
    });
  }

  @Get('fase-1/condiciones.zip')
  @Roles(...LECTURA)
  async condicionesZip(@Param('expedienteId') id: string, @CurrentUser() user: UsuarioActual) {
    const { nombre, contenido } = await this.fase1.condicionesZip(id, user);
    return new StreamableFile(contenido, {
      type: 'application/zip',
      disposition: disposicionDirecta(nombre, true),
    });
  }

  @Post('fase-1/cerrar')
  @Roles(...ESCRITURA)
  cerrarFase1(@Param('expedienteId') id: string, @CurrentUser() user: UsuarioActual) {
    return this.fase1.cerrar(id, user);
  }

  @Get('fase-2')
  @Roles(...LECTURA)
  leerFase2(@Param('expedienteId') id: string, @CurrentUser() user: UsuarioActual) {
    return this.fase2.leer(id, user);
  }

  @Put('fase-2/invitados/:invitadoId/recepcion')
  @Roles(...ESCRITURA)
  registrarRecepcion(
    @Param('expedienteId') id: string,
    @Param('invitadoId') invitadoId: string,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase2.registrarRecepcion(id, invitadoId, objeto(body), user);
  }

  @Put('fase-2/invitados/:invitadoId/evaluacion/:etapa')
  @Roles(...ESCRITURA)
  evaluar(
    @Param('expedienteId') id: string,
    @Param('invitadoId') invitadoId: string,
    @Param('etapa') etapa: string,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase2.evaluar(
      id,
      invitadoId,
      opcion({ etapa }, 'etapa', ETAPAS_DIRECTA),
      objeto(body),
      user,
    );
  }

  @Post('fase-2/cerrar')
  @Roles(...ESCRITURA)
  cerrarFase2(@Param('expedienteId') id: string, @CurrentUser() user: UsuarioActual) {
    return this.fase2.cerrar(id, user);
  }

  @Post('fase-2/desierto')
  @Roles(...ESCRITURA)
  declararDesierto(
    @Param('expedienteId') id: string,
    @Body() body: unknown,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.fase2.declararDesierto(id, objeto(body), user);
  }

  @Post('fase-2/desierto/regenerar')
  @Roles(...ESCRITURA)
  regenerarDesierto(@Param('expedienteId') id: string, @CurrentUser() user: UsuarioActual) {
    return this.fase2.regenerarDesierto(id, user);
  }

  @Post('fase-1/archivos')
  @Roles(...ESCRITURA)
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  subirArchivo(
    @Param('expedienteId') id: string,
    @Body('uso') uso: string,
    @UploadedFile() archivo: Express.Multer.File,
    @CurrentUser() user: UsuarioActual,
  ) {
    return this.archivos.subir(id, opcion({ uso }, 'uso', USOS_ARCHIVO), archivo, user);
  }

  @Get('archivos/:archivoId')
  @Roles(...LECTURA)
  async descargarArchivo(
    @Param('expedienteId') id: string,
    @Param('archivoId') archivoId: string,
    @CurrentUser() user: UsuarioActual,
  ) {
    const { nombre, contenido, mimeType } = await this.archivos.archivo(id, archivoId, user);
    return new StreamableFile(contenido, {
      type: mimeType,
      disposition: disposicionDirecta(nombre, true),
    });
  }

  @Get('documentos/:documentoId')
  @Roles(...LECTURA)
  async documento(
    @Param('expedienteId') id: string,
    @Param('documentoId') documentoId: string,
    @Query('descarga') descarga: string | undefined,
    @CurrentUser() user: UsuarioActual,
  ) {
    const { nombre, contenido, mimeType } = await this.archivos.documento(id, documentoId, user);
    return new StreamableFile(contenido, {
      type: mimeType,
      disposition: disposicionDirecta(nombre, descarga === '1'),
    });
  }
}
