import { exigirNoExcluido, FLUJO_EVALUACION_GENERAL } from '../common/utils/flujo-expediente.util';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import type { EstatusProceso } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CreateEvaluacionDto } from './dto/create-evaluacion.dto';
import { UpdateSobre1Dto } from './dto/update-sobre1.dto';
import { UpdateSobre2Dto } from './dto/update-sobre2.dto';
import { UpdateCalificacionDto } from './dto/update-calificacion.dto';
import { CreateInformeDto } from './dto/create-informe.dto';
import { ListarEvaluacionesQueryDto, EstatusEvaluacion } from './dto/listar-evaluaciones-query.dto';
import {
  DOCUMENTOS_DE_ADJUDICACION,
  marcarDesactualizados,
} from '../common/utils/documentos-dependientes.util';
import { huboCambios } from '../fase1/invalidacion-documentos.util';

/** Solo estos pasan a EN_EVALUACION al evaluar; uno adjudicado, desierto o anulado se queda. */
const ANTES_DE_EVALUAR: EstatusProceso[] = [
  'BORRADOR',
  'EN_PREPARACION',
  'PUBLICADO',
  'EN_EVALUACION',
];

@Injectable()
export class EvaluacionFase3Service {
  constructor(private readonly prisma: PrismaService) {}

  // ============================================================
  // UTILIDAD: Invalidar documentos relacionados al expediente
  // ============================================================
  private async invalidarDocumentos(expedienteId: string) {
    await marcarDesactualizados(this.prisma, expedienteId, DOCUMENTOS_DE_ADJUDICACION);
  }

  // ============================================================
  // UTILIDAD: Calcular totalEconomica según ranking de montos
  // Se comparan TODOS los sobre2 del expediente que tengan monto
  // ============================================================
  private async calcularEconomicaPorExpediente(expedienteId: string) {
    // Obtenemos todas las evaluaciones activas del expediente con su sobre2
    const evaluaciones = await this.prisma.evaluacionResultados.findMany({
      where: {
        deletedAt: null,
        oferta: { expedienteId, deletedAt: null },
      },
      include: { sobre2: true },
      orderBy: { createdAt: 'asc' },
    });

    // Filtramos solo las que tienen monto y las ordenamos de menor a mayor
    const conMonto = evaluaciones
      .filter((e) => e.sobre2?.montoOfertaBs != null)
      .sort((a, b) => Number(a.sobre2!.montoOfertaBs) - Number(b.sobre2!.montoOfertaBs));

    // Escala: 1ra=50, 2da=40, 3ra=30, 4ta=20, 5ta=10, 6ta+=0
    const escala = [50, 40, 30, 20, 10];

    for (let i = 0; i < conMonto.length; i++) {
      const puntajeEcon = i < escala.length ? escala[i] : 0;
      await this.prisma.evaluacionResultados.update({
        where: { id: conMonto[i].id },
        data: { totalEconomica: puntajeEcon },
      });
    }
  }

  // ============================================================
  // UTILIDAD: Recalcular totales de una evaluación específica
  // ============================================================
  private async recalcularTotalesEvaluacion(evaluacionId: string) {
    const evaluacion = await this.prisma.evaluacionResultados.findUnique({
      where: { id: evaluacionId },
      include: { sobre2: true },
    });
    if (!evaluacion) return;

    // Total técnica = suma de los 4 criterios
    const s2 = evaluacion.sobre2;
    const totalTecnica = s2
      ? Number(s2.puntuacionCriterio1 ?? 0) +
        Number(s2.puntuacionCriterio2 ?? 0) +
        Number(s2.puntuacionCriterio3 ?? 0) +
        Number(s2.puntuacionCriterio4 ?? 0)
      : 0;

    // Total VAN: si porcentaje >= 1 → 10, si 0 o null → 0
    const porcentajeVan = s2?.porcentajeVan != null ? Number(s2.porcentajeVan) : 0;
    const totalVan = porcentajeVan >= 1 ? 10 : 0;

    // totalEconomica puede estar ya calculado por calcularEconomicaPorExpediente
    const totalEconomica = Number(evaluacion.totalEconomica ?? 0);

    const totalEvaluacion = totalTecnica + totalEconomica + totalVan;

    await this.prisma.evaluacionResultados.update({
      where: { id: evaluacionId },
      data: {
        totalTecnica,
        totalVan,
        totalEvaluacion,
      },
    });
  }

  // ============================================================
  // 1. INICIAR EVALUACIÓN — copia datos del oferente
  // ============================================================
  async iniciarEvaluacion(dto: CreateEvaluacionDto, userId: string, enteId: string) {
    // Verificar que la oferta existe y pertenece al ente
    const oferta = await this.prisma.ofertaPresentada.findFirst({
      where: {
        id: dto.ofertaId,
        deletedAt: null,
        expediente: { enteId, ...FLUJO_EVALUACION_GENERAL },
      },
      include: { expediente: true },
    });

    if (!oferta) {
      throw new NotFoundException('Oferta presentada no encontrada o no pertenece a este ente');
    }

    // Verificar que no exista ya una evaluación para esta oferta
    const existente = await this.prisma.evaluacionResultados.findUnique({
      where: { ofertaId: dto.ofertaId },
    });

    if (existente && !existente.deletedAt) {
      throw new ConflictException('Ya existe una evaluación iniciada para esta oferta');
    }

    // Crear la evaluación copiando los datos del oferente
    const evaluacion = await this.prisma.evaluacionResultados.create({
      data: {
        ofertaId: dto.ofertaId,
        // Marcadores: nombre_proveedor_evaluado_au_au, etc.
        nombreProveedorEvaluado: oferta.nombreProveedorOferente,
        rifProveedorEvaluado: oferta.rifProveedorOferente,
        nombreRepLegalEvaluado: oferta.nombreRepLegalOferente,
        cedulaRepLegalEvaluado: oferta.cedulaRepLegalOferente,
        createdBy: userId,
      },
      include: {
        oferta: {
          select: {
            nombreProveedorOferente: true,
            rifProveedorOferente: true,
            expedienteId: true,
          },
        },
        sobre1: true,
        sobre2: true,
      },
    });

    // Actualizar estado del expediente a EN_EVALUACION
    await this.prisma.expedienteContratacion.updateMany({
      where: { id: oferta.expedienteId, estatusProceso: { in: ANTES_DE_EVALUAR } },
      data: { estatusProceso: 'EN_EVALUACION', updatedBy: userId },
    });

    return evaluacion;
  }

  // ============================================================
  // 2. LISTAR EVALUACIONES por expediente (Paginado y Filtrado)
  // ============================================================
  async findAllByExpediente(
    expedienteId: string,
    enteId: string,
    query: ListarEvaluacionesQueryDto,
  ) {
    const { page = 1, limit = 10, rif, estatus } = query;
    const skip = (page - 1) * limit;

    // Validar que el expediente pertenezca al ente
    const expediente = await this.prisma.expedienteContratacion.findFirst({
      where: { id: expedienteId, enteId, deletedAt: null },
    });
    if (!expediente) {
      throw new NotFoundException('Expediente no encontrado');
    }

    const where: any = {
      deletedAt: null,
      oferta: { expedienteId, deletedAt: null },
    };

    // Filtro por RIF
    if (rif) {
      where.rifProveedorEvaluado = { contains: rif, mode: 'insensitive' };
    }

    // Filtro por Estatus
    if (estatus) {
      if (estatus === EstatusEvaluacion.CALIFICADO) where.oferenteCalificado = true;
      if (estatus === EstatusEvaluacion.DESCALIFICADO) where.oferenteCalificado = false;
      if (estatus === EstatusEvaluacion.PENDIENTE) where.oferenteCalificado = null;
    }

    const [total, data] = await Promise.all([
      this.prisma.evaluacionResultados.count({ where }),
      this.prisma.evaluacionResultados.findMany({
        where,
        include: {
          sobre1: true,
          sobre2: true,
          dictamenAdjudicacion: true,
          oferta: {
            select: {
              nombreProveedorOferente: true,
              rifProveedorOferente: true,
              expedienteId: true,
              montoOfertaBs: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
        skip,
        take: limit,
      }),
    ]);

    // Enriquecer: prelación efectiva + flags dictamen (Gestión Fase 3 / Fase 2 ranking).
    const enriched = data.map((row) => {
      const posicionPrelacionEfectiva =
        row.posicionPrelacionAdjudicacion ?? row.posicionPrelacion ?? null;
      const dictamen = row.dictamenAdjudicacion;
      return {
        ...row,
        posicionPrelacionEfectiva,
        dictamenResumen: dictamen
          ? {
              id: dictamen.id,
              tipoDictamen: dictamen.tipoDictamen,
              oferenteAdjudicadoProcedimiento: dictamen.oferenteAdjudicadoProcedimiento,
              notificacionGenerada: dictamen.notificacionGenerada,
            }
          : null,
      };
    });

    return {
      data: enriched,
      meta: {
        total,
        page,
        lastPage: Math.ceil(total / limit),
      },
    };
  }

  // ============================================================
  // 2.1 OBTENER ESTADÍSTICAS por expediente
  // ============================================================
  async getStatsByExpediente(expedienteId: string, enteId: string) {
    const expediente = await this.prisma.expedienteContratacion.findFirst({
      where: { id: expedienteId, enteId, deletedAt: null },
    });
    if (!expediente) {
      throw new NotFoundException('Expediente no encontrado');
    }

    const [totalOfertas, calificadas, descalificadas] = await Promise.all([
      // Total de ofertas recibidas en el expediente
      this.prisma.ofertaPresentada.count({
        where: { expedienteId, deletedAt: null },
      }),
      // Calificadas (Pass)
      this.prisma.evaluacionResultados.count({
        where: {
          deletedAt: null,
          oferta: { expedienteId, deletedAt: null },
          oferenteCalificado: true,
        },
      }),
      // Descalificadas (Fail)
      this.prisma.evaluacionResultados.count({
        where: {
          deletedAt: null,
          oferta: { expedienteId, deletedAt: null },
          oferenteCalificado: false,
        },
      }),
    ]);

    return {
      ofertasRecibidas: totalOfertas,
      evaluadas: calificadas,
      descalificadas: descalificadas,
      porEvaluar: totalOfertas - (calificadas + descalificadas),
    };
  }

  // ============================================================
  // 3. OBTENER UNA EVALUACIÓN por ID
  // ============================================================
  async findOne(evaluacionId: string, enteId: string) {
    const evaluacion = await this.prisma.evaluacionResultados.findFirst({
      where: {
        id: evaluacionId,
        deletedAt: null,
        oferta: {
          expediente: {
            enteId,
            ...FLUJO_EVALUACION_GENERAL,
          },
        },
      },
      include: {
        sobre1: true,
        sobre2: true,
        oferta: {
          select: {
            nombreProveedorOferente: true,
            rifProveedorOferente: true,
            expedienteId: true,
          },
        },
      },
    });

    if (!evaluacion) {
      throw new NotFoundException('Evaluación no encontrada');
    }

    return evaluacion;
  }

  // ============================================================
  // 4. ACTUALIZAR SOBRE 1 (Sección A — recaudos legales)
  // ============================================================
  async updateSobre1(evaluacionId: string, dto: UpdateSobre1Dto, userId: string, enteId: string) {
    const evaluacion = await this.findOne(evaluacionId, enteId);

    const updateData: any = {
      updatedBy: userId,
    };

    // Mapear campos del DTO → modelo
    const campos = [
      'cartaManifestacionVoluntad',
      'obsCartaManifestacionVoluntad',
      'cartaAutorizacion',
      'obsCartaAutorizacion',
      'docConstitutivo',
      'obsDocConstitutivo',
      'copiaRifVigente',
      'obsCopiaRifVigente',
      'certificadoRnc',
      'obsCertificadoRnc',
      'solvenciaLaboral',
      'obsSolvenciaLaboral',
      'declaracionSociosNoInhabilitados',
      'obsDeclaracionSociosNoInhabilitados',
      'declaracionNoDeudas',
      'obsDeclaracionNoDeudas',
      'declaracionNoImpedimentosLcp',
      'obsDeclaracionNoImpedimentosLcp',
      'declaracionInfoFinanciera',
      'obsDeclaracionInfoFinanciera',
      'relacionServiciosPrestados',
      'obsRelacionServiciosPrestados',
      'evaluacionDesempenio',
      'obsEvaluacionDesempenio',
      'referenciasComerciales',
      'obsReferenciasComerciales',
    ] as const;

    for (const campo of campos) {
      if ((dto as any)[campo] !== undefined) {
        updateData[campo] = (dto as any)[campo];
      }
    }

    let sobre1;
    if (evaluacion.sobre1) {
      sobre1 = await this.prisma.sobre1.update({
        where: { evaluacionId },
        data: updateData,
      });
    } else {
      sobre1 = await this.prisma.sobre1.create({
        data: { evaluacionId, ...updateData, createdBy: userId },
      });
    }

    // Marcar documentos como desactualizados
    await this.invalidarDocumentos(evaluacion.oferta.expedienteId);

    // Actualizar estado del expediente a EN_EVALUACION
    await this.prisma.expedienteContratacion.updateMany({
      where: { id: evaluacion.oferta.expedienteId, estatusProceso: { in: ANTES_DE_EVALUAR } },
      data: { estatusProceso: 'EN_EVALUACION', updatedBy: userId },
    });

    return sobre1;
  }

  // ============================================================
  // 5. ACTUALIZAR SOBRE 2 (Sección B + criterios + económica)
  // ============================================================
  async updateSobre2(evaluacionId: string, dto: UpdateSobre2Dto, userId: string, enteId: string) {
    const evaluacion = await this.findOne(evaluacionId, enteId);

    const updateDataSobre2: Record<string, any> = { updatedBy: userId };
    const updateDataEval: Record<string, any> = { updatedBy: userId };

    // Campos del Sobre2
    const camposSobre2 = [
      'ofertaTecnicoEconomica',
      'obsOfertaTecnicoEconomica',
      'cartaOferta',
      'obsCartaOferta',
      'declaracionCapacidadFinanciera',
      'obsDeclaracionCapacidadFinanciera',
      'declaracionCompromisoRespSocial',
      'obsDeclaracionCompromisoRespSocial',
      'garantiaMantenimientoOferta',
      'obsGarantiaMantenimientoOferta',
      'declaracionAutocalculoVan',
      'obsDeclaracionAutocalculoVan',
      'cartaNotificaciones',
      'obsCartaNotificaciones',
      'garantiaFielCumpl',
      'obsGarantiaFielCumpl',
      'cartaCompromiso',
      'obsCartaCompromiso',
      'fianzaLaboral',
      'obsFianzaLaboral',
      'experienciaPersonalTecnico',
      'obsExperienciaPersonalTecnico',
      'criterio1Evaluacion',
      'puntuacionCriterio1',
      'criterio2Evaluacion',
      'puntuacionCriterio2',
      'criterio3Evaluacion',
      'puntuacionCriterio3',
      'criterio4Evaluacion',
      'puntuacionCriterio4',
      'montoOfertaBs',
      'porcentajeVan',
    ] as const;

    for (const campo of camposSobre2) {
      if ((dto as any)[campo] !== undefined) {
        updateDataSobre2[campo] = (dto as any)[campo];
      }
    }

    // Campos que van a EvaluacionResultados (SOLO criterios económicos — calificación va en /calificacion)
    // Nota: oferenteCalificado, motivoDescalificacion, posicionPrelacion se mueven a updateCalificacion
    // pero se mantienen aquí por retrocompatibilidad temporal si vienen en el body
    if (dto.oferenteCalificado !== undefined)
      updateDataEval.oferenteCalificado = dto.oferenteCalificado;
    if (dto.motivoDescalificacion !== undefined)
      updateDataEval.motivoDescalificacion = dto.motivoDescalificacion;
    // posicionPrelacion: ignorado — ranking denso del servidor (hub / PrelacionService).

    // Upsert Sobre2
    if (evaluacion.sobre2) {
      await this.prisma.sobre2.update({
        where: { evaluacionId },
        data: updateDataSobre2,
      });
    } else {
      await this.prisma.sobre2.create({
        data: { evaluacionId, ...updateDataSobre2, createdBy: userId },
      });
    }

    // Actualizar campos de calificación/prelación en EvaluacionResultados
    if (Object.keys(updateDataEval).length > 1) {
      await this.prisma.evaluacionResultados.update({
        where: { id: evaluacionId },
        data: updateDataEval,
      });
    }

    // Recalcular la economica para todos los oferentes del expediente (ranking por monto)
    await this.calcularEconomicaPorExpediente(evaluacion.oferta.expedienteId);

    // Recalcular totales de esta evaluación
    await this.recalcularTotalesEvaluacion(evaluacionId);

    // Marcar documentos como desactualizados
    await this.invalidarDocumentos(evaluacion.oferta.expedienteId);

    // Actualizar estado del expediente a EN_EVALUACION
    await this.prisma.expedienteContratacion.updateMany({
      where: { id: evaluacion.oferta.expedienteId, estatusProceso: { in: ANTES_DE_EVALUAR } },
      data: { estatusProceso: 'EN_EVALUACION', updatedBy: userId },
    });

    // Retornar la evaluación actualizada completa
    return this.findOne(evaluacionId, enteId);
  }

  // ============================================================
  // 6. CALCULAR TOTALES (fuerza recálculo manual desde el front)
  // ============================================================
  async calcularTotales(evaluacionId: string, enteId: string) {
    const evaluacion = await this.findOne(evaluacionId, enteId);

    await this.calcularEconomicaPorExpediente(evaluacion.oferta.expedienteId);
    await this.recalcularTotalesEvaluacion(evaluacionId);

    return this.findOne(evaluacionId, enteId);
  }

  // ============================================================
  // 6.1. ACTUALIZAR CALIFICACIÓN DEL OFERENTE
  // Cubre: calificación legal, financiera, técnica (Sobre 1 resumen),
  // descalificación global, evaluación técnica (Matriz) y prelación.
  // ============================================================
  async updateCalificacion(
    evaluacionId: string,
    dto: UpdateCalificacionDto,
    userId: string,
    enteId: string,
  ) {
    const evaluacion = await this.findOne(evaluacionId, enteId);

    const updateData: Record<string, any> = { updatedBy: userId };

    // Calificación legal
    if (dto.oferenteCalificadoLegal !== undefined)
      updateData.oferenteCalificadoLegal = dto.oferenteCalificadoLegal;
    if (dto.justificacionCalificadoLegal !== undefined)
      updateData.justificacionCalificadoLegal = dto.justificacionCalificadoLegal;

    // Calificación financiera
    if (dto.indiceLiquidez !== undefined) updateData.indiceLiquidez = dto.indiceLiquidez;
    if (dto.indiceSolvencia !== undefined) updateData.indiceSolvencia = dto.indiceSolvencia;
    if (dto.oferenteCalificadoFinanciera !== undefined)
      updateData.oferenteCalificadoFinanciera = dto.oferenteCalificadoFinanciera;
    if (dto.justificacionCalificadaFinanciera !== undefined)
      updateData.justificacionCalificadaFinanciera = dto.justificacionCalificadaFinanciera;

    // Calificación técnica (Sobre 1 resumen)
    if (dto.actividadComercial !== undefined)
      updateData.actividadComercial = dto.actividadComercial;
    if (dto.relacionSuministros !== undefined)
      updateData.relacionSuministros = dto.relacionSuministros;
    if (dto.referenciasComercialesPuntaje !== undefined)
      updateData.referenciasComercialesPuntaje = dto.referenciasComercialesPuntaje;

    // Cálculo automático de total_calif_tecnica
    const actividad = dto.actividadComercial ?? Number(evaluacion.actividadComercial ?? 0);
    const relacion = dto.relacionSuministros ?? Number(evaluacion.relacionSuministros ?? 0);
    const referencias =
      dto.referenciasComercialesPuntaje ?? Number(evaluacion.referenciasComercialesPuntaje ?? 0);
    updateData.totalCalifTecnica = actividad + relacion + referencias;

    if (dto.oferenteCalificadoTecnica !== undefined)
      updateData.oferenteCalificadoTecnica = dto.oferenteCalificadoTecnica;
    if (dto.justificacionCalificadoTecnica !== undefined)
      updateData.justificacionCalificadoTecnica = dto.justificacionCalificadoTecnica;

    // Descalificación global
    if (dto.oferenteCalificado !== undefined)
      updateData.oferenteCalificado = dto.oferenteCalificado;
    if (dto.motivoDescalificacion !== undefined)
      updateData.motivoDescalificacion = dto.motivoDescalificacion;
    if (dto.itemsDescalificacion !== undefined)
      updateData.itemsDescalificacion = dto.itemsDescalificacion;

    // Evaluación técnica (Matriz)
    if (dto.oferenteEvaluadoTecnico !== undefined)
      updateData.oferenteEvaluadoTecnico = dto.oferenteEvaluadoTecnico;
    if (dto.justificacionEvaluadoTecnico !== undefined)
      updateData.justificacionEvaluadoTecnico = dto.justificacionEvaluadoTecnico;

    // posicionPrelacion: ignorado — ranking denso del servidor.

    await this.prisma.evaluacionResultados.update({
      where: { id: evaluacionId },
      data: updateData,
    });

    await this.invalidarDocumentos(evaluacion.oferta.expedienteId);

    return this.findOne(evaluacionId, enteId);
  }

  // ============================================================
  // 7. ELIMINAR EVALUACIÓN (soft delete)
  // ============================================================
  async remove(evaluacionId: string, userId: string, enteId: string) {
    const evaluacion = await this.findOne(evaluacionId, enteId);

    await this.prisma.evaluacionResultados.update({
      where: { id: evaluacion.id },
      data: { deletedAt: new Date(), updatedBy: userId },
    });

    await this.invalidarDocumentos(evaluacion.oferta.expedienteId);

    return { message: 'Evaluación eliminada exitosamente' };
  }

  // ============================================================
  // 8. INFORME DE RECOMENDACIÓN — crear/actualizar
  // ============================================================
  async upsertInforme(expedienteId: string, dto: CreateInformeDto, userId: string, enteId: string) {
    // Verificar que el expediente pertenezca al ente
    const expediente = await this.prisma.expedienteContratacion.findFirst({
      where: { id: expedienteId, enteId, deletedAt: null },
      select: { modalidad: { select: { modalidadSeleccion: true } } },
    });
    if (!expediente) {
      throw new NotFoundException('Expediente no encontrado');
    }
    exigirNoExcluido(expediente);

    const pick = <T>(canon: T | undefined, alias: T | undefined): T | undefined =>
      canon !== undefined ? canon : alias;

    const normalizado = {
      existeItemsSinOfertas: pick(dto.existeItemsSinOfertas, dto.existeItemsSinOfertasAuAu),
      itemsSinOfertas: pick(dto.itemsSinOfertas, dto.itemsSinOfertasAuAu),
      motivoItemsSinOfertas: pick(dto.motivoItemsSinOfertas, dto.motivoItemsSinOfertasAuAu),
      actualizacionPresupuesto: pick(
        dto.actualizacionPresupuesto,
        dto.actualizacionPresupuestoAuAu,
      ),
      montoNuevoPresupuesto: pick(dto.montoNuevoPresupuesto, dto.montoNuevoPresupuestoAuAu),
      justificacionActualizacionPresup: pick(
        dto.justificacionActualizacionPresup,
        dto.justificacionActualizacionPresupuestoAuAu,
      ),
      observacionFormalidades: pick(dto.observacionFormalidades, dto.observacionFormalidadesAuAu),
      omisionFormalidades: pick(dto.omisionFormalidades, dto.omisionFormalidadesAuAu),
      subsanacionActo: pick(dto.subsanacionActo, dto.subsanacionActoAuAu),
      datosActoSubsanacion: pick(dto.datosActoSubsanacion, dto.datosActoSubsanacionAuAu),
      plazoEjecucionOfertaGanadora: dto.plazoEjecucionOfertaGanadora,
    };

    if (dto.validarCompleto) {
      const errores: string[] = [];
      if (typeof normalizado.existeItemsSinOfertas !== 'boolean') {
        errores.push('existeItemsSinOfertas es obligatorio');
      }
      if (typeof normalizado.actualizacionPresupuesto !== 'boolean') {
        errores.push('actualizacionPresupuesto es obligatorio');
      }
      if (typeof normalizado.observacionFormalidades !== 'boolean') {
        errores.push('observacionFormalidades es obligatorio');
      }
      if (normalizado.existeItemsSinOfertas === true) {
        if (!normalizado.itemsSinOfertas?.trim()) errores.push('itemsSinOfertas es obligatorio');
        if (!normalizado.motivoItemsSinOfertas?.trim()) {
          errores.push('motivoItemsSinOfertas es obligatorio');
        }
      }
      if (normalizado.actualizacionPresupuesto === true) {
        if (normalizado.montoNuevoPresupuesto == null) {
          errores.push('montoNuevoPresupuesto es obligatorio');
        }
        if (!normalizado.justificacionActualizacionPresup?.trim()) {
          errores.push('justificacionActualizacionPresup es obligatorio');
        }
      }
      if (normalizado.observacionFormalidades === true) {
        if (!normalizado.omisionFormalidades?.trim()) {
          errores.push('omisionFormalidades es obligatorio');
        }
        if (!normalizado.subsanacionActo?.trim()) errores.push('subsanacionActo es obligatorio');
      }
      if (errores.length) {
        throw new BadRequestException({
          message: 'Informe incompleto',
          errors: errores,
        });
      }
    }

    const existente = await this.prisma.informeRecomendacion.findUnique({
      where: { expedienteId },
    });

    const data: Record<string, unknown> = {
      updatedBy: userId,
    };

    for (const [campo, valor] of Object.entries(normalizado)) {
      if (valor !== undefined) data[campo] = valor;
    }

    let informe;
    if (existente) {
      informe = await this.prisma.informeRecomendacion.update({
        where: { expedienteId },
        data,
      });
    } else {
      informe = await this.prisma.informeRecomendacion.create({
        data: { expedienteId, ...data, createdBy: userId } as any,
      });
    }

    // Guardar el informe sin cambios no deja nada desactualizado.
    const campos = Object.keys(data).filter((campo) => campo !== 'updatedBy');
    const antes = existente as Record<string, unknown> | null;
    const despues = informe as unknown as Record<string, unknown>;
    if (!antes || campos.some((campo) => huboCambios(antes[campo], despues[campo]))) {
      await this.invalidarDocumentos(expedienteId);
    }

    return informe;
  }

  // ============================================================
  // 9. OBTENER INFORME DE RECOMENDACIÓN
  // ============================================================
  async getInforme(expedienteId: string, enteId: string) {
    const expediente = await this.prisma.expedienteContratacion.findFirst({
      where: { id: expedienteId, enteId, deletedAt: null },
    });
    if (!expediente) {
      throw new NotFoundException('Expediente no encontrado');
    }

    const informe = await this.prisma.informeRecomendacion.findUnique({
      where: { expedienteId },
    });

    if (!informe) {
      throw new NotFoundException('Informe de Recomendación no encontrado para este expediente');
    }

    return informe;
  }
}
