import { escaparHtml } from '../common/utils/texto-rico.util';

/**
 * Marcas de las cláusulas de ME. El catálogo guarda las llaves de la documentación
 * (`{desc_objeto_contratacion_me}`) y el editor trabaja con corchetes (`[OBJETO]`): cada nombre
 * apunta a su dato. Los nombres del catálogo de CA y CD también se reconocen.
 */
const DATOS: Record<string, string> = {
  DESC_OBJETO_CONTRATACION: 'OBJETO',
  OBJETO_DEL_CONTRATO: 'OBJETO',
  COD_NOMENCLATURA_PROCESO: 'EXPEDIENTE',
  CODIGO_DEL_PROCEDIMIENTO: 'EXPEDIENTE',
  NOM_ENTE_CONTRATANTE: 'ENTE',
  NOMBRE_DEL_ENTE_CONTRATANTE: 'ENTE',
  NOM_UNIDAD_USUARIA: 'UNIDAD_USUARIA',
  NOM_UNIDAD_CONTRATANTE: 'UNIDAD_CONTRATANTE',
  NUMERAL_CAUSAL: 'NUMERAL',
  MODALIDAD_FORMA_PAGO: 'FORMA_DE_PAGO',
  SUPERVISION_CONTRATO: 'SUPERVISION',
  MONTO_PENALIDAD_DIARIA: 'PENALIDAD_DIARIA',
  MONEDA_CONTRATACION: 'MONEDA',
  // Valen un párrafo entero, según lo marcado en el micromódulo 4.
  GARANTIAS_CONTRACTUALES: 'GARANTIAS_CONTRACTUALES',
  COMPROMISO_RESPONSABILIDAD_SOCIAL: 'COMPROMISO_DE_RESPONSABILIDAD_SOCIAL',
  // Las conoce la Fase 4, por adjudicatario.
  NOMBRE_DEL_CONTRATISTA: 'PROVEEDOR',
  RIF_DEL_CONTRATISTA: 'RIF',
  REPRESENTANTE_LEGAL_DEL_CONTRATISTA: 'REPRESENTANTE',
  CEDULA_DEL_REPRESENTANTE_LEGAL: 'CEDULA',
  PARTIDA_PRESUPUESTARIA: 'PARTIDAS',
  PARTIDAS_PRESUPUESTARIAS: 'PARTIDAS',
};
export const MARCA = /\[([^\][\n<>]{1,120})\]|\{([^{}\n<>]{1,120})\}/g;

function dato(nombre: string) {
  const clave = nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_')
    .replace(/_(ME|CD|AU_AU)$/, '');
  return DATOS[clave] ?? clave;
}
const conocidas = new Set(Object.values(DATOS));

/** Coloca los valores conocidos. Lo pendiente queda como marca, con el nombre que lee el editor. */
export function resolverMarcas(
  texto: string,
  valores: Record<string, string | number | null | undefined>,
  html = false,
) {
  return texto.replace(MARCA, (original: string, a: string, b: string) => {
    const clave = dato(a || b);
    const valor = Object.hasOwn(valores, clave) ? valores[clave] : '';
    if (typeof valor === 'string' && valor)
      return html ? escaparHtml(valor).replace(/\n/g, '<br>') : valor;
    return conocidas.has(clave) ? '[' + clave.replace(/_/g, ' ') + ']' : original;
  });
}
/** El cuerpo de una cláusula del catálogo como lo espera el editor de ME. */
export const marcasDeExcluida = (cuerpo: string) => resolverMarcas(cuerpo, {});
/** El cuerpo sin las marcas propias de ME, para validar el resto contra el catálogo común. */
export const sinMarcasDeExcluida = (cuerpo: string) =>
  cuerpo.replace(MARCA, (original: string, a: string, b: string) =>
    conocidas.has(dato(a || b)) ? '' : original,
  );
