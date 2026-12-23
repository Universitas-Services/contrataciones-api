import { MaxLength } from 'class-validator';

/** El mismo tope que muestra el contador del front, para todas las modalidades. */
export const OBJETO_CONTRATACION_MAX = 5000;

export const TopeObjeto = () =>
  MaxLength(OBJETO_CONTRATACION_MAX, {
    message: 'El objeto de la contratación admite hasta 5.000 caracteres',
  });
