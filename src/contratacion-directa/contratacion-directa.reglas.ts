import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { ExpedienteDirecta } from './contratacion-directa.acceso';
import { filtroModalidad } from '../biblioteca/modalidad-catalogo.util';

export const REQUISITOS_FASE1 = {
  'actividades-previas': 'Actividades Previas',
  'especificaciones-tecnicas': 'Especificaciones Técnicas',
  'intervencion-comision': 'Intervención de la Comisión',
  'acta-inicio-invitacion': 'Acta de Inicio e Invitación',
  'aspectos-generales': 'Aspectos Generales',
  'modelo-contrato': 'Modelo de Contrato',
  'presupuesto-base': 'Presupuesto Base',
  'calificacion-legal': 'Calificación Legal',
  'calificacion-financiera': 'Calificación Financiera',
  'calificacion-tecnica': 'Calificación Técnica',
  'razonabilidad-economica': 'Razonabilidad Económica',
} as const;

export type ModuloDirecta = keyof typeof REQUISITOS_FASE1;
export type DatosDirecta = Record<string, unknown>;
export type EstadoModuloDirecta = 'PENDIENTE' | 'BORRADOR' | 'COMPLETADO' | 'NO_APLICA';
export type ModulosDirecta = Partial<
  Record<ModuloDirecta, { estado: EstadoModuloDirecta; datos: DatosDirecta }>
>;
export const ETAPAS_DIRECTA = ['LEGAL', 'FINANCIERA', 'TECNICA', 'ECONOMICA'] as const;
export type EtapaDirecta = (typeof ETAPAS_DIRECTA)[number];
export type DictamenDirecta = DatosDirecta & {
  resultado: 'CUMPLE' | 'NO_CUMPLE';
  respuestas: Record<string, boolean>;
};
export type EvaluacionDirecta = Partial<Record<EtapaDirecta, DictamenDirecta>>;
export const DOCUMENTOS_FASE1 = [
  'ACTIVIDADES_PREVIAS',
  'PUNTO_CUENTA',
  'REMISION_COMISION',
  'OPINION_COMISION',
  'CONDICIONES',
  'ACTA_INICIO',
  'INVITACION',
] as const;
export type DocumentoFase1Directa = (typeof DOCUMENTOS_FASE1)[number];
export const DOCUMENTOS_DESIERTO = [
  'INFORME_DESIERTO_CD',
  'RESOLUCION_DESIERTO_CD',
  'NOTIFICACION_FIN_CD',
] as const;
export const USOS_ARCHIVO = [
  'ESPECIFICACIONES',
  'EXCLUSIVIDAD',
  'CONFLICTO',
  'RECAUDO',
  'RNC',
  'CARTA_EXCUSA',
] as const;
/** Archivos que se cargan durante la Fase 2 (recepción y evaluación), no en la preparación. */
export const USOS_ARCHIVO_FASE2: readonly UsoArchivoDirecta[] = ['RNC', 'CARTA_EXCUSA'];
export type UsoArchivoDirecta = (typeof USOS_ARCHIVO)[number];

const UMBRALES = { BIENES: 5_000, SERVICIOS: 10_000, OBRAS: 20_000 } as const;
export function requiereComision(expediente: ExpedienteDirecta) {
  const { tipoContratacion, valorUcauBase } = expediente.modalidad;
  return (
    Boolean(expediente.comisionId) ||
    (tipoContratacion !== 'MIXTO' && Number(valorUcauBase) > UMBRALES[tipoContratacion])
  );
}

export function aplicaCrs(expediente: ExpedienteDirecta) {
  return Number(expediente.modalidad.valorUcauBase) > 2500;
}

export function objeto(valor: unknown): DatosDirecta {
  if (valor && typeof valor === 'object' && !Array.isArray(valor)) return valor as DatosDirecta;
  return {};
}

export function texto(datos: DatosDirecta, clave: string, maximo = 3000) {
  const valor = datos[clave];
  if (typeof valor !== 'string' || !valor.trim() || valor.trim().length > maximo) {
    throw new BadRequestException(`${clave} es obligatorio y admite hasta ${maximo} caracteres`);
  }
  return valor.trim();
}

export function textoOpcional(datos: DatosDirecta, clave: string, maximo = 3000) {
  if (datos[clave] == null || datos[clave] === '') return undefined;
  return texto(datos, clave, maximo);
}

/** Porcentaje del CRS: de 1 a 3 % con dos decimales (Art. 31 LCP; QA 14-12). */
export function porcentajeCrs(datos: DatosDirecta) {
  const valor = datos.porcentajeCrs;
  if (
    typeof valor !== 'number' ||
    !Number.isFinite(valor) ||
    valor < 1 ||
    valor > 3 ||
    Math.abs(valor * 100 - Math.round(valor * 100)) > 1e-9
  ) {
    throw new BadRequestException(
      'El porcentaje del CRS debe estar entre 1 y 3 % (Art. 31 LCP), con hasta dos decimales',
    );
  }
  return valor;
}

export function numero(
  datos: DatosDirecta,
  clave: string,
  minimo: number,
  maximo: number,
  entero = false,
) {
  const valor = datos[clave];
  if (
    typeof valor !== 'number' ||
    !Number.isFinite(valor) ||
    valor < minimo ||
    valor > maximo ||
    (entero && !Number.isInteger(valor))
  ) {
    throw new BadRequestException(
      `${clave} debe ser un número ${entero ? 'entero ' : ''}entre ${minimo} y ${maximo}`,
    );
  }
  return valor;
}

export function fecha(datos: DatosDirecta, clave: string) {
  const valor = texto(datos, clave, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor) || valor < '1900-01-01') {
    throw new BadRequestException(`${clave} debe tener el formato AAAA-MM-DD`);
  }
  const date = new Date(`${valor}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== valor) {
    throw new BadRequestException(`${clave} debe ser una fecha válida`);
  }
  return valor;
}

export function hora(datos: DatosDirecta, clave: string) {
  const valor = texto(datos, clave, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(valor)) {
    throw new BadRequestException(`${clave} debe tener el formato HH:mm`);
  }
  return valor;
}

export function indicador(datos: DatosDirecta, clave: string) {
  if (typeof datos[clave] !== 'boolean') throw new BadRequestException(`${clave} debe ser Sí o No`);
  return datos[clave];
}

export function opcion<T extends string>(
  datos: DatosDirecta,
  clave: string,
  opciones: readonly T[],
): T {
  const valor = datos[clave] as T;
  if (!opciones.includes(valor)) throw new BadRequestException(`${clave} no es una opción válida`);
  return valor;
}

/**
 * RIF como lo arma el front (QA 16-12): letra, 7 u 8 dígitos y el verificador, «J-12345678-9».
 * Acepta guiones, puntos o espacios. Devuelve null si no tiene ese formato.
 */
export function rifNormalizado(valor: string | null | undefined): string | null {
  const rif = (valor ?? '').toUpperCase().replace(/[-.\s]/g, '');
  if (!/^[VEJPGC]\d{8,9}$/.test(rif)) return null;
  return `${rif[0]}-${rif.slice(1, -1)}-${rif.at(-1)}`;
}

export function normalizarRif(valor: string) {
  const rif = rifNormalizado(valor);
  if (!rif)
    throw new BadRequestException(
      'El RIF debe tener la letra, 7 u 8 dígitos y el dígito verificador (por ejemplo, J-12345678-9)',
    );
  return rif;
}

type Criterio = {
  id: string;
  nombre: string;
  descripcion?: string;
  pregunta?: string;
  activo: boolean;
  soporteId?: string;
  modeloId?: string;
  modeloEjemploId?: string;
  /** Niveles personalizados de la razonabilidad económica (documentación de CD, MM11). */
  nivel?: string;
  criterio?: string;
  parametro?: string;
  dictamen?: string;
};
export function leerCriterios(datos: DatosDirecta): Criterio[] {
  if (!Array.isArray(datos.criterios) || datos.criterios.length > 150) {
    throw new BadRequestException('Debe guardar una lista válida de criterios');
  }
  const ids = new Set<string>();
  return datos.criterios.map((valor: unknown) => {
    const criterio = objeto(valor);
    const id = texto(criterio, 'id', 120);
    if (
      !/^[a-zA-Z0-9_-]+$/.test(id) ||
      ['__proto__', 'constructor', 'prototype'].includes(id) ||
      ids.has(id)
    ) {
      throw new BadRequestException('Los criterios deben usar identificadores únicos y válidos');
    }
    ids.add(id);
    return {
      id,
      nombre: texto(criterio, 'nombre', 255),
      descripcion: textoOpcional(criterio, 'descripcion'),
      pregunta: textoOpcional(criterio, 'pregunta'),
      activo: criterio.activo !== false,
      soporteId:
        textoOpcional(criterio, 'soporteId', 64) ?? textoOpcional(criterio, 'modeloId', 64),
      modeloEjemploId: textoOpcional(criterio, 'modeloEjemploId', 64),
      nivel: textoOpcional(criterio, 'nivel', 100),
      criterio: textoOpcional(criterio, 'criterio', 500),
      parametro: textoOpcional(criterio, 'parametro', 500),
      dictamen: textoOpcional(criterio, 'dictamen', 50),
    };
  });
}

export function criteriosEvaluacion(modulos: ModulosDirecta) {
  const claves = {
    LEGAL: 'calificacion-legal',
    FINANCIERA: 'calificacion-financiera',
    TECNICA: 'calificacion-tecnica',
    ECONOMICA: 'razonabilidad-economica',
  } as const;
  const resultado: Record<EtapaDirecta, Criterio[]> = {
    LEGAL: [],
    FINANCIERA: [],
    TECNICA: [],
    ECONOMICA: [],
  };
  for (const etapa of ETAPAS_DIRECTA) {
    const modulo = modulos[claves[etapa]];
    if (modulo?.estado !== 'COMPLETADO') continue;
    resultado[etapa] = leerCriterios(modulo.datos)
      .filter((criterio) => criterio.activo)
      .map((criterio) => ({
        ...criterio,
        modeloId: criterio.soporteId,
        ...(etapa === 'LEGAL' &&
        criterio.id === 'rif' &&
        modulo.datos.permiteDeclaracionRif === true
          ? {
              pregunta:
                '¿Presentó RIF vigente o la declaración jurada sustitutiva permitida en las Condiciones?',
            }
          : {}),
      }));
  }
  return resultado;
}

export function razonabilidadDirecta(
  presupuesto: Prisma.Decimal,
  oferta: Prisma.Decimal,
  margen: number,
  gastos: number,
  utilidad: number,
) {
  if (!presupuesto.gt(0))
    throw new ConflictException('Se requiere un presupuesto base mayor a cero');
  const maximo = presupuesto.mul(new Prisma.Decimal(margen).div(100).plus(1));
  const desviacion = oferta
    .minus(presupuesto)
    .div(presupuesto)
    .mul(100)
    .toDecimalPlaces(2)
    .toNumber();
  return { cumple: gastos <= 12.5 && utilidad <= 30 && oferta.lte(maximo), desviacion };
}

function validarModeloContrato(datos: DatosDirecta) {
  if (!Array.isArray(datos.clauses) || !datos.clauses.length || datos.clauses.length > 100) {
    throw new BadRequestException('Incorpore al menos una cláusula al modelo de contrato');
  }
  const ids = new Set<string>();
  for (const valor of datos.clauses as unknown[]) {
    const clausula = objeto(valor);
    const id = texto(clausula, 'instanceId', 120);
    if (ids.has(id)) throw new BadRequestException('Las cláusulas deben ser únicas');
    ids.add(id);
    texto(clausula, 'titulo', 255);
    const html = texto(clausula, 'cuerpoHtml', 24_000);
    const etiquetas = html.match(/<\/?[A-Za-z][^>]*>/g) ?? [];
    const etiquetaCompleta =
      /^<\/?(?:p|br|span|strong|b|i|em|u|s|strike|del|sub|sup|h[1-6]|ol|ul|li|blockquote)(?:\s[^<>]*)?\/?>$/i;
    if (
      etiquetas.some((tag) => !etiquetaCompleta.test(tag)) ||
      /<[^>]*\s(?:on[a-z]+|src|href|srcdoc)\s*=|javascript\s*:|url\s*\(/i.test(html)
    ) {
      throw new BadRequestException('La redacción contiene contenido activo no permitido');
    }
  }
}

export async function exigirArchivo(
  db: Prisma.TransactionClient,
  expedienteId: string,
  datos: DatosDirecta,
  clave: string,
  uso: UsoArchivoDirecta,
) {
  const id = texto(datos, clave, 64);
  const existe = await db.contratacionDirectaArchivo.findFirst({
    where: { id, expedienteId, uso },
    select: { id: true },
  });
  if (!existe)
    throw new BadRequestException('El archivo requerido debe estar cargado en este expediente');
  return id;
}

export async function validarModulo(
  db: Prisma.TransactionClient,
  expediente: ExpedienteDirecta,
  modulos: ModulosDirecta,
  modulo: ModuloDirecta,
  datos: DatosDirecta,
) {
  switch (modulo) {
    case 'actividades-previas': {
      const situacion = opcion(datos, 'situacionPac', [
        'CONTEMPLADA',
        'REPROGRAMADA',
        'NO_CONTEMPLADA',
      ]);
      if (situacion !== 'CONTEMPLADA') texto(datos, 'justificacionFueraPac');
      for (const campo of [
        'justificacionNoFraccionamiento',
        'necesidad',
        'ventajas',
        'caracteristicas',
        'certificacionPresupuestaria',
        'hechos',
        'analisisJuridico',
        'imposibilidadCompetitiva',
        'supervision',
        'numeroPuntoCuenta',
      ])
        texto(datos, campo);
      if (!indicador(datos, 'certificaNoFraccionamiento'))
        throw new BadRequestException('Certifique la ausencia de fraccionamiento');
      if (fecha(datos, 'fechaEstudioMercado') > fecha(datos, 'fechaPuntoCuenta')) {
        throw new BadRequestException(
          'El estudio de mercado no puede ser posterior al Punto de Cuenta',
        );
      }
      if (expediente.modalidad.tipoContratacion === 'BIENES') texto(datos, 'instrumentoInventario');
      if (expediente.modalidad.tipoContratacion === 'OBRAS') texto(datos, 'proyectoIngenieria');
      if (esExclusividad(expediente)) {
        texto(datos, 'justificacionExclusividad');
        await exigirArchivo(db, expediente.id, datos, 'soporteExclusividadId', 'EXCLUSIVIDAD');
      }
      return;
    }
    case 'especificaciones-tecnicas':
      await exigirArchivo(db, expediente.id, datos, 'archivoId', 'ESPECIFICACIONES');
      return;
    case 'intervencion-comision': {
      validarRemision(datos);
      texto(datos, 'numeroOpinion', 100);
      if (fecha(datos, 'fechaOpinion') < fecha(datos, 'fechaRemision')) {
        throw new BadRequestException('La opinión no puede ser anterior a la remisión');
      }
      opcion(datos, 'sentido', ['FAVORABLE', 'NO_FAVORABLE']);
      return;
    }
    case 'acta-inicio-invitacion': {
      const acta = fecha(datos, 'fechaActa');
      const autorizacion = fecha(modulos['actividades-previas']?.datos ?? {}, 'fechaPuntoCuenta');
      const inicio = fecha(datos, 'inicioAclaratorias');
      const fin = fecha(datos, 'finAclaratorias');
      const modificaciones = fecha(datos, 'fechaLimiteModificaciones');
      const cierre = fecha(datos, 'fechaCierreOfertas');
      // Un mensaje por regla, con el campo que la incumple.
      const reglas: [boolean, string][] = [
        // Desde el mismo día del Punto de Cuenta, nunca antes (Mariana, 09/12).
        [acta < autorizacion, 'fechaActa no puede ser anterior a la fecha del Punto de Cuenta'],
        [
          fecha(datos, 'fechaVerificacionRnc') > acta,
          'fechaVerificacionRnc no puede ser posterior a fechaActa',
        ],
        [inicio < acta, 'inicioAclaratorias no puede ser anterior a fechaActa'],
        [fin < inicio, 'finAclaratorias no puede ser anterior a inicioAclaratorias'],
        [modificaciones < fin, 'fechaLimiteModificaciones no puede ser anterior a finAclaratorias'],
        [
          cierre <= modificaciones,
          'fechaCierreOfertas debe ser posterior a fechaLimiteModificaciones',
        ],
      ];
      const incumplida = reglas.find(([falla]) => falla);
      if (incumplida) throw new BadRequestException(incumplida[1]);
      // La suscripción del acta es fecha y hora; la hora es opcional en expedientes anteriores.
      if (datos.horaActa != null && datos.horaActa !== '') hora(datos, 'horaActa');
      hora(datos, 'horaCierreOfertas');
      texto(datos, 'funcionario');
      texto(datos, 'lugarRecepcion');
      numero(datos, 'diasValidezOferta', 1, 365, true);
      numero(datos, 'diasEvaluacion', 1, 365, true);
      return;
    }
    case 'aspectos-generales':
      texto(datos, 'plazoEjecucion', 100);
      texto(datos, 'autoridadAclaratorias', 255);
      if (
        !Array.isArray(datos.normativas) ||
        !datos.normativas.length ||
        !datos.normativas.every(
          (valor: unknown) => typeof valor === 'string' && Boolean(valor.trim()),
        )
      ) {
        throw new BadRequestException('Seleccione el régimen jurídico aplicable');
      }
      if (indicador(datos, 'monedaDiferente')) texto(datos, 'moneda', 100);
      if (indicador(datos, 'idiomaDiferente')) texto(datos, 'idioma', 100);
      if (aplicaCrs(expediente)) {
        porcentajeCrs(datos);
        texto(datos, 'unidadCrs', 255);
        texto(datos, 'modalidadCrs', 255);
        texto(datos, 'formaCrs');
      }
      numero(datos, 'porcentajeFielCumplimiento', 20, 100);
      indicador(datos, 'retencionFielCumplimiento');
      if (indicador(datos, 'requiereMantenimiento'))
        numero(datos, 'porcentajeMantenimiento', 1.5, 2.5);
      if (indicador(datos, 'requiereGarantiaLaboral')) {
        numero(datos, 'porcentajeGarantiaLaboral', 1, 10);
        indicador(datos, 'retencionFianzaLaboral');
      }
      if (indicador(datos, 'polizaResponsabilidadCivil')) {
        numero(datos, 'porcentajeResponsabilidadCivil', 0, 100);
        numero(datos, 'montoResponsabilidadCivilBs', 0.01, 999_999_999_999_999);
      }
      if (indicador(datos, 'anticipoContrato')) numero(datos, 'porcentajeAnticipo', 1, 50);
      return;
    case 'modelo-contrato':
      validarModeloContrato(datos);
      return;
    case 'calificacion-legal':
    case 'calificacion-financiera':
    case 'calificacion-tecnica':
    case 'razonabilidad-economica': {
      const criterios = leerCriterios(datos);
      if (modulo === 'calificacion-legal' && !criterios.some((criterio) => criterio.activo)) {
        throw new BadRequestException('Active al menos un recaudo legal para el Sobre Único');
      }
      if (modulo === 'razonabilidad-economica') numero(datos, 'margenDesviacion', 0, 100);
      for (const criterio of criterios) {
        if (criterio.soporteId)
          await exigirArchivo(db, expediente.id, criterio, 'soporteId', 'RECAUDO');
        if (criterio.modeloEjemploId) {
          const modelo = await db.documentoEjemplo.findFirst({
            where: {
              id: criterio.modeloEjemploId,
              activo: true,
              deletedAt: null,
              ...filtroModalidad('CONTRATACION_DIRECTA'),
            },
            select: { id: true },
          });
          if (!modelo)
            throw new BadRequestException(
              'El modelo de recaudo debe estar activo y habilitado para Contratación Directa',
            );
        }
      }
      return;
    }
    case 'presupuesto-base':
      throw new BadRequestException('El estado del presupuesto se obtiene de sus ítems');
  }
}

export function validarRemision(datos: DatosDirecta) {
  texto(datos, 'numeroRemision', 100);
  fecha(datos, 'fechaRemision');
  if (
    !Array.isArray(datos.anexos) ||
    !datos.anexos.length ||
    !datos.anexos.every((valor: unknown) => typeof valor === 'string' && Boolean(valor.trim()))
  ) {
    throw new BadRequestException('Indique los anexos de la remisión');
  }
}

export function esExclusividad(expediente: ExpedienteDirecta) {
  return (
    expediente.numeralCausalProcedenciaCd === '2' ||
    /exclusividad|proveedor único|patentes?/i.test(expediente.causalProcedenciaCd ?? '')
  );
}

/** Fecha y hora de cierre de la recepción de ofertas que fijó el Acta de Inicio. */
export interface CierreRecepcion {
  fecha: string;
  hora: string | null;
}

export function cierreRecepcion(logistica: DatosDirecta): CierreRecepcion | null {
  const { fechaCierreOfertas: dia, horaCierreOfertas: horaCierre } = logistica;
  if (typeof dia !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null;
  const valida = typeof horaCierre === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(horaCierre);
  return { fecha: dia, hora: valida ? horaCierre : null };
}

/** Pasó la fecha y hora de cierre en Caracas. Sin hora, vence al terminar el día. */
export function recepcionVencida(cierre: CierreRecepcion | null, ahora = new Date()) {
  if (!cierre) return true;
  const enCaracas = new Date(ahora.getTime() - 4 * 3_600_000).toISOString().slice(0, 16);
  return enCaracas > `${cierre.fecha}T${cierre.hora ?? '23:59'}`;
}

/**
 * Desierto por la causal 1 (nadie presentó oferta): solo después de vencer la recepción, y
 * el informe y la resolución no pueden fecharse antes de ese vencimiento (MAN-41, Mariana 09/12).
 */
export function exigirDesiertoTrasRecepcion(
  cierre: CierreRecepcion | null,
  fechas: { informe: string; resolucion: string },
  ahora = new Date(),
) {
  if (!cierre) return;
  const vence = `${cierre.fecha.split('-').reverse().join('/')}${cierre.hora ? ` ${cierre.hora}` : ''}`;
  if (!recepcionVencida(cierre, ahora)) {
    throw new BadRequestException(
      `El lapso de recepción de ofertas vence el ${vence}: antes no procede declarar desierto por la causal 1.`,
    );
  }
  if (fechas.informe < cierre.fecha || fechas.resolucion < cierre.fecha) {
    throw new BadRequestException(
      `La fecha del informe y la de la resolución no pueden ser anteriores al vencimiento de la recepción de ofertas (${vence}).`,
    );
  }
}
