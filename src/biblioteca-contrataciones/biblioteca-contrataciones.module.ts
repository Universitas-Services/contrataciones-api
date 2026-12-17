import { Module } from '@nestjs/common';
import { AlmacenamientoBiblioteca } from './almacenamiento/almacenamiento';
import { AlmacenamientoGcs, configGcsDelEntorno } from './almacenamiento/almacenamiento-gcs';
import { AlmacenamientoLocal } from './almacenamiento/almacenamiento-local';
import { EnlacesFirmados } from './almacenamiento/enlaces-firmados';
import { BibliotecaContratacionesController } from './biblioteca-contrataciones.controller';
import { ArchivosFirmadosController, ConsultaBibliotecaController } from './consulta.controller';
import { ConsultaBibliotecaService } from './consulta.service';
import { SesionExpress } from './sesion-express';
import { DocumentosService } from './documentos.service';
import { CatalogosService, EtiquetasService } from './etiquetas-catalogos.service';
import { LimpiezaOcultosService } from './limpieza-ocultos.service';
import { UsuariosBibliotecaController } from './usuarios-biblioteca.controller';
import { UsuariosBibliotecaService } from './usuarios-biblioteca.service';

/**
 * BIBLIOTECA_ALMACENAMIENTO elige dónde se guardan los PDF: `local` (disco, desarrollo) o
 * `gcs` (bucket de Google Cloud Storage, staging y producción). Un valor desconocido o un
 * `gcs` sin bucket detienen el arranque: mejor fallar en el despliegue que perder archivos.
 */
async function crearAlmacenamiento(enlaces: EnlacesFirmados): Promise<AlmacenamientoBiblioteca> {
  const tipo = (process.env.BIBLIOTECA_ALMACENAMIENTO || 'local').trim().toLowerCase();
  if (tipo === 'local') return new AlmacenamientoLocal(enlaces);
  if (tipo === 'gcs') {
    const gcs = new AlmacenamientoGcs(configGcsDelEntorno());
    await gcs.verificar();
    return gcs;
  }
  throw new Error(`BIBLIOTECA_ALMACENAMIENTO=${tipo} no existe. Usa "local" o "gcs".`);
}

/**
 * Biblioteca Legal de Contrataciones Públicas.
 * - Curaduría (CURADOR y REVISOR, desde el Admin): `/biblioteca-contrataciones/*`.
 * - Consulta (Pro con JWT, Express con clave de servicio): `/biblioteca-contrataciones/publicados`.
 */
@Module({
  controllers: [
    BibliotecaContratacionesController,
    ConsultaBibliotecaController,
    ArchivosFirmadosController,
    UsuariosBibliotecaController,
  ],
  providers: [
    EnlacesFirmados,
    UsuariosBibliotecaService,
    {
      provide: AlmacenamientoBiblioteca,
      useFactory: crearAlmacenamiento,
      inject: [EnlacesFirmados],
    },
    DocumentosService,
    EtiquetasService,
    CatalogosService,
    ConsultaBibliotecaService,
    SesionExpress,
    LimpiezaOcultosService,
  ],
})
export class BibliotecaContratacionesModule {}
