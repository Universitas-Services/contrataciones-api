import { ConflictException, NotFoundException } from '@nestjs/common';
import { ModalidadSeleccion } from '@prisma/client';
import { AdjudicacionService } from '../../adjudicacion/adjudicacion.service';
import { ContratoFormalizadoService } from '../../contrato-formalizado/contrato-formalizado.service';
import { EvaluacionFase3Service } from '../../evaluacion-fase3/evaluacion-fase3.service';
import { GestionAdjudicacionService } from '../../evaluacion-fase3/gestion-adjudicacion/gestion-adjudicacion.service';
import { HubService } from '../../evaluacion-fase3/hub/hub.service';
import { FasePreparatoriaService } from '../../fase-preparatoria/fase-preparatoria.service';
import { EspecificacionesService } from '../../fase1/especificaciones.service';
import { Fase1Service } from '../../fase1/fase1.service';
import { FormalizacionFase4Service } from '../../formalizacion-fase4/formalizacion-fase4.service';
import { GeneradorDocumentosService } from '../../generador-documentos/generador-documentos.service';
import { OfertaPresentadaService } from '../../oferta-presentada/oferta-presentada.service';
import { PresupuestoItemService } from '../../presupuesto-item/presupuesto-item.service';
import { exigirNoExcluido } from './flujo-expediente.util';

const usuario = { id: 'operador', enteId: 'ente', rol: 'EJECUTOR' as const };
const expediente = {
  id: 'exp',
  enteId: usuario.enteId,
  modalidad: { modalidadSeleccion: 'MODALIDADES_EXCLUIDAS' as const },
};
const acceso = { assertAcceso: jest.fn().mockResolvedValue(expediente) } as never;
const db = {
  expedienteContratacion: {
    findFirst: jest.fn().mockResolvedValue(expediente),
    findUnique: jest.fn().mockResolvedValue(expediente),
  },
  adjudicacion: { findUnique: jest.fn().mockResolvedValue({ expediente }) },
  ofertaPresentada: { findFirst: jest.fn().mockResolvedValue({ expedienteId: expediente.id }) },
} as never;
const vacio = {} as never;

describe('Aislamiento de los expedientes de modalidades excluidas', () => {
  it('conserva el acceso de las demás modalidades a sus servicios existentes', () => {
    for (const modalidadSeleccion of Object.values(ModalidadSeleccion)) {
      if (modalidadSeleccion !== 'MODALIDADES_EXCLUIDAS')
        expect(() => exigirNoExcluido({ modalidad: { modalidadSeleccion } })).not.toThrow();
    }
  });

  it('no permite crear la preparación, editar un módulo, cargar adjuntos ni alterar el presupuesto desde concurso', async () => {
    const preparacion = new FasePreparatoriaService(db, acceso);
    const fase = new Fase1Service(db, acceso);
    const anexos = new EspecificacionesService(db, acceso, vacio);
    const presupuesto = new PresupuestoItemService(db, acceso);
    await expect(
      preparacion.upsertByExpedienteId('exp', vacio, usuario.id, usuario.enteId, usuario.rol),
    ).rejects.toThrow(ConflictException);
    await expect(fase.progreso('exp', usuario)).rejects.toThrow(ConflictException);
    await expect(fase.guardarBorrador('exp', 'actividades-previas', {}, usuario)).rejects.toThrow(
      ConflictException,
    );
    await expect(anexos.subir('exp', vacio, usuario)).rejects.toThrow(ConflictException);
    await expect(presupuesto.create('exp', vacio, usuario)).rejects.toThrow(ConflictException);
  });

  it('no acepta nuevas ofertas, cambios de las existentes ni informes del flujo de sobres', async () => {
    const ofertas = new OfertaPresentadaService(db, vacio);
    const evaluacion = new EvaluacionFase3Service(db);
    await expect(
      ofertas.create({ expedienteId: 'exp' } as never, usuario.id, usuario.enteId),
    ).rejects.toThrow(ConflictException);
    await expect(ofertas.remove('oferta', usuario.id, usuario.enteId)).rejects.toThrow(
      ConflictException,
    );
    await expect(
      evaluacion.upsertInforme('exp', vacio, usuario.id, usuario.enteId),
    ).rejects.toThrow(ConflictException);
  });

  it('filtra las modalidades con evaluación propia antes de iniciar una evaluación o acceder al centro de evaluación', async () => {
    const oferta = jest.fn().mockResolvedValue(null);
    const evaluacion = jest.fn().mockResolvedValue(null);
    const prisma = {
      ofertaPresentada: { findFirst: oferta },
      evaluacionResultados: { findFirst: evaluacion },
    } as never;
    const servicio = new EvaluacionFase3Service(prisma);
    const hub = new HubService(prisma, vacio, vacio, vacio);
    await expect(
      servicio.iniciarEvaluacion({ ofertaId: 'oferta' }, usuario.id, usuario.enteId),
    ).rejects.toThrow(NotFoundException);
    await expect(servicio.findOne('evaluacion', usuario.enteId)).rejects.toThrow(NotFoundException);
    await expect(hub.obtenerHub('evaluacion', usuario)).rejects.toThrow(NotFoundException);
    const filtro = {
      modalidad: {
        modalidadSeleccion: { notIn: ['ADJUDICACION_DIRECTA', 'MODALIDADES_EXCLUIDAS'] },
      },
    };
    expect(oferta.mock.calls[0][0].where.expediente).toMatchObject(filtro);
    for (const [query] of evaluacion.mock.calls)
      expect(query.where.oferta.expediente).toMatchObject(filtro);
  });

  it('impide adjudicar, contratar, cerrar o desellar fuera del flujo de la modalidad', async () => {
    const fase4 = new FormalizacionFase4Service(db, vacio);
    const gestion = new GestionAdjudicacionService(db, fase4);
    await expect(
      gestion.setCaracter('exp', { caracterAdjudicacion: 'PARCIAL' }, usuario),
    ).rejects.toThrow(ConflictException);
    await expect(fase4.cargarExpediente('exp', usuario)).rejects.toThrow(ConflictException);
    await expect(fase4.cerrarProcedimiento('exp', usuario)).rejects.toThrow(ConflictException);
    await expect(new AdjudicacionService(db).create('exp', vacio, usuario.id)).rejects.toThrow(
      ConflictException,
    );
    await expect(
      new ContratoFormalizadoService(db).create('exp', vacio, usuario.id),
    ).rejects.toThrow(ConflictException);
    await expect(
      new ContratoFormalizadoService(db).update('exp', vacio, usuario.id),
    ).rejects.toThrow(ConflictException);
  });

  it('restringe la generación de pliegos y actas a expedientes del flujo correspondiente', async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    const generador = new GeneradorDocumentosService(
      { expedienteContratacion: { findUnique } } as never,
      vacio,
      vacio,
    );
    await expect(generador.generarPliegoCondiciones('exp', usuario.id)).rejects.toThrow(
      NotFoundException,
    );
    await expect(generador.generarActaInicio('exp', usuario.id)).rejects.toThrow(NotFoundException);
    for (const [query] of findUnique.mock.calls)
      expect(query.where.modalidad.modalidadSeleccion.not).toBe('MODALIDADES_EXCLUIDAS');
  });
});
