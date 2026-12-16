import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { createHash, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import type { ConsumidorBiblioteca } from './consulta.service';

export type RequestBiblioteca = Request & { consumidorBiblioteca?: ConsumidorBiblioteca };

const CABECERA = 'x-api-key';

function iguales(a: string, b: string): boolean {
  // Se comparan los hash para que el tiempo no dependa de la longitud ni del contenido.
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Acceso a la consulta de la Biblioteca. Entra quien tenga:
 *  - la clave de servicio de Express (cabecera `x-api-key` = BIBLIOTECA_CLAVE_EXPRESS): Express
 *    usa otro backend para el login, así que su servidor llama a este API con esa clave. Solo ve.
 *  - o un JWT de este API (usuarios de Pro y del Admin, de cualquier rol): ve y descarga.
 */
@Injectable()
export class ConsultaBibliotecaGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<RequestBiblioteca>();
    const clave = req.headers[CABECERA];
    if (typeof clave === 'string' && clave.length > 0) {
      const esperada = process.env.BIBLIOTECA_CLAVE_EXPRESS;
      if (!esperada || !iguales(clave, esperada)) {
        throw new UnauthorizedException('Clave de servicio inválida.');
      }
      req.consumidorBiblioteca = { tipo: 'express', puedeDescargar: false };
      return true;
    }
    req.consumidorBiblioteca = { tipo: 'usuario', puedeDescargar: true };
    return super.canActivate(context);
  }
}
