import { DEFINICIONES_TIPO, LISTA_TIPOS, tituloDocumento } from './campos-por-tipo';
import {
  normalizarTexto,
  puedeDespublicar,
  puedeEditar,
  puedeEnviarARevision,
  requiereMotivoEdicion,
  subeVersionAlEnviar,
  slugificar,
  validarArchivoPdf,
  validarParaEnvio,
  type DocumentoValidable,
} from './reglas';

const indexacionCompleta = {
  tema_principal: '',
  otros_temas: [],
  categorias: ['Derecho Administrativo'],
  etiquetas: ['etq-1'],
  resumen_descriptivo: 'Resumen',
  resumen_corto: '',
  palabra_clave: 'clave',
};

const legislacion = (campos: DocumentoValidable['campos'] = {}): DocumentoValidable => ({
  tipo_documento: 'legislacion',
  campos: {
    tipo_norma_nacional: 'Ley orgánica',
    ambito_territorial: 'Nacional',
    titulo_integro: 'Ley de Contrataciones Públicas',
    titulo_corto: 'LCP',
    ente_emisor: 'Asamblea Nacional',
    fecha_publicacion: '2014-11-19',
    numero_gaceta: '6.154',
    ...campos,
  },
  indexacion: indexacionCompleta,
  archivos: { principal: {} },
});

describe('Biblioteca Legal · reglas', () => {
  it('un documento completo se puede enviar a revisión', () => {
    expect(validarParaEnvio(legislacion())).toEqual({});
  });

  it('señala obligatorios, PDF e indexación que faltan', () => {
    const errores = validarParaEnvio({
      ...legislacion({ titulo_integro: '  ' }),
      indexacion: { ...indexacionCompleta, categorias: [], palabra_clave: '' },
      archivos: {},
    });
    expect(Object.keys(errores).sort()).toEqual([
      'archivo.principal',
      'indexacion.categorias',
      'indexacion.palabra_clave',
      'titulo_integro',
    ]);
  });

  it('el PDF con OCR es opcional y todos los tipos lo admiten', () => {
    expect(validarParaEnvio(legislacion())['archivo.ocr']).toBeUndefined();
    expect(LISTA_TIPOS.every((t) => t.archivos.ocr)).toBe(true);
  });

  it('el PDF traducido solo aplica a documentos que pueden venir en otro idioma', () => {
    const conTraduccion = LISTA_TIPOS.filter((t) => t.archivos.traducido).map((t) => t.tipo);
    expect(conTraduccion.sort()).toEqual([
      'instrumento_internacional',
      'legislacion_internacional',
      'sentencia_internacional',
    ]);
    expect(DEFINICIONES_TIPO.sentencia.archivos.traducido).toBe(false);
  });

  it('en sentencias, sala y magistrado solo aplican al TSJ', () => {
    const base = {
      ...legislacion(),
      tipo_documento: 'sentencia' as const,
      campos: { caso: 'Caso X', titulo_corto: 'X', partes: 'A vs B', materia: 'Contratos' },
    };
    const tsj = validarParaEnvio({
      ...base,
      campos: { ...base.campos, tipo_tribunal: 'Tribunal Supremo de Justicia' },
    });
    expect(tsj.sala).toBeDefined();
    expect(tsj.tribunal).toBeUndefined();

    const municipio = validarParaEnvio({
      ...base,
      campos: { ...base.campos, tipo_tribunal: 'Tribunales de Municipio' },
    });
    expect(municipio.sala).toBeUndefined();
    expect(municipio.municipio).toBeDefined();
  });

  it('una fecha que no es AAAA-MM-DD o no existe no se puede enviar', () => {
    for (const fecha of ['19/11/2014', '2020-02-31']) {
      expect(validarParaEnvio(legislacion({ fecha_publicacion: fecha }))).toHaveProperty(
        'fecha_publicacion',
      );
    }
  });

  it('los números deben ser enteros positivos', () => {
    const errores = validarParaEnvio({
      ...legislacion(),
      tipo_documento: 'doctrina',
      campos: { numero_paginas: -3 },
    });
    expect(errores.numero_paginas).toMatch(/entero mayor que cero/);
  });

  it('solo acepta PDF de hasta 25 MB', () => {
    expect(validarArchivoPdf({ name: 'a.pdf', size: 10, type: 'application/pdf' })).toBeNull();
    expect(validarArchivoPdf({ name: 'a.docx', size: 10, type: 'application/msword' })).toMatch(
      /PDF/,
    );
    expect(
      validarArchivoPdf({ name: 'a.pdf', size: 26 * 1024 * 1024, type: 'application/pdf' }),
    ).toMatch(/25 MB/);
  });

  it('flujo: lo pendiente no se edita; observado y publicado piden motivo', () => {
    expect(puedeEditar('pendiente_aprobacion')).toBe(false);
    expect(puedeEditar('publicado')).toBe(true);
    expect(puedeEnviarARevision('observado')).toBe(true);
    expect(puedeEnviarARevision('publicado')).toBe(false);
    expect(requiereMotivoEdicion('borrador')).toBe(false);
    expect(requiereMotivoEdicion('publicado')).toBe(true);
  });

  it('despublicado: solo desde publicado; se corrige con motivo y se reenvía como versión nueva', () => {
    expect(puedeDespublicar('publicado')).toBe(true);
    for (const e of ['borrador', 'pendiente_aprobacion', 'observado', 'despublicado'] as const) {
      expect(puedeDespublicar(e)).toBe(false);
    }
    expect(puedeEditar('despublicado')).toBe(true);
    expect(requiereMotivoEdicion('despublicado')).toBe(true);
    expect(puedeEnviarARevision('despublicado')).toBe(true);
    expect(puedeEnviarARevision('publicado')).toBe(false);
    expect(subeVersionAlEnviar('borrador')).toBe(false);
    expect(subeVersionAlEnviar('observado')).toBe(true);
    expect(subeVersionAlEnviar('despublicado')).toBe(true);
  });

  it('normaliza sin mayúsculas ni acentos', () => {
    expect(normalizarTexto('  Licitación   Pública ')).toBe('licitacion publica');
    expect(slugificar('Licitación Pública')).toBe('licitacion-publica');
  });

  it('el título sale del título íntegro, del caso o del corto', () => {
    expect(tituloDocumento({ titulo_integro: ' Ley X ' })).toBe('Ley X');
    expect(tituloDocumento({ caso: 'Caso Y' })).toBe('Caso Y');
    expect(tituloDocumento({})).toBe('Sin título');
  });
});
