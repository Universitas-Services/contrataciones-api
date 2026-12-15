import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import PizZip from 'pizzip';
import { PrismaService } from '../database/prisma.service';
import { valorUnitarioUcau } from '../common/utils/valor-ucau.util';
import { nombreArchivoUtf8 } from '../compliance/compliance.util';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { huboCambios } from '../fase1/invalidacion-documentos.util';
import { ContratacionDirectaAcceso, type ExpedienteDirecta } from './contratacion-directa.acceso';
import {
  DOCUMENTOS_FASE1,
  REQUISITOS_FASE1,
  aplicaCrs,
  esExclusividad,
  exigirArchivo,
  fecha,
  indicador,
  leerCriterios,
  normalizarRif,
  numero,
  porcentajeCrs,
  objeto,
  requiereComision,
  texto,
  textoOpcional,
  validarModulo,
  validarRemision,
  type DatosDirecta,
  type DocumentoFase1Directa,
  type ModuloDirecta,
  type ModulosDirecta,
} from './contratacion-directa.reglas';
import { documentoDirectaSelect, guardarDocumentoDirecta } from './contratacion-directa.documento';
import { renderizarPlantillaDirecta } from './documentos/plantilla-directa';
import { conModelosRecaudo } from './modelos-recaudo-directa';
import { esTerminalCd, invalidarFasesPosteriores } from './avance-fases';
import { registrarProveedorInvitado } from './proveedor-invitado';
import { renderizarPildoras } from '../formalizacion-fase4/pildoras.util';
import { normativasPorLinea, registrarNormativasEnte } from '../biblioteca/normativas-ente.util';
import {
  datosActaInicio,
  datosActividadesPrevias,
  datosCondiciones,
  valoresClausulasDirecta,
  datosInvitacion,
  datosOpinionComision,
  montosDesdeSubtotal,
  datosPuntoCuenta,
  datosRemisionComision,
  type ContextoFase1,
} from './documentos/fase1-documentos.mapper';

/** Plantilla de documentación de cada documento de la Fase 1. */
const PLANTILLAS: Record<DocumentoFase1Directa, string> = {
  ACTIVIDADES_PREVIAS: 'cd-actividades-previas.docx',
  PUNTO_CUENTA: 'cd-punto-cuenta.docx',
  REMISION_COMISION: 'cd-remision-comision.docx',
  OPINION_COMISION: 'cd-opinion-comision.docx',
  CONDICIONES: 'cd-condiciones.docx',
  ACTA_INICIO: 'cd-acta-inicio.docx',
  INVITACION: 'cd-invitacion.docx',
};

/**
 * Documentos que leen el presupuesto: un cambio en él los deja desactualizados.
 * La Opinión de la Comisión solo lleva el monto, así que no depende de los invitados.
 */
const LEEN_PRESUPUESTO: DocumentoFase1Directa[] = [
  'ACTIVIDADES_PREVIAS',
  'PUNTO_CUENTA',
  'OPINION_COMISION',
  'CONDICIONES',
  'ACTA_INICIO',
  'INVITACION',
];
/** Documentos que listan o se dirigen a los proveedores invitados. */
const LEEN_INVITADOS: DocumentoFase1Directa[] = LEEN_PRESUPUESTO.filter(
  (tipo) => tipo !== 'OPINION_COMISION',
);

type EstadoDirecta = Awaited<ReturnType<Fase1DirectaService['leerEstado']>>;
type Invitado = EstadoDirecta['invitados'][number];

@Injectable()
export class Fase1DirectaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly acceso: ContratacionDirectaAcceso,
  ) {}

  async leer(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.acceso.assert(expedienteId, user);
    return this.leerEstado(this.prisma, expediente);
  }

  /**
   * Vista previa de una cláusula del modelo de contrato con los datos del expediente, como el
   * `modelo-contrato/resolver` de CA (QA 14-12). No guarda nada.
   */
  async resolverClausula(expedienteId: string, cuerpoHtml: string, user: UsuarioActual) {
    const expediente = await this.acceso.assert(expedienteId, user);
    const estado = await this.leerEstado(this.prisma, expediente);
    const ctx = await this.contextoDocumentos(this.prisma, expediente, estado);
    return {
      cuerpoHtml: renderizarPildoras(cuerpoHtml, valoresClausulasDirecta(ctx), 'RESOLVER'),
    };
  }

  async leerEstado(db: Prisma.TransactionClient, expediente: ExpedienteDirecta) {
    const expedienteId = expediente.id;
    const [config, invitados, presupuesto, documentos] = await Promise.all([
      db.contratacionDirecta.findUnique({ where: { expedienteId } }),
      db.contratacionDirectaInvitado.findMany({
        where: { expedienteId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      }),
      db.presupuestoItem.findMany({
        where: { expedienteId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      }),
      db.contratacionDirectaDocumento.findMany({
        where: { expedienteId, tipo: { in: [...DOCUMENTOS_FASE1] } },
        orderBy: { fechaGeneracion: 'desc' },
        select: documentoDirectaSelect,
      }),
    ]);
    const guardados = objeto(config?.modulos) as ModulosDirecta;
    const modulos: ModulosDirecta = Object.fromEntries(
      (Object.keys(REQUISITOS_FASE1) as ModuloDirecta[]).map((clave) => [
        clave,
        guardados[clave] ?? { estado: 'PENDIENTE', datos: {} },
      ]),
    );
    const comision = requiereComision(expediente);
    if (!comision) modulos['intervencion-comision'] = { estado: 'NO_APLICA', datos: {} };
    modulos['presupuesto-base'] = {
      estado: presupuesto.length ? 'COMPLETADO' : 'PENDIENTE',
      datos: {},
    };
    const vigente = (tipo: DocumentoFase1Directa, invitadoId: string | null = null) =>
      documentos.some(
        (doc) => doc.tipo === tipo && doc.invitadoId === invitadoId && !doc.estaDesactualizado,
      );
    const todosCompletos = Object.values(modulos).every(
      (modulo) => modulo.estado === 'COMPLETADO' || modulo.estado === 'NO_APLICA',
    );
    const comisionFavorable =
      !comision || modulos['intervencion-comision']?.datos.sentido === 'FAVORABLE';
    const cerrada = Boolean(config?.fase1CerradaAt);
    // Cerrar la Fase 1 marca el avance, pero la fase sigue editable (QA 14-12).
    const editable = !esTerminalCd(expediente.estatusProceso);
    let remision = false;
    if (editable && comision && modulos['actividades-previas']?.estado === 'COMPLETADO') {
      try {
        validarRemision(modulos['intervencion-comision']?.datos ?? {});
        remision = true;
      } catch (error) {
        if (!(error instanceof BadRequestException)) throw error;
      }
    }
    return {
      modulos: await conModelosRecaudo(db, modulos),
      invitados,
      documentos,
      cerrada,
      requiereComision: comision,
      aplicaCrs: aplicaCrs(expediente),
      requiereExclusividad: esExclusividad(expediente),
      tipoContratacion: expediente.modalidad.tipoContratacion,
      numeralCausal: expediente.numeralCausalProcedenciaCd,
      presupuesto: {
        // Subtotal sin IVA, IVA del 16 % y total con IVA (documentación, MM7).
        ...montosDesdeSubtotal(
          Number(
            presupuesto.reduce((suma, item) => suma.plus(item.totalItem), new Prisma.Decimal(0)),
          ),
        ),
        items: presupuesto.map((item) => ({
          id: item.id,
          descripcion: item.descripcionItem,
          unidad: item.unidadMedida,
          cantidad: Number(item.cantidadRequerida),
          precioUnitario: Number(item.precioUnitarioEstimado),
          partida: item.codigoPartida,
        })),
      },
      puede: {
        actividades: editable && modulos['actividades-previas']?.estado === 'COMPLETADO',
        puntoCuenta: editable && modulos['actividades-previas']?.estado === 'COMPLETADO',
        remision,
        opinion:
          editable &&
          comision &&
          modulos['intervencion-comision']?.estado === 'COMPLETADO' &&
          vigente('REMISION_COMISION'),
        condiciones:
          editable &&
          todosCompletos &&
          comisionFavorable &&
          Boolean(invitados.length) &&
          vigente('ACTIVIDADES_PREVIAS') &&
          (!comision || vigente('REMISION_COMISION')),
        acta: editable && vigente('CONDICIONES'),
        invitaciones: editable && vigente('CONDICIONES'),
        cerrar:
          editable &&
          !cerrada &&
          vigente('CONDICIONES') &&
          vigente('ACTA_INICIO') &&
          Boolean(invitados.length) &&
          invitados.every((invitado) => vigente('INVITACION', invitado.id)),
      },
    };
  }

  async guardarModulo(
    expedienteId: string,
    modulo: ModuloDirecta,
    estado: 'BORRADOR' | 'COMPLETADO',
    datos: DatosDirecta,
    user: UsuarioActual,
  ) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      const config = await this.configEditable(db, expediente);
      const modulos = objeto(config?.modulos) as ModulosDirecta;
      if (modulo !== 'actividades-previas') this.exigirActividades(modulos);
      if (modulo === 'presupuesto-base')
        throw new BadRequestException('El estado deriva de sus ítems');
      if (modulo === 'intervencion-comision' && !requiereComision(expediente)) {
        throw new ConflictException(
          'La intervención de la Comisión no aplica para este expediente',
        );
      }
      if (estado === 'COMPLETADO') {
        await validarModulo(db, expediente, modulos, modulo, datos);
        if (modulo === 'intervencion-comision') {
          const emitido = await db.contratacionDirectaDocumento.findFirst({
            where: { expedienteId, tipo: 'REMISION_COMISION', estaDesactualizado: false },
            select: { id: true },
          });
          const previo = objeto(modulos[modulo]?.datos);
          if (
            !emitido ||
            ['numeroRemision', 'fechaRemision', 'anexos'].some((clave) =>
              huboCambios(datos[clave], previo[clave]),
            )
          ) {
            throw new ConflictException(
              'Genere el oficio de remisión vigente antes de registrar la opinión',
            );
          }
        }
        await this.sincronizarFaseCompartida(db, expediente, modulo, datos, user.id);
      }
      if (
        modulo === 'modelo-contrato' &&
        estado === 'BORRADOR' &&
        Array.isArray(datos.clauses) &&
        datos.clauses.length
      ) {
        await validarModulo(db, expediente, modulos, modulo, datos);
      }
      // Como CA: las normativas sectoriales nuevas quedan en la biblioteca del ente (QA 14-12).
      if (modulo === 'aspectos-generales') {
        await registrarNormativasEnte(
          db,
          expediente.enteId,
          normativasPorLinea(datos.normativaComplementaria),
          user.id,
        );
      }
      const previo = modulos[modulo];
      const anterior = previo?.datos ?? {};
      if (previo?.estado === estado && !huboCambios(anterior, datos))
        return this.leerEstado(db, expediente);
      modulos[modulo] = { estado, datos };
      if (modulo === 'actividades-previas' && huboCambios(anterior, datos)) {
        for (const dependiente of ['intervencion-comision', 'acta-inicio-invitacion'] as const) {
          const guardado = modulos[dependiente];
          if (guardado?.estado === 'COMPLETADO')
            modulos[dependiente] = { ...guardado, estado: 'BORRADOR' };
        }
      }
      const modulosJson = modulos as Prisma.InputJsonObject;
      await db.contratacionDirecta.upsert({
        where: { expedienteId },
        create: { expedienteId, modulos: modulosJson, updatedBy: user.id },
        update: { modulos: modulosJson, updatedBy: user.id },
      });
      const invalidados: DocumentoFase1Directa[] = ['CONDICIONES', 'ACTA_INICIO', 'INVITACION'];
      if (modulo === 'actividades-previas')
        invalidados.push(
          'ACTIVIDADES_PREVIAS',
          'PUNTO_CUENTA',
          'REMISION_COMISION',
          'OPINION_COMISION',
        );
      if (modulo === 'intervencion-comision') invalidados.push('OPINION_COMISION');
      if (
        modulo === 'intervencion-comision' &&
        ['numeroRemision', 'fechaRemision', 'anexos'].some((clave) =>
          huboCambios(datos[clave], anterior[clave]),
        )
      )
        invalidados.push('REMISION_COMISION');
      await this.invalidar(db, expedienteId, invalidados);
      return this.respuesta(db, expediente, config);
    });
  }

  /**
   * Estado de la Fase 1 tras un cambio. Con la fase ya cerrada, el cambio deja además
   * desactualizados los documentos de las fases siguientes (QA 14-12).
   */
  private async respuesta(
    db: Prisma.TransactionClient,
    expediente: ExpedienteDirecta,
    config: { fase1CerradaAt: Date | null } | null,
  ) {
    const fasesDesactualizadas = config?.fase1CerradaAt
      ? await invalidarFasesPosteriores(db, expediente.id, 1)
      : [];
    return { ...(await this.leerEstado(db, expediente)), fasesDesactualizadas };
  }

  async guardarInvitado(
    expedienteId: string,
    id: string | null,
    datos: DatosDirecta,
    user: UsuarioActual,
  ) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      const config = await this.configEditable(db, expediente);
      this.exigirActividades(objeto(config?.modulos) as ModulosDirecta);
      const rif = normalizarRif(texto(datos, 'rif', 20));
      const correo = texto(datos, 'correo', 150);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo))
        throw new BadRequestException('El correo no es válido');
      const sinConflicto = indicador(datos, 'sinConflicto');
      if (!sinConflicto)
        throw new BadRequestException('Debe certificar la ausencia de conflicto de interés');
      const soporteId = await exigirArchivo(db, expedienteId, datos, 'soporteId', 'CONFLICTO');
      let proveedorId = textoOpcional(datos, 'proveedorId', 64) ?? null;
      if (proveedorId) {
        const proveedor = await db.proveedor.findFirst({
          where: { id: proveedorId, enteId: expediente.enteId, deletedAt: null },
          select: { rif: true },
        });
        if (!proveedor || normalizarRif(proveedor.rif) !== rif) {
          throw new BadRequestException(
            'El proveedor seleccionado debe pertenecer al ente y corresponder al RIF',
          );
        }
      }
      const otro = await db.contratacionDirectaInvitado.findUnique({
        where: { expedienteId_rif: { expedienteId, rif } },
      });
      if (otro && (id ? otro.id !== id : !otro.deletedAt)) {
        throw new ConflictException('El RIF ya fue registrado en este expediente');
      }
      if (!id && config?.fase2CerradaAt) {
        throw new ConflictException(
          'La evaluación de la Fase 2 ya finalizó: no se pueden agregar invitados.',
        );
      }
      const actual = id ? await this.exigirInvitado(db, expedienteId, id) : null;
      if (actual && actual.estadoRecepcion !== 'PENDIENTE' && actual.rif !== rif) {
        throw new ConflictException(
          'El invitado ya tiene la recepción registrada en la Fase 2: no se puede cambiar su RIF.',
        );
      }
      const razonSocial = texto(datos, 'razonSocial', 255);
      const representante = texto(datos, 'representante', 255);
      const capacidadEspecial = texto(datos, 'capacidadEspecial');
      const justificacion = texto(datos, 'justificacion');
      // Al editar sin proveedor elegido se conserva el que ya tenía, si es del mismo RIF.
      if (!proveedorId && actual?.proveedorId && actual.rif === rif)
        proveedorId = actual.proveedorId;
      let registroProveedor: { id: string; yaExistia: boolean } | null = null;
      if (!proveedorId) {
        registroProveedor = await registrarProveedorInvitado(db, {
          enteId: expediente.enteId,
          rif,
          nombre: razonSocial,
          representante,
          correo,
          userId: user.id,
        });
        proveedorId = registroProveedor.id;
      }
      const data = {
        proveedorId,
        rif,
        correo,
        sinConflicto,
        soporteId,
        razonSocial,
        representante,
        capacidadEspecial,
        justificacion,
        updatedBy: user.id,
      };
      if (id) {
        await db.contratacionDirectaInvitado.update({ where: { id }, data });
      } else if (otro) {
        await db.contratacionDirectaInvitado.update({
          where: { id: otro.id },
          data: { ...data, deletedAt: null },
        });
      } else {
        await db.contratacionDirectaInvitado.create({ data: { ...data, expedienteId } });
      }
      await this.invalidar(db, expedienteId, LEEN_INVITADOS);
      return { ...(await this.respuesta(db, expediente, config)), registroProveedor };
    });
  }

  async eliminarInvitado(expedienteId: string, id: string, user: UsuarioActual) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      const config = await this.configEditable(db, expediente);
      const invitado = await this.exigirInvitado(db, expedienteId, id);
      if (invitado.estadoRecepcion !== 'PENDIENTE') {
        throw new ConflictException(
          'El invitado ya tiene la recepción registrada en la Fase 2: no se puede quitar.',
        );
      }
      await db.contratacionDirectaInvitado.update({
        where: { id },
        data: { deletedAt: new Date(), updatedBy: user.id },
      });
      await this.invalidar(db, expedienteId, LEEN_INVITADOS);
      return this.respuesta(db, expediente, config);
    });
  }

  async guardarPresupuesto(
    expedienteId: string,
    id: string | null,
    datos: DatosDirecta | null,
    user: UsuarioActual,
  ) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      const config = await this.configEditable(db, expediente);
      this.exigirActividades(objeto(config?.modulos) as ModulosDirecta);
      const ofertas = await db.contratacionDirectaInvitado.count({
        where: { expedienteId, deletedAt: null, estadoRecepcion: 'RECIBIDA' },
      });
      if (ofertas) {
        throw new ConflictException(
          'Ya hay ofertas registradas en la Fase 2: el presupuesto no se puede cambiar.',
        );
      }
      if (id) {
        const item = await db.presupuestoItem.findFirst({
          where: { id, expedienteId, deletedAt: null },
          select: { id: true },
        });
        if (!item) throw new NotFoundException('Ítem de presupuesto no encontrado');
      }
      if (!datos && id) {
        await db.presupuestoItem.update({ where: { id }, data: { deletedAt: new Date() } });
      } else if (datos) {
        const cantidadRequerida = new Prisma.Decimal(
          numero(datos, 'cantidad', 0.01, 99_999_999.99),
        ).toDecimalPlaces(2);
        const precioUnitarioEstimado = new Prisma.Decimal(
          numero(datos, 'precioUnitario', 0.01, 9_999_999_999_999.99),
        ).toDecimalPlaces(2);
        const totalItem = cantidadRequerida.mul(precioUnitarioEstimado).toDecimalPlaces(2);
        if (totalItem.gt('9999999999999.99') || totalItem.lte(0)) {
          throw new BadRequestException(
            'El total del ítem supera el monto permitido o es menor a un céntimo',
          );
        }
        const data = {
          descripcionItem: texto(datos, 'descripcion', 255),
          unidadMedida: texto(datos, 'unidad', 50),
          codigoPartida: texto(datos, 'partida', 50),
          cantidadRequerida,
          precioUnitarioEstimado,
          totalItem,
        };
        if (id) await db.presupuestoItem.update({ where: { id }, data });
        else await db.presupuestoItem.create({ data: { ...data, expedienteId } });
      }
      const total =
        (
          await db.presupuestoItem.aggregate({
            where: { expedienteId, deletedAt: null },
            _sum: { totalItem: true },
          })
        )._sum.totalItem ?? new Prisma.Decimal(0);
      if (total.gt('9999999999999.99'))
        throw new BadRequestException('El presupuesto supera el monto acumulado permitido');
      await db.expedienteContratacion.update({
        where: { id: expedienteId },
        data: { totalPresupuesto: total, updatedBy: user.id },
      });
      await this.invalidar(db, expedienteId, LEEN_PRESUPUESTO);
      return this.respuesta(db, expediente, config);
    });
  }

  async generar(
    expedienteId: string,
    tipo: DocumentoFase1Directa,
    invitadoId: string | undefined,
    user: UsuarioActual,
  ) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      await this.configEditable(db, expediente);
      const estado = await this.leerEstado(db, expediente);
      const permitido = {
        ACTIVIDADES_PREVIAS: estado.puede.actividades,
        PUNTO_CUENTA: estado.puede.puntoCuenta,
        REMISION_COMISION: estado.puede.remision,
        OPINION_COMISION: estado.puede.opinion,
        CONDICIONES: estado.puede.condiciones,
        ACTA_INICIO: estado.puede.acta,
        INVITACION: estado.puede.invitaciones,
      }[tipo];
      if (!permitido)
        throw new ConflictException('Complete los requisitos previos para generar este documento');
      const invitado =
        tipo === 'INVITACION' ? estado.invitados.find((i) => i.id === invitadoId) : undefined;
      if (tipo === 'INVITACION' && !invitado) throw new NotFoundException('Invitado no encontrado');
      const contenido = await this.armarDocumento(db, expediente, estado, tipo, invitado);
      await guardarDocumentoDirecta(db, {
        expedienteId,
        tipo,
        invitadoId: invitado?.id,
        contenido,
        createdBy: user.id,
        nombre: `${tipo.toLowerCase()}-${expediente.codigoNomenclatura}${invitado ? `-${invitado.rif}` : ''}.docx`,
      });
      return this.leerEstado(db, expediente);
    });
  }

  /** Las invitaciones vigentes de todos los proveedores, un Word por cada uno, en un ZIP. */
  async invitacionesZip(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.acceso.assert(expedienteId, user);
    const estado = await this.leerEstado(this.prisma, expediente);
    const invitaciones = await this.prisma.contratacionDirectaDocumento.findMany({
      where: { expedienteId, tipo: 'INVITACION', estaDesactualizado: false },
      select: { invitadoId: true, nombre: true, contenido: true },
    });
    if (
      !estado.invitados.length ||
      !estado.invitados.every((invitado) => invitaciones.some((d) => d.invitadoId === invitado.id))
    ) {
      throw new ConflictException('Genere las invitaciones vigentes de todos los proveedores');
    }
    const zip = new PizZip();
    for (const invitacion of invitaciones) {
      zip.file(invitacion.nombre.replace(/[\\/]/g, '-'), invitacion.contenido);
    }
    return {
      contenido: zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }),
      nombre: `invitaciones-${expediente.codigoNomenclatura}.zip`,
    };
  }

  async condicionesZip(expedienteId: string, user: UsuarioActual) {
    // Solo verifica el acceso: el ZIP se arma con lo guardado del expediente.
    const expediente = await this.acceso.assert(expedienteId, user);
    const [config, condiciones] = await Promise.all([
      this.prisma.contratacionDirecta.findUnique({
        where: { expedienteId },
        select: { modulos: true },
      }),
      this.prisma.contratacionDirectaDocumento.findFirst({
        where: { expedienteId, tipo: 'CONDICIONES', estaDesactualizado: false },
        select: { nombre: true, contenido: true },
      }),
    ]);
    if (!condiciones || !config)
      throw new ConflictException(
        'Genere las Condiciones vigentes antes de bajar el expediente documental',
      );
    const modulos = objeto(config.modulos) as ModulosDirecta;
    const especificaciones = texto(
      modulos['especificaciones-tecnicas']?.datos ?? {},
      'archivoId',
      64,
    );
    const recaudos = leerCriterios(modulos['calificacion-legal']?.datos ?? {}).flatMap((c) =>
      c.activo && c.soporteId ? [c.soporteId] : [],
    );
    const archivos = await this.prisma.contratacionDirectaArchivo.findMany({
      where: { expedienteId, id: { in: [especificaciones, ...recaudos] } },
      select: { id: true, uso: true, nombre: true, contenido: true },
    });
    const zip = new PizZip();
    zip.file(condiciones.nombre.replace(/[\\/]/g, '-'), condiciones.contenido);
    // OBS-96: cada anexo con su nombre original; solo se numera si dos se llaman igual.
    const orden = [especificaciones, ...recaudos];
    archivos.sort((a, b) => orden.indexOf(a.id) - orden.indexOf(b.id));
    const usados = new Set<string>();
    for (const archivo of archivos) {
      const original = nombreArchivoUtf8(archivo.nombre).replace(/[\\/]/g, '-');
      const punto = original.lastIndexOf('.');
      const [base, extension] =
        punto > 0 ? [original.slice(0, punto), original.slice(punto)] : [original, ''];
      let nombre = original;
      for (let n = 2; usados.has(nombre.toLocaleLowerCase()); n++) {
        nombre = `${base} (${n})${extension}`;
      }
      usados.add(nombre.toLocaleLowerCase());
      zip.file(`anexos/${nombre}`, archivo.contenido);
    }
    return {
      contenido: zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }),
      nombre: `condiciones-y-anexos-${expediente.codigoNomenclatura}.zip`,
    };
  }

  async cerrar(expedienteId: string, user: UsuarioActual) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      const config = await this.configEditable(db, expediente);
      if (config?.fase1CerradaAt) return this.leerEstado(db, expediente);
      if (!(await this.leerEstado(db, expediente)).puede.cerrar || !config) {
        throw new ConflictException(
          'Emita Condiciones, Acta de Inicio e invitaciones vigentes antes de cerrar la Fase 1',
        );
      }
      await db.contratacionDirecta.update({
        where: { expedienteId },
        data: { fase1CerradaAt: new Date(), updatedBy: user.id },
      });
      await db.fasePreparatoria.updateMany({
        where: { expedienteId },
        data: { phaseComplete: true, updatedBy: user.id },
      });
      await db.expedienteContratacion.update({
        where: { id: expedienteId },
        data: { estatusProceso: 'PUBLICADO', updatedBy: user.id },
      });
      return this.leerEstado(db, expediente);
    });
  }

  async configEditable(db: Prisma.TransactionClient, expediente: ExpedienteDirecta) {
    const config = await db.contratacionDirecta.findUnique({
      where: { expedienteId: expediente.id },
    });
    if (esTerminalCd(expediente.estatusProceso)) {
      throw new ConflictException('Este expediente no se puede modificar en la Fase 1');
    }
    return config;
  }

  async exigirInvitado(db: Prisma.TransactionClient, expedienteId: string, id: string) {
    const invitado = await db.contratacionDirectaInvitado.findFirst({
      where: { id, expedienteId, deletedAt: null },
    });
    if (!invitado) throw new NotFoundException('Invitado no encontrado en el expediente');
    return invitado;
  }

  private exigirActividades(modulos: ModulosDirecta) {
    if (modulos['actividades-previas']?.estado !== 'COMPLETADO') {
      throw new ConflictException('Complete Actividades Previas para continuar');
    }
  }

  private invalidar(
    db: Prisma.TransactionClient,
    expedienteId: string,
    tipos: DocumentoFase1Directa[],
  ) {
    return db.contratacionDirectaDocumento.updateMany({
      where: { expedienteId, tipo: { in: tipos }, estaDesactualizado: false },
      data: { estaDesactualizado: true },
    });
  }

  private async sincronizarFaseCompartida(
    db: Prisma.TransactionClient,
    expediente: ExpedienteDirecta,
    modulo: ModuloDirecta,
    datos: DatosDirecta,
    userId: string,
  ) {
    let data: Prisma.FasePreparatoriaUncheckedUpdateInput = {};
    if (modulo === 'modelo-contrato') {
      data = {
        modeloContratoData: { clauses: datos.clauses } as Prisma.InputJsonObject,
        estadoModeloContrato: 'COMPLETADO',
      };
    } else if (modulo === 'actividades-previas') {
      data = {
        justificacionNecesidadContratacion: texto(datos, 'necesidad'),
        justificacionVentajas: texto(datos, 'ventajas'),
        detallesTecnicosCalidad: texto(datos, 'caracteristicas'),
        fecEstudioMercado: new Date(fecha(datos, 'fechaEstudioMercado')),
        numCertificacionPresupuestaria: texto(datos, 'certificacionPresupuestaria', 100),
        estadoActividadesPrevias: 'COMPLETADO',
      };
    } else if (modulo === 'acta-inicio-invitacion') {
      data = {
        fechaActaInicio: new Date(fecha(datos, 'fechaActa')),
        diasValidezOferta: numero(datos, 'diasValidezOferta', 1, 365, true),
        horaActoRecepAper: texto(datos, 'horaCierreOfertas', 5),
      };
    } else if (modulo === 'aspectos-generales') {
      const laboral = indicador(datos, 'requiereGarantiaLaboral');
      const civil = indicador(datos, 'polizaResponsabilidadCivil');
      const anticipo = indicador(datos, 'anticipoContrato');
      data = {
        autoridadAclaratorias: texto(datos, 'autoridadAclaratorias', 255),
        normativaLegal: textoOpcional(datos, 'normativaComplementaria') ?? null,
        monedaDiferente: indicador(datos, 'monedaDiferente'),
        nomMonedaExtranjera: textoOpcional(datos, 'moneda', 100) ?? null,
        idiomaDiferente: indicador(datos, 'idiomaDiferente'),
        nomIdiomaDiferente: textoOpcional(datos, 'idioma', 100) ?? null,
        porcentajeResponsabilidadSocial: aplicaCrs(expediente) ? porcentajeCrs(datos) : null,
        unidadRespCumplimientoCrs: textoOpcional(datos, 'unidadCrs', 255) ?? null,
        modalidadCrs: textoOpcional(datos, 'modalidadCrs', 255) ?? null,
        formaCumplimientoCrs: textoOpcional(datos, 'formaCrs') ?? null,
        porcentajeFielCumplimiento: numero(datos, 'porcentajeFielCumplimiento', 20, 100),
        retencionFielCumplimiento: indicador(datos, 'retencionFielCumplimiento'),
        porcentajeMantenimientoOferta: indicador(datos, 'requiereMantenimiento')
          ? numero(datos, 'porcentajeMantenimiento', 1.5, 2.5)
          : null,
        requiereGarantiaLaboral: laboral,
        porcentajeGarantiaLaboral: laboral
          ? numero(datos, 'porcentajeGarantiaLaboral', 1, 10)
          : null,
        retencionFianzaLaboral: laboral && indicador(datos, 'retencionFianzaLaboral'),
        polizaResponsabilidadCivil: civil,
        porcentajeResponsabilidadCivil: civil
          ? numero(datos, 'porcentajeResponsabilidadCivil', 0, 100)
          : null,
        montoResponsabilidadCivilBs: civil
          ? numero(datos, 'montoResponsabilidadCivilBs', 0.01, 999_999_999_999_999)
          : null,
        anticipoContrato: anticipo,
        porcentajeAnticipo: anticipo ? numero(datos, 'porcentajeAnticipo', 1, 50) : null,
        estadoAspectosGenerales: 'COMPLETADO',
      };
    } else return;
    const expedienteId = expediente.id;
    await db.fasePreparatoria.upsert({
      where: { expedienteId },
      create: {
        ...(data as Prisma.FasePreparatoriaUncheckedCreateInput),
        expedienteId,
        updatedBy: userId,
        createdBy: userId,
      },
      update: { ...data, updatedBy: userId },
    });
  }

  /** Llena la plantilla de documentación del documento pedido. */
  private async armarDocumento(
    db: Prisma.TransactionClient,
    expediente: ExpedienteDirecta,
    estado: EstadoDirecta,
    tipo: DocumentoFase1Directa,
    invitado?: Invitado,
  ): Promise<Buffer> {
    const ctx = await this.contextoDocumentos(db, expediente, estado);
    const datos = {
      ACTIVIDADES_PREVIAS: () => datosActividadesPrevias(ctx),
      PUNTO_CUENTA: () => datosPuntoCuenta(ctx),
      REMISION_COMISION: () => datosRemisionComision(ctx),
      OPINION_COMISION: () => datosOpinionComision(ctx),
      CONDICIONES: () => datosCondiciones(ctx),
      ACTA_INICIO: () => datosActaInicio(ctx),
      INVITACION: () => datosInvitacion(ctx, invitado!),
    }[tipo]();
    // En Actividades Previas cada dato es una fila: la que no aplica se quita completa.
    return renderizarPlantillaDirecta(PLANTILLAS[tipo], datos, {
      quitarFilasVacias: tipo === 'ACTIVIDADES_PREVIAS',
    });
  }

  /** Todo lo que leen las plantillas de la Fase 1, en una sola consulta. */
  private async contextoDocumentos(
    db: Prisma.TransactionClient,
    expediente: ExpedienteDirecta,
    estado: EstadoDirecta,
  ): Promise<ContextoFase1> {
    const datos = await db.expedienteContratacion.findUnique({
      where: { id: expediente.id },
      select: {
        autoridadFirmaComoDelegado: true,
        ente: {
          select: { nombre: true, rif: true, ciudad: true, organoAdscripcion: true, siglas: true },
        },
        autoridad: true,
        unidadUsuaria: true,
        unidadContratante: true,
        comision: { select: { miembros: { where: { deletedAt: null } } } },
        fasePreparatoria: true,
      },
    });
    const uu = datos?.unidadUsuaria;
    const uc = datos?.unidadContratante;
    return {
      expediente: {
        codigoNomenclatura: expediente.codigoNomenclatura,
        descripcionObjeto: expediente.descripcionObjeto,
        numeralCausal: expediente.numeralCausalProcedenciaCd,
        tipoContratacion: expediente.modalidad.tipoContratacion,
        valorUcauBase: Number(expediente.modalidad.valorUcauBase),
        // Valor en Bs. de 1 UCAU; en expedientes viejos se obtiene de los montos de la Fase 0.
        valorUcau: valorUnitarioUcau(expediente.modalidad) || null,
        montoEstimadoBs: Number(expediente.modalidad.montoEstimadoBs),
        firmaComoDelegado: Boolean(datos?.autoridadFirmaComoDelegado),
      },
      ente: {
        nombre: datos?.ente.nombre ?? null,
        rif: datos?.ente.rif ?? null,
        ciudad: datos?.ente.ciudad ?? null,
        organoAdscripcion: datos?.ente.organoAdscripcion ?? null,
        siglas: datos?.ente.siglas ?? null,
      },
      autoridad: datos?.autoridad ?? null,
      unidadUsuaria: uu
        ? {
            nombre: uu.nombreUnidadUsuaria,
            responsable: uu.nombreResponsableUnidadUsuaria,
            cargo: uu.cargoResponsableUnidadUsuaria,
          }
        : null,
      unidadContratante: uc
        ? {
            nombre: uc.nombreUnidadContratante,
            responsable: uc.nombreResponsableUnidadContratante || uc.nombreResponsableUnidad,
            cedula: uc.cedulaResponsableUnidadContratante,
            cargo: uc.cargoResponsable,
            designacion: uc.datosDesignacionUnidadContratante,
          }
        : null,
      miembrosComision: (datos?.comision?.miembros ?? []).map((m) => ({
        nombre: m.nombreCompletoMiembro,
        cedula: m.cedulaMiembro,
        tipo: m.tipoMiembro,
        area: m.areaRepresentacion,
      })),
      modulos: estado.modulos,
      invitados: estado.invitados,
      presupuesto: estado.presupuesto.items,
      requiereComision: estado.requiereComision,
      aplicaCrs: estado.aplicaCrs,
      requiereExclusividad: estado.requiereExclusividad,
      fasePreparatoria: (datos?.fasePreparatoria as Record<string, unknown> | null) ?? null,
    };
  }
}
