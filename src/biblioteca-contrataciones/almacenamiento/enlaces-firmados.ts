import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';

/** Lo que va dentro de un enlace firmado del almacenamiento local. */
export interface ContenidoEnlace {
  /** Ruta del archivo. */
  r: string;
  /** 1 = descarga (attachment); 0 = ver en el navegador (inline). */
  d: 0 | 1;
  /** Nombre del archivo para el usuario. */
  n: string;
  /** Vence (epoch en segundos). */
  e: number;
}

const RUTA_ENLACE = '/biblioteca-contrataciones/archivos/firmado';

/**
 * Enlaces temporales para el almacenamiento local, equivalentes a las «signed URLs» de Google
 * Cloud Storage: llevan la ruta, el modo y el vencimiento, firmados con HMAC. Quien tenga el
 * enlace puede abrir el archivo hasta que venza; después deja de servir.
 */
@Injectable()
export class EnlacesFirmados {
  private secreto(): string {
    const secreto = process.env.BIBLIOTECA_SECRETO_ENLACES || process.env.JWT_SECRET;
    if (!secreto) throw new Error('Falta BIBLIOTECA_SECRETO_ENLACES (o JWT_SECRET).');
    return secreto;
  }

  private firma(datos: string): string {
    return createHmac('sha256', this.secreto()).update(datos).digest('base64url');
  }

  crear(ruta: string, descarga: boolean, nombre: string, minutos: number): string {
    const contenido: ContenidoEnlace = {
      r: ruta,
      d: descarga ? 1 : 0,
      n: nombre,
      e: Math.floor(Date.now() / 1000) + Math.round(minutos * 60),
    };
    const datos = Buffer.from(JSON.stringify(contenido)).toString('base64url');
    const base = (
      process.env.BIBLIOTECA_URL_PUBLICA_API || `http://localhost:${process.env.PORT || 3000}`
    ).replace(/\/+$/, '');
    return `${base}${RUTA_ENLACE}?t=${datos}.${this.firma(datos)}`;
  }

  /** Devuelve el contenido si la firma es válida y no venció; si no, 401. */
  verificar(token: string | undefined): ContenidoEnlace {
    const [datos, firma] = (token ?? '').split('.');
    if (!datos || !firma) throw new UnauthorizedException('Enlace inválido.');
    const esperada = Buffer.from(this.firma(datos));
    const recibida = Buffer.from(firma);
    if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) {
      throw new UnauthorizedException('Enlace inválido.');
    }
    let contenido: ContenidoEnlace;
    try {
      contenido = JSON.parse(Buffer.from(datos, 'base64url').toString('utf8')) as ContenidoEnlace;
    } catch {
      throw new UnauthorizedException('Enlace inválido.');
    }
    if (!contenido.r || contenido.e * 1000 < Date.now()) {
      throw new UnauthorizedException('El enlace venció. Vuelve a abrir el documento.');
    }
    return contenido;
  }
}
