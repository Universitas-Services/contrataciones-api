import { ModalidadesExcluidasModule } from './modalidades-excluidas/modalidades-excluidas.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { PrismaModule } from './database/prisma.module';
import { AuthModule } from './auth/auth.module';
import { EntesModule } from './entes/entes.module';
import { StorageModule } from './storage/storage.module';
import { ManualesModule } from './manuales/manuales.module';
import { SupervisoresModule } from './supervisores/supervisores.module';
import { AuditInterceptor } from './common/interceptors/audit.interceptor';
import { ProveedoresModule } from './proveedores/proveedores.module';
import { MaximaAutoridadModule } from './maxima-autoridad/maxima-autoridad.module';
import { UnidadUsuariaModule } from './unidad-usuaria/unidad-usuaria.module';
import { UnidadContratanteModule } from './unidad-contratante/unidad-contratante.module';
import { ComisionContratacionesModule } from './comision-contrataciones/comision-contrataciones.module';
import { ModalidadContratacionModule } from './modalidad-contratacion/modalidad-contratacion.module';
import { ExpedienteContratacionModule } from './expediente-contratacion/expediente-contratacion.module';
import { CronogramaExpedienteModule } from './cronograma-expediente/cronograma-expediente.module';
import { EmailModule } from './email/email.module';
import { AdquirentePliegoModule } from './adquiriente-pliego/adquiriente-pliego.module';
import { DirectorioActoresModule } from './directorio-actores/directorio-actores.module';
import { FasePreparatoriaModule } from './fase-preparatoria/fase-preparatoria.module';
import { PresupuestoItemModule } from './presupuesto-item/presupuesto-item.module';
import { GeneradorDocumentosModule } from './generador-documentos/generador-documentos.module';
import { OfertaPresentadaModule } from './oferta-presentada/oferta-presentada.module';
import { EvaluacionFase3Module } from './evaluacion-fase3/evaluacion-fase3.module';
import { SoporteModule } from './soporte/soporte.module';
import { AdjudicacionModule } from './adjudicacion/adjudicacion.module';
import { ContratoFormalizadoModule } from './contrato-formalizado/contrato-formalizado.module';
import { CronogramaEnteModule } from './cronograma-ente/cronograma-ente.module';
import { CommonModule } from './common/common.module';
import { Fase1Module } from './fase1/fase1.module';
import { CuentasBancariasModule } from './cuentas-bancarias/cuentas-bancarias.module';
import { FormalizacionFase4Module } from './formalizacion-fase4/formalizacion-fase4.module';
import { BibliotecaModule } from './biblioteca/biblioteca.module';
import { BibliotecaContratacionesModule } from './biblioteca-contrataciones/biblioteca-contrataciones.module';
import { DocumentosEjemploModule } from './documentos-ejemplo/documentos-ejemplo.module';
import { ComplianceModule } from './compliance/compliance.module';
import { ContratacionDirectaModule } from './contratacion-directa/contratacion-directa.module';
import { Fase3DirectaModule } from './contratacion-directa/fase3.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    ScheduleModule.forRoot(),
    PrismaModule,
    CommonModule,
    StorageModule,
    AuthModule,
    EntesModule,
    ManualesModule,
    SupervisoresModule,
    ProveedoresModule,
    MaximaAutoridadModule,
    UnidadUsuariaModule,
    UnidadContratanteModule,
    ComisionContratacionesModule,
    ModalidadContratacionModule,
    ExpedienteContratacionModule,
    CronogramaExpedienteModule,
    CronogramaEnteModule,
    AdquirentePliegoModule,
    EmailModule,
    DirectorioActoresModule,
    FasePreparatoriaModule,
    Fase1Module,
    CuentasBancariasModule,
    BibliotecaModule,
    BibliotecaContratacionesModule,
    FormalizacionFase4Module,
    DocumentosEjemploModule,
    ComplianceModule,
    ContratacionDirectaModule,
    ModalidadesExcluidasModule,
    Fase3DirectaModule,
    PresupuestoItemModule,
    GeneradorDocumentosModule,
    OfertaPresentadaModule,
    EvaluacionFase3Module,
    SoporteModule,
    AdjudicacionModule,
    ContratoFormalizadoModule,
  ],

  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
  ],
})
export class AppModule {}
