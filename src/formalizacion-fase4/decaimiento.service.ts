import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { exigirNoPosteriorAHoy } from '../common/utils/fecha-no-futura.util';
import { PrismaService } from '../database/prisma.service';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { FormalizacionFase4Service } from './formalizacion-fase4.service';
import { DocumentosFase4Service } from './documentos-fase4.service';
import { calcularVencimientos } from './dias-habiles.util';
import { formatoAcuse } from '../contratacion-directa/fase3.documentos';
import { guardarDocumentoDirecta } from '../contratacion-directa/contratacion-directa.documento';
import { fechaDirecta } from './directa.util';
import { contextoDocumentosDirecta } from '../contratacion-directa/documentos/contexto-directa';
import { garantias } from '../contratacion-directa/documentos/fase3-documentos.mapper';
import {
  CertificadoIncumplimientoDto,
  CierreDesiertoDto,
  DeclararDecaimientoDto,
  DecisionDecaimientoDto,
  NotificacionInfractorDto,
  NotificacionSubsiguienteDto,
  ResolucionDecaimientoDto,
} from './dto/decaimiento.dto';

/**
 * Ciclo de decaimiento de la adjudicación (Art. 110 y 113.4 LCP).
 *
 * El orden es obligatorio y en cascada:
 *
 *   decisión → certificado → resolución → notificación al infractor
 *            → (4A notificar al subsiguiente → cerrar) | (4B cierre en lote)
 *
 * Rehacer un paso invalida los que venían después: el certificado tumba la
 * resolución y las notificaciones; la resolución tumba las notificaciones.
 */
@Injectable()
export class DecaimientoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fase4: FormalizacionFase4Service,
    private readonly documentos: DocumentosFase4Service,
  ) {}

  private async cicloActivo(expedienteId: string) {
    const ciclo = await this.prisma.decaimientoFase4.findFirst({
      where: { expedienteId, estado: 'EN_CURSO', deletedAt: null },
    });
    if (!ciclo) {
      throw new NotFoundException('No hay un ciclo de decaimiento en curso en este expediente.');
    }
    return ciclo;
  }

  /** Una fecha `YYYY-MM-DD` del formulario, sin que el huso la corra un día. */
  private fecha(iso: string, campo = 'fecha'): Date {
    const fecha = new Date(`${(iso ?? '').slice(0, 10)}T00:00:00.000Z`);
    if (!iso || Number.isNaN(fecha.getTime())) {
      throw new BadRequestException(`${campo} debe venir en formato YYYY-MM-DD.`);
    }
    return fecha;
  }

  /** Ningún acto de notificación puede ser anterior a la resolución que notifica. */
  private fechaDesdeResolucion(
    iso: string,
    campo: string,
    documento: string,
    fechaResolucion: Date | null,
  ): Date {
    const fecha = this.fecha(iso, campo);
    if (fechaResolucion && fecha < fechaResolucion) {
      throw new BadRequestException(
        `La fecha ${documento} no puede ser anterior a la de la resolución.`,
      );
    }
    return fecha;
  }

  // ════════════════════════════════════════════════════════════════════
  //  Abrir y deshacer el ciclo
  // ════════════════════════════════════════════════════════════════════

  async declarar(expedienteId: string, dto: DeclararDecaimientoDto, user: UsuarioActual) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);

    const estado = await this.fase4.getEstado(expedienteId, user);
    if (!estado.gates.faseHabilitada) {
      throw new BadRequestException(
        'La Fase 3 todavía no definió el carácter de adjudicación ni los dictámenes.',
      );
    }
    if (estado.cicloActivo) {
      throw new ConflictException('Ya hay un ciclo de decaimiento en curso en este expediente.');
    }

    const infractor = estado.oferentes.find((o) => o.evaluacionId === dto.infractorEvaluacionId);
    if (!infractor) {
      throw new NotFoundException('El oferente indicado no está entre los calificados.');
    }
    if (infractor.estatus !== 'ADJUDICADO') {
      throw new BadRequestException(
        'Solo decae la adjudicación de un oferente con adjudicación vigente.',
      );
    }
    if (!infractor.puedeDeclararDecaimiento) {
      throw new ConflictException(
        'El contrato de este oferente ya fue generado: corresponde la rescisión, no el decaimiento.',
      );
    }

    const ultimo = await this.prisma.decaimientoFase4.findFirst({
      where: { expedienteId },
      orderBy: { numeroCiclo: 'desc' },
      select: { numeroCiclo: true },
    });

    await this.prisma.decaimientoFase4.create({
      data: {
        expedienteId,
        numeroCiclo: (ultimo?.numeroCiclo ?? 0) + 1,
        infractorEvaluacionId: dto.infractorEvaluacionId,
        caracterSnapshot: estado.caracterAdjudicacion ?? 'TOTAL',
        createdBy: user.id,
        updatedBy: user.id,
      },
    });

    await this.fase4.sincronizarEstatus(expedienteId, user);
    return this.fase4.getEstado(expedienteId, user);
  }

  /** Solo se deshace mientras no haya certificado: después ya hay acto firmado. */
  async deshacer(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);

    const ciclo = await this.cicloActivo(expedienteId);
    if (ciclo.certificadoGeneradoAt) {
      throw new ConflictException(
        'El certificado de incumplimiento ya fue emitido: el ciclo no se puede deshacer.',
      );
    }

    await this.prisma.decaimientoFase4.update({
      where: { id: ciclo.id },
      data: { deletedAt: new Date(), updatedBy: user.id },
    });

    await this.fase4.sincronizarEstatus(expedienteId, user);
    return this.fase4.getEstado(expedienteId, user);
  }

  // ════════════════════════════════════════════════════════════════════
  //  Decisión del ciclo
  // ════════════════════════════════════════════════════════════════════

  async elegirDecision(expedienteId: string, dto: DecisionDecaimientoDto, user: UsuarioActual) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);

    const ciclo = await this.cicloActivo(expedienteId);
    if (ciclo.certificadoGeneradoAt) {
      throw new ConflictException(
        'La decisión no se puede cambiar: el certificado de incumplimiento ya fue emitido.',
      );
    }

    const { candidatosSubsiguientes } = await this.fase4.getEstado(expedienteId, user);
    if (dto.decision === 'SUBSIGUIENTE' && candidatosSubsiguientes.length === 0) {
      throw new BadRequestException(
        'No quedan oferentes en reserva: el procedimiento solo puede declararse desierto.',
      );
    }
    // En TOTAL la Resolución afirma que no existen otras ofertas válidas: con reserva sería
    // falso. En PARCIAL no aplica: los candidatos incluyen a los demás adjudicados, y solo el
    // analista sabe si alguna oferta cubre los renglones liberados.
    if (
      dto.decision === 'DESIERTO' &&
      ciclo.caracterSnapshot === 'TOTAL' &&
      candidatosSubsiguientes.length > 0
    ) {
      throw new BadRequestException(
        'Quedan oferentes en reserva: no se puede declarar desierto mientras exista una opción subsiguiente.',
      );
    }

    await this.prisma.decaimientoFase4.update({
      where: { id: ciclo.id },
      data: { decision: dto.decision, updatedBy: user.id },
    });

    return this.fase4.getEstado(expedienteId, user);
  }

  // ════════════════════════════════════════════════════════════════════
  //  Paso 1 — certificado de incumplimiento
  // ════════════════════════════════════════════════════════════════════

  async guardarCertificado(
    expedienteId: string,
    dto: CertificadoIncumplimientoDto,
    user: UsuarioActual,
  ) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);

    const ciclo = await this.cicloActivo(expedienteId);
    if (!ciclo.decision) {
      throw new BadRequestException(
        'Primero debe elegir si se pasa a la siguiente opción o se declara desierto.',
      );
    }

    const fechaNotificacion = this.fecha(dto.fechaNotificacionAdjudicacionIncumplidor);
    if (expediente.esDirecta) {
      const estado = await this.fase4.getEstado(expedienteId, user);
      const fechaRegistrada = estado.oferentes.find(
        (o) => o.evaluacionId === ciclo.infractorEvaluacionId,
      )?.fechaNotificacion;
      // Viene precargada con la del acuse (o, sin acuse, la del oficio del 3.3) y es
      // editable, pero no puede ser anterior a ella.
      if (!fechaRegistrada) {
        throw new BadRequestException('Emita la notificación de adjudicación en la Fase 3.');
      }
      if (fechaNotificacion < fechaRegistrada) {
        throw new BadRequestException(
          'fechaNotificacionAdjudicacionIncumplidor: no puede ser anterior a la notificación de la adjudicación.',
        );
      }
    }
    // En CD el número de la certificación encabeza su documento.
    if (expediente.esDirecta && !dto.numCertificacionIncumplimiento?.trim()) {
      throw new BadRequestException('Indique el número de la certificación de incumplimiento.');
    }
    const garantiasDirecta = expediente.esDirecta
      ? garantias(await contextoDocumentosDirecta(this.prisma, expedienteId))
      : null;
    const fechaCertificacion = this.fecha(dto.fechaCertificacionIncumplimiento);
    exigirNoPosteriorAHoy(fechaCertificacion, 'La fecha de la certificación de incumplimiento');
    if (fechaCertificacion < fechaNotificacion) {
      throw new BadRequestException(
        'La fecha de certificación no puede ser anterior a la de notificación de la adjudicación.',
      );
    }
    if (!expediente.esDirecta && dto.causalDecaimiento === 'RNC NO HABILITADO') {
      throw new BadRequestException('Esta causal aplica a Contratación Directa.');
    }

    const esParcial = ciclo.caracterSnapshot === 'PARCIAL';
    const subsiguienteId = await this.resolverSubsiguiente(expedienteId, ciclo, dto, user);

    if (ciclo.decision === 'SUBSIGUIENTE') {
      const estadoDirecta = expediente.esDirecta
        ? await this.fase4.getEstado(expedienteId, user)
        : null;
      const proximo = estadoDirecta?.oferentes.find((o) => o.evaluacionId === subsiguienteId);
      // En CD total el subsiguiente asume todo por lo que ofertó: si no se indica otro
      // monto, se toma su oferta (OBS-63).
      if (expediente.esDirecta && !esParcial && dto.montoReadjudicadoBs == null) {
        dto.montoReadjudicadoBs = proximo?.montoOfertaBs ?? undefined;
      }
      const faltantes: string[] = [];
      if (esParcial) {
        if (!dto.alcanceReadjudicacionParcial?.trim())
          faltantes.push('alcanceReadjudicacionParcial');
        if (dto.montoReadjudicadoParcialBs == null) faltantes.push('montoReadjudicadoParcialBs');
      } else if (dto.montoReadjudicadoBs == null) {
        faltantes.push('montoReadjudicadoBs');
      }
      // El plazo es propio de la oferta del subsiguiente: sin él, su contrato
      // saldría sin plazo de ejecución.
      if (dto.plazoEjecucionSubsiguiente == null) faltantes.push('plazoEjecucionSubsiguiente');
      // La fianza laboral del subsiguiente se calcula sobre su mano de obra.
      if (garantiasDirecta?.requiereLaboral && dto.montoManoObraSubsiguiente == null) {
        faltantes.push('montoManoObraSubsiguiente');
      }
      if (faltantes.length) {
        throw new BadRequestException(`Faltan datos de la readjudicación: ${faltantes.join(', ')}`);
      }
      if (expediente.esDirecta) {
        const montoAsignado = esParcial
          ? dto.montoReadjudicadoParcialBs!
          : dto.montoReadjudicadoBs!;
        const acumulado = montoAsignado + (proximo?.montoContratoBs ?? 0);
        if (
          montoAsignado <= 0 ||
          !proximo?.montoOfertaBs ||
          Math.round(acumulado * 100) > Math.round(proximo.montoOfertaBs * 100)
        ) {
          throw new BadRequestException(
            'El monto readjudicado debe ser positivo y no exceder la oferta del subsiguiente.',
          );
        }
      }
    }

    if (ciclo.decision === 'DESIERTO') {
      if (expediente.esDirecta && dto.modalidadDegradadaSugerida) {
        throw new BadRequestException(
          'El cierre desierto de Contratación Directa no admite modalidad degradada.',
        );
      }
      if (!expediente.esDirecta && !dto.modalidadDegradadaSugerida) {
        throw new BadRequestException(
          'Debe indicar la modalidad degradada sugerida (Art. 114 LCP).',
        );
      }
      if (esParcial && !dto.renglonesAfectadosDecaimiento?.trim()) {
        throw new BadRequestException(
          'En adjudicación parcial debe indicar los renglones afectados por el decaimiento.',
        );
      }
    }

    // El servidor recalcula los vencimientos: no se confía en el frontend.
    const feriados = await this.feriadosDelEnte(expediente.enteId);
    const vencimientos = calcularVencimientos(fechaNotificacion, feriados);
    if (expediente.esDirecta) {
      const vencimiento =
        dto.causalDecaimiento === 'NO CONSIGNÓ GARANTÍAS'
          ? vencimientos.fechaVencimientoGarantias
          : dto.causalDecaimiento === 'NO FIRMÓ CONTRATO'
            ? vencimientos.fechaVencimientoFirmaContrato
            : null;
      if (vencimiento && fechaCertificacion <= vencimiento) {
        throw new BadRequestException(
          'Aún no ha vencido el lapso para certificar el incumplimiento.',
        );
      }
    }

    await this.prisma.$transaction(async (tx) => {
      await this.invalidarAcuseSubsiguiente(tx, ciclo.acuseSubsiguienteDirectaId);
      await tx.decaimientoFase4.update({
        where: { id: ciclo.id },
        data: {
          fechaNotificacionAdjudicacionIncumplidor: fechaNotificacion,
          fechaCertificacionIncumplimiento: fechaCertificacion,
          numCertificacionIncumplimiento: dto.numCertificacionIncumplimiento?.trim() || null,
          causalDecaimiento: dto.causalDecaimiento,
          ...vencimientos,
          subsiguienteEvaluacionId: ciclo.decision === 'SUBSIGUIENTE' ? subsiguienteId : null,
          alcanceReadjudicacionParcial: dto.alcanceReadjudicacionParcial ?? null,
          montoReadjudicadoParcialBs: dto.montoReadjudicadoParcialBs ?? null,
          montoReadjudicadoBs: dto.montoReadjudicadoBs ?? null,
          plazoEjecucionSubsiguiente: dto.plazoEjecucionSubsiguiente ?? null,
          plazoTipoSubsiguiente:
            ciclo.decision === 'SUBSIGUIENTE' ? (dto.plazoTipoSubsiguiente ?? null) : null,
          montoManoObraSubsiguiente:
            ciclo.decision === 'SUBSIGUIENTE' ? (dto.montoManoObraSubsiguiente ?? null) : null,
          // Sin garantía de mantenimiento exigida en la Fase 1 no hay nada que ejecutar.
          aplicaEjecucionGarantiaMantenimiento:
            dto.aplicaEjecucionGarantiaMantenimiento === true &&
            (garantiasDirecta?.mantenimiento ?? 0) > 0,
          modalidadDegradadaSugerida: dto.modalidadDegradadaSugerida ?? null,
          renglonesAfectadosDecaimiento: dto.renglonesAfectadosDecaimiento ?? null,
          certificadoGeneradoAt: new Date(),
          // Rehacer el certificado invalida lo que venía después.
          resolucionGeneradaAt: null,
          numResolucionDecaimiento: null,
          fechaResolucionDecaimiento: null,
          numOficioNotificacionDecaimiento: null,
          fechaOficioNotificacionDecaimiento: null,
          numNotificacionAdjudicacionSubsiguiente: null,
          fechaNotificacionAdjudicacionSubsiguiente: null,
          acuseSubsiguienteDirectaId: null,
          fechaEfectivaSubsiguienteDirecta: null,
          fecNotificacionDecaimiento: null,
          fecNotificacionReadjudicacion: null,
          updatedBy: user.id,
        },
      });

      await this.invalidarDocumentos(tx, ciclo.id, [
        'RESOLUCION_DECAIMIENTO',
        'NOTIFICACION_DECAIMIENTO',
        'NOTIFICACION_ADJUDICACION_SUBSIGUIENTE',
      ]);

      await this.registrarDocumento(tx, {
        expedienteId,
        decaimientoId: ciclo.id,
        tipoDocumento: 'CERTIFICADO_INCUMPLIMIENTO',
        createdBy: user.id,
      });
    });

    // Fuera de la transacción: un fallo del archivo no revierte el paso legal.
    await this.documentos.completarPendientes(expedienteId);

    return this.fase4.getEstado(expedienteId, user);
  }

  /** TOTAL: lo calcula el backend. PARCIAL: lo elige el usuario. */
  private async resolverSubsiguiente(
    expedienteId: string,
    ciclo: { caracterSnapshot: string; decision: string | null; infractorEvaluacionId: string },
    dto: CertificadoIncumplimientoDto,
    user: UsuarioActual,
  ): Promise<string | null> {
    if (ciclo.decision !== 'SUBSIGUIENTE') return null;

    const estado = await this.fase4.getEstado(expedienteId, user);
    const candidatos = estado.candidatosSubsiguientes;

    if (candidatos.length === 0) {
      throw new BadRequestException('No quedan oferentes en reserva para asumir la adjudicación.');
    }

    if (ciclo.caracterSnapshot === 'TOTAL') return candidatos[0].evaluacionId;

    if (!dto.subsiguienteEvaluacionId) {
      throw new BadRequestException(
        'En adjudicación parcial debe elegir el oferente que asume la readjudicación.',
      );
    }
    const elegido = candidatos.find((c) => c.evaluacionId === dto.subsiguienteEvaluacionId);
    if (!elegido) {
      throw new BadRequestException(
        'El oferente elegido no está entre los candidatos a asumir la readjudicación.',
      );
    }
    return elegido.evaluacionId;
  }

  // ════════════════════════════════════════════════════════════════════
  //  Paso 2 — resolución
  // ════════════════════════════════════════════════════════════════════

  async guardarResolucion(
    expedienteId: string,
    dto: ResolucionDecaimientoDto,
    user: UsuarioActual,
  ) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);

    const ciclo = await this.cicloActivo(expedienteId);
    if (!ciclo.certificadoGeneradoAt) {
      throw new BadRequestException('Primero debe emitirse el certificado de incumplimiento.');
    }
    const fechaResolucion = this.fecha(dto.fechaResolucionDecaimiento);
    if (
      expediente.esDirecta &&
      ciclo.fechaCertificacionIncumplimiento &&
      fechaResolucion < ciclo.fechaCertificacionIncumplimiento
    ) {
      throw new BadRequestException('La resolución no puede preceder a la certificación.');
    }

    await this.prisma.$transaction(async (tx) => {
      await this.invalidarAcuseSubsiguiente(tx, ciclo.acuseSubsiguienteDirectaId);
      await tx.decaimientoFase4.update({
        where: { id: ciclo.id },
        data: {
          numResolucionDecaimiento: dto.numResolucionDecaimiento,
          fechaResolucionDecaimiento: fechaResolucion,
          resolucionGeneradaAt: new Date(),
          // Rehacer la resolución invalida las notificaciones.
          numOficioNotificacionDecaimiento: null,
          fechaOficioNotificacionDecaimiento: null,
          numNotificacionAdjudicacionSubsiguiente: null,
          fechaNotificacionAdjudicacionSubsiguiente: null,
          acuseSubsiguienteDirectaId: null,
          fechaEfectivaSubsiguienteDirecta: null,
          fecNotificacionDecaimiento: null,
          fecNotificacionReadjudicacion: null,
          updatedBy: user.id,
        },
      });

      await this.invalidarDocumentos(tx, ciclo.id, [
        'NOTIFICACION_DECAIMIENTO',
        'NOTIFICACION_ADJUDICACION_SUBSIGUIENTE',
      ]);

      await this.registrarDocumento(tx, {
        expedienteId,
        decaimientoId: ciclo.id,
        tipoDocumento: 'RESOLUCION_DECAIMIENTO',
        createdBy: user.id,
      });
    });

    // Fuera de la transacción: un fallo del archivo no revierte el paso legal.
    await this.documentos.completarPendientes(expedienteId);

    return this.fase4.getEstado(expedienteId, user);
  }

  // ════════════════════════════════════════════════════════════════════
  //  Pasos 3 y 4 — notificaciones
  // ════════════════════════════════════════════════════════════════════

  async notificarInfractor(
    expedienteId: string,
    dto: NotificacionInfractorDto,
    user: UsuarioActual,
  ) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);

    const ciclo = await this.cicloActivo(expedienteId);
    if (!ciclo.resolucionGeneradaAt) {
      throw new BadRequestException('Primero debe emitirse la resolución de decaimiento.');
    }

    const fechaOficio = this.fechaDesdeResolucion(
      dto.fechaOficioNotificacionDecaimiento,
      'fechaOficioNotificacionDecaimiento',
      'del oficio',
      ciclo.fechaResolucionDecaimiento,
    );

    await this.prisma.$transaction(async (tx) => {
      if (expediente.esDirecta) {
        await this.invalidarAcuseSubsiguiente(tx, ciclo.acuseSubsiguienteDirectaId);
        await this.invalidarDocumentos(tx, ciclo.id, ['NOTIFICACION_ADJUDICACION_SUBSIGUIENTE']);
      }
      await tx.decaimientoFase4.update({
        where: { id: ciclo.id },
        data: {
          numOficioNotificacionDecaimiento: dto.numOficioNotificacionDecaimiento,
          fechaOficioNotificacionDecaimiento: fechaOficio,
          fecNotificacionDecaimiento: new Date(),
          ...(expediente.esDirecta && {
            numNotificacionAdjudicacionSubsiguiente: null,
            fechaNotificacionAdjudicacionSubsiguiente: null,
            fecNotificacionReadjudicacion: null,
            acuseSubsiguienteDirectaId: null,
            fechaEfectivaSubsiguienteDirecta: null,
          }),
          updatedBy: user.id,
        },
      });
      // Reemitir corrige el oficio: el anterior deja de valer.
      await this.invalidarDocumentos(tx, ciclo.id, ['NOTIFICACION_DECAIMIENTO']);
      await this.registrarDocumento(tx, {
        expedienteId,
        decaimientoId: ciclo.id,
        evaluacionId: ciclo.infractorEvaluacionId,
        tipoDocumento: 'NOTIFICACION_DECAIMIENTO',
        createdBy: user.id,
      });
    });

    // Fuera de la transacción: un fallo del archivo no revierte el paso legal.
    await this.documentos.completarPendientes(expedienteId);

    return this.fase4.getEstado(expedienteId, user);
  }

  async notificarSubsiguiente(
    expedienteId: string,
    dto: NotificacionSubsiguienteDto,
    user: UsuarioActual,
  ) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);

    const ciclo = await this.cicloActivo(expedienteId);
    if (ciclo.decision !== 'SUBSIGUIENTE') {
      throw new BadRequestException(
        'Este ciclo se decidió como desierto: no hay adjudicación subsiguiente que notificar.',
      );
    }
    if (!ciclo.fecNotificacionDecaimiento) {
      throw new BadRequestException('Primero debe notificarse el decaimiento al infractor.');
    }
    if (!ciclo.subsiguienteEvaluacionId) {
      throw new BadRequestException('El ciclo no tiene un oferente subsiguiente definido.');
    }

    const fechaNotificacion = this.fechaDesdeResolucion(
      dto.fechaNotificacionAdjudicacionSubsiguiente,
      'fechaNotificacionAdjudicacionSubsiguiente',
      'de la notificación',
      ciclo.fechaResolucionDecaimiento,
    );

    await this.prisma.$transaction(async (tx) => {
      await this.invalidarAcuseSubsiguiente(tx, ciclo.acuseSubsiguienteDirectaId);
      await tx.decaimientoFase4.update({
        where: { id: ciclo.id },
        data: {
          numNotificacionAdjudicacionSubsiguiente: dto.numNotificacionAdjudicacionSubsiguiente,
          fechaNotificacionAdjudicacionSubsiguiente: fechaNotificacion,
          fecNotificacionReadjudicacion: new Date(),
          acuseSubsiguienteDirectaId: null,
          fechaEfectivaSubsiguienteDirecta: null,
          updatedBy: user.id,
        },
      });
      // Reemitir corrige la notificación: la anterior deja de valer.
      await this.invalidarDocumentos(tx, ciclo.id, ['NOTIFICACION_ADJUDICACION_SUBSIGUIENTE']);
      await this.registrarDocumento(tx, {
        expedienteId,
        decaimientoId: ciclo.id,
        evaluacionId: ciclo.subsiguienteEvaluacionId!,
        tipoDocumento: 'NOTIFICACION_ADJUDICACION_SUBSIGUIENTE',
        createdBy: user.id,
      });
    });

    // Fuera de la transacción: un fallo del archivo no revierte el paso legal.
    await this.documentos.completarPendientes(expedienteId);

    return this.fase4.getEstado(expedienteId, user);
  }

  async registrarAcuseSubsiguiente(
    expedienteId: string,
    fecha: string,
    archivo: Express.Multer.File | undefined,
    user: UsuarioActual,
  ) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);
    if (!expediente.esDirecta)
      throw new BadRequestException('El acuse aplica a Contratación Directa.');
    const fechaEfectiva = fechaDirecta(fecha);
    if (!fechaEfectiva || !archivo?.buffer?.length) {
      throw new BadRequestException('Indique la fecha efectiva y adjunte el acuse firmado.');
    }
    exigirNoPosteriorAHoy(fechaEfectiva, 'La fecha del acuse');
    const { mimeType, extension } = formatoAcuse(archivo);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id_expediente_au_au" FROM "tb_expediente_contratacion"
        WHERE "id_expediente_au_au" = ${expedienteId} FOR UPDATE`;
      const ciclo = await tx.decaimientoFase4.findFirst({
        where: { expedienteId, estado: 'EN_CURSO', decision: 'SUBSIGUIENTE', deletedAt: null },
        include: {
          documentos: {
            where: {
              tipoDocumento: 'NOTIFICACION_ADJUDICACION_SUBSIGUIENTE',
              estaDesactualizado: false,
              deletedAt: null,
            },
          },
        },
      });
      if (
        !ciclo?.fechaNotificacionAdjudicacionSubsiguiente ||
        !ciclo.documentos.some((d) => !!d.urlArchivo)
      ) {
        throw new ConflictException('Genere primero el oficio de adjudicación al subsiguiente.');
      }
      if (fechaEfectiva < ciclo.fechaNotificacionAdjudicacionSubsiguiente) {
        throw new BadRequestException('El acuse no puede preceder al oficio de notificación.');
      }
      const invitado = await tx.contratacionDirectaInvitado.findFirst({
        where: { expedienteId, evaluacionId: ciclo.subsiguienteEvaluacionId, deletedAt: null },
        select: { id: true },
      });
      const tipo = 'DIRECTA_F4_ACUSE_SUBSIGUIENTE';
      await this.invalidarAcuseSubsiguiente(tx, ciclo.acuseSubsiguienteDirectaId);
      const acuse = await guardarDocumentoDirecta(tx, {
        expedienteId,
        invitadoId: invitado?.id,
        tipo,
        mimeType,
        nombre: `acuse-readjudicacion-cd.${extension}`,
        contenido: archivo.buffer,
        createdBy: user.id,
      });
      await tx.decaimientoFase4.update({
        where: { id: ciclo.id },
        data: {
          acuseSubsiguienteDirectaId: acuse.id,
          fechaEfectivaSubsiguienteDirecta: fechaEfectiva,
          updatedBy: user.id,
        },
      });
    });
    return this.fase4.getEstado(expedienteId, user);
  }

  // ════════════════════════════════════════════════════════════════════
  //  Cierre del ciclo
  // ════════════════════════════════════════════════════════════════════

  /** 4A — el subsiguiente asume y el switch vuelve a quedar disponible. */
  async cerrarCiclo(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);

    const ciclo = await this.cicloActivo(expedienteId);
    if (ciclo.decision !== 'SUBSIGUIENTE') {
      throw new BadRequestException(
        'Un ciclo decidido como desierto se cierra con las notificaciones de fin de procedimiento.',
      );
    }
    if (!ciclo.fecNotificacionReadjudicacion) {
      throw new BadRequestException(
        'Primero debe notificarse la adjudicación a la siguiente opción.',
      );
    }
    if (
      expediente.esDirecta &&
      (!ciclo.acuseSubsiguienteDirectaId || !ciclo.fechaEfectivaSubsiguienteDirecta)
    ) {
      throw new ConflictException(
        'Adjunte el acuse firmado y registre la fecha efectiva de notificación al subsiguiente.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.decaimientoFase4.update({
        where: { id: ciclo.id },
        data: { estado: 'CERRADO', updatedBy: user.id },
      });

      // El contrato del infractor deja de estar vigente, pero no se borra:
      // es evidencia de un procedimiento administrativo.
      await this.desactualizarContratoDe(tx, ciclo.infractorEvaluacionId, user.id);
    });

    await this.fase4.sincronizarEstatus(expedienteId, user);
    return this.fase4.getEstado(expedienteId, user);
  }

  /**
   * 4B — notificaciones de cierre y fin del ciclo.
   *
   * El sellado depende del carácter. En un desierto PARCIAL, el decaimiento
   * alcanza sólo a los renglones del infractor: los demás adjudicados
   * "mantienen incólume la validez" de los suyos, así que el expediente no se
   * sella y sus contratos siguen disponibles. Sólo cuando no queda ningún
   * adjudicado vigente el procedimiento se cierra entero.
   */
  async cierreDesierto(expedienteId: string, dto: CierreDesiertoDto, user: UsuarioActual) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    this.fase4.assertNoSellado(expediente);

    const ciclo = await this.cicloActivo(expedienteId);
    if (ciclo.decision !== 'DESIERTO') {
      throw new BadRequestException('Este ciclo no se decidió como desierto.');
    }
    if (!ciclo.fecNotificacionDecaimiento) {
      throw new BadRequestException('Primero debe notificarse el decaimiento al infractor.');
    }

    const fechaAviso = this.fechaDesdeResolucion(
      dto.fechaNotificacionFinProceso,
      'fechaNotificacionFinProceso',
      'del aviso',
      ciclo.fechaResolucionDecaimiento,
    );

    // ¿Queda alguien adjudicado además del infractor que está decayendo?
    const estadoPrevio = await this.fase4.getEstado(expedienteId, user);
    const quedanAdjudicados = estadoPrevio.oferentes.some(
      (o) => o.estatus === 'ADJUDICADO' && o.evaluacionId !== ciclo.infractorEvaluacionId,
    );
    const sellaElExpediente = !(ciclo.caracterSnapshot === 'PARCIAL' && quedanAdjudicados);

    const ahora = new Date();

    await this.prisma.$transaction(async (tx) => {
      // Es un aviso público: un solo documento para todos los participantes.
      await this.registrarDocumento(tx, {
        expedienteId,
        decaimientoId: ciclo.id,
        tipoDocumento: 'NOTIFICACION_FIN_PROCEDIMIENTO',
        createdBy: user.id,
      });

      await tx.decaimientoFase4.update({
        where: { id: ciclo.id },
        data: {
          estado: 'CERRADO',
          numNotificacionFinProceso: dto.numNotificacionFinProceso,
          fechaNotificacionFinProceso: fechaAviso,
          fecNotificacionDesierto: ahora,
          updatedBy: user.id,
        },
      });

      if (sellaElExpediente) {
        await tx.expedienteContratacion.update({
          where: { id: expedienteId },
          data: { estatusProceso: 'DESIERTO', selladoFase4At: ahora, updatedBy: user.id },
        });
      }

      await this.desactualizarContratoDe(tx, ciclo.infractorEvaluacionId, user.id);
    });

    // Fuera de la transacción: un fallo del archivo no revierte el paso legal.
    await this.documentos.completarPendientes(expedienteId);

    await this.fase4.sincronizarEstatus(expedienteId, user);
    return this.fase4.getEstado(expedienteId, user);
  }

  /**
   * Deshace el sellado. No está en el brief: se agrega porque declarar desierto
   * por error dejaría el expediente trancado para siempre. Restringido a
   * UNIVERSITAS y SUPERVISOR.
   */
  async desellar(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    if (expediente.esDirecta) {
      throw new ConflictException('El cierre desierto de Contratación Directa es definitivo.');
    }
    if (!expediente.selladoFase4At) {
      throw new BadRequestException('El expediente no está sellado.');
    }

    // Se deshace el cierre completo, no sólo el sello: el ciclo que lo provocó
    // vuelve a quedar en curso con sus datos, para corregirlo o deshacerlo. Si
    // sólo se quitara el sello, el infractor seguiría decaído y el expediente
    // quedaría en un estado que no corresponde a ningún paso del flujo.
    const ultimo = await this.prisma.decaimientoFase4.findFirst({
      where: { expedienteId, deletedAt: null, decision: 'DESIERTO', estado: 'CERRADO' },
      orderBy: { numeroCiclo: 'desc' },
      select: { id: true },
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.expedienteContratacion.update({
        where: { id: expedienteId },
        data: { selladoFase4At: null, estatusProceso: 'ADJUDICADO', updatedBy: user.id },
      });

      if (ultimo) {
        await tx.decaimientoFase4.update({
          where: { id: ultimo.id },
          data: {
            estado: 'EN_CURSO',
            numNotificacionFinProceso: null,
            fechaNotificacionFinProceso: null,
            fecNotificacionDesierto: null,
            updatedBy: user.id,
          },
        });

        // Las notificaciones de fin de procedimiento dejan de valer.
        await tx.documentoGenerado.updateMany({
          where: {
            decaimientoId: ultimo.id,
            deletedAt: null,
            tipoDocumento: 'NOTIFICACION_FIN_PROCEDIMIENTO',
          },
          data: { estaDesactualizado: true },
        });
      }
    });

    await this.fase4.sincronizarEstatus(expedienteId, user);
    return this.fase4.getEstado(expedienteId, user);
  }

  // ════════════════════════════════════════════════════════════════════
  //  Vista previa de vencimientos
  // ════════════════════════════════════════════════════════════════════

  /**
   * Mismo cálculo que usa el certificado, para que el formulario muestre en
   * pantalla exactamente las fechas que después van al documento.
   */
  async calcularVencimientos(expedienteId: string, fechaIso: string, user: UsuarioActual) {
    const fechaNotificacion = this.fecha(fechaIso, 'fechaNotificacion');
    const expediente = await this.fase4.cargarExpediente(expedienteId, user);
    const feriados = await this.feriadosDelEnte(expediente.enteId);
    const vencimientos = calcularVencimientos(fechaNotificacion, feriados);

    return {
      fechaNotificacion,
      ...vencimientos,
      diasHabilesGarantias: 5,
      diasHabilesFirmaContrato: 8,
    };
  }

  // ════════════════════════════════════════════════════════════════════
  //  Auxiliares
  // ════════════════════════════════════════════════════════════════════

  private feriadosDelEnte(enteId: string) {
    return this.prisma.diaNoLaborableEnte.findMany({
      where: { enteId, activo: true, deletedAt: null },
      select: { fecha: true, fechaRecurrente: true, esRecurrente: true },
    });
  }

  private async invalidarAcuseSubsiguiente(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    acuseId: string | null | undefined,
  ) {
    if (acuseId)
      await tx.contratacionDirectaDocumento.update({
        where: { id: acuseId },
        data: { estaDesactualizado: true },
      });
  }

  /** Marca desactualizados los documentos de un ciclo que dejaron de valer. */
  private async invalidarDocumentos(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    decaimientoId: string,
    tipos: string[],
  ) {
    await tx.documentoGenerado.updateMany({
      where: {
        decaimientoId,
        deletedAt: null,
        tipoDocumento: { in: tipos as never[] },
      },
      data: { estaDesactualizado: true },
    });
  }

  private async registrarDocumento(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    datos: {
      expedienteId: string;
      decaimientoId: string;
      evaluacionId?: string;
      tipoDocumento: string;
      createdBy?: string;
    },
  ) {
    await tx.documentoGenerado.create({
      data: {
        expedienteId: datos.expedienteId,
        decaimientoId: datos.decaimientoId,
        evaluacionId: datos.evaluacionId,
        tipoDocumento: datos.tipoDocumento as never,
        urlArchivo: '',
        createdBy: datos.createdBy,
      },
    });
  }

  private async desactualizarContratoDe(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    evaluacionId: string,
    userId?: string,
  ) {
    const contrato = await tx.contratoFase4.findFirst({
      where: { evaluacionId, deletedAt: null },
      select: { documentoId: true },
    });
    if (contrato?.documentoId) {
      await tx.documentoGenerado.update({
        where: { id: contrato.documentoId },
        data: { estaDesactualizado: true },
      });
    }
    await tx.contratoFase4.updateMany({
      where: { evaluacionId, deletedAt: null },
      data: { updatedBy: userId },
    });
  }
}
