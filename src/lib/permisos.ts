import type { Feature, PerfilRubro, Rol, SesionUsuario } from "../types";
import { RUBROS_BELLEZA, esBelleza, esPasteleria, etiquetaRolDelRubro, type Rubro } from "./rubro";

/**
 * Qué ve y qué puede tocar cada quien (PLAN-ROLES-NEGOCIO). Hay dos
 * vocabularios y no se mezclan:
 *
 *   • Permisos del ROL  (`ventas.vender`, `caja.operar`…) → qué puede hacer la
 *     persona. Vienen en `usuario.permisos` (y `permisosPropios`, los que tiene
 *     sólo sobre lo suyo), ya cruzados con el plan por el backend.
 *   • Features del PLAN (`pos`, `fiado`…) → qué compró el negocio. Vienen en
 *     `negocio.features`.
 *
 * **Nada se decide por el nombre del rol, su código legado ni los módulos**:
 * cada negocio arma sus propios roles, y uno que se llama "Cajero" puede tener
 * cualquier cosa. Una sección se ve si la persona tiene su permiso Y el plan
 * incluye su feature Y existe en el rubro.
 *
 * Sin permisos en la sesión (una guardada antes de que el backend los
 * mandara) no hay respaldo: `AuthContext` los pide a `/auth/me`, y si tampoco
 * vienen no se ve nada. Mostrar de más por un nombre de rol sería justo lo que
 * esto vino a sacar.
 *
 * Las features siguen fallando ABIERTAS con la lista vacía, como siempre (un
 * negocio con los códigos sin migrar no se queda sin menú): el corte de verdad
 * ya lo hacen los permisos, que el backend cruza con el plan.
 *
 * Y hay un tercer filtro, de otra naturaleza: el RUBRO (ver `rubro.ts`). Los
 * permisos y el plan dicen si te dejan entrar; el rubro dice si la sección
 * **existe** para ese tipo de negocio. Una farmacia con el plan más caro sigue
 * sin tener mesas de salón.
 */

export function tieneFeature(features: Feature[] | undefined, codigo: Feature): boolean {
  if (!features || features.length === 0) return true; // falla abierto
  return features.includes(codigo);
}

/** Secciones de primer nivel de la app. */
export type Seccion =
  | "pos"
  | "caja"
  | "inventario"
  | "productos"
  | "insumos"
  | "almacenes"
  | "movimientos"
  | "creditos"
  | "reportes"
  | "usuarios"
  | "reparto"
  /** La bandeja de pedidos que los clientes hacen desde la página (13-nov). */
  | "pedidos_web"
  /** El panel del mesero: el salón, lo que hay por servir y su turno. */
  | "salon"
  /** ABM de mesas y zonas: es del admin, no del mesero. */
  | "mesas"
  /**
   * El tablero de las mesas de billar: cobro por tiempo, consumos y cierre
   * (BILLAR_MODULO_SPEC). Es un extra (`billar`), no un rubro: lo puede tener
   * un billar o un bar con mesas de pool.
   */
  | "billar"
  /** Mesas de billar: las mesas, las tarifas, los avisos y el PIN. Del administrador. */
  | "mesas_billar"
  /**
   * Supervisión del billar: lo que hace la cajera, en vivo y sin tocar nada
   * (cajas, mesas, ventas, con quién hizo cada cosa). Del administrador.
   */
  | "supervision_billar"
  | "club_billar"
  /**
   * Supervisión de la farmacia (11-nov): lo que hace la auxiliar, en vivo y
   * sólo para mirar. Del dueño y el encargado (`caja.ver_todas`). Sólo farmacia.
   */
  | "supervision_farmacia"
  /**
   * Supervisión del local (12-nov): lo que hacen los cajeros del restaurante
   * (y de cualquier negocio de mostrador), en vivo, con el estado del equipo
   * de cada caja. Del dueño y el encargado (`caja.ver_todas`). Es la tercera
   * hermana: la farmacia y el billar tienen la suya, así que no existe ahí, ni
   * en belleza ni en el instituto (ver `FUERA_DE_RUBRO`). A diferencia de las
   * otras dos, desde acá se puede anular una venta (con PIN y motivo).
   */
  | "supervision_restaurante"
  /**
   * Toma de inventario (11-nov): contar lo que hay, lote por lote, y ajustar
   * con motivo. Es un movimiento de AJUSTE con pantalla propia. Sólo farmacia.
   */
  | "toma_inventario"
  /** La pestaña Billar de Reportes. */
  | "reportes_billar"
  /**
   * Tickets y pedidos: los pedidos con número del mostrador, el diseño y el
   * sonido de la TV que los llama y la numeración del día. Del encargado.
   */
  | "tickets"
  /** Despacho: marcar listo, llamar en la TV y entregar. Quien entrega. */
  | "despacho"
  /** Menú digital: las TVs del menú y la ficha de cada plato. Del encargado. */
  | "menu_digital"
  /**
   * Configuración › Ticket y recibo: el logo, los datos del negocio en el
   * recibo y el papel. De base en el restaurante desde el 15-nov (antes, con
   * los extras de pantallas).
   */
  | "config_recibo"
  /**
   * Configuración › Inventario y stock (09-nov): si el stock frena la venta.
   * Para el local que todavía no contó su mercadería.
   */
  | "config_inventario"
  /**
   * Configuración › Punto de venta (16-nov): cómo se ven los productos en el
   * POS (tarjetas o columnas por categoría, íconos, filtros, orden) y si se
   * cobra en la misma pantalla. Del dueño, como Inventario y stock.
   */
  | "config_pos"
  /**
   * «Mi punto de venta» (18-nov): lo mismo que Configuración › Punto de venta,
   * pero sólo para quien entró (vista, cobro, íconos, filtros, orden de las
   * categorías). Del cajero: quien configura el negocio ya tiene la suya.
   */
  | "mi_pos"
  /**
   * Inventario → «Agregados» (PLAN-AGREGADOS §7.6): los grupos de toppings y a
   * qué productos se asignan. Sólo se ve con el ajuste de Configuración
   * prendido (`negocio.usaAgregados`), que no es una feature del plan.
   */
  | "agregados"
  /**
   * Inventario → «Costos de platos» (CONTRATO-recetas-plato §3.5): cuánto
   * cuesta y cuánto deja cada plato con receta, y el aviso cuando cambia. Sólo
   * en el restaurante y con las recetas prendidas en Configuración
   * (`negocio.recetas.activas`), que no es una feature del plan.
   */
  | "costos_platos"
  /**
   * Inventario → «Producción» (CONTRATO-produccion-mermas §3.5, 29-nov): los
   * preparados (lo que la cocina deja listo antes de vender) y lo que se
   * preparó. Sólo en el restaurante, con las recetas prendidas Y «Preparaciones
   * y producción» (`negocio.recetas.produccion`), que no es una feature del plan.
   */
  | "produccion"
  /**
   * Inventario → «Mermas» (CONTRATO-produccion-mermas §4.2, 29-nov): lo que se
   * perdió sin venderse, con su motivo y su costo. Sólo en el restaurante y con
   * las recetas prendidas (no depende de «Preparaciones y producción»). No es
   * la pantalla de mermas de la farmacia (`pages/farmacia/Mermas.tsx`, dentro
   * de Reportes): es otra cosa, de otro rubro.
   */
  | "mermas"
  /**
   * Configuración › Tickets y despacho (10-nov): si se usa la pantalla de
   * Despacho y cuándo vuelve a 001 el número del pedido. Del encargado, como
   * Tickets y pedidos.
   */
  | "config_tickets"
  /**
   * El resumen de la farmacia como primer ítem DENTRO de Inventario. Es la
   * misma ruta que Inventario (`/inventario`): el grupo lleva a su primera
   * pantalla, y el sub-ítem dice cuál es. Sólo farmacia: en los demás rubros
   * Inventario sigue siendo un ítem solo, como siempre.
   */
  | "dashboard"
  /** Buscar un medicamento en el mostrador. Sólo farmacia. */
  | "busqueda"
  /** Los lotes que vencen y la plata parada en ellos. Sólo farmacia. */
  | "vencimientos"
  /** Lo que pidieron y no había. Sólo farmacia. */
  | "encargos"
  /**
   * El libro de psicotrópicos y estupefacientes: lo vendido con receta
   * archivada o valorada. Sólo farmacia.
   */
  | "controlados"
  /** A quién se le compra, y cuánto. Sólo farmacia. */
  | "proveedores"
  /**
   * Recibir la mercadería del proveedor: factura, lote y vencimiento por
   * línea. Es el movimiento de ENTRADA con pantalla propia. Sólo farmacia.
   */
  | "ingreso_mercaderia"
  /**
   * Dar de baja stock: vencido, dañado, robado o cargado de más. Es el
   * movimiento de SALIDA con pantalla propia. Sólo farmacia.
   */
  | "salida_mercaderia"
  /**
   * Mandar mercadería de una sucursal a otra, con su lote. Es el movimiento de
   * TRANSFERENCIA con pantalla propia. Sólo farmacia.
   */
  | "transferencia_mercaderia"
  /** Gastos operativos: el libro del resultado, aparte de la caja. */
  | "gastos"
  /**
   * Finanzas › «Día a día» (CONTRATO-dia-a-dia-tablero-movil-2dic §5.1, 2-dic):
   * lo que entró, lo que salió y lo que quedó cada día, y las metas de ahorro.
   * Es plata del dueño: pide `gastos.gestionar` Y `costos.ver`, con la feature
   * `gastos`. Sólo en el restaurante en esta primera versión.
   */
  | "dia_a_dia"
  /**
   * Finanzas › «Reparto entre socios» (12-dic): cuánto le toca a cada dueño de la
   * ganancia del mes. Sólo el dueño (`socios.gestionar`, que ninguna plantilla
   * salvo la del Administrador trae) y además `reportes.rentabilidad`: el
   * número sale del Estado de resultado, que pide esa llave.
   */
  | "socios"
  /**
   * Finanzas › «Mi plata» (billar, 20-dic): cuánto hay en el QR y en efectivo,
   * y que cuadre con el sistema. Sólo el dueño (`plata.gestionar`) y, en esta
   * primera versión, sólo en el billar.
   */
  | "mi_plata"
  /** Configuración › «Cierre del mes» (billar, 1-ene-2027): qué día termina el mes del negocio. */
  | "cierre_mes"
  /** El QR de cobro del negocio, la cuenta a la que entra la plata (18-oct). */
  | "qr_cobro"
  // ── Agenda de belleza: configuración ──
  /** Servicios con duración, profesionales y espacios, horarios y bloqueos (A8). */
  | "agenda_config"
  /** Las reglas del negocio y cómo se confirma una reserva online (A11). */
  | "config_negocio"
  | "config_sucursales"
  // ── Agenda de belleza (fase 1) ──
  /** A1: la agenda del día, columnas por profesional. */
  | "agenda"
  /** A3: la lista de hoy con los botones rápidos (y la cola, A6). */
  | "hoy"
  /** A10: las citas de quien ve sólo su agenda (el profesional). */
  | "mi_agenda"
  /** A7: fichas de cliente con su historial (ola B). */
  | "clientes"
  /** A9: las solicitudes que entraron por la reserva online (fase 2). */
  | "solicitudes"
  // ── Agenda de belleza (fase 2) ──
  /** Comisiones de los profesionales: producción, adelantos y liquidación. */
  | "comisiones"
  /**
   * "Mi producción" dentro de Mi agenda (A10): la comisión del profesional
   * que entró. No es una ruta: es la tarjeta de su pantalla.
   */
  | "mi_produccion"
  /** Producción, no-shows, ocupación y retención de la agenda. */
  | "reportes_agenda"
  /**
   * El reporte de pedidos de Yango y PedidosYa (PLAN-PEDIDOS-PLATAFORMA §3):
   * no es una ruta propia sino una ficha de Reportes. Existe como sección para
   * que dé entrada a Reportes a quien sólo tiene ése (como los de la agenda).
   */
  | "pedidos_plataforma"
  // ── Página del negocio (todas las verticales) ──
  /** "Mi página": el editor de la página pública del negocio. */
  | "mi_pagina"
  /** "Mis enlaces": los enlaces cortos con QR y clics. */
  | "mis_enlaces"
  /** "Mi asistente": preguntas frecuentes, mensajes y uso del chat de la página (extra). */
  | "mi_asistente"
  // ── CRM y promociones (PLAN-CRM-Y-PROMOCIONES) ──
  /** Promociones y cupones: el ABM, los cupones y el enlace de campaña. */
  | "promociones"
  /** Los clientes que no vuelven, los segmentos y el contacto por wa.me. */
  | "retencion"
  // ── Belleza fase 4 ──
  /** Vender gift cards, consultar su saldo y el listado. */
  | "gift_cards"
  /** Propinas por profesional (el profesional, sólo las suyas). */
  | "propinas"
  /** Qué insumos gasta cada servicio, y el costo y margen por servicio. */
  | "recetas_servicio"
  // ── Personal (PLAN-ROLES §9) ──
  /**
   * La gente del negocio, con o sin login: alta, darle o quitarle el acceso.
   * Sólo en los negocios con agenda (decisión del 07-oct).
   */
  | "personal"
  // ── Roles del negocio (PLAN-ROLES-NEGOCIO) ──
  /** Crear, renombrar, editar y borrar los roles del negocio, con su bitácora. */
  | "roles"
  // ── Vertical Educación, ronda 1 (PLAN-ACADEMIAS-TECNICO §8) ──
  /** E1: el tablero del día de la secretaría y la dirección (no el del docente). */
  | "academia_hoy"
  /** E2/E3: los grupos (el docente, sólo los suyos). */
  | "academia_grupos"
  /** E7/E6: los alumnos y su ficha. */
  | "academia_alumnos"
  /** E20: lo que llega desde la página del instituto. */
  | "academia_preinscripciones"
  /** E8: las cuotas que se deben, con el recordatorio por WhatsApp. */
  | "academia_cobranza"
  /** A1 (22-oct): cobrar las cuotas de un estudiante, fuera del POS. */
  | "academia_cobrar"
  /** E17: carreras, materias y planes de pago. */
  | "academia_carreras"
  /** Ajustes académicos: nota mínima, tolerancia, topes de promoción. */
  | "academia_ajustes"
  // ── Vertical Educación, ronda 2 (diseño del 16-oct + F1b) ──
  /** N1: el calendario de módulos, la pantalla de grupos de recepción y administración. */
  | "academia_calendario"
  /** E11: las clases de hoy del docente. */
  | "academia_mis_clases"
  /** Los estudiantes del docente: quién debe y quién tiene uniforme (3-dic). */
  | "academia_mis_alumnos"
  /** El QR de la cuenta del docente, que sube él mismo (3-dic). */
  | "academia_mi_qr"
  /** N6: pasar lista en la clase de hoy (el docente). */
  | "academia_lista"
  /** E13: cargar las notas de sus módulos (el docente). */
  | "academia_notas"
  /** E14/N8: la planilla de los docentes del mes. */
  | "academia_planilla"
  /** N9: el panel de control del dueño. */
  | "academia_control"
  /** Supervisión: el estado de hoy de cada grupo (3-dic). */
  | "academia_supervision"
  /** E18: los reportes del instituto. */
  | "academia_reportes"
  // ── Vertical Salud, rubro Nutrición (CONTRATO-nutricion-evaluacion-22nov) ──
  /**
   * La evaluación de pacientes: la lista, la ficha de evaluación inicial y la
   * planilla de controles de cada uno. Sólo en NUTRICION. Sin
   * `nutricion.editar`, todo de sólo lectura (ver `editaNutricion`).
   */
  | "nutricion"
  /**
   * El seguimiento del tratamiento semana a semana: peso, dosis, observaciones
   * y pagos (CONTRATO-nutricion-seguimiento-23nov). Sólo en NUTRICION. Sin
   * `seguimiento.editar`, todo de sólo lectura (ver `editaSeguimiento`).
   */
  | "seguimiento"
  /**
   * Los reportes del consultorio (25-nov-2026): pacientes, resultados,
   * tratamientos y pagos anotados. Un módulo de nutrición, no una ficha de
   * Reportes de ventas. Sólo en NUTRICION.
   */
  | "nutricion_reportes"
  // ── Rubro Pastelería (PLAN-TORTAS) ──
  /** La agenda de pedidos por encargo, su detalle y su edición. */
  | "pedidos_encargo"
  /**
   * Ajustes de pedidos: días de anticipación, anticipo mínimo, qué pasa al
   * cancelar y el extra personalizado. Quien sólo administra el catálogo entra
   * y ve «Precios por tamaño», que cuelga de ahí.
   */
  | "ajustes_pedidos"
  /** Las listas de precios por número de personas. */
  | "precios_tamano"
  /** «Cargar producción» (10-dic): lo que se prepara en el local entra al stock sin ser una compra. */
  | "cargar_produccion"
  // ── Marcado de asistencia con QR (extra `marcado_qr`, PLAN-MARCADO-QR) ──
  /** Marcar la propia entrada o salida con el lector de la app. Cualquiera con sesión. */
  | "marcar"
  /** Asistencia de hoy: quién marcó, a qué hora, quién falta, para revisar. */
  | "marcado_hoy"
  /** Qué se marca, el resumen del día y los equipos de cada sucursal. */
  | "marcado_config"
  // ── Jaulas de espera (rubro Mascotas, 26-dic-2026, feature `jaulas`) ──
  /** El tablero de las jaulas, lo que llega hoy y el historial del día. */
  | "jaulas"
  /** Las jaulas de cada sucursal: cuántas hay, de qué tamaño, en qué orden. */
  | "jaulas_config"
  /** Pasar productos de una sucursal a otra en un paso (27-dic-2026, rubros con agenda). */
  | "traspasos";

/**
 * Qué pide cada sección: un permiso (o varios, con `tambien`: alcanza con
 * cualquiera, y el primero que tenga manda el alcance) y la feature del plan.
 *
 * `alcance` distingue la pantalla de todos (GENERAL) de la de "lo suyo"
 * (PROPIO): la agenda de recepción y "Mi agenda" del profesional piden el
 * mismo permiso con distinto alcance. `sinGeneral` es la otra cara de "sólo lo
 * suyo" para los permisos que tienen su par general aparte: la pantalla de
 * quien hace lo suyo no se le muestra a quien administra lo de todos (el que
 * asigna los pedidos no tiene "Mis entregas").
 *
 * `feature: null` = la sección no se vende aparte; la decide el permiso. El
 * backend ya cruza los permisos con el plan, pero la feature se sigue mirando
 * porque la de la pantalla no siempre es la del permiso (Transferir mercadería
 * pide `multi_almacen`, y su permiso es de `inventario`).
 */
interface Requisito {
  permiso: string;
  /**
   * La sección no pide permiso: alcanza con la sesión y la feature. Es la de
   * marcar la propia asistencia (`marcar`): todo usuario es una persona del
   * negocio, y el backend la deja con `@SoloSesion`.
   */
  sinPermiso?: boolean;
  tambien?: string[];
  /**
   * Otro permiso que hace falta ADEMÁS (los dos a la vez, no cualquiera): «Día
   * a día» es de quien gestiona los gastos y además ve costos y ganancia.
   */
  ademas?: string;
  alcance?: "GENERAL" | "PROPIO";
  sinGeneral?: string;
  feature: Feature | null;
  /**
   * Otra feature que también la habilita (con cualquiera de las dos alcanza).
   * Personal nació con la agenda de belleza, y el instituto, que no tiene
   * agenda, la necesita para sus docentes.
   */
  oFeature?: Feature;
}

const REQUISITOS: Record<Seccion, Requisito> = {
  pos: { permiso: "ventas.vender", feature: "pos" },
  caja: { permiso: "caja.operar", feature: "caja" },
  // La primera pantalla de Inventario es el tablero (en farmacia, el suyo):
  // `dashboard` es la misma ruta y pide exactamente lo mismo, o el menú
  // mostraría un sub-ítem que lleva a una ruta que el guard rechaza.
  inventario: { permiso: "dashboard.ver", feature: "inventario" },
  dashboard: { permiso: "dashboard.ver", feature: "inventario" },
  // Artículos y Categorías son el ABM del catálogo: verlo (`catalogo.ver`) lo
  // tiene hasta el mesero, y no por eso administra los productos.
  productos: { permiso: "catalogo.editar", feature: "catalogo" },
  insumos: { permiso: "insumos.gestionar", feature: "insumos" },
  // Con `inventario`, como en el backend (`almacenes.administrar` es de esa
  // feature) y como en la app desde el 15-oct: todo negocio tiene su almacén y
  // lo tiene que poder ver. Con `multi_almacen` la pantalla desaparecía en los
  // negocios de un local (Kevin: "¿dónde está almacén?"). Lo que vende
  // `multi_almacen` es registrar OTRO: sin él Almacenes no ofrece "Nuevo".
  // Belleza sigue pidiendo `multi_almacen` (ver `puedeVer`).
  almacenes: { permiso: "almacenes.administrar", feature: "inventario" },
  movimientos: { permiso: "inventario.mover", feature: "inventario" },
  // Recibir y dar de baja mercadería SON movimientos de inventario, con
  // pantalla propia: la misma llave que `movimientos`.
  ingreso_mercaderia: { permiso: "inventario.mover", feature: "inventario" },
  salida_mercaderia: { permiso: "inventario.mover", feature: "inventario" },
  // Transferir es mover stock entre sucursales: sin el plan de varias
  // sucursales (la llave de Sucursales) no hay a dónde.
  transferencia_mercaderia: { permiso: "inventario.mover", feature: "multi_almacen" },
  // Las cuentas por cobrar las abre quien fía o quien cobra los abonos.
  creditos: { permiso: "credito.otorgar", tambien: ["credito.cobrar"], feature: "fiado" },
  reportes: { permiso: "reportes.ver", feature: "reportes" },
  usuarios: { permiso: "usuarios.administrar", feature: "usuarios" },
  // "Mis entregas" es la pantalla de quien reparte lo que le asignan; quien
  // gestiona todos los pedidos (`delivery.asignar`) lo hace desde el POS.
  reparto: { permiso: "entregas.realizar", sinGeneral: "delivery.asignar", feature: "delivery" },
  // Los pedidos que llegan de la página (13-nov): los acepta quien asigna los
  // deliveries (cajero, encargado, administrador), con la feature `delivery`.
  // Desde el 14-nov un negocio sin `delivery` también los recibe, sólo para
  // recoger (PLAN-DELIVERY-EXTERNO §2.2): con `recoger` alcanza, y el plan le
  // recorta `delivery.asignar`, así que su cajero entra con `ventas.vender`
  // (las rutas de la bandeja aceptan cualquiera de las dos).
  pedidos_web: { permiso: "delivery.asignar", tambien: ["ventas.vender"], feature: "delivery", oFeature: "recoger" },
  // El panel del salón: el mesero (sus mesas) y quien supervisa el salón.
  salon: { permiso: "salon.atender", feature: "salon" },
  // El ABM de mesas y zonas, parte de la misma sección vendida.
  mesas: { permiso: "salon.administrar", feature: "salon" },
  // Billar: quien atiende las mesas de pool (el cajero).
  billar: { permiso: "billar.operar", feature: "billar" },
  // Las mesas de billar y sus tarifas son del administrador; la pestaña de
  // Reportes, de quien ve los reportes. Las dos con el mismo extra.
  mesas_billar: { permiso: "billar.admin", feature: "billar" },
  // Supervisión: lo mismo que Mesas de billar. Quien administra el billar mira
  // cómo atienden, sin tener que atender él (no pide caja propia).
  supervision_billar: { permiso: "billar.admin", feature: "billar" },
  // El Club de jugadores frecuentes: lo opera quien atiende el billar.
  club_billar: { permiso: "billar.operar", feature: "billar" },
  // Supervisión de la farmacia: la misma llave que abre las cajas ajenas (el
  // dueño y el encargado). Sin permiso nuevo a propósito: así una farmacia dada
  // de alta ayer la tiene sin migración.
  supervision_farmacia: { permiso: "caja.ver_todas", feature: "caja" },
  // La del local, con la misma llave y por lo mismo: un restaurante que ya
  // trabaja la tiene sin migración, y el cajero (que sólo ve su caja) no.
  // Anular desde ahí pide además `ventas.anular` y el PIN, como el Historial.
  supervision_restaurante: { permiso: "caja.ver_todas", feature: "caja" },
  // Contar y ajustar es mover inventario, con pantalla propia: la misma llave
  // que Ingreso y Salida de mercadería.
  toma_inventario: { permiso: "inventario.mover", feature: "inventario" },
  reportes_billar: { permiso: "reportes.ver", feature: "billar" },
  // Los pedidos con número (extra `tickets_pedido`): la TV y la numeración
  // son del encargado; despachar, de quien entrega (también la caja).
  tickets: { permiso: "tickets.configurar", feature: "tickets_pedido" },
  despacho: { permiso: "tickets.despachar", feature: "tickets_pedido" },
  menu_digital: { permiso: "menu_digital.editar", feature: "menu_digital" },
  // El recibo y el logo, con su permiso desde el 31-oct (el backend pide lo
  // mismo para guardarlos). Antes entraba cualquiera que configurara una de
  // las pantallas, y el logo es también el de la página pública: quién lo
  // cambia lo decide el dueño en Roles (Kevin).
  //
  // Sin feature desde el 15-nov, como en el backend (`c3e880f`) y en la app
  // (`PermisosPantallas.veConfigRecibo`): todo restaurante imprime el papel
  // del cliente, tenga TVs o no, y uno sin «Tickets y pedidos» ni «Menú
  // digital» no tenía dónde poner su logo ni achicar el recibo. Lo que queda
  // es el permiso y el rubro (`SOLO_EN_RUBRO`). El papel de quien nunca lo
  // configuró no cambia: ver `aplicaDisenoRecibo`.
  config_recibo: { permiso: "recibo.configurar", feature: null },
  // Buscar un medicamento es consultar el catálogo y dónde hay: parte de
  // atender el mostrador. No se vende aparte.
  busqueda: { permiso: "catalogo.ver", feature: null },
  // La feature es la que exige el backend (`lotes`, sólo en PRO): con
  // `inventario` una farmacia BASICO veía la sección y entraba a un 403.
  vencimientos: { permiso: "lotes.gestionar", feature: "lotes" },
  encargos: { permiso: "encargos.gestionar", feature: "encargos" },
  // Una obligación legal, no algo que se vende aparte.
  controlados: { permiso: "controlados.libro", feature: null },
  proveedores: { permiso: "proveedores.gestionar", feature: "inventario" },
  gastos: { permiso: "gastos.gestionar", feature: "gastos" },
  // Lo mismo que pide el backend en `/dia-a-dia` y `/metas-ahorro` (D7, sin
  // permisos ni features nuevos): la feature y el permiso de Gastos, y además
  // `costos.ver`, porque lo que queda cada día es la ganancia del dueño.
  dia_a_dia: { permiso: "gastos.gestionar", ademas: "costos.ver", feature: "gastos" },
  // El mismo permiso y la misma feature que el backend (`SociosController`), y
  // además `reportes.rentabilidad`: sin poder ver el Estado de resultado no hay
  // ganancia que repartir (la carga pide `/reportes/financiero`).
  socios: { permiso: "socios.gestionar", ademas: "reportes.rentabilidad", feature: "reportes_rentabilidad" },
  // El mismo permiso y la misma feature que el backend (`PlataController`).
  mi_plata: { permiso: "plata.gestionar", feature: "billar" },
  // Lo mismo que pide el backend en `PATCH /reportes/cierre-mes`.
  cierre_mes: { permiso: "negocio.configurar", feature: null },
  // El mismo permiso que pide el backend para cambiarlo (de fábrica, sólo el
  // Administrador desde el 16-oct) y la feature de los cobros por QR.
  qr_cobro: { permiso: "qr.configurar", feature: "pago_qr_mixto" },
  // ── Agenda de belleza ──
  agenda: { permiso: "agenda.ver", alcance: "GENERAL", feature: "agenda" },
  hoy: { permiso: "agenda.ver", alcance: "GENERAL", feature: "agenda" },
  mi_agenda: { permiso: "agenda.ver", alcance: "PROPIO", feature: "agenda" },
  agenda_config: { permiso: "agenda.configurar", feature: "agenda" },
  // Las reglas del negocio (A11): el mismo permiso que el backend pide para
  // guardarlas. Es `negocio.configurar` (sólo el Administrador en las
  // plantillas) y no `agenda.configurar`: el Encargado arma servicios y
  // horarios, pero cómo entran las reservas lo decide el dueño.
  config_negocio: { permiso: "negocio.configurar", feature: "agenda" },
  // La cartera de clientes (A7) es la general; el profesional ve la ficha
  // mínima desde su cita, no la lista.
  clientes: { permiso: "cliente.ver_ficha", alcance: "GENERAL", feature: "clientes" },
  solicitudes: { permiso: "reservas.aprobar", feature: "reserva_online" },
  // La pantalla de comisiones es la de todos; con alcance PROPIO se ve la
  // suya en Mi agenda.
  comisiones: { permiso: "comisiones.ver", alcance: "GENERAL", feature: "comisiones" },
  mi_produccion: { permiso: "comisiones.ver", alcance: "PROPIO", feature: "comisiones" },
  reportes_agenda: { permiso: "agenda.reportes", feature: "agenda" },
  // Con cualquiera de las dos features (una por plataforma, extras que el
  // operador prende por negocio); el permiso del reporte es `plataformas.ver`.
  pedidos_plataforma: { permiso: "plataformas.ver", feature: "pedidos_yango", oFeature: "pedidos_pedidosya" },
  // ── Página del negocio, CRM y promociones ──
  mi_pagina: { permiso: "negocio.configurar", feature: "pagina_publica" },
  mis_enlaces: { permiso: "negocio.configurar", feature: "enlaces_cortos" },
  // El asistente de la página es un EXTRA: fuera de todos los planes.
  mi_asistente: { permiso: "negocio.configurar", feature: "asistente_pagina" },
  promociones: { permiso: "promociones.gestionar", feature: "promociones" },
  retencion: { permiso: "cliente.marketing", feature: "clientes_retencion" },
  // ── Belleza fase 4 ──
  gift_cards: { permiso: "vales.vender", feature: "gift_cards" },
  // QA N2-01: quien sólo entrega propinas (`propinas.pagar`) entra igual:
  // tiene que ver qué entrega. El backend pide lo mismo en GET /propinas.
  propinas: { permiso: "propinas.ver", tambien: ["propinas.pagar"], feature: "propinas" },
  recetas_servicio: { permiso: "consumo.recetas", feature: "consumo_servicio" },
  // Personal va con la feature `agenda` (07-oct): sólo en los negocios con
  // agenda. O con `academia`: los docentes del instituto son su Personal.
  personal: { permiso: "personal.gestionar", feature: "agenda", oFeature: "academia" },
  // Los roles del negocio existen en todos los rubros y no se venden aparte.
  roles: { permiso: "roles.gestionar", feature: null },
  // La ficha única de cada sucursal (02-nov): dirección, ubicación y horario.
  // Para todos los rubros y sin feature: el dueño, como Mi página.
  config_sucursales: { permiso: "negocio.configurar", feature: null },
  // Vender sin stock (09-nov): cómo trabaja el local, no algo que se venda
  // aparte. El dueño, sin feature, como el backend (`control-stock`).
  config_inventario: { permiso: "negocio.configurar", feature: null },
  // Cómo se ve y cómo cobra el punto de venta (16-nov): cómo trabaja el local,
  // no algo que se venda aparte. Lo mismo que pide el backend en `/pos/config`.
  config_pos: { permiso: "negocio.configurar", feature: null },
  // Lo propio de cada cajero (18-nov): la ve quien ve el punto de venta (lo
  // mismo que `pos`), salvo quien configura el negocio. Ése no tiene capa
  // propia —lo que cambia es lo de todos (CONTRATO-pos-por-cajero R2)— y ya
  // tiene Configuración › Punto de venta. Es el `sinGeneral` de siempre: la
  // pantalla de lo suyo no se le muestra a quien administra lo de todos.
  mi_pos: { permiso: "ventas.vender", sinGeneral: "negocio.configurar", feature: "pos" },
  // Los grupos de toppings son parte del catálogo: lo mismo que Artículos. Que
  // el negocio los use lo decide el ajuste de Configuración (ver `puedeVer`).
  agregados: { permiso: "catalogo.editar", feature: "catalogo" },
  // El costo y lo que deja cada plato (27-nov): plata del negocio, la misma
  // llave que el costo en todas partes (el backend pide `costos.ver` en
  // `/recetas-plato/costos`). Sin feature: que el negocio use recetas lo decide
  // el ajuste de Configuración (ver `puedeVer`).
  costos_platos: { permiso: "costos.ver", feature: null },
  // Preparar y anular lo preparado (29-nov) es manejar insumos: la misma llave
  // que pide el backend en `/produccion`. Sin feature, como `costos_platos`:
  // que el negocio prepare lo decide el ajuste de Configuración (ver `puedeVer`).
  produccion: { permiso: "insumos.gestionar", feature: null },
  // Registrar y anular mermas (29-nov) también es manejar insumos (`/mermas`
  // pide lo mismo). Sin feature: vale con las recetas prendidas (ver `puedeVer`).
  mermas: { permiso: "insumos.gestionar", feature: null },
  // Despacho apagable y numeración por turno (10-nov): lo mismo que pide el
  // backend para `/tickets/config`.
  config_tickets: { permiso: "tickets.configurar", feature: "tickets_pedido" },
  // ── Educación (PLAN-ACADEMIAS-TECNICO §5.2) ──
  // Hoy es de la secretaría y la dirección: el docente (academia.ver PROPIO)
  // entra a sus grupos, como el profesional entra a "Mi agenda".
  academia_hoy: { permiso: "academia.ver", alcance: "GENERAL", feature: "academia" },
  academia_grupos: { permiso: "academia.ver", feature: "academia" },
  // Desde la ronda 2 el docente no tiene la lista de estudiantes ni su ficha
  // (D6: nunca teléfonos ni montos): ve a los suyos en la lista y en notas.
  academia_alumnos: { permiso: "academia.ver", alcance: "GENERAL", feature: "academia" },
  // La bandeja existe sólo con el formulario de la página prendido: sin él no
  // llega nada (igual que las solicitudes con `reserva_online`).
  academia_preinscripciones: { permiso: "academia.inscribir", feature: "preinscripcion_online" },
  academia_cobranza: { permiso: "academia.cobranza", feature: "academia" },
  // Cobrar a estudiante (A1): lo mismo que el backend pide para buscar al
  // alumno y traer su carrito (inscribir o gestionar la cobranza). El docente
  // no lo tiene.
  academia_cobrar: { permiso: "academia.cobranza", tambien: ["academia.inscribir"], feature: "academia" },
  academia_carreras: { permiso: "academia.configurar", feature: "academia" },
  academia_ajustes: { permiso: "academia.configurar", feature: "academia" },
  // ── Educación, ronda 2 ──
  // El calendario es de recepción y administración; el docente entra por sus
  // clases (el backend igual le recorta el calendario a sus grupos).
  academia_calendario: { permiso: "academia.ver", alcance: "GENERAL", feature: "academia" },
  // Lo del docente pide el alcance PROPIO: la recepción también puede pasar
  // lista (asistencia.registrar GENERAL), pero lo hace desde el grupo y no
  // tiene un "Mis clases" en el menú. Coordinación y dirección, lo mismo.
  academia_mis_clases: { permiso: "asistencia.registrar", alcance: "PROPIO", feature: "asistencia" },
  academia_lista: { permiso: "asistencia.registrar", alcance: "PROPIO", feature: "asistencia" },
  academia_mis_alumnos: { permiso: "asistencia.registrar", alcance: "PROPIO", feature: "asistencia" },
  academia_mi_qr: { permiso: "asistencia.registrar", alcance: "PROPIO", feature: "asistencia" },
  academia_notas: { permiso: "notas.registrar", alcance: "PROPIO", feature: "notas" },
  academia_planilla: { permiso: "planilla.ver", alcance: "GENERAL", feature: "planilla_docente" },
  academia_control: { permiso: "academia.control", feature: "academia" },
  academia_supervision: { permiso: "academia.supervision", feature: "academia" },
  // Los del instituto, con el permiso de siempre de los reportes.
  academia_reportes: { permiso: "reportes.ver", feature: "academia" },
  // ── Nutrición ──
  // Ver los pacientes; registrar es `nutricion.editar`, adentro.
  nutricion: { permiso: "nutricion.ver", feature: "nutricion" },
  // Ver la hoja de seguimiento; cargar semanas es `seguimiento.editar`, adentro.
  // No pide `nutricion.ver`: un rol puede tener sólo el seguimiento.
  seguimiento: { permiso: "seguimiento.ver", feature: "nutricion" },
  // Los reportes del módulo: su propio permiso (sensible), no `reportes.ver`.
  nutricion_reportes: { permiso: "nutricion.reportes", feature: "nutricion" },
  // ── Pastelería ──
  pedidos_encargo: { permiso: "pedidos_encargo.ver", feature: "pedidos_encargo" },
  // Además de leer los ajustes, pide tener algo adentro: guardarlos o las
  // listas de precios (ver `puedeVer`).
  ajustes_pedidos: { permiso: "pedidos_encargo.ver", feature: "pedidos_encargo" },
  precios_tamano: { permiso: "catalogo.editar", feature: "venta_por_tamanos" },
  // Sumar lo que salió de la cocina es mover stock: el mismo permiso que Movimientos (el Cajero no lo tiene).
  cargar_produccion: { permiso: "inventario.mover", feature: "inventario" },
  // ── Marcado de asistencia (extra `marcado_qr`, todos los rubros) ──
  marcar: { permiso: "", sinPermiso: true, feature: "marcado_qr" },
  marcado_hoy: { permiso: "marcado.ver", feature: "marcado_qr" },
  marcado_config: { permiso: "marcado.configurar", feature: "marcado_qr" },
  // ── Jaulas de espera (rubro Mascotas): lo mismo que pide el backend ──
  // Ver el tablero lo tienen el dueño, el encargado, la recepción y quien
  // baña; armar las jaulas, sólo el dueño y el encargado. Meter, mover y
  // retirar (`jaulas.gestionar`) se mira adentro, botón por botón.
  jaulas: { permiso: "jaulas.ver", feature: "jaulas" },
  jaulas_config: { permiso: "jaulas.configurar", feature: "jaulas" },
  // Mandar a otra sucursal lo que allá falta (27-dic): permiso propio, para que
  // lo tenga la recepción sin recibir también las entradas y los ajustes.
  traspasos: { permiso: "inventario.traspasar", feature: "inventario" },
};

/**
 * Las secciones que dan entrada a Reportes, la única pantalla de reportes del
 * sistema (13-oct-2026): la general y las de los reportes que se pueden tener
 * sueltos —la recepción ve los de la agenda sin ver las ventas; quien arma las
 * recetas, el costo y margen por servicio—. Alcanza con una: así nadie gana ni
 * pierde un reporte por haberlos juntado. Adentro, cada reporte pide lo suyo
 * (`pages/reportes/catalogo.ts`).
 */
export const SECCIONES_REPORTES: readonly Seccion[] = [
  "reportes",
  "reportes_agenda",
  "recetas_servicio",
  "pedidos_plataforma",
];

/** ¿Tiene la entrada Reportes? Con `puede` de la sesión (o `puedeVer` con un contexto). */
export function veReportes(puede: (seccion: Seccion) => boolean): boolean {
  return SECCIONES_REPORTES.some((s) => puede(s));
}

/** El permiso que pide una sección (para tests y para explicar un rechazo). */
export function permisoDeSeccion(seccion: Seccion): string {
  return REQUISITOS[seccion].permiso;
}

/**
 * Features que NO fallan abiertas: sin la feature en la lista, la sección no
 * existe aunque la lista venga vacía. Son las nuevas de verdad —ningún negocio
 * las tuvo antes— y se prenden a mano por negocio: el fail-open de siempre se
 * las mostraría a quien no las tiene. A Omar no le aparece "Mi página" hasta
 * que se la prendan.
 */
const FEATURES_ESTRICTAS: Feature[] = [
  "agenda",
  "clientes",
  "reserva_online",
  "comisiones",
  "pagina_publica",
  "enlaces_cortos",
  "asistente_pagina",
  "promociones",
  "clientes_retencion",
  "gift_cards",
  "propinas",
  "consumo_servicio",
  "ficha_tecnica",
  // Billar nace ahora: ningún negocio lo tuvo, se prende a mano.
  "billar",
  // La vertical Educación, ídem (y sólo compatibles con EDUCACION).
  "academia",
  "asistencia",
  "notas",
  "planilla_docente",
  "preinscripcion_online",
  // Tickets y despacho y el menú digital nacen el 29-oct para una pollería
  // de mostrador.
  "tickets_pedido",
  "menu_digital",
  // Pedidos de Yango y PedidosYa (15-nov): extras que nadie tuvo antes; sin la
  // feature en la lista no hay botón ni reporte, aunque la lista venga vacía.
  "pedidos_yango",
  "pedidos_pedidosya",
  // La evaluación de pacientes (22-nov): nace con la vertical Salud, donde
  // viene siempre; nadie la tuvo antes.
  "nutricion",
  // Las tres de la pastelería (30-nov): sólo existen en ese rubro.
  "venta_por_tamanos",
  "precio_libre",
  "pedidos_encargo",
  // El marcado de asistencia con QR (08-nov): un extra que se prende a mano.
  "marcado_qr",
  // Las jaulas de espera (26-dic): nacen con Espuma Pet, nadie las tuvo antes.
  "jaulas",
];

/**
 * Secciones que NO existen en un rubro. Es una lista NEGRA y no una blanca a
 * propósito: lo que no está acá se ve, que es como funcionaba antes de que el
 * rubro existiera. Así, agregar un rubro nuevo no le apaga el menú a nadie por
 * un olvido, y los negocios que ya trabajan no se enteran de este archivo.
 *
 * Por eso mismo sólo están FARMACIA y los rubros de belleza, que nacieron
 * después de esta lista. Que un minimarket vea "Mesas del salón" es raro, pero
 * es lo que ve hoy: sacárselo es otra decisión, de otro día, con su propio
 * cliente mirando. Acá no se toca nada que ya funcione.
 */
/**
 * Secciones que **nacen** de un rubro y no existen fuera de él. Es la lista
 * BLANCA, la otra mitad del par: la negra protege lo que ya existía (ante la
 * duda, se ve), y ésta encierra lo que se construyó para un rubro puntual
 * (ante la duda, no se ve). Una pollería no tiene por qué encontrarse una
 * pantalla llamada "Buscar medicamento".
 */
const SOLO_EN_RUBRO: Partial<Record<Seccion, Rubro[]>> = {
  dashboard: ["FARMACIA"],
  busqueda: ["FARMACIA"],
  // `qr_cobro` ya no está acá: nació en el billar (18-oct), después lo sumaron
  // el instituto (ronda 2, R5) y el restaurante (4-nov), y desde el 08-nov es
  // de todos los rubros (el dueño: "es para todos, en una configuración
  // general"). Lo sigue pidiendo `pago_qr_mixto` y el permiso `qr.configurar`.
  vencimientos: ["FARMACIA"],
  encargos: ["FARMACIA"],
  controlados: ["FARMACIA"],
  proveedores: ["FARMACIA"],
  supervision_farmacia: ["FARMACIA"],
  toma_inventario: ["FARMACIA"],
  // Las dos pantallas guiadas son del rubro. Un restaurante sigue cargando
  // entradas y salidas desde Movimientos con el formulario de siempre: acá no
  // se le saca nada, se le agrega un atajo a la farmacia.
  ingreso_mercaderia: ["FARMACIA"],
  salida_mercaderia: ["FARMACIA"],
  transferencia_mercaderia: ["FARMACIA"],
  // La agenda nace en belleza. Además de la feature estricta, el rubro: un
  // restaurante o una farmacia no ven nada nuevo aunque alguien les prenda
  // `agenda` en el panel por error.
  agenda_config: RUBROS_BELLEZA,
  config_negocio: RUBROS_BELLEZA,
  // Segundo candado de la agenda, además de su feature: Omar y la farmacia no
  // se encuentran con ella aunque alguien la prenda a mano en el panel.
  agenda: RUBROS_BELLEZA,
  hoy: RUBROS_BELLEZA,
  mi_agenda: RUBROS_BELLEZA,
  clientes: RUBROS_BELLEZA,
  solicitudes: RUBROS_BELLEZA,
  comisiones: RUBROS_BELLEZA,
  mi_produccion: RUBROS_BELLEZA,
  reportes_agenda: RUBROS_BELLEZA,
  gift_cards: RUBROS_BELLEZA,
  propinas: RUBROS_BELLEZA,
  recetas_servicio: RUBROS_BELLEZA,
  // Los pedidos con número son del restaurante de mostrador: segundo candado
  // además de la feature, que el backend ya ata a la vertical Gastronomía.
  tickets: ["RESTAURANTE"],
  despacho: ["RESTAURANTE"],
  menu_digital: ["RESTAURANTE"],
  config_recibo: ["RESTAURANTE"],
  // Vender sin stock nació para la pollería que no tiene un día para contar
  // sus bebidas (09-nov). La farmacia no puede (el lote sale del stock) y el
  // resto de los rubros no lo pidió: ante la duda, no se ve.
  config_inventario: ["RESTAURANTE"],
  // Lo pidió el restaurante (16-nov) y su lista de Configuración es la única
  // que lo ofrece. La farmacia arma su catálogo aparte: no tiene qué elegir.
  config_pos: ["RESTAURANTE"],
  // La misma pantalla, para el cajero: existe donde existe la del dueño.
  mi_pos: ["RESTAURANTE"],
  // El ajuste vive en esa misma pantalla, así que el rubro es el mismo.
  agregados: ["RESTAURANTE"],
  // Las recetas del plato son del restaurante (el backend no deja prenderlas en otro rubro).
  costos_platos: ["RESTAURANTE"],
  // Los preparados cuelgan de las recetas: el mismo rubro.
  produccion: ["RESTAURANTE"],
  // Las mermas con motivo, también (la farmacia tiene las suyas, en Reportes).
  mermas: ["RESTAURANTE"],
  // «Día a día» y las metas (2-dic): la primera versión es del restaurante (D6;
  // el backend es genérico). Los demás rubros siguen con el menú de siempre.
  dia_a_dia: ["RESTAURANTE"],
  // «Mi plata» (20-dic): la primera versión es del billar (el backend es
  // genérico). El restaurante y los demás siguen con el menú de siempre.
  mi_plata: ["BILLAR"],
  // El cierre del mes (1-ene-2027): el billar y el restaurante; el backend lo
  // rechaza en los demás y `cierreMesDe` no lo lee.
  cierre_mes: ["BILLAR", "RESTAURANTE"],
  config_tickets: ["RESTAURANTE"],
  // Personal existe sólo en los negocios con agenda (07-oct): Omar tiene su
  // gente cargada por el backfill, pero no ve la pantalla. El instituto sí:
  // ahí carga a sus docentes y su NIT (sin retención desde el 08-nov).
  personal: [...RUBROS_BELLEZA, "ACADEMIA"],
  // La evaluación de pacientes es del consultorio de nutrición: segundo
  // candado además de su feature estricta.
  nutricion: ["NUTRICION"],
  // El seguimiento del tratamiento, lo mismo (23-nov).
  seguimiento: ["NUTRICION"],
  // Y sus reportes (25-nov).
  nutricion_reportes: ["NUTRICION"],
  // Los pedidos por encargo y las tablas de tamaños son de la pastelería: el
  // servidor las rechaza en cualquier otro rubro.
  pedidos_encargo: ["PASTELERIA"],
  ajustes_pedidos: ["PASTELERIA"],
  precios_tamano: ["PASTELERIA"],
  // El servidor responde 400 a «Cargar producción» en cualquier otro rubro.
  cargar_produccion: ["PASTELERIA"],
  // Las jaulas de espera nacieron para la peluquería de mascotas, que es de la
  // vertical Belleza: segundo candado además de la feature estricta, como la
  // agenda. Va con todo Belleza y no sólo MASCOTAS porque hay peluquerías de
  // mascotas dadas de alta como PELUQUERIA (Espuma Pet en PROD, hasta que le
  // cambien el rubro): con la feature prendida en el panel tienen que verlas.
  jaulas: RUBROS_BELLEZA,
  jaulas_config: RUBROS_BELLEZA,
  // El permiso existe sólo en la vertical Belleza: los demás rubros traspasan
  // como hasta ahora (la farmacia, con «Transferir mercadería»).
  traspasos: RUBROS_BELLEZA,
};

/**
 * Belleza va acá aunque el backend ya no le da `salon` ni `insumos` (la
 * plantilla de su vertical las excluye): es el segundo candado. Las features
 * fallan abiertas, así que un salón con la lista vacía —o con una feature
 * prendida a mano en el panel— vería "Mesas" en el menú.
 */
const FUERA_DE_RUBRO: Partial<Record<Seccion, Rubro[]>> = {
  // El instituto ya tiene sus Sedes en Configuración (con su horario de
  // atención): otra entrada "Sedes" sería la misma pantalla dos veces.
  config_sucursales: ["ACADEMIA"],
  // El salón entero es de restaurante: una farmacia no atiende mesas, y una
  // peluquería tampoco (su "salón" es otra cosa). Un instituto, menos. La
  // licorería vende en el mostrador: ni mesas, ni insumos, ni billar. Un
  // consultorio de nutrición, tampoco, ni una pastelería.
  mesas: ["FARMACIA", ...RUBROS_BELLEZA, "ACADEMIA", "LICORERIA", "NUTRICION", "PASTELERIA"],
  salon: ["FARMACIA", ...RUBROS_BELLEZA, "ACADEMIA", "LICORERIA", "NUTRICION", "PASTELERIA"],
  // Los insumos son materia prima: harina, aceite, pollo crudo. Una farmacia
  // no transforma nada, compra y vende lo mismo. El tinte de un salón se
  // gasta, pero no es una receta que se descuente al vender.
  insumos: ["FARMACIA", ...RUBROS_BELLEZA, "ACADEMIA", "LICORERIA", "NUTRICION", "PASTELERIA"],
  // Una farmacia o un salón de belleza no tienen mesas de pool, aunque alguien
  // les prenda el extra en el panel por error.
  billar: ["FARMACIA", ...RUBROS_BELLEZA, "ACADEMIA", "LICORERIA", "NUTRICION", "PASTELERIA"],
  mesas_billar: ["FARMACIA", ...RUBROS_BELLEZA, "ACADEMIA", "LICORERIA", "NUTRICION", "PASTELERIA"],
  supervision_billar: ["FARMACIA", ...RUBROS_BELLEZA, "ACADEMIA", "LICORERIA", "NUTRICION", "PASTELERIA"],
  club_billar: ["FARMACIA", ...RUBROS_BELLEZA, "ACADEMIA", "LICORERIA", "NUTRICION", "PASTELERIA"],
  reportes_billar: ["FARMACIA", ...RUBROS_BELLEZA, "ACADEMIA", "LICORERIA", "NUTRICION", "PASTELERIA"],
  // La Supervisión del local va en la lista NEGRA y no en la blanca: el
  // minimarket o la ferretería que cobran en caja la necesitan igual que el
  // restaurante. La farmacia y el billar ya tienen la suya (con sus libros y
  // sus mesas): dos "Supervisión" en el menú serían la misma pregunta con dos
  // respuestas. Belleza y el instituto no la pidieron.
  supervision_restaurante: ["FARMACIA", "BILLAR", ...RUBROS_BELLEZA, "ACADEMIA"],
  // En un instituto lo que se debe son cuotas, y eso es Cobranza
  // (PLAN-ACADEMIAS §4): "Cuentas por cobrar" no aparece.
  creditos: ["ACADEMIA"],
  // El resultado de un instituto es otro (cuotas, planilla docente): este
  // reparto se arma con el Estado de resultado común y no le sirve.
  socios: ["ACADEMIA"],
};

export interface ContextoPermisos {
  features?: Feature[];
  /** `negocio.tipoNegocio` del login. Sin rubro, se ve lo que no es de un rubro. */
  rubro?: string;
  /**
   * Permisos efectivos del login, ya cruzados con el plan. `undefined` (una
   * sesión vieja que todavía no los trajo de `/auth/me`) = ninguno.
   */
  permisos?: string[];
  permisosPropios?: string[];
  /**
   * D9 (revisión del 08-nov): quien entra dicta clases aunque no sea docente
   * (el dueño que también enseña, con módulos asignados). Lo dice
   * `GET /academia/soy-docente`; sin la respuesta, no.
   */
  dictaClases?: boolean;
  /**
   * `negocio.pedidosWeb` del login: el negocio recibe pedidos de su página por
   * el sistema. «Pedidos web» sólo se ve con `true` (CONTRATO-PEDIDOS-WEB §9):
   * un negocio con delivery que nunca lo prendió, como Omar, ve el menú de siempre.
   */
  pedidosWeb?: boolean;
  /**
   * `negocio.usaAgregados`: el dueño prendió «Productos con agregados» en
   * Configuración. «Agregados» sólo se ve con `true`; sin el dato (sesión o
   * backend viejo) no se ve, que es como funcionó siempre.
   */
  usaAgregados?: boolean;
  /**
   * Las recetas del plato prendidas (`recetasActivas(negocio)` de
   * `lib/recetas/donde.ts`, CONTRATO-recetas-plato §3.5). «Costos de platos»
   * y «Mermas» (29-nov) sólo se ven con `true`; sin el dato (sesión o backend
   * viejo, otro rubro) no se ven, y el menú queda como siempre.
   */
  recetas?: boolean;
  /**
   * «Preparaciones y producción» prendido (`produccionPrendida(negocio)`,
   * CONTRATO-produccion-mermas §3.5). «Producción» sólo se ve con esto y con
   * `recetas`; sin el dato no se ve, y el menú queda como siempre.
   */
  produccion?: boolean;
  /**
   * `negocio.sucursalesActivas` del login. «Traspasos» no se ve cuando se sabe
   * que hay un solo local (y el plan no trae depósitos): no hay a dónde mandar.
   */
  sucursalesActivas?: number;
}

type ConPermisos = Pick<SesionUsuario, "permisos" | "permisosPropios"> | null | undefined;

/** ¿Tiene este permiso, con cualquier alcance? Sin permisos en la sesión, no. */
export function tienePermiso(usuario: ConPermisos, codigo: string): boolean {
  return !!usuario?.permisos?.includes(codigo);
}

/**
 * ¿Se le ofrece "Aprobar" en un movimiento de inventario de este tipo? Y
 * "Anular" uno ya aprobado: deshace la aprobación y el servidor pide lo mismo.
 *
 * Es la regla de `puedeAprobar` del backend (`movimiento.service.ts`):
 *
 * - Una TRANSFERENCIA pide SIEMPRE `inventario.aprobar_transferencias`
 *   (16-oct): mueve mercadería entre locales, y si falta algo entre dos
 *   sucursales tiene que haber pocas personas que la hayan dado por buena.
 *   Viene de fábrica en Administrador y Encargado.
 * - Entradas, salidas y ajustes: `inventario.aprobar`, o mover inventario si
 *   el negocio NO tiene el extra del doble control (`aprobacion_inventario`).
 *   Con el extra uno carga y otro aprueba: a quien sólo mueve inventario el
 *   servidor le contesta 403 al aprobar y al anular lo aprobado (backend
 *   `test/aprobar-movimientos.e2e-spec.ts`, «quien sólo mueve inventario
 *   carga, pero no aprueba»). Antes el botón se le ofrecía igual y terminaba
 *   en ese 403 (MOV-03).
 *
 * `dobleControl` es el extra CONFIRMADO en la lista del plan, no `incluye`,
 * que falla abierto: con la lista vacía (un negocio sin features cargadas) el
 * backend tampoco ve el extra y deja aprobar a quien mueve inventario, así que
 * el botón se ofrece y decide él. Sin el tercer argumento (las pantallas de
 * farmacia) quien mueve inventario lo sigue viendo como siempre.
 */
export function ofreceAprobarMovimiento(
  usuario: ConPermisos,
  tipo: string | undefined,
  dobleControl = false,
): boolean {
  if (tipo === "TRANSFERENCIA") return tienePermiso(usuario, "inventario.aprobar_transferencias");
  return (
    tienePermiso(usuario, "inventario.aprobar") ||
    (tienePermiso(usuario, "inventario.mover") && !dobleControl)
  );
}

/** ¿Lo tiene sólo sobre lo suyo (alcance PROPIO)? */
export function soloLoSuyo(usuario: ConPermisos, codigo: string): boolean {
  return tienePermiso(usuario, codigo) && !!usuario?.permisosPropios?.includes(codigo);
}

/** ¿Lo tiene sobre lo de todos (alcance GENERAL)? */
export function sobreTodo(usuario: ConPermisos, codigo: string): boolean {
  return tienePermiso(usuario, codigo) && !usuario?.permisosPropios?.includes(codigo);
}

/**
 * ¿Edita la ficha de salud y toma la firma de un consentimiento? (decisión
 * del 07-oct, S2SEG-18). Ver salud no alcanza: la recepción la lee para
 * avisar, pero la escribe quien tiene `cliente.editar_salud` (el backend
 * recorta "de ese cliente" con el alcance PROPIO).
 */
export function editaSalud(usuario: ConPermisos): boolean {
  return tienePermiso(usuario, "cliente.editar_salud");
}

/**
 * ¿Da de alta clientes (QA DIA-09)? Lo mismo que pide el backend
 * (`cliente.editar`). La feature `clientes` la mira quien lo llama.
 */
export function creaClientes(usuario: ConPermisos): boolean {
  return tienePermiso(usuario, "cliente.editar");
}

/**
 * ¿Revisa los comprobantes de los pagos en línea de la academia (verlos,
 * aprobarlos, rechazarlos)? Lo mismo que pide el backend en toda la bandeja.
 * Desde el 08-nov es un permiso propio y no `academia.fotos`: el dueño se lo
 * da a la recepción sin entregarle por eso la cara y el carnet de los menores.
 */
export function revisaPagosEnLinea(usuario: ConPermisos): boolean {
  return tienePermiso(usuario, "academia.pagos_en_linea");
}

/**
 * ¿Opera la cola de espera (anotar, atender, "se fue")? El backend pide
 * `agenda.gestionar` o `cola.gestionar`. A quien no los tiene la cola le
 * llega vacía y anotar le da 403: mostrarle la pestaña era ofrecerle un error.
 */
export function gestionaCola(usuario: ConPermisos): boolean {
  return tienePermiso(usuario, "cola.gestionar") || tienePermiso(usuario, "agenda.gestionar");
}

/**
 * Ve la agenda sólo sobre lo suyo y no la gestiona: es el profesional, se
 * llame como se llame su rol.
 */
export function veSoloSuAgenda(usuario: ConPermisos): boolean {
  return soloLoSuyo(usuario, "agenda.ver") && !tienePermiso(usuario, "agenda.gestionar");
}

function cumplePermiso(ctx: ContextoPermisos, req: Requisito): boolean {
  if (req.sinPermiso) return true;
  const permisos = ctx.permisos ?? [];
  const codigo = [req.permiso, ...(req.tambien ?? [])].find((c) => permisos.includes(c));
  if (!codigo) return false;
  if (req.ademas && !permisos.includes(req.ademas)) return false;
  if (req.sinGeneral && permisos.includes(req.sinGeneral)) return false;
  const propio = (ctx.permisosPropios ?? []).includes(codigo);
  if (req.alcance === "GENERAL") return !propio;
  if (req.alcance === "PROPIO") return propio;
  return true;
}

export function puedeVer(ctx: ContextoPermisos, seccion: Seccion): boolean {
  const fuera = FUERA_DE_RUBRO[seccion];
  if (fuera && ctx.rubro && (fuera as string[]).includes(ctx.rubro)) return false;

  const propia = SOLO_EN_RUBRO[seccion];
  // Sin rubro tampoco se muestra: una sesión vieja que no sabe de qué negocio
  // es no puede aterrizar en una pantalla que sólo tiene sentido en uno.
  if (propia && !(ctx.rubro && (propia as string[]).includes(ctx.rubro))) return false;

  // Los pedidos de la página los recibe sólo quien prendió el interruptor.
  if (seccion === "pedidos_web" && ctx.pedidosWeb !== true) return false;
  // Los grupos de toppings, sólo con el ajuste prendido (PLAN-AGREGADOS §7.6).
  if (seccion === "agregados" && ctx.usaAgregados !== true) return false;
  // Los costos de los platos, sólo con las recetas prendidas (27-nov).
  if (seccion === "costos_platos" && ctx.recetas !== true) return false;
  // Los preparados, además con «Preparaciones y producción» (29-nov).
  if (seccion === "produccion" && !(ctx.recetas === true && ctx.produccion === true)) return false;
  // Las mermas con motivo, con las recetas prendidas (sin depender de la producción).
  if (seccion === "mermas" && ctx.recetas !== true) return false;
  // Traspasar, sólo si hay a dónde: otra sucursal, o el plan de varios almacenes
  // (un local con su depósito). Una peluquería de un local no ve nada nuevo.
  if (
    seccion === "traspasos" &&
    (ctx.sucursalesActivas ?? 0) < 2 &&
    !ctx.features?.includes("multi_almacen")
  ) {
    return false;
  }

  const req = REQUISITOS[seccion];
  // D9: «Mis clases» pide el alcance PROPIO, que el dueño no tiene (tiene todo
  // GENERAL). Si dicta clases, la ve igual, con el mismo permiso.
  const dictaYPasaLista = seccion === "academia_mis_clases" && ctx.dictaClases === true && (ctx.permisos ?? []).includes(req.permiso);
  if (!cumplePermiso(ctx, req) && !dictaYPasaLista) return false;
  // Ajustes de pedidos: sin poder guardarlos, sólo con las listas de precios adentro.
  if (
    seccion === "ajustes_pedidos" &&
    !ctx.permisos?.includes("pedidos_encargo.configurar") &&
    !puedeVer(ctx, "precios_tamano")
  ) {
    return false;
  }
  if (req.feature && !(cumpleFeature(ctx, req.feature) || (!!req.oFeature && cumpleFeature(ctx, req.oFeature)))) {
    return false;
  }
  // Belleza carga sus sucursales desde la agenda y Almacenes nunca le apareció
  // sin `multi_almacen`: ahí sigue como antes del 15-oct (ver `almacenes`).
  if (seccion === "almacenes" && esBelleza(ctx.rubro) && !tieneFeature(ctx.features, "multi_almacen")) {
    return false;
  }
  return true;
}

/** ¿El plan trae la feature? Las estrictas no fallan abiertas con la lista vacía. */
function cumpleFeature(ctx: ContextoPermisos, feature: Feature): boolean {
  if (!tieneFeature(ctx.features, feature)) return false;
  if (FEATURES_ESTRICTAS.includes(feature) && !ctx.features?.includes(feature)) return false;
  return true;
}

/**
 * ¿Cobra cuotas (E9)? Con la feature `academia` y con lo mismo que el backend
 * pide para buscar al alumno y traer su carrito: inscribir o gestionar la
 * cobranza (la secretaría y la coordinación; el docente, no). Decide si el
 * grupo, la ficha y Cobranza muestran "Cobrar", que desde el 22-oct (A1)
 * lleva a "Cobrar a estudiante" (`academia_cobrar`, con la misma regla).
 */
export function cobraCuotas(ctx: ContextoPermisos): boolean {
  if (!cumpleFeature(ctx, "academia")) return false;
  const permisos = ctx.permisos ?? [];
  return permisos.includes("academia.inscribir") || permisos.includes("academia.cobranza");
}

/**
 * Capacidades: cosas que se venden por separado pero que NO son una sección
 * del menú, sino un botón o un campo dentro de una pantalla que igual se ve.
 * Van acá y no en REQUISITOS porque no tienen ruta ni entrada de navegación.
 *
 * Cuando el plan no las incluye el control simplemente no se dibuja, igual
 * que en el menú: si el negocio no lo compró, no existe. Mostrarlo apagado
 * sólo haría que el cajero pregunte por algo que no puede usar.
 */
export type Capacidad =
  /** Armar productos COMPUESTOS con su receta. */
  | "combos"
  /** Partir una línea del carrito entre mesa y para llevar. */
  | "mesa_llevar"
  /** Cobrar por QR o repartido entre QR y efectivo. */
  | "pago_qr_mixto"
  /** Ingresos y egresos de efectivo dentro del turno. */
  | "movimientos_caja"
  /** Anular una venta autorizando con PIN. */
  | "autorizacion_pin"
  /** Imprimir o guardar el comprobante. */
  | "recibo_pdf"
  /** Movimientos que nacen pendientes y hay que aprobar. */
  | "aprobacion_inventario"
  /** Bajar los reportes a CSV. */
  | "exportacion"
  /** Reportes de cómo opera el negocio (horas, métodos, delivery…). */
  | "reportes_operacion"
  /** Reportes de plata (margen, rentabilidad, deuda…). */
  | "reportes_rentabilidad"
  /**
   * Consultar las partidas: el lote que sale por FEFO en una salida y los
   * lotes de la ficha del medicamento. Es la misma feature que la sección
   * Vencimientos, pero se usa DENTRO de pantallas que igual se ven. El backend
   * guarda el lote con cualquier plan, pero desde el 16-oct la web no lo pide
   * al recibir sin esta feature, ni muestra "Maneja lote" ni el vencimiento en
   * el mostrador: nada de eso tiene adónde llevar sin Vencimientos.
   */
  | "lotes";

/**
 * Las capacidades que además piden un permiso: mover efectivo de la caja lo
 * corta el backend por `caja.movimientos`, y ofrecérselo a quien no lo tiene
 * es mostrarle un botón que le da 403. Anular con PIN no está acá a propósito:
 * se le ofrece a cualquiera (pide la autorización de quien tiene el PIN).
 */
const PERMISO_CAPACIDAD: Partial<Record<Capacidad, string>> = {
  movimientos_caja: "caja.movimientos",
};

/**
 * Capacidades que no existen en un rubro, pase lo que pase con el plan.
 *
 * Es el mismo criterio que `FUERA_DE_RUBRO` pero para lo que vive DENTRO de una
 * pantalla. Y hace falta por algo puntual: las features fallan abiertas (lista
 * vacía = se muestra), así que una farmacia recién dada de alta, sin features
 * cargadas, veía "Todo en mesa / Todo para llevar" en su carrito. Eso no es un
 * problema de plan: en una farmacia no hay mesas.
 */
const CAPACIDAD_FUERA_DE_RUBRO: Partial<Record<Capacidad, Rubro[]>> = {
  // Un corte de pelo no se sirve en mesa ni se lleva: en belleza tampoco.
  mesa_llevar: ["FARMACIA", ...RUBROS_BELLEZA, "ACADEMIA", "PASTELERIA"],
};

export function puede(ctx: ContextoPermisos, capacidad: Capacidad): boolean {
  const fuera = CAPACIDAD_FUERA_DE_RUBRO[capacidad];
  if (fuera && ctx.rubro && (fuera as string[]).includes(ctx.rubro)) return false;

  const permiso = PERMISO_CAPACIDAD[capacidad];
  if (permiso && !ctx.permisos?.includes(permiso)) return false;
  return tieneFeature(ctx.features, capacidad);
}

/**
 * Dónde aterriza cada quien al entrar, **por permisos**. Se devuelve siempre
 * una sección que de verdad puede ver: una fija haría que un dueño sin
 * inventario en el plan entrara a una ruta que el guard rechaza, y como el
 * rechazo vuelve al inicio quedaría rebotando con la pantalla en blanco.
 *
 * Primero los que tienen una sola pantalla, que entran directo a ella (como en
 * Android): quien ve sólo su agenda, quien reparte sin vender y quien atiende
 * mesas sin vender. Después, la primera sección visible en `ORDEN_INICIO`.
 */
export function rutaInicial(ctx: ContextoPermisos): string {
  const tiene = (p: string) => !!ctx.permisos?.includes(p);
  // Quien atiende pacientes y no vende (la Nutricionista) entra directo a la
  // evaluación, como el repartidor a sus entregas. Va primero porque su rol
  // nace con el código legado PROFESIONAL: si algún día le llega un permiso
  // de agenda, no tiene que caer en «Mi agenda». `puedeVer` la encierra en
  // NUTRICION (feature estricta + rubro): el profesional de un salón y el
  // docente del instituto no pasan nunca por acá. El dueño y la recepción
  // venden, y siguen entrando donde entraban.
  //
  // Antes, el Médico (23-nov): quien carga el seguimiento y no registra
  // evaluaciones ni vende entra directo al seguimiento. Tiene que ir ANTES:
  // también trae `nutricion.ver` (mira la evaluación) y la regla de la
  // Nutricionista lo mandaría a `/evaluacion`. La Nutricionista, que ahora
  // también carga el seguimiento, registra evaluaciones y sigue de largo.
  if (
    tiene("seguimiento.editar") &&
    !tiene("nutricion.editar") &&
    !tiene("ventas.vender") &&
    puedeVer(ctx, "seguimiento")
  ) {
    return RUTA_SEGUIMIENTO;
  }
  if (tiene("nutricion.ver") && !tiene("ventas.vender") && puedeVer(ctx, "nutricion")) return RUTA_EVALUACION;

  // Ve sólo su agenda: "Mi agenda", y no pasa por la lista. Con la agenda
  // apagada en el plan la misma ruta dice que llega pronto; por la lista
  // caería en "/sin-acceso", que le diría que su cuenta está mal configurada.
  if (veSoloSuAgenda(ctx)) return RUTA_AGENDA_PRONTO;

  if (tiene("entregas.realizar") && !tiene("ventas.vender") && puedeVer(ctx, "reparto")) {
    return "/reparto";
  }
  if (tiene("salon.atender") && !tiene("ventas.vender") && puedeVer(ctx, "salon")) return "/salon";

  // La pastelería la lleva una sola persona, desde el celular: quien vende abre
  // en su punto de venta, también la dueña (que ve Inventario). Sólo cambia el
  // inicio: los enlaces directos y las recargas siguen en su pantalla.
  if (esPasteleria(ctx.rubro) && puedeVer(ctx, "pos")) return "/pos";

  // En un salón el día empieza en la agenda, que es una sola (13-dic).
  const agenda: [Seccion, string][] = [["agenda", "/agenda"]];
  for (const [seccion, ruta] of [...agenda, ...ORDEN_INICIO]) {
    // En el instituto /inventario/almacenes redirige a Sedes (`AlmacenesORedirige`), que
    // pide otro permiso: un rol armado a mano con sólo `almacenes.administrar` entraba
    // en un ciclo Inicio → Almacenes → Sedes → Inicio (ronda 2, B1).
    if (seccion === "almacenes" && ctx.rubro === "ACADEMIA") continue;
    if (puedeVer(ctx, seccion)) return ruta;
  }
  // Quien sólo marca (17-dic-2026): el rol «Empleado» que crea «Agregar
  // empleado» no tiene ningún permiso, y con el marcado prendido su única
  // pantalla es marcar. Sólo la lista VACÍA: una sesión vieja sin permisos
  // todavía (`undefined`) no es un empleado, y quien tiene algún permiso que
  // el plan no muestra sigue cayendo en «/sin-acceso» como siempre. Sin el
  // marcado, «/sin-acceso» también, como siempre.
  if (esSoloMarca(ctx.permisos) && puedeVer(ctx, "marcar")) return "/marcar";
  // Sin ninguna sección habilitada no hay a dónde ir: la pantalla de sin
  // acceso explica qué pasó en vez de dejar un blanco.
  return "/sin-acceso";
}

/**
 * ¿Es alguien que sólo marca su asistencia? Un rol sin un solo permiso (el
 * «Empleado» de `POST /marcado/empleados`). `undefined` no cuenta: es una
 * sesión que todavía no trajo sus permisos.
 */
export function esSoloMarca(permisos: readonly string[] | undefined | null): boolean {
  return Array.isArray(permisos) && permisos.length === 0;
}

/**
 * El orden de preferencia para la primera pantalla, después de la agenda.
 * Arriba, lo de siempre (el dueño de un restaurante o una farmacia entra a
 * Inventario; el que atiende, al POS); después el resto, más o menos en el
 * orden del menú, para que nadie con alguna sección visible caiga en
 * "/sin-acceso" con esa misma sección dibujada en la barra de al lado.
 */
const ORDEN_INICIO: [Seccion, string][] = [
  // El instituto empieza el día donde está la tarea de cada rol (D8, 27-oct):
  // el administrador, en Supervisión (que desde el 7-dic tiene lo del viejo Panel
  // de control: sobrecupos, descuentos, quién asiste sin pagar); la recepción y la coordinación, en el
  // Calendario (desde el 26-oct, con las clases de hoy arriba: "Hoy" salió del
  // menú); el docente, en sus clases de hoy (ronda 2). Es por PERMISO, no por
  // el nombre del rol: quien tiene `academia.control` va primero a Supervisión, y un
  // rol armado a mano sin él sigue de largo hasta una pantalla que sí puede ver.
  // Sin la feature `academia` no existen y la lista sigue como siempre.
  ["academia_control", "/academia/supervision"],
  ["academia_calendario", "/academia/calendario"],
  ["academia_mis_clases", "/academia/mis-clases"],
  // Sin entrada para `academia_grupos`: "/academia/grupos" redirige al
  // Calendario, que pide `academia.ver` GENERAL. Un rol armado a mano con
  // `academia.ver` PROPIO y sin `asistencia.registrar` volvía al inicio y el
  // ciclo no terminaba. Ese rol sigue por el resto de la lista (o "/sin-acceso").
  ["inventario", "/inventario"],
  ["productos", "/inventario/productos"],
  // En un billar, quien atiende entra al tablero de las mesas y no al POS.
  ["billar", "/billar"],
  ["pos", "/pos"],
  ["caja", "/pos"],
  // Quien sólo despacha (un rol armado con `tickets.despachar`) entra directo
  // a su pantalla; la caja, que también despacha, sigue entrando al POS.
  ["despacho", "/despacho"],
  // La evaluación de pacientes (sólo NUTRICION): después del POS, así el dueño
  // y la recepción entran donde siempre y un rol armado a mano que vende y
  // atiende pacientes sin caja ni POS en el plan no cae en «/sin-acceso».
  ["nutricion", "/evaluacion"],
  // El seguimiento, después de la evaluación: un rol con sólo `seguimiento.ver`
  // (de sólo lectura) entra ahí y no en «/sin-acceso».
  ["seguimiento", "/seguimiento"],
  // Un rol armado sólo con los reportes del consultorio entra ahí.
  ["nutricion_reportes", "/nutricion/reportes"],
  ["reportes", "/reportes"],
  ["usuarios", "/usuarios"],
  ["creditos", "/creditos"],
  ["gastos", "/gastos"],
  ["qr_cobro", "/configuracion/qr-cobro"],
  ["clientes", "/clientes"],
  ["busqueda", "/buscar"],
  ["gift_cards", "/gift-cards"],
  ["propinas", "/propinas"],
  ["encargos", "/encargos"],
  ["vencimientos", "/vencimientos"],
  ["controlados", "/controlados"],
  ["movimientos", "/inventario/movimientos"],
  ["almacenes", "/inventario/almacenes"],
  ["insumos", "/inventario/insumos"],
  ["proveedores", "/inventario/proveedores"],
  ["solicitudes", "/solicitudes"],
  ["reportes_agenda", "/reportes"],
  ["agenda_config", "/configuracion/agenda"],
  // Un rol armado a mano que sólo mira o arma las jaulas entra ahí.
  ["jaulas", "/jaulas"],
  ["jaulas_config", "/configuracion/jaulas"],
  ["traspasos", "/inventario/traspasos"],
  ["recetas_servicio", "/configuracion/insumos-servicio"],
  ["mesas", "/mesas"],
  ["mesas_billar", "/mesas-billar"],
  ["comisiones", "/comisiones"],
  ["personal", "/personal"],
  ["roles", "/roles"],
  ["tickets", "/tickets"],
  ["menu_digital", "/menu-digital"],
  ["config_recibo", "/configuracion/recibo"],
  ["config_inventario", "/configuracion/inventario"],
  ["config_pos", "/configuracion/punto-de-venta"],
  ["mi_pos", "/mi-punto-de-venta"],
  ["config_tickets", "/configuracion/tickets"],
  ["config_negocio", "/configuracion/negocio"],
  ["config_sucursales", "/configuracion/sucursales"],
  ["cierre_mes", "/configuracion/cierre-mes"],
  ["mi_pagina", "/mi-pagina"],
  ["mis_enlaces", "/mis-enlaces"],
  ["mi_asistente", "/mi-asistente"],
  ["promociones", "/promociones"],
  ["retencion", "/clientes-que-no-vuelven"],
  ["academia_alumnos", "/academia/alumnos"],
  ["academia_preinscripciones", "/academia/preinscripciones"],
  ["academia_cobranza", "/academia/cobranza"],
  ["academia_cobrar", "/academia/cobranza/cobrar"],
  ["academia_carreras", "/configuracion/carreras"],
  ["academia_ajustes", "/configuracion/academia"],
  ["academia_calendario", "/academia/calendario"],
  ["academia_supervision", "/academia/supervision"],
  ["academia_lista", "/academia/lista"],
  ["academia_notas", "/academia/notas"],
  ["academia_planilla", "/academia/planilla"],
  ["academia_control", "/academia/supervision"],
  ["academia_reportes", "/academia/reportes"],
  ["salon", "/salon"],
  ["reparto", "/reparto"],
  // Pastelería: un rol que sólo mira los pedidos o cambia los precios entra ahí.
  ["pedidos_encargo", "/pedidos-encargo"],
  ["precios_tamano", "/inventario/precios-por-tamano"],
  ["cargar_produccion", "/inventario/cargar-produccion"],
];

/**
 * "Mi agenda": la de quien ve sólo la suya si el negocio tiene la feature, y
 * si no el aviso de que llega pronto. Es una sola ruta, así prender la agenda
 * cambia la pantalla y no a dónde aterriza cada quien.
 */
export const RUTA_AGENDA_PRONTO = "/mi-agenda";

/** La lista de pacientes de la evaluación (rubro NUTRICION). */
export const RUTA_EVALUACION = "/evaluacion";

/**
 * ¿Registra evaluaciones y controles? Lo mismo que pide el backend para
 * escribir. Sin él, la evaluación se ve de sólo lectura: sin alta, sin
 * editar, sin controles nuevos.
 */
export function editaNutricion(usuario: ConPermisos): boolean {
  return tienePermiso(usuario, "nutricion.editar");
}

/** El seguimiento del tratamiento: la lista y la hoja de cada paciente (rubro NUTRICION). */
export const RUTA_SEGUIMIENTO = "/seguimiento";

/** Los pagos pendientes del seguimiento: el botón de la lista y el atajo del menú llevan acá. */
export const RUTA_PAGOS_PENDIENTES = `${RUTA_SEGUIMIENTO}/pagos`;

/**
 * Los reportes del consultorio (rubro NUTRICION, 25-nov-2026). Bajo
 * `/nutricion` y no bajo `/reportes`, que es la pantalla de los de ventas.
 */
export const RUTA_REPORTES_NUTRICION = "/nutricion/reportes";

/**
 * ¿Carga el seguimiento? Lo mismo que pide el backend para escribir: iniciar
 * o terminar un tratamiento y cargar o corregir cada semana. Sin él, la hoja
 * se ve de sólo lectura.
 */
export function editaSeguimiento(usuario: ConPermisos): boolean {
  return tienePermiso(usuario, "seguimiento.editar");
}

/**
 * Lo que hace falta del negocio para nombrar un rol. Estructural para poder
 * pasarle la `SesionNegocio` entera o un objeto armado en un test.
 */
export interface NegocioRol {
  tipoNegocio?: string | null;
  perfil?: Pick<PerfilRubro, "etiquetasRol"> | null;
}

/**
 * Cómo se dice en el rubro la palabra de un código legado: en una barbería el
 * PROFESIONAL es "Barbero" (del perfil, o del respaldo por rubro). **Es
 * vocabulario, no permisos**: la usa la agenda para nombrar la columna de los
 * profesionales. El nombre del rol de una persona es su `rolNombre`, que lo
 * elige el negocio.
 */
export function etiquetaRol(rol: Rol, negocio?: NegocioRol | null): string {
  const propia = etiquetaRolDelRubro(rol, negocio?.tipoNegocio, negocio?.perfil?.etiquetasRol);
  if (propia) return propia;
  const m: Record<string, string> = {
    ADMIN: "Administrador",
    SUPERVISOR: "Supervisor",
    CAJERO: "Cajero",
    REPARTIDOR: "Repartidor",
    MESERO: "Mesero",
    PROFESIONAL: "Profesional",
    PLATAFORMA: "Plataforma",
  };
  return m[rol] ?? rol;
}
