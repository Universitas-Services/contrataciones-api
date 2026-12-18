import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash } from 'crypto';

/** Lo que el API necesita saber de un usuario de GCP Express. */
export interface UsuarioExpress {
  email: string;
  /** Admin de Express (is_staff e is_superuser, igual que en GCPE-FE): puede descargar. */
  admin: boolean;
}

/** Cuánto se recuerda una sesión ya verificada, para no consultar a Express en cada clic. */
const SEGUNDOS_CACHE = 60;
const MAXIMO_CACHE = 1000;
const ESPERA_MS = 8000;

/**
 * Verifica la sesión de un usuario de GCP Express preguntándole a su propio backend (Django):
 * `GET {EXPRESS_API_URL}/api/me` con el token del usuario. Así este API no necesita la clave
 * con la que Express firma sus tokens, que permitiría falsificar sesiones.
 *
 * Si Express rechaza el token, el acceso se niega (401); si no responde o falta
 * EXPRESS_API_URL, también (503): nunca se da por buena una sesión sin comprobarla.
 */
@Injectable()
export class SesionExpress {
  private readonly logger = new Logger(SesionExpress.name);
  private readonly cache = new Map<string, { vence: number; usuario: UsuarioExpress }>();

  async verificar(token: string): Promise<UsuarioExpress> {
    const base = process.env.EXPRESS_API_URL?.trim().replace(/\/+$/, '');
    if (!base) {
      this.logger.error('Falta EXPRESS_API_URL: la consulta desde Express queda cerrada.');
      throw new ServiceUnavailableException('La Biblioteca Legal no está disponible.');
    }

    const llave = createHash('sha256').update(token).digest('hex');
    const guardado = this.cache.get(llave);
    if (guardado && guardado.vence > Date.now()) return guardado.usuario;
    this.cache.delete(llave);

    let respuesta: Response;
    try {
      respuesta = await fetch(`${base}/api/me`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        signal: AbortSignal.timeout(ESPERA_MS),
      });
    } catch (error) {
      this.logger.error(`No se pudo verificar la sesión con Express: ${String(error)}`);
      throw new ServiceUnavailableException('No se pudo verificar tu sesión. Intenta de nuevo.');
    }

    if (respuesta.status === 401 || respuesta.status === 403) {
      throw new UnauthorizedException('Tu sesión de Express venció. Inicia sesión de nuevo.');
    }
    if (!respuesta.ok) {
      this.logger.error(`Express respondió ${respuesta.status} al verificar la sesión.`);
      throw new ServiceUnavailableException('No se pudo verificar tu sesión. Intenta de nuevo.');
    }

    const datos = (await respuesta.json().catch(() => null)) as {
      email?: unknown;
      is_staff?: unknown;
      is_superuser?: unknown;
    } | null;
    if (!datos || typeof datos.email !== 'string' || !datos.email) {
      this.logger.error('Express respondió /api/me sin el correo del usuario.');
      throw new ServiceUnavailableException('No se pudo verificar tu sesión. Intenta de nuevo.');
    }

    const usuario: UsuarioExpress = {
      email: datos.email,
      admin: datos.is_staff === true && datos.is_superuser === true,
    };
    this.guardar(llave, usuario);
    return usuario;
  }

  private guardar(llave: string, usuario: UsuarioExpress) {
    if (this.cache.size >= MAXIMO_CACHE) {
      const ahora = Date.now();
      for (const [k, v] of this.cache) if (v.vence <= ahora) this.cache.delete(k);
      // Si siguen sin caber, se descarta la más antigua (el Map conserva el orden de entrada).
      for (const k of this.cache.keys()) {
        if (this.cache.size < MAXIMO_CACHE) break;
        this.cache.delete(k);
      }
    }
    this.cache.set(llave, { vence: Date.now() + SEGUNDOS_CACHE * 1000, usuario });
  }
}
