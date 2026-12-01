import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import PizZip from 'pizzip';
import { PrismaService } from '../database/prisma.service';
import type { UsuarioActual } from '../common/types/usuario-actual.type';
import { huboCambios } from '../fase1/invalidacion-documentos.util';
import { ContratacionDirectaAcceso, type ExpedienteDirecta } from './contratacion-directa.acceso';
import {
  DOCUMENTOS_FASE1,
  REQUISITOS_FASE1,
  aplicaCrs,
  assertFaseModificable,
  esExclusividad,
  exigirArchivo,
  fecha,
  indicador,
  leerCriterios,
  normalizarRif,
  numero,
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
import {
  crearDocxDirecta,
  crearPdfDirecta,
  documentoDirectaSelect,
  guardarDocumentoDirecta,
  type SeccionDirecta,
} from './contratacion-directa.documento';

const NOMBRES_DOCUMENTO: Record<DocumentoFase1Directa, string> = {
  ACTIVIDADES_PREVIAS: 'Requerimiento técnico y justificación de la Contratación Directa',
  REMISION_COMISION: 'Oficio de remisión a la Comisión de Contrataciones',
  CONDICIONES: 'Condiciones de la Contratación Directa',
  ACTA_INICIO: 'Acta de inicio de la Contratación Directa',
  INVITACION: 'Invitación y solicitud de oferta',
};

type EstadoDirecta = Awaited<ReturnType<Fase1DirectaService['leerEstado']>>;
type Invitado = EstadoDirecta['invitados'][number];

function resumenValor(valor: unknown): string {
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (typeof valor === 'number') return String(valor);
  if (typeof valor === 'string') return valor.replace(/<[^>]*>/g, '').trim();
  if (Array.isArray(valor)) return valor.map(resumenValor).filter(Boolean).join('; ');
  return Object.entries(objeto(valor))
    .filter(
      ([clave]) =>
        !['id', 'archivoId', 'soporteId', 'instanceId', 'activo', 'order', 'kind'].includes(clave),
    )
    .map(([, dato]) => resumenValor(dato))
    .filter(Boolean)
    .join(' · ');
}

function rotulo(campo: string) {
  const nombre = campo.replace(/([a-záéíóú])([A-Z])/g, '$1 $2').toLocaleLowerCase('es');
  return nombre.charAt(0).toLocaleUpperCase('es') + nombre.slice(1);
}

function datosEnDocumento(titulo: string, datos: DatosDirecta) {
  const lineas = Object.entries(datos).flatMap(([clave, valor]) => {
    if (/Id$/.test(clave)) return [];
    const detalle = resumenValor(valor);
    return detalle ? [`${rotulo(clave)}: ${detalle}`] : [];
  });
  return { titulo, lineas };
}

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
    const editable =
      !cerrada &&
      !['ANULADO', 'DESIERTO', 'ADJUDICADO', 'CONTRATADO'].includes(expediente.estatusProceso);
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
      modulos,
      invitados,
      documentos,
      cerrada,
      requiereComision: comision,
      aplicaCrs: aplicaCrs(expediente),
      requiereExclusividad: esExclusividad(expediente),
      tipoContratacion: expediente.modalidad.tipoContratacion,
      numeralCausal: expediente.numeralCausalProcedenciaCd,
      presupuesto: {
        total: Number(
          presupuesto.reduce((suma, item) => suma.plus(item.totalItem), new Prisma.Decimal(0)),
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
        remision,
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
        invalidados.push('ACTIVIDADES_PREVIAS', 'REMISION_COMISION');
      if (
        modulo === 'intervencion-comision' &&
        ['numeroRemision', 'fechaRemision', 'anexos'].some((clave) =>
          huboCambios(datos[clave], anterior[clave]),
        )
      )
        invalidados.push('REMISION_COMISION');
      await this.invalidar(db, expedienteId, invalidados);
      return this.leerEstado(db, expediente);
    });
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
      const proveedorId = textoOpcional(datos, 'proveedorId', 64) ?? null;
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
      const data = {
        proveedorId,
        rif,
        correo,
        sinConflicto,
        soporteId,
        razonSocial: texto(datos, 'razonSocial', 255),
        representante: texto(datos, 'representante', 255),
        capacidadEspecial: texto(datos, 'capacidadEspecial'),
        justificacion: texto(datos, 'justificacion'),
        updatedBy: user.id,
      };
      if (id) {
        await this.exigirInvitado(db, expedienteId, id);
        await db.contratacionDirectaInvitado.update({ where: { id }, data });
      } else if (otro) {
        await db.contratacionDirectaInvitado.update({
          where: { id: otro.id },
          data: { ...data, deletedAt: null },
        });
      } else {
        await db.contratacionDirectaInvitado.create({ data: { ...data, expedienteId } });
      }
      await this.invalidar(db, expedienteId, ['CONDICIONES', 'ACTA_INICIO', 'INVITACION']);
      return this.leerEstado(db, expediente);
    });
  }

  async eliminarInvitado(expedienteId: string, id: string, user: UsuarioActual) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      await this.configEditable(db, expediente);
      await this.exigirInvitado(db, expedienteId, id);
      await db.contratacionDirectaInvitado.update({
        where: { id },
        data: { deletedAt: new Date(), updatedBy: user.id },
      });
      await this.invalidar(db, expedienteId, ['CONDICIONES', 'ACTA_INICIO', 'INVITACION']);
      return this.leerEstado(db, expediente);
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
      await this.invalidar(db, expedienteId, ['CONDICIONES', 'ACTA_INICIO', 'INVITACION']);
      return this.leerEstado(db, expediente);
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
        REMISION_COMISION: estado.puede.remision,
        CONDICIONES: estado.puede.condiciones,
        ACTA_INICIO: estado.puede.acta,
        INVITACION: estado.puede.invitaciones,
      }[tipo];
      if (!permitido)
        throw new ConflictException('Complete los requisitos previos para generar este documento');
      const invitado =
        tipo === 'INVITACION' ? estado.invitados.find((i) => i.id === invitadoId) : undefined;
      if (tipo === 'INVITACION' && !invitado) throw new NotFoundException('Invitado no encontrado');
      const { titulo, secciones } = await this.armarDocumento(
        db,
        expediente,
        estado,
        tipo,
        invitado,
      );
      const contenido = invitado
        ? await crearPdfDirecta([{ titulo, secciones }])
        : crearDocxDirecta(titulo, secciones);
      await guardarDocumentoDirecta(db, {
        expedienteId,
        tipo,
        invitadoId: invitado?.id,
        contenido,
        createdBy: user.id,
        nombre: `${tipo.toLowerCase()}-${expediente.codigoNomenclatura}${invitado ? `-${invitado.rif}.pdf` : '.docx'}`,
        mimeType: invitado ? 'application/pdf' : undefined,
      });
      return this.leerEstado(db, expediente);
    });
  }

  async invitacionesPdf(expedienteId: string, user: UsuarioActual) {
    const expediente = await this.acceso.assert(expedienteId, user);
    const estado = await this.leerEstado(this.prisma, expediente);
    if (
      !estado.invitados.length ||
      !estado.invitados.every((invitado) =>
        estado.documentos.some(
          (doc) =>
            doc.tipo === 'INVITACION' && doc.invitadoId === invitado.id && !doc.estaDesactualizado,
        ),
      )
    ) {
      throw new ConflictException('Genere las invitaciones vigentes de todos los proveedores');
    }
    const hojas = await Promise.all(
      estado.invitados.map((invitado) =>
        this.armarDocumento(this.prisma, expediente, estado, 'INVITACION', invitado),
      ),
    );
    return {
      contenido: await crearPdfDirecta(hojas),
      nombre: `invitaciones-${expediente.codigoNomenclatura}.pdf`,
    };
  }

  async condicionesZip(expedienteId: string, user: UsuarioActual) {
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
    for (const archivo of archivos) {
      zip.file(
        `anexos/${archivo.uso.toLocaleLowerCase()}-${archivo.id}-${archivo.nombre}`,
        archivo.contenido,
      );
    }
    return {
      contenido: zip.generate({ type: 'nodebuffer', compression: 'DEFLATE' }),
      nombre: 'condiciones-y-anexos.zip',
    };
  }

  async cerrar(expedienteId: string, user: UsuarioActual) {
    return this.acceso.transaccion(expedienteId, user, async (db, expediente) => {
      const config = await this.configEditable(db, expediente);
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
    assertFaseModificable(config?.fase1CerradaAt, 1);
    if (['DESIERTO', 'ADJUDICADO', 'CONTRATADO'].includes(expediente.estatusProceso)) {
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
        porcentajeResponsabilidadSocial: aplicaCrs(expediente)
          ? numero(datos, 'porcentajeCrs', 1, 100)
          : null,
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

  private async armarDocumento(
    db: Prisma.TransactionClient,
    expediente: ExpedienteDirecta,
    estado: EstadoDirecta,
    tipo: DocumentoFase1Directa,
    invitado?: Invitado,
  ) {
    const datosExpediente = await db.expedienteContratacion.findUnique({
      where: { id: expediente.id },
      select: {
        ente: { select: { nombre: true, rif: true, ciudad: true } },
        autoridad: { select: { nombreCompletoAutoridad: true, cargoOficialAutoridad: true } },
        unidadUsuaria: {
          select: { nombreUnidadUsuaria: true, nombreResponsableUnidadUsuaria: true },
        },
        unidadContratante: {
          select: { nombreUnidadContratante: true, nombreResponsableUnidad: true },
        },
        comision: { select: { denominacionComision: true } },
      },
    });
    const ente = datosExpediente?.ente;
    const secciones: SeccionDirecta[] = [
      {
        titulo: ente?.nombre ?? 'Ente contratante',
        lineas: [
          `RIF: ${ente?.rif ?? ''}`,
          `Ciudad: ${ente?.ciudad ?? ''}`,
          `Expediente: ${expediente.codigoNomenclatura}`,
          `Objeto: ${expediente.descripcionObjeto}`,
          `Causal: ${expediente.causalProcedenciaCd ?? ''}`,
        ],
      },
    ];
    const actores = datosExpediente
      ? datosEnDocumento('Responsables', {
          maximaAutoridad: datosExpediente.autoridad
            ? `${datosExpediente.autoridad.nombreCompletoAutoridad}, ${datosExpediente.autoridad.cargoOficialAutoridad}`
            : '',
          unidadUsuaria: datosExpediente.unidadUsuaria
            ? `${datosExpediente.unidadUsuaria.nombreUnidadUsuaria}, ${datosExpediente.unidadUsuaria.nombreResponsableUnidadUsuaria}`
            : '',
          unidadContratante: datosExpediente.unidadContratante
            ? `${datosExpediente.unidadContratante.nombreUnidadContratante}, ${datosExpediente.unidadContratante.nombreResponsableUnidad}`
            : '',
          comision: datosExpediente.comision?.denominacionComision,
        })
      : null;
    if (actores?.lineas.length) secciones.push(actores);
    const modulos = estado.modulos;
    if (tipo === 'ACTIVIDADES_PREVIAS')
      secciones.push(
        datosEnDocumento('Justificación', modulos['actividades-previas']?.datos ?? {}),
      );
    if (tipo === 'REMISION_COMISION') {
      const comision = modulos['intervencion-comision']?.datos ?? {};
      secciones.push(
        datosEnDocumento('Remisión y anexos', {
          numeroRemision: comision.numeroRemision,
          fechaRemision: comision.fechaRemision,
          anexos: comision.anexos,
        }),
      );
    }
    if (tipo === 'CONDICIONES') {
      for (const [modulo, titulo] of Object.entries(REQUISITOS_FASE1)) {
        const dato = modulos[modulo as ModuloDirecta];
        if (dato?.estado === 'COMPLETADO') secciones.push(datosEnDocumento(titulo, dato.datos));
      }
      secciones.push({
        titulo: 'Presupuesto base',
        lineas: [
          ...estado.presupuesto.items.map(
            (item) =>
              `${item.descripcion} — ${item.cantidad} ${item.unidad} × Bs. ${item.precioUnitario} · Partida ${item.partida}`,
          ),
          `Total con tributos aplicables: Bs. ${estado.presupuesto.total}`,
        ],
      });
      const especificacion = texto(
        modulos['especificaciones-tecnicas']?.datos ?? {},
        'archivoId',
        64,
      );
      const archivo = await db.contratacionDirectaArchivo.findFirst({
        where: { id: especificacion, expedienteId: expediente.id },
        select: { nombre: true },
      });
      if (archivo) secciones.push({ titulo: 'Anexo técnico', lineas: [archivo.nombre] });
    }
    if (tipo === 'ACTA_INICIO' || tipo === 'INVITACION') {
      secciones.push(
        datosEnDocumento(
          'Formalidades, lapsos y lugar de recepción',
          modulos['acta-inicio-invitacion']?.datos ?? {},
        ),
      );
    }
    if (tipo === 'ACTA_INICIO') {
      secciones.push({
        titulo: 'Proveedores seleccionados',
        lineas: estado.invitados.map((i) => `${i.razonSocial} · ${i.rif}`),
      });
    }
    if (invitado)
      secciones.push({
        titulo: `Destinatario: ${invitado.razonSocial}`,
        lineas: [
          `RIF: ${invitado.rif}`,
          `Atención: ${invitado.representante}`,
          `Correo: ${invitado.correo}`,
          'Se solicita presentar oferta conforme a las Condiciones de la Contratación y al lapso indicado.',
        ],
      });
    return { titulo: NOMBRES_DOCUMENTO[tipo], secciones };
  }
}
