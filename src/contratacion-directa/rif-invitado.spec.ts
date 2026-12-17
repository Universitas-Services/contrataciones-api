import { BadRequestException } from '@nestjs/common';
import { normalizarRif, rifNormalizado } from './contratacion-directa.reglas';

/** QA 16-12: el RIF del invitado sigue la misma regla que el campo del front. */
describe('RIF del invitado de CD', () => {
  it('acepta letra, 7 u 8 dígitos y verificador, con o sin guiones', () => {
    expect(normalizarRif('J-12345678-9')).toBe('J-12345678-9');
    expect(normalizarRif('j123456789')).toBe('J-12345678-9');
    expect(normalizarRif('G-1234567-0')).toBe('G-1234567-0');
    expect(normalizarRif('V.12.345.678-9')).toBe('V-12345678-9');
  });

  it('rechaza menos o más dígitos y letras que no son de RIF, con un mensaje claro', () => {
    for (const rif of ['J-123456-7', 'J-123456789-0', 'X-12345678-9', 'J-1234567A-9', ''])
      expect(() => normalizarRif(rif)).toThrow(BadRequestException);
    expect(() => normalizarRif('J-123')).toThrow('7 u 8 dígitos y el dígito verificador');
  });

  it('un RIF del registro con otro formato no lanza: solo no coincide', () => {
    expect(rifNormalizado('J-123456789-01')).toBeNull();
    expect(rifNormalizado(null)).toBeNull();
  });
});
