import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ContratacionDirectaInvitado } from '@prisma/client';
import { exigirNoPosteriorAHoy } from '../common/utils/fecha-no-futura.util';
import { PrismaService } from '../database/prisma.service';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { ContratacionDirectaAcceso, type ExpedienteDirecta } from './contratacion-directa.acceso';
import { documentoDirectaSelect, guardarDocumentoDirecta } from './contratacion-directa.documento';
import {
  DOCUMENTOS_DESIERTO,
  ETAPAS_DIRECTA,
  cierreRecepcion,
  criteriosEvaluacion,
  exigirDesiertoTrasRecepcion,
  exigirArchivo,
  fecha,
  hora,
  numero,
  objeto,
  opcion,
  razonabilidadDirecta,
  recepcionVencida,
  texto,
  textoOpcional,
  type DatosDirecta,
  type EtapaDirecta,
  type EvaluacionDirecta,
  type ModulosDirecta,
} from './contratacion-directa.reglas';
import { contextoDocumentosDirecta } from './documentos/contexto-directa';
import { montosDesdeSubtotal } from './documentos/fase1-documentos.mapper';
import {
  datosInformeDesierto,
  datosNotificacionDesierto,
  datosResolucionDesierto,
  destinatariosDesierto,
  type DesiertoFase2Guardado,
} from './documentos/fase2-documentos.mapper';
import { renderizarPlantillaDirecta } from './documentos/plantilla-directa';
import { conModelosRecaudo } from './modelos-recaudo-directa';
import { esTerminalCd, exigirSinAdjudicacion } from './avance-fases';

const POSICIONES = [
  'Primera',
  'Segunda',
  'Tercera',
  'Cuarta',
  'Quinta',
  'Sexta',
  'Séptima',
  'Octava',
  'Novena',
  'Décima',
];
export const CAUSAS_DESIERTO_DIRECTA = [
  'Ninguna oferta haya sido presentada',
  'Todas las ofertas fueron rechazadas o los oferentes descalificados',
  'La continuación del procedimiento podría causar perjuicio al contratante',
] as const;

type Invitado = ContratacionDirectaInvitado;

function montoOferta(invitado: Invitado) {
  return new Prisma.Decimal(
    numero(objeto(invitado.recepcion), 'monto', 0.01, 9_999_999_999_999.99),
  );
}

function dictamenes(invitado: Invitado) {
  return objeto(invitado.evaluacion) as EvaluacionDirecta;
}

function expedientesProcesados(invitados: Invitado[]) {
  return (
    invitados.length > 0 &&
    invitados.every(
      (i) =>
        i.estadoRecepcion !== 'PENDIENTE' &&
        (i.estadoRecepcion !== 'RECIBIDA' || i.resultado !== 'PENDIENTE'),
    )
  );
}

@Injectable()
export class Fase2DirectaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acceso: ContratacionDirectaAcceso,
  ) {}

  async leer(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.acceso.assert(expedienteId, user);
    return this.leerEstado(this.prisma, expediente);
  }

  async leerEstado(db: Prisma.TransactionClient, expediente: ExpedienteDirecta) {
    const expedienteId = expediente.id;
    const [config, invitados, total, documentos] = await Promise.all([
      db.contratacionDirecta.findUnique({ where: { expedienteId } }),
      db.contratacionDirectaInvitado.findMany({
        where: { expedienteId, deletedAt: null },
        orderBy: [{ prelacion: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      }),
      db.presupuestoItem.aggregate({
        where: { expedienteId, deletedAt: null },
        _sum: { totalItem: true },
      }),
      db.contratacionDirectaDocumento.findMany({
        // Solo la versión vigente de cada documento: al regenerar, la anterior queda desactualizada.
        where: { expedienteId, tipo: { in: [...DOCUMENTOS_DESIERTO] }, estaDesactualizado: false },
        select: documentoDirectaSelect,
        orderBy: { fechaGeneracion: 'asc' },
      }),
    ]);
    const modulos = objeto(config?.modulos) as ModulosDirecta;
    const fase1Cerrada = Boolean(config?.fase1CerradaAt);
    const cerrada = Boolean(config?.fase2CerradaAt);
    const desierto = config?.desiertoFase2 ?? null;
    // Finalizar la evaluación marca el avance, pero la Fase 2 sigue editable (QA 14-12).
    const puedeModificar = fase1Cerrada && !desierto && !esTerminalCd(expediente.estatusProceso);
    const procesados = expedientesProcesados(invitados);
    const hayCalificados = invitados.some((i) => i.resultado === 'CALIFICADO');
    const huboOferta = invitados.some((i) => i.estadoRecepcion === 'RECIBIDA');
    const criterios = criteriosEvaluacion(await conModelosRecaudo(db, modulos));
    const legal = modulos['calificacion-legal']?.datos ?? {};
    // La oferta se registra con IVA, así que se compara contra el total con IVA (MM7).
    const presupuesto = montosDesdeSubtotal(Number(total._sum.totalItem ?? 0));
    const cierre = cierreRecepcion(modulos['acta-inicio-invitacion']?.datos ?? {});
    return {
      invitados,
      documentos,
      fase1Cerrada,
      cerrada,
      desierto,
      criterios,
      permiteDeclaracionRnc: legal.permiteDeclaracionRnc === true,
      permiteDeclaracionRif: legal.permiteDeclaracionRif === true,
      presupuesto,
      presupuestoBase: presupuesto.total,
      margenDesviacion: Number(modulos['razonabilidad-economica']?.datos.margenDesviacion ?? 0),
      puedeDeclararDesierto: puedeModificar,
      causalSugerida: procesados && !hayCalificados ? (huboOferta ? 2 : 1) : null,
      // La causal 1 solo procede vencido el lapso de recepción (MAN-41).
      cierreRecepcion: cierre,
      recepcionVencida: recepcionVencida(cierre),
      puedeAvanzar: puedeModificar && !cerrada && procesados && hayCalificados,
      /** Todos procesados y al menos un calificado: lo que exige finalizar la evaluación. */
      evaluacionCompleta: procesados && hayCalificados,
    };
  }

  async registrarRecepcion(
    expedienteId: string,
    id: string,
    datos: DatosDirecta,
    user: UsuarioActual,
  ) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      const config = await this.configEditable(db, expediente);
      const invitado = await this.exigirInvitado(db, expedienteId, id);
      if (Object.values(dictamenes(invitado)).some((v) => v.resultado)) {
        throw new ConflictException('La recepción ya está vinculada a una evaluación confirmada');
      }
      await exigirSinAdjudicacion(db, expedienteId, 'cambiar la recepción');
      const estadoRecepcion = opcion(datos, 'estado', ['RECIBIDA', 'DECLINADA', 'NO_RESPONDIO']);
      const recepcion =
        estadoRecepcion === 'RECIBIDA'
          ? await this.recepcionRecibida(db, expediente, config, invitado, datos)
          : await this.recepcionSinOferta(db, expedienteId, estadoRecepcion, datos);
      const nativos =
        estadoRecepcion === 'RECIBIDA'
          ? await this.sincronizarOferta(db, invitado, recepcion, user.id)
          : await this.eliminarOferta(db, invitado, user.id);
      await db.contratacionDirectaInvitado.update({
        where: { id },
        data: {
          ...nativos,
          estadoRecepcion,
          recepcion,
          resultado: 'PENDIENTE',
          evaluacion: {},
          prelacion: null,
          updatedBy: user.id,
        },
      });
      if (expediente.estatusProceso === 'PUBLICADO') {
        await db.expedienteContratacion.update({
          where: { id: expedienteId },
          data: { estatusProceso: 'EN_EVALUACION', updatedBy: user.id },
        });
      }
      return this.reabrirSiNoAvanza(db, expediente, user.id);
    });
  }

  async evaluar(
    expedienteId: string,
    id: string,
    etapa: EtapaDirecta,
    datos: DatosDirecta,
    user: UsuarioActual,
  ) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      await this.configEditable(db, expediente);
      const estado = await this.leerEstado(db, expediente);
      const invitado = estado.invitados.find((i) => i.id === id);
      if (!invitado) throw new NotFoundException('Invitado no encontrado');
      if (invitado.estadoRecepcion !== 'RECIBIDA' || !invitado.evaluacionId) {
        throw new ConflictException('Registre una oferta recibida para iniciar la evaluación');
      }
      const confirmada = dictamenes(invitado);
      // Volver a evaluar una etapa confirmada (QA 14-12) descarta las etapas siguientes y
      // regenera la prelación; no procede si la Fase 3 ya dictaminó.
      const reevaluacion = !!confirmada[etapa]?.resultado || invitado.resultado !== 'PENDIENTE';
      if (reevaluacion) await exigirSinAdjudicacion(db, expedienteId, 'volver a evaluar');
      const indice = ETAPAS_DIRECTA.indexOf(etapa);
      const posteriores = ETAPAS_DIRECTA.slice(indice + 1);
      const evaluacion = Object.fromEntries(
        Object.entries(confirmada).filter(
          ([clave]) => !posteriores.includes(clave as EtapaDirecta),
        ),
      ) as typeof confirmada;
      if (
        !ETAPAS_DIRECTA.slice(0, indice).every(
          (anterior) => evaluacion[anterior]?.resultado === 'CUMPLE',
        )
      ) {
        throw new ConflictException('Debe aprobar las etapas previas de la evaluación');
      }
      const respuestas = objeto(datos.respuestas);
      const permitidos = new Set(estado.criterios[etapa].map((criterio) => criterio.id));
      if (
        Object.entries(respuestas).some(
          ([clave, valor]) => !permitidos.has(clave) || typeof valor !== 'boolean',
        )
      ) {
        throw new BadRequestException(
          'Solo puede responder los criterios configurados para esta etapa',
        );
      }
      const borrador = datos.borrador === true;
      if (!borrador && Object.keys(respuestas).length !== permitidos.size) {
        throw new BadRequestException('Responda todos los criterios de la etapa');
      }
      const observaciones = textoOpcional(datos, 'observaciones', 1000);
      const etapaDatos: Record<string, Prisma.InputJsonValue> = {
        respuestas: respuestas as Prisma.InputJsonObject,
      };
      if (observaciones) etapaDatos.observaciones = observaciones;
      const porCriterio = this.observacionesCriterio(datos, permitidos);
      if (porCriterio) etapaDatos.observacionesCriterio = porCriterio;
      let cumple = !Object.values(respuestas).includes(false);
      if (etapa === 'LEGAL') {
        if (datos.rnc != null) etapaDatos.rnc = opcion(datos, 'rnc', ['HABILITADO', 'EN_TRAMITE']);
        if (datos.fechaVigenciaRnc) etapaDatos.fechaVigenciaRnc = fecha(datos, 'fechaVigenciaRnc');
        // Un RNC vencido a la recepción no bloquea: se verifica fuera del sistema y el front
        // lo muestra como aviso (Mariana, 09/12).
        if (datos.rncSoporteId)
          etapaDatos.rncSoporteId = await exigirArchivo(
            db,
            expedienteId,
            datos,
            'rncSoporteId',
            'RNC',
          );
        // En trámite se califica con declaración jurada: no hay fecha de vencimiento (Art. 48 LCP).
        if (
          !borrador &&
          cumple &&
          (!etapaDatos.rnc || (etapaDatos.rnc === 'HABILITADO' && !etapaDatos.fechaVigenciaRnc))
        ) {
          throw new BadRequestException(
            'Indique el estado del RNC y, si está habilitado, la fecha de vigencia del certificado',
          );
        }
        if (
          !borrador &&
          cumple &&
          etapaDatos.rnc === 'EN_TRAMITE' &&
          !estado.permiteDeclaracionRnc
        ) {
          throw new BadRequestException(
            'Las condiciones no permiten declaración jurada de RNC en trámite',
          );
        }
      }
      if (etapa === 'ECONOMICA') {
        if (!borrador || datos.gastosAdministrativos != null)
          etapaDatos.gastosAdministrativos = numero(datos, 'gastosAdministrativos', 0, 100);
        if (!borrador || datos.utilidadNeta != null)
          etapaDatos.utilidadNeta = numero(datos, 'utilidadNeta', 0, 100);
        const justificacion = textoOpcional(datos, 'justificacion', 1000);
        if (justificacion) etapaDatos.justificacion = justificacion;
        if (!borrador) {
          const { cumple: cumpleRazonabilidad, desviacion } = razonabilidadDirecta(
            new Prisma.Decimal(estado.presupuestoBase),
            montoOferta(invitado),
            estado.margenDesviacion,
            Number(etapaDatos.gastosAdministrativos),
            Number(etapaDatos.utilidadNeta),
          );
          etapaDatos.desviacion = desviacion;
          cumple = cumple && cumpleRazonabilidad;
          // Solo se justifica cuando la oferta supera el presupuesto (dictamen ACEPTABLE).
          if (cumple && desviacion > 0 && (!justificacion || justificacion.length < 10)) {
            throw new BadRequestException(
              'Justifique la aceptación económica con al menos 10 caracteres',
            );
          }
        }
      }
      if (!borrador && !cumple && !observaciones) {
        throw new BadRequestException('Una descalificación requiere observaciones');
      }
      if (!borrador) etapaDatos.resultado = cumple ? 'CUMPLE' : 'NO_CUMPLE';
      const resultado = borrador
        ? 'PENDIENTE'
        : !cumple
          ? 'DESCALIFICADO'
          : etapa === 'ECONOMICA'
            ? 'CALIFICADO'
            : 'PENDIENTE';
      await db.contratacionDirectaInvitado.update({
        where: { id },
        data: {
          evaluacion: { ...evaluacion, [etapa]: etapaDatos } as Prisma.InputJsonObject,
          resultado,
          updatedBy: user.id,
        },
      });
      // Las etapas descartadas por una reevaluación dejan de contar en el resultado compartido.
      const descartadas = reevaluacion
        ? Object.assign(
            {},
            ...posteriores.map(
              (anterior) =>
                ({
                  LEGAL: { oferenteCalificadoLegal: null, justificacionCalificadoLegal: null },
                  FINANCIERA: {
                    oferenteCalificadoFinanciera: null,
                    justificacionCalificadaFinanciera: null,
                  },
                  TECNICA: {
                    oferenteCalificadoTecnica: null,
                    justificacionCalificadoTecnica: null,
                  },
                  ECONOMICA: {},
                })[anterior],
            ),
          )
        : {};
      if (borrador && reevaluacion) {
        await db.evaluacionResultados.update({
          where: { id: invitado.evaluacionId },
          data: {
            ...descartadas,
            hubResultadoFinal: null,
            oferenteCalificado: null,
            motivoDescalificacion: null,
            updatedBy: user.id,
          },
        });
        await this.recalcularPrelacion(db, expedienteId);
      }
      if (!borrador) {
        const resultadoCompartido = resultado === 'PENDIENTE' ? null : resultado.toLowerCase();
        const datosPorEtapa = {
          LEGAL: { oferenteCalificadoLegal: cumple, justificacionCalificadoLegal: observaciones },
          FINANCIERA: {
            oferenteCalificadoFinanciera: cumple,
            justificacionCalificadaFinanciera: observaciones,
          },
          TECNICA: {
            oferenteCalificadoTecnica: cumple,
            justificacionCalificadoTecnica: observaciones,
          },
          ECONOMICA: {},
        }[etapa];
        await db.evaluacionResultados.update({
          where: { id: invitado.evaluacionId },
          data: {
            ...descartadas,
            ...datosPorEtapa,
            hubResultadoFinal: resultadoCompartido,
            oferenteCalificado: resultado === 'PENDIENTE' ? null : cumple,
            motivoDescalificacion: cumple ? null : observaciones,
            updatedBy: user.id,
          },
        });
        await this.recalcularPrelacion(db, expedienteId);
      }
      return this.reabrirSiNoAvanza(db, expediente, user.id);
    });
  }

  async cerrar(expedienteId: string, user: UsuarioActual) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      await this.configEditable(db, expediente);
      const estado = await this.leerEstado(db, expediente);
      if (estado.cerrada) return estado;
      if (!estado.puedeAvanzar) {
        throw new ConflictException(
          'Procese a todos los invitados y confirme al menos una oferta calificada',
        );
      }
      await db.contratacionDirecta.update({
        where: { expedienteId },
        data: { fase2CerradaAt: new Date(), updatedBy: user.id },
      });
      return this.leerEstado(db, expediente);
    });
  }

  /**
   * Si un cambio hecho con la evaluación ya finalizada deja de cumplir lo que exige finalizarla
   * (todos procesados y al menos un calificado), la Fase 2 vuelve a quedar en curso y hay que
   * finalizarla de nuevo para regenerar la prelación.
   */
  private async reabrirSiNoAvanza(
    db: Prisma.TransactionClient,
    expediente: ExpedienteDirecta,
    userId: string,
  ) {
    const estado = await this.leerEstado(db, expediente);
    if (!estado.cerrada || estado.evaluacionCompleta) return estado;
    await db.contratacionDirecta.update({
      where: { expedienteId: expediente.id },
      data: { fase2CerradaAt: null, updatedBy: userId },
    });
    return this.leerEstado(db, expediente);
  }

  async declararDesierto(expedienteId: string, datos: DatosDirecta, user: UsuarioActual) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      await this.configEditable(db, expediente);
      await exigirSinAdjudicacion(db, expedienteId, 'declarar desierta la Fase 2');
      const estado = await this.leerEstado(db, expediente);
      const causal = numero(datos, 'causal', 1, 3, true);
      if (causal !== 3 && estado.causalSugerida !== causal) {
        throw new ConflictException(
          'La causal no coincide con el resultado de todos los proveedores invitados',
        );
      }
      const justificacion = texto(datos, 'justificacion');
      // Con la causal 1 nadie presentó oferta: no hay oficio que notificar (Mariana, 09/12).
      // Si el front aún manda los datos del oficio, se ignoran.
      const hitos = {
        informe: this.datosHito(datos.informe),
        resolucion: this.datosHito(datos.resolucion),
        notificacion: causal === 1 ? null : this.datosHito(datos.notificacion),
      };
      if (
        hitos.informe.fecha > hitos.resolucion.fecha ||
        (hitos.notificacion && hitos.resolucion.fecha > hitos.notificacion.fecha)
      ) {
        throw new BadRequestException(
          hitos.notificacion
            ? 'Las fechas deben respetar la secuencia informe, resolución, notificación'
            : 'Las fechas deben respetar la secuencia informe, resolución',
        );
      }
      if (causal === 1) {
        exigirDesiertoTrasRecepcion(estado.cierreRecepcion, {
          informe: hitos.informe.fecha,
          resolucion: hitos.resolucion.fecha,
        });
      }
      await this.generarDocumentosDesierto(db, expediente, user.id, {
        causal,
        justificacion,
        ...hitos,
      });
      await db.contratacionDirecta.update({
        where: { expedienteId },
        data: {
          fase2CerradaAt: new Date(),
          desiertoFase2: { causal, justificacion, ...hitos },
          updatedBy: user.id,
        },
      });
      await db.expedienteContratacion.update({
        where: { id: expedienteId },
        data: {
          estatusProceso: 'DESIERTO',
          declaratoriaDesierto: true,
          causalDeclaratoriaDesierto: `${causal}. ${CAUSAS_DESIERTO_DIRECTA[causal - 1]}`,
          justificacionDeclaratoriaDesierto: justificacion,
          updatedBy: user.id,
        },
      });
      return this.leerEstado(db, expediente);
    });
  }

  /** Declinada o sin respuesta: el motivo y, si la hay, la carta excusa (documentación, p. 105). */
  private async recepcionSinOferta(
    db: Prisma.TransactionClient,
    expedienteId: string,
    estado: string,
    datos: DatosDirecta,
  ) {
    const recepcion: Record<string, string> = { motivo: texto(datos, 'motivo') };
    if (estado === 'DECLINADA' && datos.cartaExcusaId) {
      recepcion.cartaExcusaId = await exigirArchivo(
        db,
        expedienteId,
        datos,
        'cartaExcusaId',
        'CARTA_EXCUSA',
      );
    }
    return recepcion;
  }

  /** Observación de cada criterio respondido, hasta 500 caracteres (documentación, p. 107-114). */
  private observacionesCriterio(datos: DatosDirecta, permitidos: Set<string>) {
    if (datos.observacionesCriterio == null) return undefined;
    const entrada = objeto(datos.observacionesCriterio);
    const salida: Record<string, string> = {};
    for (const [id, valor] of Object.entries(entrada)) {
      if (!permitidos.has(id)) {
        throw new BadRequestException(
          `observacionesCriterio: el criterio ${id} no es de esta etapa`,
        );
      }
      if (valor == null || valor === '') continue;
      if (typeof valor !== 'string' || valor.trim().length > 500) {
        throw new BadRequestException(
          `observacionesCriterio.${id} debe ser un texto de hasta 500 caracteres`,
        );
      }
      salida[id] = valor.trim();
    }
    return Object.keys(salida).length ? salida : undefined;
  }

  /**
   * Vuelve a generar los documentos del desierto con lo que se guardó al
   * declararlo, por ejemplo después de corregir los datos del ente.
   */
  async regenerarDesierto(expedienteId: string, user: UsuarioActual) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      const config = await db.contratacionDirecta.findUnique({ where: { expedienteId } });
      const guardado = objeto(config?.desiertoFase2);
      if (!config?.desiertoFase2) {
        throw new ConflictException('La Fase 2 no fue declarada desierta');
      }
      const causal = numero(guardado, 'causal', 1, 3, true);
      await this.generarDocumentosDesierto(db, expediente, user.id, {
        causal,
        justificacion: texto(guardado, 'justificacion'),
        informe: this.datosHito(guardado.informe),
        resolucion: this.datosHito(guardado.resolucion),
        notificacion: causal === 1 ? null : this.datosHito(guardado.notificacion),
      });
      return this.leerEstado(db, expediente);
    });
  }

  /**
   * Genera los documentos del desierto con sus plantillas: el informe, la resolución y,
   * con las causales 2 y 3, un oficio por cada oferente (todos los invitados si nadie
   * ofertó). Los oficios comparten número. La causal 1 no lleva oficio.
   */
  private async generarDocumentosDesierto(
    db: Prisma.TransactionClient,
    expediente: ExpedienteDirecta,
    userId: string,
    desierto: DesiertoFase2Guardado,
  ) {
    const ctx = await contextoDocumentosDirecta(db, expediente.id);
    const codigo = expediente.codigoNomenclatura;
    const guardar = (tipo: string, nombre: string, contenido: Buffer, invitadoId?: string) =>
      guardarDocumentoDirecta(db, {
        expedienteId: expediente.id,
        tipo,
        nombre,
        contenido,
        createdBy: userId,
        invitadoId,
      });
    await guardar(
      DOCUMENTOS_DESIERTO[0],
      `informe-desierto-cd-${codigo}.docx`,
      renderizarPlantillaDirecta(
        'cd-f2-informe-desierto.docx',
        datosInformeDesierto(ctx, desierto),
      ),
    );
    await guardar(
      DOCUMENTOS_DESIERTO[1],
      `resolucion-desierto-cd-${codigo}.docx`,
      renderizarPlantillaDirecta(
        'cd-f2-resolucion-desierto.docx',
        datosResolucionDesierto(ctx, desierto),
      ),
    );
    // Al regenerar, los oficios anteriores (también el único de antes) quedan desactualizados.
    await db.contratacionDirectaDocumento.updateMany({
      where: {
        expedienteId: expediente.id,
        tipo: DOCUMENTOS_DESIERTO[2],
        estaDesactualizado: false,
      },
      data: { estaDesactualizado: true },
    });
    if (!desierto.notificacion) return;
    for (const invitado of destinatariosDesierto(ctx, desierto.causal)) {
      await guardar(
        DOCUMENTOS_DESIERTO[2],
        `notificacion-desierto-cd-${codigo}-${invitado.rif}.docx`,
        renderizarPlantillaDirecta(
          'cd-f2-notificacion-desierto.docx',
          datosNotificacionDesierto(ctx, desierto, invitado),
        ),
        invitado.id,
      );
    }
  }

  private datosHito(valor: unknown) {
    const datos = objeto(valor);
    return { numero: texto(datos, 'numero', 100), fecha: fecha(datos, 'fecha') };
  }

  private async configEditable(db: Prisma.TransactionClient, expediente: ExpedienteDirecta) {
    const config = await db.contratacionDirecta.findUnique({
      where: { expedienteId: expediente.id },
    });
    if (!config?.fase1CerradaAt)
      throw new ConflictException('Cierre la Fase 1 para registrar la recepción y evaluación');
    if (config.desiertoFase2 || esTerminalCd(expediente.estatusProceso)) {
      throw new ConflictException('Este expediente no se puede modificar en la Fase 2');
    }
    return config.modulos as ModulosDirecta;
  }

  private async exigirInvitado(db: Prisma.TransactionClient, expedienteId: string, id: string) {
    const invitado = await db.contratacionDirectaInvitado.findFirst({
      where: { id, expedienteId, deletedAt: null },
    });
    if (!invitado) throw new NotFoundException('Invitado no encontrado en el expediente');
    return invitado;
  }

  private async recepcionRecibida(
    db: Prisma.TransactionClient,
    expediente: ExpedienteDirecta,
    config: ModulosDirecta,
    invitado: Invitado,
    datos: DatosDirecta,
  ) {
    const dia = fecha(datos, 'fecha');
    exigirNoPosteriorAHoy(dia, 'La fecha de recepción de la oferta');
    const horaRecepcion = hora(datos, 'hora');
    const logistica = config['acta-inicio-invitacion']?.datos ?? {};
    if (
      `${dia}T${horaRecepcion}` >
      `${fecha(logistica, 'fechaCierreOfertas')}T${hora(logistica, 'horaCierreOfertas')}`
    ) {
      throw new BadRequestException('La fecha de recepción está fuera del lapso de la invitación');
    }
    if (dia < fecha(logistica, 'fechaActa'))
      throw new BadRequestException('La oferta no puede recibirse antes del acta de inicio');
    const proveedor = invitado.proveedorId
      ? await db.proveedor.findFirst({
          where: { id: invitado.proveedorId, enteId: expediente.enteId, deletedAt: null },
          select: {
            cedulaRepLegal: true,
            cedulaAutoridadProveedor: true,
            cedulaNaturalProveedor: true,
            datosRegistroMercantil: true,
          },
        })
      : null;
    return {
      fecha: dia,
      hora: horaRecepcion,
      entregadoPor: texto(datos, 'entregadoPor', 255),
      monto: new Prisma.Decimal(numero(datos, 'monto', 0.01, 9_999_999_999_999.99))
        .toDecimalPlaces(2)
        .toNumber(),
      cedulaRepresentante:
        textoOpcional(datos, 'cedulaRepresentante', 20) ??
        proveedor?.cedulaRepLegal ??
        proveedor?.cedulaAutoridadProveedor ??
        proveedor?.cedulaNaturalProveedor ??
        '',
      registroMercantil:
        textoOpcional(datos, 'registroMercantil') ?? proveedor?.datosRegistroMercantil ?? '',
    };
  }

  private async sincronizarOferta(
    db: Prisma.TransactionClient,
    invitado: Invitado,
    recepcion: DatosDirecta,
    userId: string,
  ) {
    const oferta = {
      rifProveedorOferente: invitado.rif,
      nombreProveedorOferente: invitado.razonSocial,
      nombreRepLegalOferente: invitado.representante,
      correoProveedorOferente: invitado.correo,
      proveedorId: invitado.proveedorId,
      numeroSobresEntregados: 1,
      cedulaRepLegalOferente: textoOpcional(recepcion, 'cedulaRepresentante', 20) ?? '',
      datosRegistroMercantilProveedorOferente:
        textoOpcional(recepcion, 'registroMercantil') ?? null,
      montoOfertaBs: numero(recepcion, 'monto', 0.01, 9_999_999_999_999.99),
      updatedBy: userId,
    };
    let ofertaId = invitado.ofertaId;
    if (ofertaId) await db.ofertaPresentada.update({ where: { id: ofertaId }, data: oferta });
    else {
      const existente = await db.ofertaPresentada.findFirst({
        where: {
          expedienteId: invitado.expedienteId,
          rifProveedorOferente: invitado.rif,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (existente)
        throw new ConflictException(
          'Existe una oferta previa fuera de este flujo para el mismo RIF',
        );
      ofertaId = (
        await db.ofertaPresentada.create({
          data: { ...oferta, expedienteId: invitado.expedienteId, createdBy: userId },
          select: { id: true },
        })
      ).id;
    }
    const evaluacion = {
      nombreProveedorEvaluado: invitado.razonSocial,
      rifProveedorEvaluado: invitado.rif,
      nombreRepLegalEvaluado: invitado.representante,
      cedulaRepLegalEvaluado: oferta.cedulaRepLegalOferente,
      updatedBy: userId,
    };
    const { id: evaluacionId } = await db.evaluacionResultados.upsert({
      where: { ofertaId },
      create: { ...evaluacion, ofertaId, createdBy: userId },
      update: evaluacion,
      select: { id: true },
    });
    return { ofertaId, evaluacionId };
  }

  private async eliminarOferta(db: Prisma.TransactionClient, invitado: Invitado, userId: string) {
    const deletedAt = new Date();
    if (invitado.evaluacionId)
      await db.evaluacionResultados.update({
        where: { id: invitado.evaluacionId },
        data: { deletedAt, updatedBy: userId },
      });
    if (invitado.ofertaId)
      await db.ofertaPresentada.update({
        where: { id: invitado.ofertaId },
        data: { deletedAt, updatedBy: userId },
      });
    return { ofertaId: null, evaluacionId: null };
  }

  /**
   * La prelación se asigna al terminar de evaluar todas las ofertas (OBS-16): mientras
   * quede alguna pendiente, nadie tiene posición. Quien no califica la pierde.
   */
  private async recalcularPrelacion(db: Prisma.TransactionClient, expedienteId: string) {
    const invitados = await db.contratacionDirectaInvitado.findMany({
      where: { expedienteId, deletedAt: null },
    });
    const calificados = expedientesProcesados(invitados)
      ? invitados.filter((i) => i.estadoRecepcion === 'RECIBIDA' && i.resultado === 'CALIFICADO')
      : [];
    const sinPrelacion = invitados.filter((i) => !calificados.includes(i));
    if (sinPrelacion.length) {
      await db.contratacionDirectaInvitado.updateMany({
        where: { id: { in: sinPrelacion.map((i) => i.id) } },
        data: { prelacion: null },
      });
      const evaluaciones = sinPrelacion.flatMap((i) => (i.evaluacionId ? [i.evaluacionId] : []));
      if (evaluaciones.length) {
        await db.evaluacionResultados.updateMany({
          where: { id: { in: evaluaciones } },
          data: { posicionPrelacion: null },
        });
      }
    }
    calificados.sort(
      (a, b) => montoOferta(a).comparedTo(montoOferta(b)) || a.id.localeCompare(b.id),
    );
    let prelacion = 0;
    let precioAnterior: Prisma.Decimal | undefined;
    for (const invitado of calificados) {
      const precio = montoOferta(invitado);
      if (precioAnterior?.eq(precio) !== true) prelacion++;
      precioAnterior = precio;
      await db.contratacionDirectaInvitado.update({
        where: { id: invitado.id },
        data: { prelacion },
      });
      if (invitado.evaluacionId) {
        const posicion = POSICIONES[prelacion - 1]
          ? `${POSICIONES[prelacion - 1]} Opción`
          : `${prelacion}.ª Opción`;
        await db.evaluacionResultados.update({
          where: { id: invitado.evaluacionId },
          data: { posicionPrelacion: posicion },
        });
      }
    }
  }
}
