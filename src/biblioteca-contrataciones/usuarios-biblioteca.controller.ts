import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  CrearUsuarioBibliotecaDto,
  EstadoUsuarioBibliotecaDto,
} from './dto/usuarios-biblioteca.dto';
import { UsuariosBibliotecaService } from './usuarios-biblioteca.service';

/** UNIVERSITAS administra las cuentas de curador y revisor de la Biblioteca Legal. */
@ApiTags('Biblioteca Legal · usuarios')
@ApiBearerAuth()
@Controller('biblioteca-contrataciones/usuarios')
@UseGuards(AuthGuard('jwt'), RolesGuard)
@Roles('UNIVERSITAS')
export class UsuariosBibliotecaController {
  constructor(private readonly usuarios: UsuariosBibliotecaService) {}

  @Get()
  @ApiOperation({ summary: 'Listar curadores y revisores' })
  listar() {
    return this.usuarios.listar();
  }

  @Post()
  @ApiOperation({ summary: 'Crear un curador o un revisor' })
  crear(@Body() dto: CrearUsuarioBibliotecaDto) {
    return this.usuarios.crear(dto);
  }

  @Patch(':id/estado')
  @ApiOperation({ summary: 'Activar o desactivar un curador o revisor' })
  cambiarEstado(@Param('id', ParseUUIDPipe) id: string, @Body() dto: EstadoUsuarioBibliotecaDto) {
    return this.usuarios.cambiarEstado(id, dto.activo);
  }
}
