import type { ParrafoRico } from '../common/utils/texto-rico.util';

export type InstrumentoME = 'CONTRATO' | 'ORDEN_COMPRA' | 'ORDEN_SERVICIO';
export interface ProveedorME {
  id: string;
  nombre: string;
  rif: string;
  tipo: 'PUBLICO' | 'PRIVADO' | 'NATURAL';
  direccion?: string;
  correo?: string;
  representante?: string;
  cedulaRepresentante?: string;
  fechaEmision?: string;
}
export interface RenglonME {
  id: string;
  descripcion: string;
  cantidad: number;
  unidad: string;
  precio: number;
  partida?: string;
  /** Alícuota de IVA del presupuesto base: 16, 8 o 0. */
  alicuotaIva?: number;
}
export interface RecaudoME {
  id: string;
  nombre: string;
  esencial: boolean;
  aplica?: ProveedorME['tipo'][];
  evidencia?: string;
  parametro?: string;
  oportunidad?: 'OFERTA' | 'FORMALIZACION';
}
export interface OfertaME {
  proveedorId: string;
  monto: number;
  tributos: number;
  total: number;
  apto: boolean;
  /** Días, o el texto de la oferta. */
  plazo: number | string;
  vigencia: number | string;
  observaciones?: string;
  fechaSnc?: string;
  dictamenLegal?: string;
  dictamenTecnico?: string;
}
export interface AdjudicacionME {
  cedula?: string;
  partidas?: string;
  plazo?: string;
  garantiaMantenimiento?: string;
  notificacion?: string;
  tributos?: number;
  proveedorId: string;
  /** Domicilio y representante legal del adjudicatario, para los documentos de la fase 4. */
  domicilio?: string;
  representante?: string;
  /** Total sin tributos. */
  base?: number;
  total: number;
  /** Garantías y CRS exigidos a este adjudicatario, con su monto. */
  garantias?: string[];
  montosGarantias?: { fielCumplimiento?: number; laboral?: number; anticipo?: number };
  renglones: { id: string; cantidad: number; precio: number }[];
}
export interface ClausulaME {
  titulo: string;
  texto: string;
  /** El mismo texto con negritas, cursivas, subrayado y viñetas; manda sobre `texto`. */
  html?: string;
  alcance: 'EXPEDIENTE' | 'MODALIDAD' | 'TODAS';
}
export interface ContextoME {
  cdp?: string;
  tasaReferencialBcv?: number;
  enteId: string;
  valorUcauBase: number;
  feriados?: string[];
  /** Carácter de la adjudicación elegido en la fase 3. */
  caracter?: 'TOTAL' | 'PARCIAL';
  resolucion?: string;
  fechaResolucion?: string;
  fechaNotificacion?: string;
  fechaInforme?: string;
  exigeFinanciera?: boolean;
  actividades?: {
    numeroAutorizacion?: string;
    fechaAutorizacion?: string;
    organoAutoriza?: string;
    proyectoObras: boolean;
    numeroProyecto: string;
    numeroCdp: string;
    fechaCdp?: string;
    partidaCdp?: string;
    montoCdp?: number;
    autorizacionCentral: string;
    moneda: string;
  };
  condiciones?: {
    diasHabiles: boolean;
    fechaRecepcion: string;
    horaRecepcion: string;
    exigeEnsayos: boolean;
    diasGarantias: number;
    diasFirma: number;
    crs: number;
    detalleCrs: string;
  };
  regimen?: {
    inscripcion: string;
    actualizacion: string;
    calificacion: string;
    habilitacion: string;
    criterio: string;
  };
  /** Presupuesto base con las tres cifras del micromódulo 6. */
  presupuesto?: { subtotal: number; iva: number; total: number };
  /** Porcentajes de las garantías exigidas; null si no se exige. */
  garantiasExigidas?: {
    fielCumplimiento: number | null;
    retencionFielCumplimiento: boolean;
    laboral: number | null;
    retencionLaboral: boolean;
    mantenimiento: number | null;
    anticipo: number | null;
    responsabilidadCivil: number | null;
    montoResponsabilidadCivil: number | null;
  };
  soportes?: RecaudoME[];
  topes?: { gastos: number; utilidad: number; desviacion: number };
  expedienteId: string;
  codigo: string;
  objeto: string;
  causal: string;
  tipo: string;
  montoEstimadoBs: number;
  valorUcau: number;
  ente: string;
  autoridad: string;
  unidad: string;
  unidadContratante?: { nombre: string; responsable: string; cargo: string; cedula: string };
  fechas: Record<string, string>;
  instrumento: InstrumentoME;
  proveedores: ProveedorME[];
  renglones: RenglonME[];
  recaudos: RecaudoME[];
  criterios: RecaudoME[];
  rnc: boolean;
  garantias: string[];
  clausulas: ClausulaME[];
  ofertas: OfertaME[];
  adjudicaciones: AdjudicacionME[];
}
export type ParcialME = Partial<ContextoME>;
export interface DocumentoME {
  clave: string;
  titulo: string;
  secciones: { titulo: string; lineas: string[]; ricas?: ParrafoRico[] }[];
}
export interface ResultadoME {
  errores: string[];
  documentos: DocumentoME[];
  bloqueo?: string;
  desierto?: boolean;
  /** Fase 4: todos los lotes adjudicados decayeron. */
  decaimiento?: boolean;
  /** Fase 4: al menos un lote tiene su contrato u orden generado. */
  formalizado?: boolean;
}
export interface ArchivoME {
  id: string;
  nombre: string;
}
export interface PropsME<T> {
  datos: T;
  ctx: ContextoME;
  resultado: ResultadoME;
  readOnly: boolean;
  ocupado: boolean;
  biblioteca: ClausulaME[];
  cambiar: (datos: T) => void;
  guardar: (datos: T) => Promise<boolean>;
  descargar: (clave: string, formato: 'docx' | 'pdf') => Promise<void>;
  subir: (file: File) => Promise<ArchivoME | null>;
  abrir: (archivo: ArchivoME) => Promise<void>;
}
