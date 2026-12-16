import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../database/prisma.service';
import { AlmacenamientoBiblioteca, diasOcultos } from './almacenamiento/almacenamiento';

/**
 * Borra los PDF de los documentos despublicados hace más de BIBLIOTECA_DIAS_OCULTOS días
 * (30 por defecto) para que la carpeta «ocultos» no acumule archivos.
 *
 * El documento no se borra: queda despublicado, con su historial y la fecha en que se
 * eliminaron sus archivos. Para volver a publicarlo hay que subir el PDF de nuevo.
 *
 * Con Google Cloud Storage, una regla de ciclo de vida del bucket borra «ocultos/» con el mismo
 * plazo; esta tarea igual hace falta para marcar los documentos en la base de datos, y borrar
 * un archivo que ya no existe no falla.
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
    const limite = new Date(ahora.getTime() - diasOcultos() * 24 * 60 * 60 * 1000);
    const vencidos = await this.prisma.bibDocumento.findMany({
      where: {
        estadoFlujo: 'DESPUBLICADO',
        despublicadoAt: { lte: limite },
        archivosEliminadosAt: null,
      },
      select: { id: true, archivos: { select: { ruta: true } } },
    });
    for (const doc of vencidos) {
      for (const archivo of doc.archivos) await this.almacenamiento.borrar(archivo.ruta);
      await this.prisma.$transaction([
        this.prisma.bibArchivo.deleteMany({ where: { documentoId: doc.id } }),
        this.prisma.bibDocumento.update({
          where: { id: doc.id },
          data: { archivosEliminadosAt: ahora },
        }),
      ]);
    }
    if (vencidos.length > 0) {
      this.logger.log(`Se borraron los PDF de ${vencidos.length} documento(s) despublicado(s).`);
    }
    return vencidos.length;
  }
}
