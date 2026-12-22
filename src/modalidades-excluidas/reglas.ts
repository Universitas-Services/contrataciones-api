import { BadRequestException, ConflictException } from '@nestjs/common';
import { z } from 'zod';
import { esquema1, evaluar1, resumen1 } from './fase1';
import { esquema2, evaluar2, resumen2 } from './fase2';
import { esquema3, evaluar3, resumen3 } from './fase3';
import { emite4, esquema4, evaluar4, marcarInstrumentos4, validarCambio4 } from './fase4';
import type { ArchivoME, ContextoME, ParcialME, ResultadoME } from './tipos';

export function faseValida(n: number) {
  if (!Number.isInteger(n) || n < 1 || n > 4)
    throw new BadRequestException('La fase debe estar entre 1 y 4');
  return n;
}

export const solicitudME = z.strictObject({
  revision: z.number().int().nonnegative(),
  cerrar: z.boolean(),
  datos: z.record(z.string(), z.unknown()),
});
export function validar<T>(esquema: z.ZodType<T>, valor: unknown): T {
  const res = esquema.safeParse(valor);
  if (!res.success)
    throw new BadRequestException(
      res.error.issues
        .slice(0, 5)
        .map(
          (i) =>
            `${i.path.join('.')} · ${i.code === 'too_big' ? 'Supera el máximo admitido' : 'Valor o formato inválido'}`,
        )
        .join(' · '),
    );
  return res.data;
}
export interface Analisis {
  datos: object;
  resultado: ResultadoME;
  resumen: ParcialME;
  archivos: (ArchivoME | null | undefined)[];
  /** Fase 4: algún lote pasa a un estado que emite documentos. */
  emite?: boolean;
  caracter?: string;
}
export function analizar(
  fase: number,
  valor: unknown,
  ctx: ContextoME,
  previo?: unknown,
): Analisis {
  switch (faseValida(fase)) {
    case 1: {
      const d = validar(esquema1, valor);
      return {
        datos: d,
        resultado: evaluar1(d, ctx),
        resumen: resumen1(d, ctx),
        archivos: [d.anexo],
      };
    }
    case 2: {
      const d = validar(esquema2, valor);
      return { datos: d, resultado: evaluar2(d, ctx), resumen: resumen2(d, ctx), archivos: [] };
    }
    case 3: {
      const d = validar(esquema3, valor);
      return {
        datos: d,
        resultado: evaluar3(d, ctx),
        resumen: resumen3(d, ctx),
        archivos: d.decisiones.map((x) => x.acuse),
        caracter: d.caracter,
      };
    }
    default: {
      let d = validar(esquema4, valor);
      let emite = false;
      if (previo !== undefined) {
        const antes = validar(esquema4, previo);
        d = marcarInstrumentos4(antes, d);
        const error = validarCambio4(antes, d, ctx);
        if (error) throw new ConflictException(error);
        emite = emite4(antes, d);
      }
      return { datos: d, resultado: evaluar4(d, ctx), resumen: {}, archivos: [], emite };
    }
  }
}
