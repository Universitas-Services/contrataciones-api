import { exigirNoExcluido } from '../../common/utils/flujo-expediente.util';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import type { UsuarioActual } from '../../common/types/usuario-actual.type';
import { SetCaracterAdjudicacionDto } from './dto/set-caracter.dto';
import { DictamenTotalDto } from './dto/dictamen-total.dto';
import { DictamenParcialDto } from './dto/dictamen-parcial.dto';
import { DictamenNoAdjudicadoDto } from './dto/dictamen-no-adjudicado.dto';
import { esPrimeraOpcion, prelacionEfectiva } from './prelacion.util';
import { Prisma } from '@prisma/client';
import {
  DOCUMENTOS_DE_ADJUDICACION,
  marcarDesactualizados,
} from '../../common/utils/documentos-dependientes.util';
import { huboCambios } from '../../fase1/invalidacion-documentos.util';
import { unirPartidas } from '../../formalizacion-fase4/tokens-contrato.resolver';
import { FormalizacionFase4Service } from '../../formalizacion-fase4/formalizacion-fase4.service';

@Injectable()
export class GestionAdjudicacionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly fase4: FormalizacionFase4Service,
  ) {}

  private async cargarExpediente(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.prisma.expedienteContratacion.findFirst({
      where: { id: expedienteId, deletedAt: null },
      include: {
        modalidad: { select: { modalidadSeleccion: true } },
        informeRecomendacion: true,
        dictamenesAdjudicacion: { where: { deletedAt: null } },
        documentosGenerados: {
          where: {
            deletedAt: null,
            tipoDocumento: {
              in: ['INFORME_RECOMENDACION', 'ACTA_ADJUDICACION', 'NOTIFICACION_ADJUDICADO'],
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!expediente) throw new NotFoundException(`Expediente ${expedienteId} no encontrado`);

    const accesoGlobal = user.rol === 'UNIVERSITAS' || user.rol === 'SUPERVISOR';
    if (!accesoGlobal && expediente.enteId !== user.enteId) {
      throw new ForbiddenException('No tiene acceso a este expediente');
    }
    exigirNoExcluido(expediente);
    return expediente;
  }

  private assertFlujoGeneral(
    expediente: Awaited<ReturnType<GestionAdjudicacionService['cargarExpediente']>>,
  ) {
    if (expediente.modalidad?.modalidadSeleccion === 'ADJUDICACION_DIRECTA') {
      throw new ConflictException('Use el flujo de adjudicación de Contratación Directa.');
    }
  }

  private async listarCalificados(expedienteId: string) {
    return this.prisma.evaluacionResultados.findMany({
      where: {
        deletedAt: null,
        oferenteCalificado: true,
        oferta: { expedienteId, deletedAt: null },
      },
      include: {
        oferta: {
          select: {
            id: true,
            nombreProveedorOferente: true,
            rifProveedorOferente: true,
            montoOfertaBs: true,
          },
        },
        dictamenAdjudicacion: true,
      },
      orderBy: { totalEvaluacion: 'desc' },
    });
  }

  async getGestion(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    const calificados = await this.listarCalificados(expedienteId);

    const informeDoc = expediente.documentosGenerados.find(
      (d) => d.tipoDocumento === 'INFORME_RECOMENDACION' && !d.estaDesactualizado,
    );
    const actaDoc = expediente.documentosGenerados.find(
      (d) => d.tipoDocumento === 'ACTA_ADJUDICACION' && !d.estaDesactualizado,
    );
    const notifDoc = expediente.documentosGenerados.find(
      (d) => d.tipoDocumento === 'NOTIFICACION_ADJUDICADO' && !d.estaDesactualizado,
    );

    const caracter = expediente.caracterAdjudicacion as 'TOTAL' | 'PARCIAL' | null;
    const dictamenes = expediente.dictamenesAdjudicacion;

    const pendientesEval = await this.prisma.evaluacionResultados.count({
      where: {
        deletedAt: null,
        oferta: { expedienteId, deletedAt: null },
        OR: [
          { hubResultadoFinal: null },
          { hubResultadoFinal: { in: ['pendiente', 'en_evaluacion'] } },
        ],
      },
    });

    const primeras = calificados.filter((e) => esPrimeraOpcion(e.posicionPrelacion));
    const dictamenIds = new Set(dictamenes.map((d) => d.evaluacionId));

    let dictamenesCompletos = false;
    if (caracter === 'TOTAL') {
      // Primera(s) Opción adjudicada(s) + causa de no adjudicación del resto de calificados
      dictamenesCompletos = primeras.length > 0 && calificados.every((e) => dictamenIds.has(e.id));
    } else if (caracter === 'PARCIAL') {
      dictamenesCompletos =
        calificados.length > 0 && calificados.every((e) => dictamenIds.has(e.id));
    }

    const informePersistido = !!expediente.informeRecomendacion;
    const informeGenerado = !!informeDoc;
    const actaGenerada = !!actaDoc;
    const notificacionesGeneradas = !!notifDoc;

    return {
      expedienteId,
      caracterAdjudicacion: caracter,
      gates: {
        puedeCambiarCaracter: dictamenes.length === 0 && !informePersistido,
        hayOferentesPendientesEvaluar: pendientesEval > 0,
        dictamenesCompletos,
        puedeGenerarInforme: pendientesEval === 0 && dictamenesCompletos,
        informePersistido,
        informeGenerado,
        puedeGenerarActa: informeGenerado && dictamenesCompletos,
        actaGenerada,
        puedeGenerarNotificaciones: actaGenerada,
        notificacionesGeneradas,
      },
      oferentes: calificados.map((e) => ({
        evaluacionId: e.id,
        ofertaId: e.oferta.id,
        nombreProveedor: e.nombreProveedorEvaluado,
        rif: e.rifProveedorEvaluado,
        montoOfertaBs: e.oferta.montoOfertaBs != null ? Number(e.oferta.montoOfertaBs) : null,
        totalEvaluacion: e.totalEvaluacion != null ? Number(e.totalEvaluacion) : null,
        posicionPrelacion: e.posicionPrelacion,
        posicionPrelacionAdjudicacion: e.posicionPrelacionAdjudicacion,
        posicionPrelacionEfectiva: prelacionEfectiva(
          e.posicionPrelacion,
          e.posicionPrelacionAdjudicacion,
        ),
        esPrimeraOpcionEvaluacion: esPrimeraOpcion(e.posicionPrelacion),
        dictamen: e.dictamenAdjudicacion ?? null,
        requiereCausaNoAdjudicado: caracter === 'TOTAL' && !esPrimeraOpcion(e.posicionPrelacion),
        puedeAdjudicar:
          caracter === 'PARCIAL'
            ? true
            : caracter === 'TOTAL'
              ? esPrimeraOpcion(e.posicionPrelacion)
              : false,
      })),
      informe: expediente.informeRecomendacion,
    };
  }

  async setCaracter(expedienteId: string, dto: SetCaracterAdjudicacionDto, user: UsuarioActual) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    this.assertFlujoGeneral(expediente);

    if (expediente.dictamenesAdjudicacion.length > 0 || expediente.informeRecomendacion) {
      throw new ConflictException(
        'No se puede cambiar el carácter de adjudicación: ya existen dictámenes o informe.',
      );
    }

    await this.prisma.expedienteContratacion.update({
      where: { id: expedienteId },
      data: {
        caracterAdjudicacion: dto.caracterAdjudicacion,
        updatedBy: user.id,
      },
    });

    return this.getGestion(expedienteId, user);
  }

  async listarDictamenes(expedienteId: string, user: UsuarioActual) {
    await this.cargarExpediente(expedienteId, user);
    return this.prisma.dictamenAdjudicacion.findMany({
      where: { expedienteId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Un dictamen nuevo o distinto deja desactualizados el Informe, el Acta y las Notificaciones. */
  private async invalidarSiCambio(
    expedienteId: string,
    antes: Record<string, unknown> | undefined,
    data: Record<string, unknown>,
  ) {
    const campos = Object.keys(data).filter(
      (campo) => campo !== 'updatedBy' && campo !== 'notificacionGenerada',
    );
    // Los montos llegan como número y se guardan como Decimal.
    const comparable = (v: unknown) =>
      v instanceof Prisma.Decimal || typeof v === 'number' ? Number(v) : v;
    if (
      !antes ||
      campos.some((campo) => huboCambios(comparable(antes[campo]), comparable(data[campo])))
    ) {
      await marcarDesactualizados(this.prisma, expedienteId, DOCUMENTOS_DE_ADJUDICACION);
    }
  }

  private async assertEvaluacionCalificada(expedienteId: string, evaluacionId: string) {
    const evaluacion = await this.prisma.evaluacionResultados.findFirst({
      where: {
        id: evaluacionId,
        deletedAt: null,
        oferta: { expedienteId, deletedAt: null },
      },
    });
    if (!evaluacion) {
      throw new NotFoundException('Evaluación no encontrada en este expediente');
    }
    if (!evaluacion.oferenteCalificado) {
      throw new BadRequestException('Solo se puede dictaminar oferentes calificados.');
    }
    return evaluacion;
  }

  /**
   * La Fianza Laboral se calcula sobre la mano de obra ofertada: si Fase 1 exige
   * garantía laboral, el dictamen del adjudicado debe traer ese monto.
   */
  private async assertManoObraSiRequerida(expedienteId: string, monto: number | undefined) {
    if (monto != null) return;
    const fase = await this.prisma.fasePreparatoria.findUnique({
      where: { expedienteId },
      select: { requiereGarantiaLaboral: true },
    });
    if (fase?.requiereGarantiaLaboral) {
      throw new BadRequestException(
        'Debe indicar el monto de mano de obra ofertado (montoManoObraOfertadoAuAu): el pliego exige garantía laboral.',
      );
    }
  }

  async upsertDictamenTotal(
    expedienteId: string,
    evaluacionId: string,
    dto: DictamenTotalDto,
    user: UsuarioActual,
  ) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    this.assertFlujoGeneral(expediente);
    if (expediente.caracterAdjudicacion !== 'TOTAL') {
      throw new BadRequestException('El carácter del expediente debe ser TOTAL.');
    }

    const evaluacion = await this.assertEvaluacionCalificada(expedienteId, evaluacionId);
    if (!esPrimeraOpcion(evaluacion.posicionPrelacion)) {
      throw new BadRequestException(
        'En adjudicación TOTAL solo se dictamina a oferentes con Primera Opción (evaluación).',
      );
    }
    await this.assertManoObraSiRequerida(expedienteId, dto.montoManoObraOfertadoAuAu);

    const data = {
      tipoDictamen: 'TOTAL' as const,
      partidasAdjudicadasTotal: unirPartidas(dto.partidasAdjudicadasTotalAuAu),
      montoAdjudicadoTotal: dto.montoAdjudicadoTotalAuAu,
      plazoEjecucionOfertaGanadora: dto.plazoEjecucionOfertaGanadoraAuAu,
      montoManoObraOfertado: dto.montoManoObraOfertadoAuAu ?? null,
      notificacionGenerada: dto.notificacionGenerada ?? false,
      // limpiar campos parciales
      oferenteAdjudicadoProcedimiento: true,
      causaNoAdjudicado: null,
      cantidadRenglones: null,
      alcanceAdjudicacionParcial: null,
      partidasAdjudicadasParcial: null,
      montoAdjudicadoParcial: null,
      plazoEjecucionOfertaParcial: null,
      updatedBy: user.id,
    };

    const dictamen = await this.prisma.dictamenAdjudicacion.upsert({
      where: { evaluacionId },
      create: {
        expedienteId,
        evaluacionId,
        ...data,
        createdBy: user.id,
      },
      update: data,
    });

    await this.invalidarSiCambio(
      expedienteId,
      expediente.dictamenesAdjudicacion.find((d) => d.evaluacionId === evaluacionId),
      data,
    );
    await this.fase4.sincronizarEstatus(expedienteId, user);
    return dictamen;
  }

  /**
   * Carácter TOTAL: registra la causa de no adjudicación de un calificado que no es
   * Primera Opción (motivación individual de su Notificación a no adjudicados).
   */
  async upsertDictamenNoAdjudicado(
    expedienteId: string,
    evaluacionId: string,
    dto: DictamenNoAdjudicadoDto,
    user: UsuarioActual,
  ) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    this.assertFlujoGeneral(expediente);
    if (expediente.caracterAdjudicacion !== 'TOTAL') {
      throw new BadRequestException(
        'La causa de no adjudicación solo se registra aquí en carácter TOTAL (en PARCIAL va en el dictamen parcial).',
      );
    }

    const evaluacion = await this.assertEvaluacionCalificada(expedienteId, evaluacionId);
    if (esPrimeraOpcion(evaluacion.posicionPrelacion)) {
      throw new BadRequestException(
        'La Primera Opción se adjudica con el dictamen TOTAL; no lleva causa de no adjudicación.',
      );
    }

    const causa = dto.causaNoAdjudicadoAuAu.trim();
    if (!causa) throw new BadRequestException('Debe indicar la causa de no adjudicación.');

    const data = {
      tipoDictamen: 'TOTAL' as const,
      oferenteAdjudicadoProcedimiento: false,
      causaNoAdjudicado: causa,
      partidasAdjudicadasTotal: null,
      montoAdjudicadoTotal: null,
      plazoEjecucionOfertaGanadora: null,
      montoManoObraOfertado: null,
      cantidadRenglones: null,
      alcanceAdjudicacionParcial: null,
      partidasAdjudicadasParcial: null,
      montoAdjudicadoParcial: null,
      plazoEjecucionOfertaParcial: null,
      updatedBy: user.id,
    };

    const dictamen = await this.prisma.dictamenAdjudicacion.upsert({
      where: { evaluacionId },
      create: { expedienteId, evaluacionId, ...data, createdBy: user.id },
      update: data,
    });

    await this.invalidarSiCambio(
      expedienteId,
      expediente.dictamenesAdjudicacion.find((d) => d.evaluacionId === evaluacionId),
      data,
    );
    await this.fase4.sincronizarEstatus(expedienteId, user);
    return dictamen;
  }

  async upsertDictamenParcial(
    expedienteId: string,
    evaluacionId: string,
    dto: DictamenParcialDto,
    user: UsuarioActual,
  ) {
    const expediente = await this.cargarExpediente(expedienteId, user);
    this.assertFlujoGeneral(expediente);
    if (expediente.caracterAdjudicacion !== 'PARCIAL') {
      throw new BadRequestException('El carácter del expediente debe ser PARCIAL.');
    }

    await this.assertEvaluacionCalificada(expedienteId, evaluacionId);

    if (dto.oferenteAdjudicadoProcedimientoAuAu === false && !dto.causaNoAdjudicadoAuAu?.trim()) {
      throw new BadRequestException('Debe indicar la causa de no adjudicación.');
    }

    if (dto.oferenteAdjudicadoProcedimientoAuAu === true) {
      const faltantes: string[] = [];
      if (dto.cantidadRenglonesAuAu == null) faltantes.push('cantidadRenglonesAuAu');
      if (!dto.alcanceAdjudicacionParcialAuAu?.trim()) {
        faltantes.push('alcanceAdjudicacionParcialAuAu');
      }
      if (!dto.partidasAdjudicadasParcialAuAu?.trim()) {
        faltantes.push('partidasAdjudicadasParcialAuAu');
      }
      if (dto.montoAdjudicadoParcialAuAu == null) faltantes.push('montoAdjudicadoParcialAuAu');
      if (dto.plazoEjecucionOfertaParcialAuAu == null) {
        faltantes.push('plazoEjecucionOfertaParcialAuAu');
      }
      if (faltantes.length) {
        throw new BadRequestException(
          `Faltan campos para adjudicación parcial: ${faltantes.join(', ')}`,
        );
      }
    }

    const adjudicado = dto.oferenteAdjudicadoProcedimientoAuAu === true;
    if (adjudicado) {
      await this.assertManoObraSiRequerida(expedienteId, dto.montoManoObraOfertadoAuAu);
    }

    const data = {
      tipoDictamen: 'PARCIAL' as const,
      oferenteAdjudicadoProcedimiento: adjudicado,
      causaNoAdjudicado: adjudicado ? null : (dto.causaNoAdjudicadoAuAu ?? null),
      cantidadRenglones: adjudicado ? (dto.cantidadRenglonesAuAu ?? null) : null,
      alcanceAdjudicacionParcial: adjudicado ? (dto.alcanceAdjudicacionParcialAuAu ?? null) : null,
      partidasAdjudicadasParcial: adjudicado
        ? unirPartidas(dto.partidasAdjudicadasParcialAuAu)
        : null,
      montoAdjudicadoParcial: adjudicado ? (dto.montoAdjudicadoParcialAuAu ?? null) : null,
      plazoEjecucionOfertaParcial: adjudicado
        ? (dto.plazoEjecucionOfertaParcialAuAu ?? null)
        : null,
      montoManoObraOfertado: adjudicado ? (dto.montoManoObraOfertadoAuAu ?? null) : null,
      notificacionGenerada: dto.notificacionGenerada ?? false,
      partidasAdjudicadasTotal: null,
      montoAdjudicadoTotal: null,
      plazoEjecucionOfertaGanadora: null,
      updatedBy: user.id,
    };

    const dictamen = await this.prisma.$transaction(async (tx) => {
      const row = await tx.dictamenAdjudicacion.upsert({
        where: { evaluacionId },
        create: {
          expedienteId,
          evaluacionId,
          ...data,
          createdBy: user.id,
        },
        update: data,
      });

      await tx.evaluacionResultados.update({
        where: { id: evaluacionId },
        data: {
          posicionPrelacionAdjudicacion: adjudicado ? 'Primera Opción' : null,
          updatedBy: user.id,
        },
      });

      return row;
    });

    await this.invalidarSiCambio(
      expedienteId,
      expediente.dictamenesAdjudicacion.find((d) => d.evaluacionId === evaluacionId),
      data,
    );
    await this.fase4.sincronizarEstatus(expedienteId, user);
    return dictamen;
  }
}
