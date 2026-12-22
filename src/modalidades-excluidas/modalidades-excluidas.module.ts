import { Module } from '@nestjs/common';
import { CronogramaEnteModule } from '../cronograma-ente/cronograma-ente.module';
import { ModalidadesExcluidasService } from './modalidades-excluidas.service';
import { ModalidadesExcluidasController } from './modalidades-excluidas.controller';

@Module({
  imports: [CronogramaEnteModule],
  controllers: [ModalidadesExcluidasController],
  providers: [ModalidadesExcluidasService],
})
export class ModalidadesExcluidasModule {}
