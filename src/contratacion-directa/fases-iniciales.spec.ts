import type { Prisma as TipoPrisma } from '@prisma/client';
import { Prisma } from '@prisma/client';
import { tokenPermitido } from '../auth/token-subida';
import type { ExpedienteDirecta } from './contratacion-directa.acceso';
import { crearDocxDirecta, crearPdfDirecta } from './contratacion-directa.documento';
import {
  fecha,
  leerCriterios,
  porcentajeCrs,
  razonabilidadDirecta,
  requiereComision,
  validarModulo,
} from './contratacion-directa.reglas';
import PizZip from 'pizzip';
import { montosDesdeSubtotal } from './documentos/fase1-documentos.mapper';

const modelo = (valorUcauBase: number, comisionId: string | null = null) =>
  ({
    id: 'expediente',
    modalidad: { tipoContratacion: 'BIENES', valorUcauBase: new Prisma.Decimal(valorUcauBase) },
    comisionId,
  }) as ExpedienteDirecta;

describe('Contratación Directa — reglas de las fases iniciales', () => {
  const tx = {} as TipoPrisma.TransactionClient;
  const monto = (valor: string | number) => new Prisma.Decimal(valor);

  it('respeta el umbral existente de Fase 0 y la designación registrada', () => {
    expect(requiereComision(modelo(5000))).toBe(false);
    expect(requiereComision(modelo(5000.01))).toBe(true);
    expect(requiereComision(modelo(4000, 'designada'))).toBe(true);
  });

  it('usa importes y límites comparados sin redondear a favor del oferente', () => {
    const base = monto(1000);
    expect(razonabilidadDirecta(base, monto(1100), 10, 12.5, 30)).toEqual({
      cumple: true,
      desviacion: 10,
    });
    expect(razonabilidadDirecta(base, monto('1100.01'), 10, 12.5, 30).cumple).toBe(false);
    expect(razonabilidadDirecta(base, monto(850), 10, 12.51, 30).cumple).toBe(false);
    expect(razonabilidadDirecta(base, monto(850), 10, 12.5, 30.01).cumple).toBe(false);
  });

  it('la razonabilidad compara la oferta con IVA contra el total con IVA (ROC-2026-005)', () => {
    const presupuesto = montosDesdeSubtotal(8_000_000);
    expect(presupuesto).toEqual({ subtotal: 8_000_000, iva: 1_280_000, total: 9_280_000 });
    // Alpha ofertó 9.000.000: por debajo del total con IVA, dentro del margen.
    expect(razonabilidadDirecta(monto(presupuesto.total), monto(9_000_000), 10, 10, 20)).toEqual({
      cumple: true,
      desviacion: -3.02,
    });
  });

  it('devuelve los datos de los niveles personalizados de la razonabilidad', () => {
    const [nivel] = leerCriterios({
      criterios: [
        {
          id: 'flete',
          nombre: 'Flete',
          nivel: 'Logística',
          criterio: 'Costo de flete',
          parametro: 'Menor a 5 %',
          dictamen: 'Pasa',
        },
      ],
    });
    expect(nivel).toMatchObject({
      nivel: 'Logística',
      criterio: 'Costo de flete',
      parametro: 'Menor a 5 %',
      dictamen: 'Pasa',
    });
  });

  it('valida fechas de calendario y preserva los identificadores de criterios', () => {
    expect(() => fecha({ fecha: '2026-02-30' }, 'fecha')).toThrow('fecha válida');
    expect(() =>
      leerCriterios({
        criterios: [
          { id: 'a', nombre: 'A' },
          { id: 'a', nombre: 'B' },
        ],
      }),
    ).toThrow('únicos');
    expect(
      leerCriterios({ criterios: [{ id: 'rif', nombre: 'RIF', activo: false }] })[0].activo,
    ).toBe(false);
  });

  it('permite cláusulas y píldoras del editor y rechaza contenido activo', async () => {
    const clausula = {
      instanceId: 'c1',
      titulo: 'Objeto',
      cuerpoHtml:
        '<p>Objeto: <span class="contract-pill" data-token-id="objeto_cd">[OBJETO]</span></p>',
    };
    await expect(
      validarModulo(tx, modelo(1000), {}, 'modelo-contrato', { clauses: [clausula] }),
    ).resolves.toBeUndefined();
    await expect(
      validarModulo(tx, modelo(1000), {}, 'modelo-contrato', {
        clauses: [{ ...clausula, cuerpoHtml: '<form>Texto</form>' }],
      }),
    ).rejects.toThrow('contenido activo');
  });

  it('el Acta puede ser del mismo día del Punto de Cuenta, nunca antes', async () => {
    const previas = { 'actividades-previas': { datos: { fechaPuntoCuenta: '2026-11-03' } } };
    const validar = (fechaActa: string) =>
      validarModulo(tx, modelo(1000), previas as never, 'acta-inicio-invitacion', {
        fechaActa,
        fechaVerificacionRnc: fechaActa,
        inicioAclaratorias: '2026-11-05',
        finAclaratorias: '2026-11-06',
        fechaLimiteModificaciones: '2026-11-07',
        fechaCierreOfertas: '2026-11-10',
        horaCierreOfertas: '16:00',
        funcionario: 'Responsable de compras',
        lugarRecepcion: 'Oficina de Compras',
        diasValidezOferta: 60,
        diasEvaluacion: 10,
      });
    await expect(validar('2026-11-03')).resolves.toBeUndefined();
    await expect(validar('2026-11-02')).rejects.toThrow(
      'no puede ser anterior a la fecha del Punto',
    );
  });

  it('acota el token de subida a la ruta multipart y a su método', () => {
    const ruta = '/contratacion-directa/expedientes/:expedienteId';
    expect(tokenPermitido('subida', 'POST', `${ruta}/fase-1/archivos`)).toBe(true);
    expect(tokenPermitido('subida', 'GET', `${ruta}/documentos/:documentoId`)).toBe(false);
    expect(tokenPermitido('subida', 'PUT', `${ruta}/fase-1/archivos`)).toBe(false);
  });

  it('genera un documento Word con datos escapados y un PDF con paginación', async () => {
    const secciones = [{ titulo: 'Identificación', lineas: ['A & B', 'N° 008'] }];
    const word = new PizZip(crearDocxDirecta('Condiciones <1>', secciones));
    expect(word.file('word/document.xml')?.asText()).toContain('Condiciones &lt;1&gt;');
    expect(word.file('word/document.xml')?.asText()).toContain('A &amp; B');
    const pdf = await crearPdfDirecta([
      { titulo: 'Invitación 1', secciones },
      { titulo: 'Invitación 2', secciones },
    ]);
    expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
    expect(pdf.toString('latin1')).toContain('/Count 2');
  });
});

describe('CRS de Contratación Directa (QA 14-12)', () => {
  it('acepta de 1 a 3 % con hasta dos decimales', () => {
    expect(porcentajeCrs({ porcentajeCrs: 3 })).toBe(3);
    expect(porcentajeCrs({ porcentajeCrs: 1.25 })).toBe(1.25);
  });

  it.each([50, 3.01, 0.5, 2.555, '3'])('rechaza %p', (valor) => {
    expect(() => porcentajeCrs({ porcentajeCrs: valor })).toThrow('entre 1 y 3 %');
  });
});
