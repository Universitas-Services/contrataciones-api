import { validateSync } from 'class-validator';
import { CreateExpedienteConcursoCerradoDto } from './create-expediente-concurso-cerrado.dto';
import { CreateExpedienteConsultaPreciosDto } from './create-expediente-consulta-precios.dto';
import { CreateExpedienteContratacionDirectaDto } from './create-expediente-contratacion-directa.dto';
import { CreateExpedienteDraftDto } from './create-expediente-draft.dto';
import { CreateExpedienteModalidadExcluidaDto } from './create-expediente-modalidad-excluida.dto';
import { CreateExpedienteContratacionDto } from './create-expediente.dto';
import { UpdateExpedienteGeneralDto } from './update-expediente-general.dto';

describe.each([
  CreateExpedienteDraftDto,
  CreateExpedienteConcursoCerradoDto,
  CreateExpedienteConsultaPreciosDto,
  CreateExpedienteContratacionDirectaDto,
  CreateExpedienteModalidadExcluidaDto,
  CreateExpedienteContratacionDto,
  UpdateExpedienteGeneralDto,
])('tope del objeto en %p', (Dto) => {
  const errores = (largo: number) =>
    validateSync(Object.assign(new Dto(), { descripcionObjeto: 'a'.repeat(largo) })).find(
      (e) => e.property === 'descripcionObjeto',
    )?.constraints;

  it('admite 5.000 caracteres y rechaza 5.001', () => {
    expect(errores(5000)).toBeUndefined();
    expect(errores(5001)).toEqual({
      maxLength: 'El objeto de la contratación admite hasta 5.000 caracteres',
    });
  });
});
