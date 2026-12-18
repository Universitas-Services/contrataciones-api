import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { createHash, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import type { ConsumidorBiblioteca } from './consulta.service';
import { SesionExpress } from './sesion-express';

export type RequestBiblioteca = Request & { consumidorBiblioteca?: ConsumidorBiblioteca };

const CABECERA_CLAVE = 'x-api-key';
/** Token de acceso del usuario de Express (el de su backend Django), sin «Bearer». */
export const CABECERA_SESION_EXPRESS = 'x-sesion-express';

function iguales(a: string, b: string): boolean {
  // Se comparan los hash para que el tiempo no dependa de la longitud ni del contenido.
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Acceso a la consulta de la Biblioteca. Entra quien tenga:
 *  - un JWT de este API (usuarios de Pro y del Admin, de cualquier rol): ve y descarga.
 *  - o, desde el servidor de Express, las dos cabeceras:
 *      `x-api-key` = BIBLIOTECA_CLAVE_EXPRESS (que la llamada viene de ese servidor) y
 *      `x-sesion-express` = el token del usuario, que se comprueba con el backend de Express.
 *    El usuario común solo ve; el admin de Express ve y descarga.
 */
@Injectable()
export class ConsultaBibliotecaGuard extends AuthGuard('jwt') {
  constructor(private readonly sesionExpress: SesionExpress) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestBiblioteca>();
    const clave = req.headers[CABECERA_CLAVE];
    if (typeof clave === 'string' && clave.length > 0) {
      const esperada = process.env.BIBLIOTECA_CLAVE_EXPRESS;
      if (!esperada || !iguales(clave, esperada)) {
        throw new UnauthorizedException('Clave de servicio inválida.');
      }
      const token = req.headers[CABECERA_SESION_EXPRESS];
      if (typeof token !== 'string' || token.length === 0) {
        throw new UnauthorizedException('Falta la sesión del usuario de Express.');
      }
      const usuario = await this.sesionExpress.verificar(token);
      req.consumidorBiblioteca = {
        tipo: 'express',
        puedeDescargar: usuario.admin,
        email: usuario.email,
      };
      return true;
    }
    req.consumidorBiblioteca = { tipo: 'usuario', puedeDescargar: true };
    return (await super.canActivate(context)) as boolean;
  }
}
