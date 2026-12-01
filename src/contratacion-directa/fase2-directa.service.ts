import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type ContratacionDirectaInvitado } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { ContratacionDirectaAcceso, type ExpedienteDirecta } from './contratacion-directa.acceso';
import {
  crearDocxDirecta,
  documentoDirectaSelect,
  guardarDocumentoDirecta,
} from './contratacion-directa.documento';
import {
  DOCUMENTOS_DESIERTO,
  ETAPAS_DIRECTA,
  assertFaseModificable,
  criteriosEvaluacion,
  exigirArchivo,
  fecha,
  hora,
  numero,
  objeto,
  opcion,
  razonabilidadDirecta,
  texto,
  textoOpcional,
  type DatosDirecta,
  type EtapaDirecta,
  type EvaluacionDirecta,
  type ModulosDirecta,
} from './contratacion-directa.reglas';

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
const CAUSAS = [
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
        where: { expedienteId, tipo: { in: [...DOCUMENTOS_DESIERTO] } },
        select: documentoDirectaSelect,
        orderBy: { fechaGeneracion: 'asc' },
      }),
    ]);
    const modulos = objeto(config?.modulos) as ModulosDirecta;
    const fase1Cerrada = Boolean(config?.fase1CerradaAt);
    const cerrada = Boolean(config?.fase2CerradaAt);
    const desierto = config?.desiertoFase2 ?? null;
    const puedeModificar =
      fase1Cerrada &&
      !cerrada &&
      !desierto &&
      !['ANULADO', 'DESIERTO', 'ADJUDICADO', 'CONTRATADO'].includes(expediente.estatusProceso);
    const procesados = expedientesProcesados(invitados);
    const hayCalificados = invitados.some((i) => i.resultado === 'CALIFICADO');
    const huboOferta = invitados.some((i) => i.estadoRecepcion === 'RECIBIDA');
    const criterios = criteriosEvaluacion(modulos);
    const legal = modulos['calificacion-legal']?.datos ?? {};
    return {
      invitados,
      documentos,
      fase1Cerrada,
      cerrada,
      desierto,
      criterios,
      permiteDeclaracionRnc: legal.permiteDeclaracionRnc === true,
      permiteDeclaracionRif: legal.permiteDeclaracionRif === true,
      presupuestoBase: Number(total._sum.totalItem ?? 0),
      margenDesviacion: Number(modulos['razonabilidad-economica']?.datos.margenDesviacion ?? 0),
      puedeDeclararDesierto: puedeModificar,
      causalSugerida: procesados && !hayCalificados ? (huboOferta ? 2 : 1) : null,
      puedeAvanzar: puedeModificar && procesados && hayCalificados,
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
      const estadoRecepcion = opcion(datos, 'estado', ['RECIBIDA', 'DECLINADA', 'NO_RESPONDIO']);
      const recepcion =
        estadoRecepcion === 'RECIBIDA'
          ? await this.recepcionRecibida(db, expediente, config, invitado, datos)
          : { motivo: texto(datos, 'motivo') };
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
      return this.leerEstado(db, expediente);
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
      const evaluacion = dictamenes(invitado);
      if (evaluacion[etapa]?.resultado || invitado.resultado !== 'PENDIENTE') {
        throw new ConflictException('El dictamen de esta etapa ya fue confirmado');
      }
      const indice = ETAPAS_DIRECTA.indexOf(etapa);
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
      let cumple = !Object.values(respuestas).includes(false);
      if (etapa === 'LEGAL') {
        if (datos.rnc != null) etapaDatos.rnc = opcion(datos, 'rnc', ['HABILITADO', 'EN_TRAMITE']);
        if (datos.fechaVigenciaRnc) etapaDatos.fechaVigenciaRnc = fecha(datos, 'fechaVigenciaRnc');
        if (datos.rncSoporteId)
          etapaDatos.rncSoporteId = await exigirArchivo(
            db,
            expedienteId,
            datos,
            'rncSoporteId',
            'RNC',
          );
        if (!borrador && cumple && (!etapaDatos.rnc || !etapaDatos.fechaVigenciaRnc)) {
          throw new BadRequestException(
            'Indique el estado del RNC y la fecha de su documento o declaración',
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
          if (cumple && (!justificacion || justificacion.length < 10)) {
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
            ...datosPorEtapa,
            hubResultadoFinal: resultadoCompartido,
            oferenteCalificado: resultado === 'PENDIENTE' ? null : cumple,
            motivoDescalificacion: cumple ? null : observaciones,
            updatedBy: user.id,
          },
        });
        await this.recalcularPrelacion(db, expedienteId);
      }
      return this.leerEstado(db, expediente);
    });
  }

  async cerrar(expedienteId: string, user: UsuarioActual) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      await this.configEditable(db, expediente);
      const estado = await this.leerEstado(db, expediente);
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

  async declararDesierto(expedienteId: string, datos: DatosDirecta, user: UsuarioActual) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      await this.configEditable(db, expediente);
      const estado = await this.leerEstado(db, expediente);
      const causal = numero(datos, 'causal', 1, 3, true);
      if (causal !== 3 && estado.causalSugerida !== causal) {
        throw new ConflictException(
          'La causal no coincide con el resultado de todos los proveedores invitados',
        );
      }
      const justificacion = texto(datos, 'justificacion');
      const hitos = {
        informe: this.datosHito(datos.informe),
        resolucion: this.datosHito(datos.resolucion),
        notificacion: this.datosHito(datos.notificacion),
      };
      if (
        hitos.informe.fecha > hitos.resolucion.fecha ||
        hitos.resolucion.fecha > hitos.notificacion.fecha
      ) {
        throw new BadRequestException(
          'Las fechas deben respetar la secuencia informe, resolución, notificación',
        );
      }
      const ente = await db.entePublico.findUnique({
        where: { id: expediente.enteId },
        select: { nombre: true, ciudad: true, rif: true },
      });
      const base = [
        {
          titulo: ente?.nombre ?? 'Ente contratante',
          lineas: [
            `RIF: ${ente?.rif ?? ''} · ${ente?.ciudad ?? ''}`,
            `Expediente: ${expediente.codigoNomenclatura}`,
            `Objeto: ${expediente.descripcionObjeto}`,
          ],
        },
        {
          titulo: 'Causal y motivación',
          lineas: [`Causal ${causal}: ${CAUSAS[causal - 1]}`, justificacion],
        },
        {
          titulo: 'Resultado de los invitados',
          lineas: estado.invitados.map((i) => {
            const dictamen = Object.values(dictamenes(i)).find((v) => v.resultado === 'NO_CUMPLE');
            const motivo = objeto(i.recepcion).motivo ?? dictamen?.observaciones;
            return `${i.razonSocial} (${i.rif}): ${i.estadoRecepcion} / ${i.resultado}${motivo ? ` · ${String(motivo)}` : ''}`;
          }),
        },
      ];
      const documentos = [
        {
          tipo: DOCUMENTOS_DESIERTO[0],
          titulo: 'Informe de recomendación de declaratoria de desierto',
          hito: hitos.informe,
        },
        {
          tipo: DOCUMENTOS_DESIERTO[1],
          titulo: 'Resolución motivada de declaratoria de desierto',
          hito: hitos.resolucion,
        },
        {
          tipo: DOCUMENTOS_DESIERTO[2],
          titulo: 'Oficio de notificación de fin del procedimiento',
          hito: hitos.notificacion,
        },
      ];
      for (const { tipo, titulo, hito } of documentos) {
        await guardarDocumentoDirecta(db, {
          expedienteId,
          tipo,
          nombre: `${tipo.toLowerCase()}-${expediente.codigoNomenclatura}.docx`,
          createdBy: user.id,
          contenido: crearDocxDirecta(titulo, [
            {
              titulo: 'Identificación del documento',
              lineas: [`Número: ${hito.numero}`, `Fecha: ${hito.fecha}`],
            },
            ...base,
          ]),
        });
      }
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
          causalDeclaratoriaDesierto: `${causal}. ${CAUSAS[causal - 1]}`,
          justificacionDeclaratoriaDesierto: justificacion,
          updatedBy: user.id,
        },
      });
      return this.leerEstado(db, expediente);
    });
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
    assertFaseModificable(config.fase2CerradaAt, 2);
    if (['DESIERTO', 'ADJUDICADO', 'CONTRATADO'].includes(expediente.estatusProceso)) {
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

  private async recalcularPrelacion(db: Prisma.TransactionClient, expedienteId: string) {
    const calificados = await db.contratacionDirectaInvitado.findMany({
      where: {
        expedienteId,
        estadoRecepcion: 'RECIBIDA',
        resultado: 'CALIFICADO',
        deletedAt: null,
      },
    });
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
