import type { ContextoDirecta } from '../contratacion-directa/documentos/contexto-directa';
import {
  datosCicloDirecta,
  datosContratoDirecta,
  PLANTILLAS_FASE4_DIRECTA,
  type CicloDirectaDoc,
  type TipoDocumentoCicloDirecta,
} from '../contratacion-directa/documentos/fase4-documentos.mapper';
import { renderizarPlantillaDirecta } from '../contratacion-directa/documentos/plantilla-directa';
import { condicionesDirecta } from '../contratacion-directa/documentos/fase1-documentos.mapper';
import { expandirBloques } from './bloques-contrato';
import { ordenarClausulas, ordinalClausula } from './documentos-fase4.mapper';
import { numeroDeContratoEnClausula, tokensConAliasDirecta } from './directa.util';
import { aTextoPlano, renderizarPildoras } from './pildoras.util';
import type { ClausulaContrato } from './types/fase4.types';

/** Documento del ciclo de decaimiento de Contratación Directa, con su plantilla. */
export function crearCicloDirectaDocx(
  ctx: ContextoDirecta,
  tipo: TipoDocumentoCicloDirecta,
  ciclo: CicloDirectaDoc,
  ciclos: CicloDirectaDoc[],
): Buffer {
  return renderizarPlantillaDirecta(
    PLANTILLAS_FASE4_DIRECTA[tipo],
    datosCicloDirecta(ctx, tipo, ciclo, ciclos),
  );
}

/** Contrato definitivo de Contratación Directa: cláusulas resueltas en su orden. */
export function crearContratoDirectaDocx(
  ctx: ContextoDirecta,
  tokens: Record<string, string | null>,
  clausulas: ClausulaContrato[],
): Buffer {
  tokens = tokensConAliasDirecta(tokens);
  // Las garantías del contrato de CD salen de sus Aspectos Generales (Misael 14-12).
  const bloques = condicionesDirecta(ctx);
  const resueltas = ordenarClausulas(clausulas).map((c) => ({
    titulo: c.titulo ?? '',
    cuerpo: aTextoPlano(
      renderizarPildoras(
        expandirBloques(numeroDeContratoEnClausula(c.cuerpoHtml ?? ''), bloques),
        tokens,
        'VALOR',
      ),
    ).trim(),
  }));
  return renderizarPlantillaDirecta(
    PLANTILLAS_FASE4_DIRECTA.CONTRATO,
    datosContratoDirecta(ctx, tokens, resueltas, ordinalClausula),
  );
}
