/**
 * Avance de un expediente de Contratación Directa para el Panel de Expedientes (QA 14-12): el
 * front calcula el porcentaje con los tipos de documento de CA y en CD solo le quedaba el piso
 * por estatus (45 % en las Fases 2 y 3).
 *
 * `fase` es la fase en curso, de 0 a 4: cada fase anterior ya se completó. Con el cronograma
 * guardado la Fase 0 está completa y el expediente va en la Fase 1. El front calcula 20 % por
 * fase completada (Fase 3 en curso = 60 %) y 100 % con el expediente cerrado.
 */
export function avanceDirecta(
  conCronograma: boolean,
  directa: { fase1CerradaAt: Date | null; fase2CerradaAt: Date | null } | null,
  fase3CerradaAt: Date | null,
  contratoGenerado: boolean,
) {
  const fase1CerradaAt = directa?.fase1CerradaAt ?? null;
  const fase2CerradaAt = directa?.fase2CerradaAt ?? null;
  const fase = fase3CerradaAt ? 4 : fase2CerradaAt ? 3 : fase1CerradaAt ? 2 : conCronograma ? 1 : 0;
  return { fase, fase1CerradaAt, fase2CerradaAt, fase3CerradaAt, contratoGenerado };
}
