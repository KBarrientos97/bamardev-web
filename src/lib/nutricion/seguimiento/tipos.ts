/**
 * El seguimiento del tratamiento semana a semana (rubro NUTRICION, etapa 2),
 * tal como lo manda el backend (CONTRATO-nutricion-seguimiento-23nov §3). Los
 * decimales viajan como número y las fechas de calendario como "AAAA-MM-DD".
 *
 * Las cuentas de los meses, los pagos y las equivalencias de la dosis las hace
 * el servidor (§2): la web usa `mes`, `meses`, `tocaPago`, `pagosPendientes` y
 * `proximoPago` tal cual llegan, sin conocer cada cuántas semanas se paga.
 *
 * Dato sensible de salud: nada de esto va a la consola ni a la telemetría.
 */

/** En qué anota la dosis la doctora. */
export type UnidadDosis = "mg" | "UI" | "ml";

export interface AjustesSeguimiento {
  /** El paciente paga al iniciar y después cada N semanas (2 a 12). */
  pagoCadaSemanas: number;
  /** Los avisos de «toca pago» y «falta pagar». */
  avisarPagos: boolean;
}

/** `GET /nutricion/seguimiento/catalogo`: sugerencias para escribir menos y los ajustes del negocio. */
export interface CatalogoSeguimiento {
  /** `puedeCambiarlos`: si ESTA persona puede cambiarlos (`negocio.configurar`). */
  ajustes: AjustesSeguimiento & { puedeCambiarlos: boolean };
  unidades: UnidadDosis[];
  /** La jeringa de insulina: 100 UI por ml. */
  uiPorMl: number;
  tratamientos: TratamientoDelCatalogo[];
  /**
   * Los que el negocio ocultó (§9.1): no salen como botón, pero sus escalones
   * y sus viales siguen valiendo para leer la hoja de quien ya los usa. Un
   * backend anterior no lo manda.
   */
  ocultos?: TratamientoDelCatalogo[];
}

/**
 * Un botón de sugerencia al iniciar un tratamiento: los de fábrica y los que
 * agregó el negocio, sin los ocultos (§9.1). Un backend anterior no manda `id`
 * ni `deFabrica`.
 */
export interface TratamientoDelCatalogo {
  /** La fila del negocio; null en uno de fábrica sin tocar. */
  id?: number | null;
  nombre: string;
  deFabrica?: boolean;
  /** Los escalones de la dosis semanal, en mg (vacío = sin botones de escalón). */
  pasosMg: number[];
  presentaciones: Vial[];
}

/** Un vial: cuántos mg trae y en cuántos ml. */
export interface Vial {
  mg: number;
  ml: number;
}

/**
 * Un tratamiento de la lista que arma el negocio (§9.1), con los ocultos:
 * `GET /nutricion/seguimiento/productos` y lo que devuelven sus escrituras.
 */
export interface ProductoSeguimiento {
  /** La fila del negocio; null = uno de fábrica sin tocar. */
  id: number | null;
  nombre: string;
  deFabrica: boolean;
  /** Uno de fábrica que el negocio redefinió u ocultó: se puede volver a como venía. */
  cambiado: boolean;
  /** No sale como botón. */
  oculto: boolean;
  pasosMg: number[];
  /** Los viales que se sugieren (0 a 6). */
  presentaciones: Vial[];
}

/** La lista entera, ya cambiada: la devuelven el GET y las cuatro escrituras. */
export interface ListaProductos {
  productos: ProductoSeguimiento[];
}

/** `PATCH …/productos/:id` y `…/de-fabrica`: lo que viene se cambia. El nombre, sólo en uno propio. */
export interface CambiosProducto {
  nombre?: string;
  presentaciones?: Vial[];
  oculto?: boolean;
}

/** El vial: cuántos mg trae y en cuántos ml (15 mg en 0,5 ml), con su concentración. */
export interface Presentacion {
  mg: number;
  ml: number;
  mgPorMl: number;
  mgPorUi: number;
}

/** Un escalón de la dosis con sus equivalencias (`ui`/`ml` en null sin presentación). */
export interface Paso {
  mg: number;
  ui: number | null;
  ml: number | null;
}

/** Las equivalencias de una dosis: lo que no se puede saber va en null. */
export interface Equivalencias {
  dosisMg: number | null;
  dosisUi: number | null;
  dosisMl: number | null;
}

/** Una dosis tal como se anotó, con sus equivalencias. */
export interface DosisAnotada extends Equivalencias {
  dosis: number;
  unidadDosis: UnidadDosis;
}

/** Lo pagado (sumas). Para el «mes», sólo cuentan medicamento y control. */
export interface Pagado {
  medicamento: number;
  control: number;
  otro: number;
  total: number;
}

/** Un mes que debe: su número, la semana en que se paga (0 = el pago inicial) y desde cuándo debe. */
export interface PagoPendiente {
  mes: number;
  semana: number;
  desde: string;
}

/** «Ya viene su pago»: en la semana que sigue le toca pagar. */
export interface ProximoPago {
  mes: number;
  semana: number;
}

export interface ResumenTratamiento {
  /** La semana más alta cargada (0 = sólo el inicial). */
  semana: number;
  registros: number;
  ultimaFecha: string | null;
  pesoInicial: number | null;
  pesoActual: number | null;
  /** Positivo = bajó; negativo = subió. */
  kgBajados: number | null;
  dosisActual: DosisAnotada | null;
  /** Cuántas semanas seguidas lleva con la dosis actual. */
  semanasEnDosis: number;
  /** Cuántas semanas se marcaron «No se aplicó» (§2; una respuesta vieja no lo trae). */
  semanasSinDosis?: number;
  pagado: Pagado;
  pagosPendientes: PagoPendiente[];
  proximoPago: ProximoPago | null;
}

/** Un «mes» de la hoja: un bloque de semanas que se paga una vez. */
export interface MesTratamiento {
  mes: number;
  desdeSemana: number;
  hastaSemana: number;
  /** La semana en que se paga ese mes (0 en el mes 1; null con los avisos apagados). */
  semanaDePago: number | null;
  debe: boolean;
  pagado: Pagado;
}

/** Un renglón de la hoja: el inicial (semana 0) o una semana. */
export interface Registro {
  id: number;
  semana: number;
  mes: number;
  /** El casillero amarillo del papel: la semana de pago de su mes (no el inicial). */
  tocaPago: boolean;
  fecha: string;
  pesoKg: number | null;
  /** Desde el peso inicial: positivo = bajó (null si no tiene peso o es el del inicio). */
  kgBajados: number | null;
  /** Desde el registro anterior con peso. */
  kgSemana: number | null;
  /** Lo que se anotó y en qué unidad… */
  dosis: number | null;
  unidadDosis: UnidadDosis | null;
  /** …y sus equivalencias con la concentración guardada en ESTE registro. */
  dosisMg: number | null;
  dosisUi: number | null;
  dosisMl: number | null;
  /** «No se aplicó» esa semana (salud, viaje…). */
  sinDosis: boolean;
  motivoSinDosis: string | null;
  observaciones: string | null;
  pagoMedicamento: number | null;
  pagoControl: number | null;
  pagoOtro: number | null;
  pagoNota: string | null;
  /**
   * Lo que esta dosis le hizo a los viales (viales-17dic §2.2): antes y después.
   * null = el producto todavía no tenía viales contados; la consulta pública
   * siempre lo manda en null. Un backend anterior no lo manda.
   */
  vial?: VialDeRegistro | null;
  /** El nombre de quien lo cargó y de quien lo corrigió por última vez. */
  registradoPor?: string | null;
  actualizadoPor?: string | null;
  /**
   * La marca «desde esta semana usa X» (§7.1): sólo en la semana en que el
   * producto CAMBIA. Un backend anterior no la manda (= sin marca).
   */
  producto?: ProductoDeLaSemana | null;
  creadoEn: string;
  actualizadoEn: string;
}

/** Un producto: su nombre y, si se cargó, la presentación del vial (las dos o ninguna). */
export interface Producto {
  nombre: string;
  vialMg: number | null;
  vialMl: number | null;
}

/** La marca del cambio de producto en una semana; `anterior`, el que se usaba justo antes. */
export interface ProductoDeLaSemana extends Producto {
  anterior: string | null;
}

export type EstadoTratamiento = "ACTIVO" | "TERMINADO";

/** El tratamiento con su hoja: lo devuelven todas las escrituras y los GET de detalle (§3.2). */
export interface Tratamiento {
  id: number;
  pacienteId: number;
  nombre: string;
  unidadDosis: UnidadDosis;
  presentacion: Presentacion | null;
  pasos: Paso[];
  estado: EstadoTratamiento;
  /** La fecha del registro inicial. */
  inicio: string;
  terminadoEn: string | null;
  nota: string | null;
  resumen: ResumenTratamiento;
  /** Del mes 1 hasta el de la semana que sigue, sin saltear. */
  meses: MesTratamiento[];
  /** Por semana ascendente. */
  registros: Registro[];
  /**
   * Con cambios de producto (§7.1), `nombre` y `presentacion` son los del
   * producto ACTUAL; éste es el de cuando empezó. Un backend anterior no los
   * manda (= nunca cambió de producto).
   */
  productoInicial?: Producto | null;
  /** Cuántas semanas tienen la marca de cambio de producto. */
  cambiosDeProducto?: number;
  /**
   * El día de la semana en que viene (§11): 1 = lunes … 6 = sábado; null = sin
   * día fijo. Un backend anterior no lo manda (= sin día: nada se dibuja).
   */
  diaSemana?: number | null;
  /**
   * Los viales del paciente y cuánto le queda (CONTRATO-nutricion-viales-17dic
   * §2.4). Un backend anterior no lo manda (`undefined`): no se dibuja nada.
   */
  viales?: VialesTratamiento;
  creadoEn: string;
  actualizadoEn: string;
}

// ── Los viales del paciente (CONTRATO-nutricion-viales-17dic §2.4) ──────────

/** Lo que hay de un producto en un momento: viales cerrados y mg en el abierto (null = ninguno abierto). */
export interface EstadoVial {
  cerrados: number;
  abiertoMg: number | null;
  totalMg: number;
}

/** El vial que se está usando. `quedaMl` y `quedaUi` van en null si ese vial no tiene ml. */
export interface VialAbierto {
  vialMg: number;
  vialMl: number | null;
  quedaMg: number;
  quedaMl: number | null;
  quedaUi: number | null;
}

/** Lo que queda del producto ACTUAL del tratamiento. */
export interface VialesActual {
  producto: string;
  cerrados: number;
  /** Los del próximo cerrado (o del abierto si no quedan cerrados): para decir «3 viales de 15 mg». */
  vialMg: number | null;
  vialMl: number | null;
  abierto: VialAbierto | null;
  totalMg: number;
  /** La dosis actual pasada a mg con la regla del servidor, y para cuántas alcanza lo que queda (null = no se sabe). */
  dosisMg: number | null;
  alcanzaDosis: number | null;
  /** Lo que se aplicó sin tener viales cargados (mg): hay que anotar la compra o corregir lo que queda. */
  faltanteMg: number;
  /** Cuántas dosis no se pudieron descontar (el vial no dice cuántos mg trae). */
  sinCalcular: number;
  /** La suma de las compras de ese producto. */
  comprados: number;
}

/** Lo que queda de otro producto que el paciente también tiene («Además tiene 1 vial de Glow»). */
export interface VialesOtro {
  producto: string;
  cerrados: number;
  abierto: VialAbierto | null;
  totalMg: number;
}

export type TipoMovimientoVial = "COMPRA" | "CONTEO";

/** Una compra de viales o un conteo («Corregir lo que queda»). */
export interface MovimientoVial {
  id: number;
  tipo: TipoMovimientoVial;
  fecha: string;
  producto: string;
  vialMg: number;
  vialMl: number | null;
  /** COMPRA: cuántos compró. CONTEO: cuántos cerrados tiene. */
  cantidad: number;
  /** CONTEO: los mg que quedan en el abierto (0 = ninguno). COMPRA: null. */
  abiertoMg: number | null;
  nota: string | null;
  registradoPor?: string | null;
  actualizadoPor?: string | null;
  creadoEn: string;
  actualizadoEn: string;
}

export interface VialesTratamiento {
  /** null = el producto actual todavía no tiene ninguna compra ni conteo. */
  actual: VialesActual | null;
  otros: VialesOtro[];
  /** Del más nuevo al más viejo; vacío en la consulta pública. */
  movimientos: MovimientoVial[];
}

/** Lo que una semana le hizo a los viales (§2.2). */
export interface VialDeRegistro {
  /** Una dosis que no se pudo pasar a mg viene sólo con `sinCalcular: true`. */
  consumidoMg?: number;
  /** Cuántos viales abrió esa dosis. */
  abrio?: number;
  antes?: EstadoVial;
  despues?: EstadoVial;
  faltanteMg?: number;
  sinCalcular?: boolean;
}

/** El tratamiento ACTIVO resumido, en la lista. */
export interface TratamientoDeLaLista {
  id: number;
  nombre: string;
  unidadDosis: UnidadDosis;
  /** El día que viene (§11; la lista no lo usa: se busca por nombre y carnet). */
  diaSemana?: number | null;
  semana: number;
  ultimaFecha: string | null;
  dosisActual: DosisAnotada | null;
  pesoInicial: number | null;
  pesoActual: number | null;
  kgBajados: number | null;
  /** Cuántos meses debe. */
  pagosPendientes: number;
  /** Si en su próxima semana le toca pagar. */
  proximoPago: boolean;
}

export interface FilaSeguimiento {
  id: number;
  nombre: string;
  ci: string | null;
  telefono: string | null;
  sexo: "F" | "M" | null;
  edad: number | null;
  /** El ACTIVO, o null. */
  tratamiento: TratamientoDeLaLista | null;
  /** Cuántos TERMINADOS tiene. */
  anteriores: number;
}

export interface ListaSeguimiento {
  total: number;
  pagina: number;
  porPagina: number;
  items: FilaSeguimiento[];
}

/** Un tratamiento TERMINADO, en la lista de anteriores. */
export interface TratamientoAnterior {
  id: number;
  nombre: string;
  inicio: string;
  terminadoEn: string | null;
  semana: number;
  pesoInicial: number | null;
  pesoActual: number | null;
  kgBajados: number | null;
}

/** El último control de la Evaluación que tiene peso. */
export interface UltimoControl {
  fecha: string;
  pesoKg: number;
  /**
   * Cuándo se guardó el control (ISO, §8.1): el mismo día, se ofrece en una
   * semana sólo si se anotó después del último peso del seguimiento. Un
   * backend anterior no lo manda (= el mismo día no es «después»).
   */
  actualizadoEn?: string | null;
}

/** `GET /nutricion/seguimiento/pacientes/:id`: la hoja del paciente. */
export interface HojaPaciente {
  paciente: {
    id: number;
    nombre: string;
    ci: string | null;
    ciExpedido: string | null;
    telefono: string | null;
    sexo: "F" | "M" | null;
    edad: number | null;
    tallaCm: number | null;
    activo: boolean;
  };
  /** El último control de la Evaluación con peso: se ofrece con «Usar», nunca se precarga. */
  ultimoControl: UltimoControl | null;
  /** El ACTIVO, o null. */
  tratamiento: Tratamiento | null;
  /** Los TERMINADOS, del más nuevo al más viejo. */
  anteriores: TratamientoAnterior[];
}

export interface PacienteDeLosPagos {
  id: number;
  nombre: string;
  ci: string | null;
  telefono: string | null;
}

export interface TratamientoDeLosPagos {
  id: number;
  nombre: string;
  semana: number;
  ultimaFecha: string | null;
}

/** El último registro con pago de medicamento o control, y lo que sumó. */
export interface UltimoPago {
  fecha: string;
  /** Lo que sumó ESE registro (los tres conceptos). */
  total: number;
  /** El mes del ciclo de ese registro (§8.1; un backend anterior no lo manda). */
  mes?: number | null;
  /** Lo que pagó ese mes entero, los tres conceptos: el «Pagado» del encabezado del mes (§8.1). */
  pagadoEnElMes?: number | null;
}

/** `GET /nutricion/seguimiento/pagos-pendientes`. */
export interface PagosPendientes {
  avisarPagos: boolean;
  /** Los que deben algún mes: primero el que debe desde hace más. */
  deben: {
    paciente: PacienteDeLosPagos;
    tratamiento: TratamientoDeLosPagos;
    pendientes: PagoPendiente[];
    ultimoPago: UltimoPago | null;
  }[];
  /** Los que no deben y en su próxima visita les toca pagar: primero el que hace más que no viene. */
  proximos: {
    paciente: PacienteDeLosPagos;
    tratamiento: TratamientoDeLosPagos;
    proximoPago: ProximoPago;
    ultimoPago: UltimoPago | null;
  }[];
}

// ── Lo que se manda ─────────────────────────────────────────────────────────

/** Una semana: la del alta (`POST …/registros`) o la corrección (`PATCH /nutricion/registros/:id`). */
export interface RegistroInput {
  /** Sin enviar en el alta = la más alta cargada + 1. El inicial no cambia de número. */
  semana?: number;
  fecha?: string;
  pesoKg?: number | null;
  /** En la unidad del tratamiento: el servidor guarda con ella la unidad y la concentración. */
  dosis?: number | null;
  sinDosis?: boolean;
  motivoSinDosis?: string | null;
  observaciones?: string | null;
  pagoMedicamento?: number | null;
  pagoControl?: number | null;
  pagoOtro?: number | null;
  pagoNota?: string | null;
  /**
   * La marca del cambio de producto (§7.1): el producto desde esta semana, o
   * `null` (en la corrección, quita la marca). Sin enviar = no se toca: la web
   * la manda SÓLO si hay un cambio que guardar (un backend anterior la rechaza).
   */
  producto?: { nombre: string; vialMg?: number; vialMl?: number } | null;
}

/** `POST /nutricion/seguimiento/pacientes/:id/tratamientos`. */
export interface IniciarTratamientoInput {
  nombre: string;
  unidadDosis: UnidadDosis;
  /** Las dos o ninguna. */
  vialMg?: number;
  vialMl?: number;
  /** El día que viene, 1 a 6 (§11). Sin enviar = sin día: viaja sólo si se eligió uno. */
  diaSemana?: number | null;
  /**
   * Cuántos viales compró (1 a 50, viales-17dic §2.3): anota una COMPRA con la
   * fecha del inicial y el vial del tratamiento (que tiene que traer los mg).
   * Viaja sólo si se eligió.
   */
  vialesComprados?: number;
  inicial?: Omit<RegistroInput, "semana" | "sinDosis" | "motivoSinDosis" | "producto">;
}

/** `PATCH /nutricion/tratamientos/:id`. */
export interface CambiosTratamiento {
  nombre?: string;
  unidadDosis?: UnidadDosis;
  /** `null` las dos quita la presentación. */
  vialMg?: number | null;
  vialMl?: number | null;
  nota?: string | null;
  estado?: EstadoTratamiento;
  terminadoEn?: string;
  /** El día que viene, 1 a 6 (§11); `null` lo quita. Sin enviar no se toca. */
  diaSemana?: number | null;
}

/**
 * `POST …/tratamientos/:id/viales` y `PATCH /nutricion/viales/:id`
 * (viales-17dic §2.3). En el alta sólo `tipo` es obligatorio; sin `productoNombre`
 * ni `vialMg` el servidor usa el producto y el vial ACTUALES del tratamiento.
 * El PATCH no cambia el tipo.
 */
export interface MovimientoVialInput {
  tipo?: TipoMovimientoVial;
  fecha?: string;
  productoNombre?: string;
  vialMg?: number;
  /** Con `vialMg` y sin `vialMl`, el vial queda sin ml; `null` lo quita en la corrección. */
  vialMl?: number | null;
  cantidad?: number;
  /** CONTEO: obligatorio (0 a `vialMg`). */
  abiertoMg?: number;
  nota?: string | null;
}
