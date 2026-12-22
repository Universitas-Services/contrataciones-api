import { FLUJO_EVALUACION_GENERAL } from '../../common/utils/flujo-expediente.util';
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { conTextosVigentes, SnapshotService } from './snapshot.service';
import { ScoringService } from './scoring.service';
import { PrelacionService } from './prelacion.service';
import type { UsuarioActual } from '../../common/types/usuario-actual.type';
import type {
  PlantillasSnapshot,
  ResultadoFinal,
  ModuloHub,
  AccionHub,
  Unlocked,
  FormLegal,
  FormFinanciera,
  FormPuntuado,
  FormEvaluacion,
  FormPromocion,
  EstadoLegal,
  EstadoFinanciera,
  EstadoTecnica,
  EstadoEvaluacion,
  EstadoPromocion,
} from './types/hub.types';
import {
  DOCUMENTOS_DE_ADJUDICACION,
  marcarDesactualizados,
} from '../../common/utils/documentos-dependientes.util';

const MAX_JUSTIFICACION = 4000;
const MAX_OBSERVACION = 4000;

/** Se coteja, pero nunca descalifica: la promoción económica es un bono. */
const RECAUDO_VAN = 'modDeclaracionAutocalculoVanAuAu';

@Injectable()
export class HubService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly snapshot: SnapshotService,
    private readonly scoring: ScoringService,
    private readonly prelacion: PrelacionService,
  ) {}

  /** Lee una columna JSON con su tipo, cayendo al valor por defecto si está vacía. */
  private json<T>(valor: unknown, porDefecto: T): T {
    return (valor ?? porDefecto) as unknown as T;
  }

  // ── Acceso y carga ───────────────────────────────────────────────────────

  private async cargar(evaluacionId: string, user: UsuarioActual) {
    const evaluacion = await this.prisma.evaluacionResultados.findFirst({
      where: {
        id: evaluacionId,
        deletedAt: null,
        oferta: {
          expediente: FLUJO_EVALUACION_GENERAL,
        },
      },
      include: { oferta: { include: { expediente: true } } },
    });

    if (!evaluacion) {
      throw new NotFoundException(`Evaluación ${evaluacionId} no encontrada`);
    }

    const accesoGlobal = user.rol === 'UNIVERSITAS' || user.rol === 'SUPERVISOR';
    if (!accesoGlobal && evaluacion.oferta.expediente.enteId !== user.enteId) {
      throw new ForbiddenException('No tiene acceso a esta evaluación');
    }

    return evaluacion;
  }

  /**
   * Devuelve el snapshot ya congelado o lo construye la primera vez. Una vez
   * escrito no se vuelve a tocar, aunque la Fase 1 cambie.
   */
  private async obtenerSnapshot(
    evaluacionId: string,
    expedienteId: string,
    guardado: unknown,
  ): Promise<PlantillasSnapshot> {
    if (guardado) return conTextosVigentes(guardado as PlantillasSnapshot);

    const plantillas = await this.snapshot.construir(expedienteId);
    await this.prisma.evaluacionResultados.update({
      where: { id: evaluacionId },
      data: { plantillasSnapshot: plantillas as unknown as Prisma.InputJsonValue },
    });
    return plantillas;
  }

  // ── Estados por defecto ──────────────────────────────────────────────────

  private legalVacio(): EstadoLegal {
    return {
      submitted: false,
      oferenteCalificadoLegal: null,
      form: {
        items: {},
        justificacion: '',
        indVerificadoGarantia: null,
        indVerificadoCrs: null,
        obsVerificadoGarantia: null,
        obsVerificadoCrs: null,
      },
    };
  }

  private financieraVacia(): EstadoFinanciera {
    return {
      submitted: false,
      oferenteCalificadoFinanciera: null,
      total: null,
      form: { criterios: {}, justificacion: '' },
    };
  }

  private tecnicaVacia(): EstadoTecnica {
    return {
      submitted: false,
      oferenteCalificadoTecnica: null,
      total: null,
      form: { criterios: {}, justificacion: '' },
    };
  }

  private evaluacionVacia(): EstadoEvaluacion {
    return {
      submitted: false,
      oferenteEvaluadoTecnico: null,
      oferenteEvaluadoEconomico: null,
      totalTecnico: null,
      totalEconomico: null,
      notaBase: null,
      form: {
        tecnica: { criterios: {}, justificacion: '' },
        economica: { criterios: {}, justificacion: '' },
        posicionPrelacion: '',
      },
    };
  }

  private promocionVacia(): EstadoPromocion {
    return {
      submitted: false,
      totalPuntosPromocion: null,
      puntuacionFinalConBonos: null,
      form: {},
    };
  }

  private unlockedInicial(): Unlocked {
    return { financiera: false, tecnica: false, evaluacion: false, promocion: false };
  }

  // ── Armado de la respuesta ───────────────────────────────────────────────

  private componer(evaluacion: Record<string, any>, plantillas: PlantillasSnapshot) {
    const unlocked: Unlocked = this.json<Unlocked>(evaluacion.hubUnlocked, this.unlockedInicial());
    const resultadoFinal: ResultadoFinal = this.json<ResultadoFinal>(
      evaluacion.hubResultadoFinal,
      'pendiente',
    );

    const promocionActiva = plantillas.promocion !== null;
    const posicionPrelacion = (evaluacion.posicionPrelacion as string | null) ?? null;
    const estadoEval = this.json<EstadoEvaluacion>(
      evaluacion.hubEvaluacion,
      this.evaluacionVacia(),
    );
    // Fuente de verdad: columna BD (ranking denso), no el form del cliente.
    estadoEval.form = {
      ...estadoEval.form,
      posicionPrelacion: posicionPrelacion ?? '',
    };

    return {
      evaluacionId: evaluacion.id as string,
      expedienteId: evaluacion.oferta.expedienteId as string,
      modalidad: 'ACTO_UNICO_APERTURA_UNICA',
      banner: {
        nombreProveedor: evaluacion.oferta.nombreProveedorOferente as string,
        rif: evaluacion.oferta.rifProveedorOferente as string,
        montoOfertaBs: Number(evaluacion.oferta.montoOfertaBs),
      },
      resultadoFinal,
      /** Ranking denso calculado por el servidor (solo lectura). */
      posicionPrelacion,
      puntuacionFinal:
        evaluacion.totalEvaluacion != null ? Number(evaluacion.totalEvaluacion) : null,
      activeModulo: (evaluacion.hubActiveModulo as ModuloHub) ?? 'legal',
      unlocked,
      plantillaLegal: plantillas.legal,
      legal: this.json<EstadoLegal>(evaluacion.hubLegal, this.legalVacio()),
      plantillaFinanciera: plantillas.financiera,
      financiera: this.json<EstadoFinanciera>(evaluacion.hubFinanciera, this.financieraVacia()),
      plantillaTecnica: plantillas.tecnica,
      tecnica: this.json<EstadoTecnica>(evaluacion.hubTecnica, this.tecnicaVacia()),
      plantillaEvaluacion: plantillas.evaluacion,
      evaluacion: estadoEval,
      // Cuando la promoción no está activa el front no debe mostrar la pestaña.
      plantillaPromocion: plantillas.promocion,
      promocion: promocionActiva
        ? this.json<EstadoPromocion>(evaluacion.hubPromocion, this.promocionVacia())
        : null,
    };
  }

  async obtenerHub(evaluacionId: string, user: UsuarioActual) {
    const evaluacion = await this.cargar(evaluacionId, user);
    const plantillas = await this.obtenerSnapshot(
      evaluacion.id,
      evaluacion.oferta.expedienteId,
      evaluacion.plantillasSnapshot,
    );
    return this.componer(evaluacion as unknown as Record<string, any>, plantillas);
  }

  // ── Validaciones transversales ───────────────────────────────────────────

  private assertDesbloqueado(modulo: ModuloHub, unlocked: Unlocked) {
    if (modulo === 'legal') return; // siempre disponible
    if (!unlocked[modulo]) {
      throw new ConflictException(
        `El módulo "${modulo}" está bloqueado: debe completar primero el módulo anterior.`,
      );
    }
  }

  private assertNoConfirmado(submitted: boolean, etiqueta: string) {
    if (submitted) {
      throw new ConflictException(`"${etiqueta}" ya fue confirmado y no admite cambios.`);
    }
  }

  private validarJustificacion(justificacion: string | undefined, accion: AccionHub): string[] {
    if (accion !== 'confirm') return [];

    const texto = (justificacion ?? '').trim();
    if (!texto) return ['La justificación es obligatoria para confirmar.'];
    if (texto.length > MAX_JUSTIFICACION) {
      return [`La justificación no puede superar los ${MAX_JUSTIFICACION} caracteres.`];
    }
    return [];
  }

  private assertSinErrores(errores: string[]) {
    if (errores.length > 0) {
      throw new UnprocessableEntityException({
        message: 'No se puede confirmar: hay datos incompletos o inválidos.',
        errores,
      });
    }
  }

  /** Al primer movimiento, la evaluación pasa de pendiente a en curso. */
  private avanzarDesdePendiente(actual: ResultadoFinal): ResultadoFinal {
    return actual === 'pendiente' ? 'en_evaluacion' : actual;
  }

  /** Descalificar cierra todo lo que venga después. */
  private cerrarTodo(): Unlocked {
    return { financiera: false, tecnica: false, evaluacion: false, promocion: false };
  }

  private async guardar(evaluacionId: string, data: Prisma.EvaluacionResultadosUpdateInput) {
    await this.prisma.evaluacionResultados.update({ where: { id: evaluacionId }, data });
  }

  // ── Legal ────────────────────────────────────────────────────────────────

  async patchLegal(evaluacionId: string, accion: AccionHub, form: FormLegal, user: UsuarioActual) {
    const evaluacion = await this.cargar(evaluacionId, user);
    const plantillas = await this.obtenerSnapshot(
      evaluacion.id,
      evaluacion.oferta.expedienteId,
      evaluacion.plantillasSnapshot,
    );

    const estado = this.json<EstadoLegal>(evaluacion.hubLegal, this.legalVacio());
    this.assertNoConfirmado(estado.submitted, 'Calificación legal');

    const unlocked: Unlocked = this.json<Unlocked>(evaluacion.hubUnlocked, this.unlockedInicial());
    let resultadoFinal: ResultadoFinal = this.json<ResultadoFinal>(
      evaluacion.hubResultadoFinal,
      'pendiente',
    );

    const items = form?.items ?? {};

    // La observación se valida siempre: no debe poder guardarse un texto
    // que luego rompa el documento generado.
    const errores: string[] = [];
    for (const [id, respuesta] of Object.entries(items)) {
      const obs = respuesta?.observacion;
      if (obs && obs.length > MAX_OBSERVACION) {
        errores.push(
          `La observación del recaudo "${id}" supera los ${MAX_OBSERVACION} caracteres.`,
        );
      }
    }

    // Observaciones opcionales de las verificaciones de garantía y CRS (Sobre 2)
    const texto = (v: unknown) => (typeof v === 'string' ? v.trim() || null : null);
    const obsVerificadoGarantia = texto(form?.obsVerificadoGarantia);
    const obsVerificadoCrs = texto(form?.obsVerificadoCrs);
    if (obsVerificadoGarantia && obsVerificadoGarantia.length > MAX_OBSERVACION) {
      errores.push(
        `La observación de la verificación de garantía supera los ${MAX_OBSERVACION} caracteres.`,
      );
    }
    if (obsVerificadoCrs && obsVerificadoCrs.length > MAX_OBSERVACION) {
      errores.push(
        `La observación de la verificación de CRS supera los ${MAX_OBSERVACION} caracteres.`,
      );
    }

    const nuevoEstado: EstadoLegal = {
      submitted: false,
      oferenteCalificadoLegal: null,
      form: {
        items,
        justificacion: form?.justificacion ?? '',
        indVerificadoGarantia: form?.indVerificadoGarantia ?? null,
        indVerificadoCrs: form?.indVerificadoCrs ?? null,
        obsVerificadoGarantia,
        obsVerificadoCrs,
      },
    };

    if (accion === 'draft') {
      this.assertSinErrores(errores);
      await this.guardar(evaluacionId, {
        hubLegal: nuevoEstado as unknown as Prisma.InputJsonValue,
        hubActiveModulo: 'legal',
        hubResultadoFinal: this.avanzarDesdePendiente(resultadoFinal),
      });
      return this.obtenerHub(evaluacionId, user);
    }

    // Confirmar: todos los ítems deben estar respondidos.
    errores.push(...this.validarJustificacion(form?.justificacion, accion));

    for (const item of plantillas.legal.items) {
      const respuesta = items[item.id];
      const valor = respuesta?.consignado;
      if (valor !== 'SI' && valor !== 'NO') {
        errores.push(`Falta responder SI/NO en "${item.etiquetaCorta}".`);
      }
    }
    this.assertSinErrores(errores);

    // Solo los eliminatorios del Sobre 1 deciden el dictamen: el Sobre 2 y el VAN se
    // cotejan pero no descalifican. Se comprueba aquí, y no solo al construir la
    // plantilla, porque las plantillas ya congeladas los traen como eliminatorios.
    const cumple = plantillas.legal.items
      .filter((i) => i.eliminatorio && i.sobre === 1 && i.id !== RECAUDO_VAN)
      .every((i) => items[i.id]?.consignado === 'SI');

    nuevoEstado.submitted = true;
    nuevoEstado.oferenteCalificadoLegal = cumple;

    const nuevoUnlocked = cumple ? { ...unlocked, financiera: true } : this.cerrarTodo();
    resultadoFinal = cumple ? 'en_evaluacion' : 'descalificado';

    await this.guardar(evaluacionId, {
      hubLegal: nuevoEstado as unknown as Prisma.InputJsonValue,
      hubUnlocked: nuevoUnlocked as unknown as Prisma.InputJsonValue,
      hubActiveModulo: cumple ? 'financiera' : 'legal',
      hubResultadoFinal: resultadoFinal,
      // Se refleja también en las columnas históricas del modelo.
      oferenteCalificadoLegal: cumple,
      justificacionCalificadoLegal: form?.justificacion ?? null,
      indVerificadoGarantia: form?.indVerificadoGarantia ?? null,
      indVerificadoCrs: form?.indVerificadoCrs ?? null,
      obsVerificadoGarantia,
      obsVerificadoCrs,
      ...(cumple ? {} : { oferenteCalificado: false, posicionPrelacion: null }),
    });

    if (!cumple) {
      await this.prelacion.recalcularPorExpediente(evaluacion.oferta.expedienteId);
    }

    await marcarDesactualizados(
      this.prisma,
      evaluacion.oferta.expedienteId,
      DOCUMENTOS_DE_ADJUDICACION,
    );
    return this.obtenerHub(evaluacionId, user);
  }

  // ── Financiera ───────────────────────────────────────────────────────────

  async patchFinanciera(
    evaluacionId: string,
    accion: AccionHub,
    form: FormFinanciera,
    user: UsuarioActual,
  ) {
    const evaluacion = await this.cargar(evaluacionId, user);
    const plantillas = await this.obtenerSnapshot(
      evaluacion.id,
      evaluacion.oferta.expedienteId,
      evaluacion.plantillasSnapshot,
    );

    const unlocked: Unlocked = this.json<Unlocked>(evaluacion.hubUnlocked, this.unlockedInicial());
    this.assertDesbloqueado('financiera', unlocked);

    const estado = this.json<EstadoFinanciera>(evaluacion.hubFinanciera, this.financieraVacia());
    this.assertNoConfirmado(estado.submitted, 'Calificación financiera');

    const nuevoEstado: EstadoFinanciera = {
      submitted: false,
      oferenteCalificadoFinanciera: null,
      total: null,
      form: { criterios: form?.criterios ?? {}, justificacion: form?.justificacion ?? '' },
    };

    if (accion === 'draft') {
      await this.guardar(evaluacionId, {
        hubFinanciera: nuevoEstado as unknown as Prisma.InputJsonValue,
        hubActiveModulo: 'financiera',
      });
      return this.obtenerHub(evaluacionId, user);
    }

    const resultado = this.scoring.calcularFinanciera(plantillas.financiera, nuevoEstado.form);
    this.assertSinErrores([
      ...this.validarJustificacion(form?.justificacion, accion),
      ...resultado.errores,
    ]);

    nuevoEstado.submitted = true;
    nuevoEstado.total = resultado.total;
    nuevoEstado.oferenteCalificadoFinanciera = resultado.cumple;

    const nuevoUnlocked = resultado.cumple ? { ...unlocked, tecnica: true } : this.cerrarTodo();

    await this.guardar(evaluacionId, {
      hubFinanciera: nuevoEstado as unknown as Prisma.InputJsonValue,
      hubUnlocked: nuevoUnlocked as unknown as Prisma.InputJsonValue,
      hubActiveModulo: resultado.cumple ? 'tecnica' : 'financiera',
      hubResultadoFinal: resultado.cumple ? 'en_evaluacion' : 'descalificado',
      oferenteCalificadoFinanciera: resultado.cumple,
      justificacionCalificadaFinanciera: form?.justificacion ?? null,
      ...(resultado.cumple ? {} : { oferenteCalificado: false, posicionPrelacion: null }),
    });

    if (!resultado.cumple) {
      await this.prelacion.recalcularPorExpediente(evaluacion.oferta.expedienteId);
    }

    await marcarDesactualizados(
      this.prisma,
      evaluacion.oferta.expedienteId,
      DOCUMENTOS_DE_ADJUDICACION,
    );
    return this.obtenerHub(evaluacionId, user);
  }

  // ── Técnica ──────────────────────────────────────────────────────────────

  async patchTecnica(
    evaluacionId: string,
    accion: AccionHub,
    form: FormPuntuado,
    user: UsuarioActual,
  ) {
    const evaluacion = await this.cargar(evaluacionId, user);
    const plantillas = await this.obtenerSnapshot(
      evaluacion.id,
      evaluacion.oferta.expedienteId,
      evaluacion.plantillasSnapshot,
    );

    const unlocked: Unlocked = this.json<Unlocked>(evaluacion.hubUnlocked, this.unlockedInicial());
    this.assertDesbloqueado('tecnica', unlocked);

    const estado = this.json<EstadoTecnica>(evaluacion.hubTecnica, this.tecnicaVacia());
    this.assertNoConfirmado(estado.submitted, 'Calificación técnica');

    const nuevoEstado: EstadoTecnica = {
      submitted: false,
      oferenteCalificadoTecnica: null,
      total: null,
      form: { criterios: form?.criterios ?? {}, justificacion: form?.justificacion ?? '' },
    };

    if (accion === 'draft') {
      await this.guardar(evaluacionId, {
        hubTecnica: nuevoEstado as unknown as Prisma.InputJsonValue,
        hubActiveModulo: 'tecnica',
      });
      return this.obtenerHub(evaluacionId, user);
    }

    const resultado = this.scoring.calcularPuntuado(
      plantillas.tecnica,
      nuevoEstado.form,
      'calificación técnica',
    );
    this.assertSinErrores([
      ...this.validarJustificacion(form?.justificacion, accion),
      ...resultado.errores,
    ]);

    nuevoEstado.submitted = true;
    nuevoEstado.total = resultado.total;
    nuevoEstado.oferenteCalificadoTecnica = resultado.cumple;

    const nuevoUnlocked = resultado.cumple ? { ...unlocked, evaluacion: true } : this.cerrarTodo();

    await this.guardar(evaluacionId, {
      hubTecnica: nuevoEstado as unknown as Prisma.InputJsonValue,
      hubUnlocked: nuevoUnlocked as unknown as Prisma.InputJsonValue,
      hubActiveModulo: resultado.cumple ? 'evaluacion' : 'tecnica',
      hubResultadoFinal: resultado.cumple ? 'en_evaluacion' : 'descalificado',
      totalCalifTecnica: resultado.total,
      oferenteCalificadoTecnica: resultado.cumple,
      justificacionCalificadoTecnica: form?.justificacion ?? null,
      ...(resultado.cumple ? {} : { oferenteCalificado: false, posicionPrelacion: null }),
    });

    if (!resultado.cumple) {
      await this.prelacion.recalcularPorExpediente(evaluacion.oferta.expedienteId);
    }

    await marcarDesactualizados(
      this.prisma,
      evaluacion.oferta.expedienteId,
      DOCUMENTOS_DE_ADJUDICACION,
    );
    return this.obtenerHub(evaluacionId, user);
  }

  // ── Evaluación y puntaje ─────────────────────────────────────────────────

  async patchEvaluacion(
    evaluacionId: string,
    accion: AccionHub,
    form: FormEvaluacion,
    user: UsuarioActual,
  ) {
    const evaluacion = await this.cargar(evaluacionId, user);
    const plantillas = await this.obtenerSnapshot(
      evaluacion.id,
      evaluacion.oferta.expedienteId,
      evaluacion.plantillasSnapshot,
    );

    const unlocked: Unlocked = this.json<Unlocked>(evaluacion.hubUnlocked, this.unlockedInicial());
    this.assertDesbloqueado('evaluacion', unlocked);

    const estado = this.json<EstadoEvaluacion>(evaluacion.hubEvaluacion, this.evaluacionVacia());
    this.assertNoConfirmado(estado.submitted, 'Evaluación y puntaje');

    // posicionPrelacion del cliente se ignora: la calcula el servidor (ranking denso).
    const nuevoEstado: EstadoEvaluacion = {
      ...this.evaluacionVacia(),
      form: {
        tecnica: {
          criterios: form?.tecnica?.criterios ?? {},
          justificacion: form?.tecnica?.justificacion ?? '',
        },
        economica: {
          criterios: form?.economica?.criterios ?? {},
          justificacion: form?.economica?.justificacion ?? '',
        },
        posicionPrelacion: '',
      },
    };

    if (accion === 'draft') {
      await this.guardar(evaluacionId, {
        hubEvaluacion: nuevoEstado as unknown as Prisma.InputJsonValue,
        hubActiveModulo: 'evaluacion',
      });
      return this.obtenerHub(evaluacionId, user);
    }

    // Los snapshots congelados antes del ajuste de QA pueden traer un umbral:
    // se ignora, porque la evaluación técnico-económica ya no descalifica por puntaje.
    const resTecnica = this.scoring.calcularPuntuado(
      { ...plantillas.evaluacion.tecnica, puntuacionMinima: 0 },
      nuevoEstado.form.tecnica,
      'evaluación técnica',
    );
    const resEconomica = this.scoring.calcularPuntuado(
      { ...plantillas.evaluacion.economica, puntuacionMinima: 0 },
      nuevoEstado.form.economica,
      'evaluación económica',
    );

    // La evaluación solo puntúa: no lleva justificación (QA, ronda 3).
    const errores = [...resTecnica.errores, ...resEconomica.errores];

    const ambosCumplen = resTecnica.cumple && resEconomica.cumple;
    this.assertSinErrores(errores);

    nuevoEstado.submitted = true;
    nuevoEstado.totalTecnico = resTecnica.total;
    nuevoEstado.totalEconomico = resEconomica.total;
    nuevoEstado.oferenteEvaluadoTecnico = resTecnica.cumple;
    nuevoEstado.oferenteEvaluadoEconomico = resEconomica.cumple;
    nuevoEstado.notaBase = Math.round((resTecnica.total + resEconomica.total) * 100) / 100;

    const promocionActiva = plantillas.promocion !== null;

    let nuevoUnlocked: Unlocked;
    let resultadoFinal: ResultadoFinal;

    if (!ambosCumplen) {
      nuevoUnlocked = this.cerrarTodo();
      resultadoFinal = 'descalificado';
    } else if (promocionActiva) {
      // Con promoción: la prelación definitiva se fija al confirmar promocion.
      nuevoUnlocked = { ...unlocked, promocion: true };
      resultadoFinal = 'en_evaluacion';
    } else {
      nuevoUnlocked = { ...unlocked, promocion: false };
      resultadoFinal = 'calificado';
    }

    await this.guardar(evaluacionId, {
      hubEvaluacion: nuevoEstado as unknown as Prisma.InputJsonValue,
      hubUnlocked: nuevoUnlocked as unknown as Prisma.InputJsonValue,
      hubActiveModulo: ambosCumplen && promocionActiva ? 'promocion' : 'evaluacion',
      hubResultadoFinal: resultadoFinal,
      totalTecnica: resTecnica.total,
      totalEconomica: resEconomica.total,
      totalEvaluacion: nuevoEstado.notaBase,
      oferenteEvaluadoTecnico: resTecnica.cumple,
      justificacionEvaluadoTecnico: nuevoEstado.form.tecnica.justificacion || null,
      // No persistir input manual; el ranking escribe la columna.
      posicionPrelacion: null,
      ...(ambosCumplen && !promocionActiva
        ? { oferenteCalificado: true }
        : !ambosCumplen
          ? { oferenteCalificado: false }
          : {}),
    });

    // Sin promo + calificado, o descalificado → recalcular ranking del expediente.
    if (!ambosCumplen || (ambosCumplen && !promocionActiva)) {
      await this.prelacion.recalcularPorExpediente(evaluacion.oferta.expedienteId);
    }

    await marcarDesactualizados(
      this.prisma,
      evaluacion.oferta.expedienteId,
      DOCUMENTOS_DE_ADJUDICACION,
    );
    return this.obtenerHub(evaluacionId, user);
  }

  // ── Promoción económica ──────────────────────────────────────────────────

  async patchPromocion(
    evaluacionId: string,
    accion: AccionHub,
    form: FormPromocion,
    user: UsuarioActual,
  ) {
    const evaluacion = await this.cargar(evaluacionId, user);
    const plantillas = await this.obtenerSnapshot(
      evaluacion.id,
      evaluacion.oferta.expedienteId,
      evaluacion.plantillasSnapshot,
    );

    if (!plantillas.promocion) {
      throw new ConflictException(
        'Este expediente no activó la promoción económica en Actividades Previas.',
      );
    }

    const unlocked: Unlocked = this.json<Unlocked>(evaluacion.hubUnlocked, this.unlockedInicial());
    this.assertDesbloqueado('promocion', unlocked);

    const estado = this.json<EstadoPromocion>(evaluacion.hubPromocion, this.promocionVacia());
    this.assertNoConfirmado(estado.submitted, 'Promoción económica');

    const evaluacionEstado = this.json<EstadoEvaluacion | null>(evaluacion.hubEvaluacion, null);
    // La nota base es la persistida, nunca la que mande el cliente.
    const notaBase = evaluacionEstado?.notaBase ?? 0;

    const nuevoEstado: EstadoPromocion = {
      submitted: false,
      totalPuntosPromocion: null,
      puntuacionFinalConBonos: null,
      form: form ?? {},
    };

    if (accion === 'draft') {
      await this.guardar(evaluacionId, {
        hubPromocion: nuevoEstado as unknown as Prisma.InputJsonValue,
        hubActiveModulo: 'promocion',
      });
      return this.obtenerHub(evaluacionId, user);
    }

    const resultado = this.scoring.calcularPromocion(plantillas.promocion, form ?? {}, notaBase);
    this.assertSinErrores(resultado.errores);

    nuevoEstado.submitted = true;
    nuevoEstado.totalPuntosPromocion = resultado.totalPuntosPromocion;
    nuevoEstado.puntuacionFinalConBonos = resultado.puntuacionFinalConBonos;

    // La promoción nunca descalifica: sólo suma bonos y cierra la evaluación.
    await this.guardar(evaluacionId, {
      hubPromocion: nuevoEstado as unknown as Prisma.InputJsonValue,
      hubActiveModulo: 'promocion',
      hubResultadoFinal: 'calificado',
      totalVan: form?.ptsBonoVan ?? null,
      totalEvaluacion: resultado.puntuacionFinalConBonos,
      oferenteCalificado: true,
    });

    await this.prelacion.recalcularPorExpediente(evaluacion.oferta.expedienteId);

    await marcarDesactualizados(
      this.prisma,
      evaluacion.oferta.expedienteId,
      DOCUMENTOS_DE_ADJUDICACION,
    );
    return this.obtenerHub(evaluacionId, user);
  }
}
