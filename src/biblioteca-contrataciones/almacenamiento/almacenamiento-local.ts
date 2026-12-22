import { NotFoundException } from '@nestjs/common';
import { createReadStream } from 'fs';
import { copyFile, mkdir, rm, stat, writeFile } from 'fs/promises';
import * as path from 'path';
import { AlmacenamientoBiblioteca, type OpcionesEnlace } from './almacenamiento';
import type { EnlacesFirmados } from './enlaces-firmados';

/**
 * Guarda los PDF en disco, fuera de `uploads/` (que el API sirve en público). La carpeta raíz
 * es BIBLIOTECA_DIRECTORIO_LOCAL o `almacenamiento-privado/biblioteca-contrataciones`.
 *
 * Solo sirve para desarrollo: en Render el disco se borra en cada despliegue.
 */
export class AlmacenamientoLocal extends AlmacenamientoBiblioteca {
  private readonly raiz = path.resolve(
    process.env.BIBLIOTECA_DIRECTORIO_LOCAL ||
      path.join(process.cwd(), 'almacenamiento-privado', 'biblioteca-contrataciones'),
  );

  constructor(private readonly enlaces: EnlacesFirmados) {
    super();
  }

  /** Ruta absoluta, sin permitir salir de la carpeta raíz (`../`). */
  private absoluta(ruta: string): string {
    const absoluta = path.resolve(this.raiz, ruta);
    if (!absoluta.startsWith(this.raiz + path.sep)) {
      throw new Error(`Ruta fuera del almacenamiento: ${ruta}`);
    }
    return absoluta;
  }

  async subir(ruta: string, contenido: Buffer): Promise<void> {
    const destino = this.absoluta(ruta);
    await mkdir(path.dirname(destino), { recursive: true });
    await writeFile(destino, contenido);
  }

  async copiar(origen: string, destino: string): Promise<void> {
    const hacia = this.absoluta(destino);
    await mkdir(path.dirname(hacia), { recursive: true });
    await copyFile(this.absoluta(origen), hacia);
  }

  async borrar(ruta: string): Promise<void> {
    await rm(this.absoluta(ruta), { force: true });
  }

  async leer(ruta: string) {
    const absoluta = this.absoluta(ruta);
    const info = await stat(absoluta).catch(() => null);
    if (!info?.isFile()) throw new NotFoundException('El archivo ya no está disponible.');
    return { flujo: createReadStream(absoluta), tamano: info.size };
  }

  urlFirmada(ruta: string, opciones: OpcionesEnlace): Promise<string> {
    return Promise.resolve(
      this.enlaces.crear(ruta, opciones.descarga, opciones.nombre, opciones.minutos),
    );
  }
}
