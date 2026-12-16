import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { AlmacenamientoBiblioteca, diasOcultos } from './almacenamiento/almacenamiento';
import { deClaveDb, type CambioCampo, type ClaveArchivo } from './tipos';

const NOMBRE_ARCHIVO: Record<ClaveArchivo, string> = {
  principal: 'PDF principal',
  ocr: 'PDF OCR',
  traducido: 'PDF traducido',
};

const fecha = (d: Date) => d.toISOString().slice(0, 10);
const peso = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/**
 * Borra los PDF de los documentos despublicados hace más de BIBLIOTECA_DIAS_OCULTOS días
 * (30 por defecto) para que la carpeta «ocultos» no acumule archivos. Con
 * BIBLIOTECA_DIAS_OCULTOS=nunca no borra nada.
 *
 * Se pierde solo el archivo. El documento queda despublicado, con la fecha del borrado, y el
 * historial recibe una entrada «archivos_eliminados» del sistema: qué archivos eran (nombre,
 * peso, quién y cuándo los subió, dónde estaban), cuándo y por qué se despublicó y cuántos
 * días pasaron. Para volver a publicarlo hay que subir el PDF de nuevo.
 *
 * Con Google Cloud Storage, una regla de ciclo de vida del bucket borra «ocultos/» con el mismo
 * plazo; esta tarea igual hace falta para dejar el registro, y borrar un archivo que ya no
 * existe no falla.
 */
@Injectable()
export class LimpiezaOcultosService implements OnApplicationBootstrap {
  private readonly logger = new Logger(LimpiezaOcultosService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly almacenamiento: AlmacenamientoBiblioteca,
  ) {}

  onApplicationBootstrap() {
    // Al arrancar, sin bloquear el inicio del API.
    void this.ejecutar().catch((e: Error) => this.logger.error(e.message));
  }

  @Cron(CronExpression.EVERY_DAY_AT_3AM)
  async programada() {
    await this.ejecutar();
  }

  /** Devuelve cuántos documentos limpió. */
  async ejecutar(ahora = new Date()): Promise<number> {
    const dias = diasOcultos();
    if (dias === null) {
      this.logger.log('BIBLIOTECA_DIAS_OCULTOS=nunca: los PDF de «ocultos» se conservan.');
      return 0;
    }
    const limite = new Date(ahora.getTime() - dias * 24 * 60 * 60 * 1000);
    const vencidos = await this.prisma.bibDocumento.findMany({
      where: {
        estadoFlujo: 'DESPUBLICADO',
        despublicadoAt: { lte: limite },
        archivosEliminadosAt: null,
      },
      select: {
        id: true,
        titulo: true,
        version: true,
        despublicadoAt: true,
        motivoDespublicacion: true,
        archivos: {
          select: {
            clave: true,
            nombre: true,
            tamanoBytes: true,
            ruta: true,
            subidoAt: true,
            subidoPor: { select: { nombre: true, apellido: true } },
          },
        },
      },
    });

    for (const doc of vencidos) {
      for (const archivo of doc.archivos) await this.almacenamiento.borrar(archivo.ruta);

      const cambios: CambioCampo[] = doc.archivos.map((a) => ({
        campo: NOMBRE_ARCHIVO[deClaveDb(a.clave)],
        antes:
          `${a.nombre} · ${peso(a.tamanoBytes)} · subido por ` +
          `${`${a.subidoPor.nombre} ${a.subidoPor.apellido}`.trim()} el ${fecha(a.subidoAt)} · ${a.ruta}`,
        despues: null,
      }));
      const despublicado = doc.despublicadoAt ? fecha(doc.despublicadoAt) : 'fecha desconocida';
      const motivo =
        `Borrado automático: se cumplieron ${dias} días en «ocultos» desde la despublicación ` +
        `del ${despublicado}. Motivo de la despublicación: ` +
        `${doc.motivoDespublicacion ?? 'sin motivo registrado'}.`;

      await this.prisma.$transaction([
        this.prisma.bibArchivo.deleteMany({ where: { documentoId: doc.id } }),
        this.prisma.bibDocumento.update({
          where: { id: doc.id },
          data: { archivosEliminadosAt: ahora },
        }),
        this.prisma.bibHistorial.create({
          data: {
            documentoId: doc.id,
            version: doc.version,
            accion: 'ARCHIVOS_ELIMINADOS',
            estadoAnterior: 'DESPUBLICADO',
            estadoNuevo: 'DESPUBLICADO',
            motivo,
            cambios: cambios as unknown as Prisma.InputJsonValue,
            usuarioId: null,
            rol: null,
          },
        }),
      ]);
      this.logger.log(
        `Borrados ${doc.archivos.length} PDF de «${doc.titulo}» (${doc.id}), ` +
          `despublicado el ${despublicado}.`,
      );
    }
    return vencidos.length;
  }
}
