import { Controller, Get, NotFoundException, Param, StreamableFile } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { createReadStream } from 'fs';
import {
  archivoModeloRecaudo,
  esModeloRecaudo,
  MIME_DOCX,
  RUTA_MODELOS_RECAUDO,
} from './modelos-recaudo';

/**
 * Sirve los formatos en blanco de los recaudos de CD. Es público a propósito: el botón
 * [Ver modelo] del front abre la url en otra pestaña, sin token, y los formatos no tienen
 * datos de ningún expediente.
 */
@ApiTags('🖼️ Documentos de Ejemplo')
@Controller(RUTA_MODELOS_RECAUDO)
export class ModelosRecaudoController {
  @Get(':codigo')
  @ApiOperation({
    summary: 'Descargar el formato en blanco de un recaudo de Contratación Directa',
    description: 'Códigos: cd-mod-carta, cd-mod-dj-rif, cd-mod-dj-rnc, cd-mod-solvencia, …',
  })
  @ApiResponse({ status: 200, description: 'Archivo .docx' })
  @ApiResponse({ status: 404, description: 'No existe un modelo con ese código' })
  descargar(@Param('codigo') codigo: string) {
    if (!esModeloRecaudo(codigo)) {
      throw new NotFoundException(`Modelo de recaudo "${codigo}" no encontrado`);
    }
    return new StreamableFile(createReadStream(archivoModeloRecaudo(codigo)), {
      type: MIME_DOCX,
      disposition: `attachment; filename="${codigo}.docx"`,
    });
  }
}
