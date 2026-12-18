import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { CLAVES_ARCHIVO, type ClaveArchivo } from './tipos';

/** Valida el `:clave` de las rutas de archivos: principal, ocr o traducido. */
@Injectable()
export class ClaveArchivoPipe implements PipeTransform<string, ClaveArchivo> {
  transform(valor: string): ClaveArchivo {
    if (!(CLAVES_ARCHIVO as readonly string[]).includes(valor)) {
      throw new BadRequestException(`El archivo debe ser: ${CLAVES_ARCHIVO.join(', ')}.`);
    }
    return valor as ClaveArchivo;
  }
}
