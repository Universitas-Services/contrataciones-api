import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';

export class CrearUsuarioBibliotecaDto {
  @ApiProperty({ example: 'María' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  nombre: string;

  @ApiProperty({ example: 'González' })
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  apellido: string;

  @ApiProperty({ example: 'maria.gonzalez@universitas.legal' })
  @IsEmail({}, { message: 'El correo no es válido.' })
  email: string;

  @ApiProperty({ example: 'Clave.Segura1', minLength: 8 })
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres.' })
  @MaxLength(72)
  password: string;

  @ApiProperty({ enum: ['CURADOR', 'REVISOR'] })
  @IsIn(['CURADOR', 'REVISOR'], { message: 'El rol debe ser CURADOR o REVISOR.' })
  rol: 'CURADOR' | 'REVISOR';
}

export class EstadoUsuarioBibliotecaDto {
  @ApiProperty()
  @IsBoolean()
  activo: boolean;
}
