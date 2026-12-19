/**
 * Datos de prueba de la Biblioteca Legal de Contrataciones Públicas.
 *
 *   npm run seed:biblioteca
 *
 * A diferencia de `seed.ts`, no borra nada de otros módulos y se puede correr varias veces:
 * - Catálogos y etiquetas: se agregan los que falten.
 * - Documentos de ejemplo: solo si la biblioteca está vacía (uno en cada estado del flujo).
 * - Necesita un usuario CURADOR y uno REVISOR activos; si no existen, los crea con
 *   la clave de `BIBLIOTECA_CLAVE_PRUEBA` (por defecto «Biblioteca123»).
 */
import * as fs from 'fs';
import * as path from 'path';
import * as bcrypt from 'bcrypt';
import { Prisma, PrismaClient, RolUsuario } from '@prisma/client';

const prisma = new PrismaClient();

const normalizar = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const slug = (t: string) =>
  normalizar(t)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const CODIGOS_PAIS =
  'AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL TM TN TO TR TT TV TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW'.split(
    ' ',
  );

function paises(): string[] {
  const nombres = new Intl.DisplayNames(['es'], { type: 'region' });
  return CODIGOS_PAIS.map((c) => nombres.of(c) ?? c);
}

const CATALOGOS: Record<string, string[]> = {
  tipo_instrumento: ['Pacto', 'Carta', 'Resolución', 'Convención', 'Declaración'],
  tipo_corte: [
    'Corte Interamericana de Derechos Humanos',
    'Tribunal Europeo de Derechos Humanos',
    'Tribunal Supremo Español',
    'Corte Constitucional de Colombia',
    'Consejo de Estado de Bogotá',
  ],
  paises: paises(),
  ente_emisor_ordenanza: ['Concejo Municipal'],
  tribunales: [],
  tipo_doctrina_administrativa: ['Memorando', 'Providencia', 'Resolución'],
  tipo_doctrina: [
    'Libro',
    'Ensayo',
    'Ponencia',
    'Artículo científico',
    'Artículo de opinión',
    'Revista',
    'Dossier',
    'Dictamen',
    'Pronunciamiento',
    'Investigaciones académicas',
  ],
  categorias: [
    'Derecho Administrativo',
    'Derecho Público',
    'Derecho Financiero',
    'Derecho Mercantil',
    'Derecho Constitucional',
    'Derecho Procesal Administrativo',
    'Control Fiscal',
    'Derecho comparado',
  ],
  temas: ['Contrataciones Públicas', 'Derecho Urbanístico'],
  idiomas: ['Español', 'Inglés', 'Francés', 'Portugués', 'Árabe', 'Chino', 'Ruso'],
};

const ETIQUETAS = [
  'Contratistas',
  'Compras Estatales',
  'Licitación',
  'UCAU',
  'Registro Nacional de Contratistas',
  'Transparencia',
  'Rendición de cuentas',
  'Control interno',
  'Presupuesto público',
  'Concesiones',
  'Procedimiento administrativo',
  'Simplificación de trámites',
];

/** PDF mínimo de una página con un título, para que la vista previa muestre algo. */
function pdfDePrueba(titulo: string): Buffer {
  const texto = titulo
    .replace(/[()\\]/g, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
  const contenido = `BT /F1 16 Tf 60 760 Td (${texto.slice(0, 70)}) Tj 0 -24 Td /F1 11 Tf (Documento de prueba - Biblioteca Legal) Tj ET`;
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const posiciones: number[] = [];
  objetos.forEach((o, i) => {
    posiciones.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  pdf += posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

/** Carpeta de cada tipo al publicarse (la misma de `almacenamiento.ts`). */
const CARPETA_POR_TIPO: Record<string, string> = {
  LEGISLACION: 'legislacion',
  LEGISLACION_INTERNACIONAL: 'legislacion-internacional',
  ORDENANZA: 'ordenanzas',
  INSTRUMENTO_INTERNACIONAL: 'instrumentos-internacionales',
  SENTENCIA: 'sentencias',
  SENTENCIA_INTERNACIONAL: 'sentencias-internacionales',
  DOCTRINA_ADMINISTRATIVA: 'doctrina-administrativa',
  DOCTRINA: 'doctrina',
  OTRO: 'otros',
};

/** Guarda el PDF como lo haría el API con el almacenamiento local. */
function guardarPdf(carpeta: string, documentoId: string, clave: string, titulo: string) {
  const ruta = `${carpeta}/${documentoId}/${clave}-semilla.pdf`;
  const raiz =
    process.env.BIBLIOTECA_DIRECTORIO_LOCAL ||
    path.join(process.cwd(), 'almacenamiento-privado', 'biblioteca-contrataciones');
  const destino = path.join(raiz, ruta);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  const buffer = pdfDePrueba(titulo);
  fs.writeFileSync(destino, buffer);
  return { ruta, tamano: buffer.length };
}

const haceDias = (dias: number) => new Date(Date.now() - dias * 86_400_000);

async function usuario(rol: RolUsuario, email: string, nombre: string) {
  const existente = await prisma.usuario.findFirst({
    where: { rol, activo: true, deletedAt: null },
    orderBy: { createdAt: 'asc' },
  });
  if (existente) return existente;
  const clave = process.env.BIBLIOTECA_CLAVE_PRUEBA ?? 'Biblioteca123';
  return prisma.usuario.create({
    data: {
      email,
      nombre,
      apellido: 'Biblioteca',
      rol,
      passwordHash: await bcrypt.hash(clave, 10),
      cambioPasswordDefault: true,
    },
  });
}

async function main() {
  console.log('📚 Biblioteca Legal de Contrataciones: datos de prueba');
  const curador = await usuario('CURADOR', 'curador@biblioteca.com', 'Curador');
  const revisor = await usuario('REVISOR', 'revisor@biblioteca.com', 'Revisor');
  console.log(`   curador: ${curador.email} · revisor: ${revisor.email}`);

  const opciones = Object.entries(CATALOGOS).flatMap(([catalogo, valores]) =>
    valores.map((valor) => ({ catalogo, valor, valorNormalizado: normalizar(valor) })),
  );
  const { count: nuevasOpciones } = await prisma.bibCatalogoOpcion.createMany({
    data: opciones,
    skipDuplicates: true,
  });
  console.log(`   catálogos: ${nuevasOpciones} opciones nuevas`);

  const { count: nuevasEtiquetas } = await prisma.bibEtiqueta.createMany({
    data: ETIQUETAS.map((nombre) => ({ nombre, slug: slug(nombre), creadoPorId: curador.id })),
    skipDuplicates: true,
  });
  console.log(`   etiquetas: ${nuevasEtiquetas} nuevas`);

  if ((await prisma.bibDocumento.count()) > 0) {
    console.log('   documentos: la biblioteca ya tiene documentos, no se agregan ejemplos');
    return;
  }
  const etq = new Map(
    (await prisma.bibEtiqueta.findMany({ select: { id: true, slug: true } })).map((e) => [
      e.slug,
      e.id,
    ]),
  );
  const idsEtiquetas = (...nombres: string[]) =>
    nombres.map((n) => etq.get(slug(n))).filter((id): id is string => Boolean(id));

  type Evento = [
    Prisma.BibHistorialCreateManyInput['accion'],
    Prisma.BibHistorialCreateManyInput['estadoAnterior'],
    Prisma.BibHistorialCreateManyInput['estadoNuevo'],
    'curador' | 'revisor',
    number,
    string?,
  ];

  const ejemplos: {
    datos: Omit<Prisma.BibDocumentoUncheckedCreateInput, 'creadoPorId' | 'actualizadoPorId'>;
    etiquetas: string[];
    archivos: ('PRINCIPAL' | 'OCR')[];
    eventos: Evento[];
  }[] = [
    {
      datos: {
        tipoDocumento: 'LEGISLACION',
        estadoFlujo: 'PUBLICADO',
        titulo: 'Decreto con Rango, Valor y Fuerza de Ley de Contrataciones Públicas',
        campos: {
          tipo_norma_nacional: 'Ley orgánica',
          ambito_territorial: 'Nacional',
          titulo_integro: 'Decreto con Rango, Valor y Fuerza de Ley de Contrataciones Públicas',
          titulo_corto: 'Ley de Contrataciones Públicas',
          ente_emisor: 'Presidencia de la República',
          fecha_publicacion: '2014-11-19',
          numero_gaceta: '6.154',
        },
        temaPrincipal: 'Contrataciones Públicas',
        categorias: ['Derecho Administrativo'],
        resumenDescriptivo:
          'Regula las actuaciones de los órganos y entes del Estado para la adquisición de bienes, prestación de servicios y ejecución de obras, y estructura el Sistema Nacional de Contrataciones.',
        resumenCorto:
          'Norma que regula los procedimientos de selección de contratistas y la administración de contratos en el sector público.',
        palabraClave: 'Contratación pública, concurso abierto, comisión de contrataciones',
        noLegible: true,
        revisadoPorId: revisor.id,
        createdAt: haceDias(12),
        updatedAt: haceDias(9),
        publicadoAt: haceDias(9),
      },
      etiquetas: idsEtiquetas('Contratistas', 'Compras Estatales', 'Licitación'),
      archivos: ['PRINCIPAL', 'OCR'],
      eventos: [
        ['CREADO', null, 'BORRADOR', 'curador', 12],
        ['ENVIADO_REVISION', 'BORRADOR', 'PENDIENTE_APROBACION', 'curador', 11],
        ['APROBADO', 'PENDIENTE_APROBACION', 'PUBLICADO', 'revisor', 9],
      ],
    },
    {
      datos: {
        tipoDocumento: 'LEGISLACION',
        estadoFlujo: 'PENDIENTE_APROBACION',
        titulo: 'Ley Orgánica de Procedimientos Administrativos',
        campos: {
          tipo_norma_nacional: 'Ley orgánica',
          ambito_territorial: 'Nacional',
          titulo_integro: 'Ley Orgánica de Procedimientos Administrativos',
          titulo_corto: 'LOPA',
          ente_emisor: 'Congreso de la República',
          fecha_publicacion: '1981-07-01',
          numero_gaceta: '2.818',
        },
        temaPrincipal: 'Contrataciones Públicas',
        categorias: ['Derecho Administrativo', 'Derecho Procesal Administrativo'],
        resumenDescriptivo:
          'Rige la actuación de la Administración Pública y garantiza que su actividad se sujete a los principios de economía, eficacia, celeridad e imparcialidad.',
        palabraClave: 'Procedimiento administrativo, acto administrativo',
        createdAt: haceDias(4),
        updatedAt: haceDias(3),
      },
      etiquetas: idsEtiquetas('Procedimiento administrativo'),
      archivos: ['PRINCIPAL'],
      eventos: [
        ['CREADO', null, 'BORRADOR', 'curador', 4],
        ['ENVIADO_REVISION', 'BORRADOR', 'PENDIENTE_APROBACION', 'curador', 3],
      ],
    },
    {
      datos: {
        tipoDocumento: 'LEGISLACION',
        estadoFlujo: 'OBSERVADO',
        titulo:
          'Ley Constitucional Contra la Guerra Económica para la Racionalidad y Uniformidad en la Adquisición de Bienes, Servicios y Obras Públicas',
        campos: {
          tipo_norma_nacional: 'Ley constitucional',
          ambito_territorial: 'Nacional',
          titulo_integro:
            'Ley Constitucional Contra la Guerra Económica para la Racionalidad y Uniformidad en la Adquisición de Bienes, Servicios y Obras Públicas',
          titulo_corto: 'Ley Contra la Guerra Económica',
          ente_emisor: 'Asamblea Nacional Constituyente',
          fecha_publicacion: '2018-01-11',
          numero_gaceta: '41.318',
        },
        temaPrincipal: 'Contrataciones Públicas',
        categorias: ['Derecho Administrativo'],
        resumenDescriptivo:
          'Unifica el Sistema Integrado de Contrataciones del Estado y crea la UCAU para fijar umbrales de contratación.',
        palabraClave: 'UCAU, Valor Agregado Nacional',
        motivoRechazo:
          'El PDF adjunto es solo imagen. Marca «No legible» y adjunta la versión con OCR.',
        revisadoPorId: revisor.id,
        createdAt: haceDias(7),
        updatedAt: haceDias(2),
      },
      etiquetas: idsEtiquetas('UCAU', 'Registro Nacional de Contratistas'),
      archivos: ['PRINCIPAL'],
      eventos: [
        ['CREADO', null, 'BORRADOR', 'curador', 7],
        ['ENVIADO_REVISION', 'BORRADOR', 'PENDIENTE_APROBACION', 'curador', 6],
        [
          'RECHAZADO',
          'PENDIENTE_APROBACION',
          'OBSERVADO',
          'revisor',
          2,
          'El PDF adjunto es solo imagen. Marca «No legible» y adjunta la versión con OCR.',
        ],
      ],
    },
    {
      datos: {
        tipoDocumento: 'LEGISLACION',
        estadoFlujo: 'BORRADOR',
        titulo: 'Ley Orgánica del Sistema Económico Comunal',
        campos: {
          tipo_norma_nacional: 'Ley orgánica',
          ambito_territorial: 'Nacional',
          titulo_integro: 'Ley Orgánica del Sistema Económico Comunal',
          titulo_corto: '',
          ente_emisor: 'Asamblea Nacional',
          fecha_publicacion: '2010-12-21',
          numero_gaceta: '',
        },
        createdAt: haceDias(1),
        updatedAt: haceDias(1),
      },
      etiquetas: [],
      archivos: [],
      eventos: [['CREADO', null, 'BORRADOR', 'curador', 1]],
    },
  ];

  for (const ejemplo of ejemplos) {
    const doc = await prisma.bibDocumento.create({
      data: {
        ...ejemplo.datos,
        creadoPorId: curador.id,
        actualizadoPorId: curador.id,
        etiquetas: { create: ejemplo.etiquetas.map((etiquetaId) => ({ etiquetaId })) },
      },
    });
    for (const clave of ejemplo.archivos) {
      const nombreBase = `gaceta-${String((doc.campos as { numero_gaceta?: string }).numero_gaceta).replace(/\./g, '')}`;
      const carpeta =
        doc.estadoFlujo === 'PUBLICADO' ? CARPETA_POR_TIPO[doc.tipoDocumento] : 'pendiente';
      const { ruta, tamano } = guardarPdf(carpeta, doc.id, clave.toLowerCase(), doc.titulo);
      await prisma.bibArchivo.create({
        data: {
          documentoId: doc.id,
          clave,
          nombre: clave === 'OCR' ? `${nombreBase}-ocr.pdf` : `${nombreBase}.pdf`,
          tamanoBytes: tamano,
          tipoMime: 'application/pdf',
          ruta,
          subidoPorId: curador.id,
          subidoAt: ejemplo.datos.createdAt as Date,
        },
      });
    }
    await prisma.bibHistorial.createMany({
      data: ejemplo.eventos.map(([accion, estadoAnterior, estadoNuevo, quien, dias, motivo]) => ({
        documentoId: doc.id,
        version: 1,
        accion,
        estadoAnterior,
        estadoNuevo,
        motivo: motivo ?? null,
        usuarioId: quien === 'curador' ? curador.id : revisor.id,
        rol: quien === 'curador' ? RolUsuario.CURADOR : RolUsuario.REVISOR,
        createdAt: haceDias(dias),
      })),
    });
  }
  console.log(`   documentos: ${ejemplos.length} de ejemplo (uno en cada estado)`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
