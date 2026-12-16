import { Module } from '@nestjs/common';
import { AlmacenamientoBiblioteca } from './almacenamiento/almacenamiento';
import { AlmacenamientoLocal } from './almacenamiento/almacenamiento-local';
import { EnlacesFirmados } from './almacenamiento/enlaces-firmados';
import { BibliotecaContratacionesController } from './biblioteca-contrataciones.controller';
import { ArchivosFirmadosController, ConsultaBibliotecaController } from './consulta.controller';
import { ConsultaBibliotecaService } from './consulta.service';
import { DocumentosService } from './documentos.service';
import { CatalogosService, EtiquetasService } from './etiquetas-catalogos.service';
import { LimpiezaOcultosService } from './limpieza-ocultos.service';
import { UsuariosBibliotecaController } from './usuarios-biblioteca.controller';
import { UsuariosBibliotecaService } from './usuarios-biblioteca.service';

/**
 * BIBLIOTECA_ALMACENAMIENTO elige dónde se guardan los PDF. Hoy solo existe `local`; cuando
 * esté el bucket se agrega `gcs` con una clase que implemente `AlmacenamientoBiblioteca`.
 */
function crearAlmacenamiento(enlaces: EnlacesFirmados): AlmacenamientoBiblioteca {
  const tipo = (process.env.BIBLIOTECA_ALMACENAMIENTO || 'local').toLowerCase();
  if (tipo !== 'local') {
    throw new Error(`BIBLIOTECA_ALMACENAMIENTO=${tipo} todavía no está implementado. Usa "local".`);
  }
  return new AlmacenamientoLocal(enlaces);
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
    LimpiezaOcultosService,
  ],
})
export class BibliotecaContratacionesModule {}
