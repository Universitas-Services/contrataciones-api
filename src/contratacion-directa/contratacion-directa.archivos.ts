import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import PizZip from 'pizzip';
import { PrismaService } from '../database/prisma.service';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { ContratacionDirectaAcceso } from './contratacion-directa.acceso';
import { MIME_DOCX } from './contratacion-directa.documento';
import { nombreArchivoUtf8 } from '../compliance/compliance.util';
import { USOS_ARCHIVO_FASE2, type UsoArchivoDirecta } from './contratacion-directa.reglas';

const MB = 1024 * 1024;

function iniciaCon(contenido: Buffer, firma: number[]) {
  return firma.every((valor, indice) => contenido[indice] === valor);
}

function tipoArchivo(contenido: Buffer) {
  if (contenido.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (iniciaCon(contenido, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (iniciaCon(contenido, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (iniciaCon(contenido, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))
    return 'application/msword';
  if (iniciaCon(contenido, [0x50, 0x4b, 0x03, 0x04])) {
    try {
      const zip = new PizZip(contenido);
      if (
        zip.file('word/document.xml') &&
        zip.file('[Content_Types].xml') &&
        !zip.file('word/vbaProject.bin')
      ) {
        return MIME_DOCX;
      }
    } catch {
      return null;
    }
  }
  return null;
}

@Injectable()
export class ContratacionDirectaArchivos {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acceso: ContratacionDirectaAcceso,
  ) {}

  async subir(
    expedienteId: string,
    uso: UsoArchivoDirecta,
    archivo: Express.Multer.File | undefined,
    user: UsuarioActual,
  ) {
    const maximo = uso === 'ESPECIFICACIONES' ? 10 : 5;
    if (!archivo?.buffer.length || archivo.size > maximo * MB) {
      throw new BadRequestException(`Cargue un archivo de hasta ${maximo} MB`);
    }
    const formatos: Record<UsoArchivoDirecta, string[]> = {
      ESPECIFICACIONES: ['application/pdf', MIME_DOCX],
      EXCLUSIVIDAD: ['application/pdf', 'image/jpeg', 'image/png'],
      CONFLICTO: ['application/pdf', 'image/jpeg', 'image/png', MIME_DOCX],
      RECAUDO: ['application/pdf', 'application/msword', MIME_DOCX],
      RNC: ['application/pdf', 'image/jpeg', 'image/png', MIME_DOCX],
      CARTA_EXCUSA: ['application/pdf', 'image/jpeg', 'image/png', MIME_DOCX],
    };
    const mimeType = tipoArchivo(archivo.buffer);
    if (!mimeType || !formatos[uso].includes(mimeType))
      throw new BadRequestException('El tipo de archivo no está permitido');
    const nombre = nombreArchivoUtf8(archivo.originalname)
      // Quita caracteres de control y separadores de ruta del nombre.
      // eslint-disable-next-line no-control-regex
      .replace(/[\x00-\x1f\x7f/\\]/g, '')
      .trim()
      .slice(0, 240);
    if (!nombre) throw new BadRequestException('El nombre del archivo no es válido');
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      if (['DESIERTO', 'ADJUDICADO', 'CONTRATADO', 'CERRADO'].includes(expediente.estatusProceso)) {
        throw new ConflictException(
          'Este expediente no admite archivos de preparación o evaluación',
        );
      }
      const estado = await db.contratacionDirecta.findUnique({ where: { expedienteId } });
      if (USOS_ARCHIVO_FASE2.includes(uso)) {
        if (!estado?.fase1CerradaAt || estado.fase2CerradaAt)
          throw new ConflictException('La Fase 2 no está abierta');
      } else if (estado?.fase1CerradaAt) {
        throw new ConflictException('La Fase 1 ya fue cerrada');
      }
      return db.contratacionDirectaArchivo.create({
        data: {
          expedienteId,
          uso,
          nombre,
          mimeType,
          contenido: archivo.buffer,
          createdBy: user.id,
        },
        select: { id: true, nombre: true, mimeType: true },
      });
    });
  }

  async archivo(expedienteId: string, id: string, user: UsuarioActual) {
    await this.acceso.assert(expedienteId, user);
    const archivo = await this.prisma.contratacionDirectaArchivo.findFirst({
      where: { expedienteId, id },
      select: { nombre: true, mimeType: true, contenido: true },
    });
    if (!archivo) throw new NotFoundException('Archivo no encontrado en el expediente');
    return archivo;
  }

  async documento(expedienteId: string, id: string, user: UsuarioActual) {
    await this.acceso.assert(expedienteId, user);
    const archivo = await this.prisma.contratacionDirectaDocumento.findFirst({
      where: { expedienteId, id },
      select: { nombre: true, mimeType: true, contenido: true },
    });
    if (!archivo) throw new NotFoundException('Documento no encontrado en el expediente');
    return archivo;
  }
}
