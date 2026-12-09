import { calcularVencimientos } from '../../formalizacion-fase4/dias-habiles.util';
import { BusinessDaysUtil } from './business-days.util';
import { domingoDePascua, esFeriadoNacional } from './feriados-nacionales.util';

const d = (iso: string) => new Date(`${iso}T00:00:00Z`);
const iso = (f: Date) => f.toISOString().slice(0, 10);

describe('Feriados nacionales', () => {
  it('calcula la Pascua y los feriados móviles', () => {
    expect(iso(domingoDePascua(2026))).toBe('2026-04-05');
    expect(iso(domingoDePascua(2027))).toBe('2027-03-28');
    // 2027: Carnaval 8 y 9 de febrero; Jueves y Viernes Santo 25 y 26 de marzo.
    for (const f of ['2027-02-08', '2027-02-09', '2027-03-25', '2027-03-26']) {
      expect(esFeriadoNacional(d(f))).toBe(true);
    }
    expect(esFeriadoNacional(d('2027-02-10'))).toBe(false);
  });

  it('incluye las fechas fijas de la LOTTT y la Ley de Fiestas Nacionales', () => {
    for (const f of ['01-01', '04-19', '05-01', '06-24', '07-05', '07-24', '10-12', '12-24']) {
      expect(esFeriadoNacional(d(`2027-${f}`))).toBe(true);
    }
    expect(esFeriadoNacional(d('2027-12-25'))).toBe(true);
    expect(esFeriadoNacional(d('2027-12-31'))).toBe(true);
    expect(esFeriadoNacional(d('2027-08-15'))).toBe(false);
  });

  it('un ente sin feriados cargados ya descuenta los nacionales (caso de QA)', () => {
    const v = calcularVencimientos(d('2026-12-23'), []);
    expect(iso(v.fechaVencimientoGarantias)).toBe('2027-01-05');
    expect(iso(v.fechaVencimientoFirmaContrato)).toBe('2027-01-08');
    expect(iso(BusinessDaysUtil.addBusinessDays(d('2026-12-23'), 8, []))).toBe('2027-01-08');
  });

  it('los del ente se suman a los nacionales sin duplicarlos', () => {
    const ente = [{ fecha: null, fechaRecurrente: '12-24', esRecurrente: true }];
    const conEnte = calcularVencimientos(d('2026-12-23'), ente);
    expect(iso(conEnte.fechaVencimientoFirmaContrato)).toBe('2027-01-08');
    const extra = [{ fecha: d('2026-12-28'), fechaRecurrente: null, esRecurrente: false }];
    expect(iso(calcularVencimientos(d('2026-12-23'), extra).fechaVencimientoFirmaContrato)).toBe(
      '2027-01-11',
    );
  });
});
