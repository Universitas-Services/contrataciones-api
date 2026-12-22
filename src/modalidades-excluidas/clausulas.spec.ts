import { readFileSync } from 'node:fs';
import PizZip from 'pizzip';
import { TokensService } from '../biblioteca/tokens.service';
import {
  crearDocxDirecta,
  crearPdfDirecta,
} from '../contratacion-directa/contratacion-directa.documento';
import type { PrismaService } from '../database/prisma.service';
import { esquema1, evaluar1, resumen1 } from './fase1';
import { ejemplo1 } from './fase1.fixture';
import { marcasDeExcluida, sinMarcasDeExcluida } from './marcas';
import type { ContextoME } from './tipos';

const catalogo = [
  ...readFileSync(
    'prisma/migrations/20261222130000_clausulas_modalidades_excluidas/migration.sql',
    'utf8',
  )
    .replace(/\r/g, '')
    .matchAll(/^ {2}\((\d+), '(?:[^']|'')*', '((?:[^']|'')*)'\)/gm),
].map((m) => ({ orden: Number(m[1]), cuerpo: m[2].replace(/''/g, "'") }));

const ctx = {
  expedienteId: 'e',
  codigo: 'ME-001',
  objeto: 'asesoría & apoyo',
  causal: 'ART5_SERVICIOS_PROFESIONALES',
  ente: 'Ente',
  autoridad: 'Autoridad',
  unidad: 'Unidad técnica',
  valorUcau: 1,
  fechas: { fecInicioProcedimientoMe: '2026-12-17', fecVerificacionRecaudosMe: '2026-12-18' },
} as unknown as ContextoME;
const con = (cambios: object, cuerpo: string) => {
  const d = Object.assign(ejemplo1(ctx), cambios);
  d.clausulas = [{ titulo: 'C', texto: marcasDeExcluida(cuerpo), alcance: 'EXPEDIENTE' }];
  return resumen1(d, ctx).clausulas![0].texto;
};

describe('cláusulas de Modalidades Excluidas', () => {
  it('trae las 22 con marcas que el editor y la validación reconocen', () => {
    const tokens = new TokensService({} as PrismaService);
    expect(catalogo.map((c) => c.orden)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
    for (const c of catalogo) {
      expect(marcasDeExcluida(c.cuerpo)).not.toMatch(/[{}]/);
      expect(tokens.validar(sinMarcasDeExcluida(c.cuerpo)).errores).toEqual([]);
    }
  });
  it('coloca los datos del expediente y conserva lo que falta', () => {
    expect(con({}, catalogo[0].cuerpo)).toMatch(/la asesoría & apoyo,.*Numeral 1 de.*N° ME-001,/);
    expect(con({ evento: 'ACTA' }, '[FECHA FIN VIGENCIA] {nom_unidad_usuaria} [nota]')).toBe(
      '[FECHA FIN VIGENCIA] Unidad técnica [nota]',
    );
    expect(con({ evento: 'ACTA' }, 'desde [EVENTO INICIO PLAZO]')).toBe(
      'desde la suscripción del acta de inicio de ejecución',
    );
  });
  it('arma las garantías y el CRS según lo marcado', () => {
    const garantias = '{garantias_contractuales_me}';
    expect(con({}, garantias)).toMatch(/no se exige .* expediente: Exención motivada\.$/);
    const texto = con(
      {
        exigeGarantias: true,
        fiel: true,
        pctFiel: 20,
        retencionFiel: false,
        laboral: true,
        pctLaboral: 5,
        retencionLaboral: true,
        civil: true,
        pctCivil: 10,
        montoCivil: 1500.5,
      },
      garantias,
    );
    expect(texto).toContain('a) GARANTÍA DE FIEL CUMPLIMIENTO: ');
    expect(texto).toContain('equivalente al 20% del monto');
    expect(texto).toContain('b) GARANTÍA LABORAL: ');
    expect(texto).toContain('retención equivalente del cinco por ciento');
    expect(texto).toContain('c) PÓLIZA DE RESPONSABILIDAD CIVIL: ');
    expect(texto).toContain(
      'mil quinientos con 50/100 Bolívares (Bs. 1.500,50) o al 10% del Contrato',
    );
    expect(texto).not.toMatch(/ANTICIPO|<br>|\{/);
    const crs = '{compromiso_responsabilidad_social_me}';
    expect(con({}, crs)).toMatch(
      /exenta .* conforme a lo siguiente: Cuantía inferior al umbral\.$/,
    );
    expect(
      con({ aplicaCrs: true, crs: 3, modalidadCrs: 'PROYECTO', detalleCrs: 'Aulas.' }, crs),
    ).toMatch(
      /equivalente al 3% .* consistirá en Ejecución de Proyecto Social \(Aulas\), debiendo/,
    );
  });
  it('conserva negritas y viñetas hasta el Word y el PDF', async () => {
    const d = ejemplo1(ctx);
    d.clausulas = esquema1.parse({
      clausulas: [
        {
          titulo: 'Entrega',
          texto: 'viejo',
          html: '<p>El <strong>[OBJETO]</strong>:</p><ul><li><p>en <em>sede</em></p></li></ul>',
          alcance: 'EXPEDIENTE',
        },
      ],
    }).clausulas;
    expect(d.clausulas[0].texto).toBe('El [OBJETO]:\n• en sede');
    const doc = evaluar1(d, ctx).documentos.find((x) => x.clave === 'modelo')!;
    const xml = new PizZip(crearDocxDirecta(doc.titulo, doc.secciones))
      .file('word/document.xml')!
      .asText();
    expect(xml).toContain(
      '<w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">asesoría &amp; apoyo</w:t></w:r>',
    );
    expect(xml).toContain('<w:t>•</w:t>');
    expect(xml).toContain('<w:i/>');
    expect((await crearPdfDirecta([doc])).subarray(0, 4).toString()).toBe('%PDF');
  });
});
