import { Module } from '@nestjs/common';
import { PrismaModule } from '../database/prisma.module';
import { ContratacionDirectaModule } from './contratacion-directa.module';
import { Fase3DirectaController } from './fase3.controller';
import { Fase3DirectaService } from './fase3.service';

@Module({
  imports: [PrismaModule, ContratacionDirectaModule],
  controllers: [Fase3DirectaController],
  providers: [Fase3DirectaService],
})
export class Fase3DirectaModule {}
