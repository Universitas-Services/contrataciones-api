import { Logger, NotFoundException } from '@nestjs/common';
import { Storage, type Bucket } from '@google-cloud/storage';
import { AlmacenamientoBiblioteca, disposicion, type OpcionesEnlace } from './almacenamiento';

/** Configuración leída del entorno; ver `.env.example` y docs/BIBLIOTECA_LEGAL.md. */
export interface ConfigGcs {
  bucket: string;
  /** Carpeta raíz dentro del bucket (`staging`, `produccion`…); vacía = raíz del bucket. */
  prefijo: string;
  /** Llave JSON de la cuenta de servicio; sin ella se usan las credenciales por defecto. */
  credenciales?: { client_email: string; private_key: string; project_id?: string };
}

/**
 * BIBLIOTECA_GCS_CREDENCIALES acepta el JSON de la llave tal cual o en base64 (más cómodo en
 * paneles que rompen los saltos de línea). Vacía: credenciales por defecto de Google
 * (GOOGLE_APPLICATION_CREDENTIALS, o la identidad de Cloud Run).
 */
export function configGcsDelEntorno(entorno = process.env): ConfigGcs {
  const bucket = (entorno.BIBLIOTECA_GCS_BUCKET ?? '').trim();
  if (!bucket) {
    throw new Error('BIBLIOTECA_ALMACENAMIENTO=gcs requiere BIBLIOTECA_GCS_BUCKET.');
  }
  const prefijo = (entorno.BIBLIOTECA_GCS_PREFIJO ?? '').trim().replace(/^\/+|\/+$/g, '');
  const crudo = (entorno.BIBLIOTECA_GCS_CREDENCIALES ?? '').trim();
  if (!crudo) return { bucket, prefijo };

  const texto = crudo.startsWith('{') ? crudo : Buffer.from(crudo, 'base64').toString('utf8');
  let llave: ConfigGcs['credenciales'];
  try {
    llave = JSON.parse(texto) as ConfigGcs['credenciales'];
  } catch {
    throw new Error('BIBLIOTECA_GCS_CREDENCIALES no es un JSON válido (ni en base64).');
  }
  if (!llave?.client_email || !llave.private_key) {
    throw new Error('BIBLIOTECA_GCS_CREDENCIALES debe traer client_email y private_key.');
  }
  // Algunos paneles guardan los saltos de línea de la llave como «\n» literal.
  llave.private_key = llave.private_key.replace(/\\n/g, '\n');
  return { bucket, prefijo, credenciales: llave };
}

const esNoEncontrado = (error: unknown) => (error as { code?: number })?.code === 404;

/**
 * PDF en un bucket privado de Google Cloud Storage. Las rutas del API
 * (`<carpeta>/<idDocumento>/<archivo>.pdf`) son los nombres de objeto, bajo el prefijo si hay.
 *
 * - El bucket no es público: Pro y el Admin abren los PDF con URL firmadas V4 de GCS, que
 *   duran BIBLIOTECA_MINUTOS_ENLACE y llevan el Content-Disposition (ver o descargar).
 * - Express no recibe enlaces: el API lee el objeto y se lo entrega a su servidor.
 * - Mover de carpeta = copiar dentro del bucket y borrar el original (lo hace el flujo).
 */
export class AlmacenamientoGcs extends AlmacenamientoBiblioteca {
  private readonly logger = new Logger(AlmacenamientoGcs.name);
  private readonly bucket: Bucket;

  constructor(
    private readonly config: ConfigGcs,
    storage?: Storage,
  ) {
    super();
    const cliente =
      storage ??
      new Storage(
        config.credenciales
          ? { credentials: config.credenciales, projectId: config.credenciales.project_id }
          : {},
      );
    this.bucket = cliente.bucket(config.bucket);
  }

  private nombre(ruta: string): string {
    if (ruta.split('/').some((parte) => parte === '..' || parte === '')) {
      throw new Error(`Ruta inválida en el almacenamiento: ${ruta}`);
    }
    return this.config.prefijo ? `${this.config.prefijo}/${ruta}` : ruta;
  }

  /**
   * Comprueba al arrancar que el bucket existe y la cuenta tiene acceso; solo avisa. Lista un
   * objeto en vez de leer el bucket: el rol Storage Object Admin no incluye storage.buckets.get.
   */
  async verificar(): Promise<void> {
    try {
      await this.bucket.getFiles({
        maxResults: 1,
        autoPaginate: false,
        prefix: this.config.prefijo ? `${this.config.prefijo}/` : undefined,
      });
      this.logger.log(`PDF de la Biblioteca en gs://${this.config.bucket}/${this.config.prefijo}`);
    } catch (error) {
      this.logger.error(
        `No se pudo acceder a gs://${this.config.bucket}: ${(error as Error).message}. ` +
          'Revisa BIBLIOTECA_GCS_BUCKET, BIBLIOTECA_GCS_CREDENCIALES y los permisos.',
      );
    }
  }

  async subir(ruta: string, contenido: Buffer, tipoMime: string): Promise<void> {
    await this.bucket.file(this.nombre(ruta)).save(contenido, {
      resumable: false,
      contentType: tipoMime,
      metadata: { cacheControl: 'private, max-age=0, no-store' },
    });
  }

  async copiar(origen: string, destino: string): Promise<void> {
    try {
      await this.bucket.file(this.nombre(origen)).copy(this.bucket.file(this.nombre(destino)));
    } catch (error) {
      if (esNoEncontrado(error)) throw new NotFoundException(`No existe el archivo ${origen}.`);
      throw error;
    }
  }

  async borrar(ruta: string): Promise<void> {
    await this.bucket.file(this.nombre(ruta)).delete({ ignoreNotFound: true });
  }

  async leer(ruta: string) {
    const archivo = this.bucket.file(this.nombre(ruta));
    try {
      const [meta] = await archivo.getMetadata();
      return { flujo: archivo.createReadStream(), tamano: Number(meta.size ?? 0) };
    } catch (error) {
      if (esNoEncontrado(error)) throw new NotFoundException('El archivo ya no está disponible.');
      throw error;
    }
  }

  async urlFirmada(ruta: string, opciones: OpcionesEnlace): Promise<string> {
    const [url] = await this.bucket.file(this.nombre(ruta)).getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: Date.now() + opciones.minutos * 60_000,
      responseDisposition: disposicion(
        opciones.descarga ? 'attachment' : 'inline',
        opciones.nombre,
      ),
      responseType: 'application/pdf',
    });
    return url;
  }
}
