import { Module } from '@nestjs/common';
import { ContratacionDirectaAcceso } from './contratacion-directa.acceso';
import { ContratacionDirectaArchivos } from './contratacion-directa.archivos';
import { ContratacionDirectaController } from './contratacion-directa.controller';
import { Fase1DirectaService } from './fase1-directa.service';
import { Fase2DirectaService } from './fase2-directa.service';

@Module({
  controllers: [ContratacionDirectaController],
  providers: [
    ContratacionDirectaAcceso,
    ContratacionDirectaArchivos,
    Fase1DirectaService,
    Fase2DirectaService,
  ],
  exports: [ContratacionDirectaAcceso],
})
export class ContratacionDirectaModule {}
