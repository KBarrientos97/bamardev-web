import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import type { NombreIcono } from "../components/Icon";
import { useAuth } from "../store/AuthContext";
import { PESTANAS_CONFIG_ACADEMIA, RUTA_CAJA } from "./academia/vista";
import { configuracionEnLista, RUTA_CONFIGURACION, SECCIONES_CONFIGURACION } from "./configuracion";
import { SECCIONES_REPORTES, type Seccion } from "./permisos";
import { conMayuscula, termino, type Termino, type Vocabulario } from "./rubro";

/**
 * El árbol del menú lateral, y el estado de qué grupos están abiertos.
 *
 * Vive aparte de `MenuLateral.tsx` porque lo usan dos lugares: la barra (que
 * dibuja el árbol) y la cabecera del celular (que sólo necesita el título de
 * la pantalla), y porque el estado de los grupos tiene que ser UNO solo para
 * la barra de escritorio y el cajón del celular, que en el celular están
 * montados los dos a la vez.
 */

export interface ItemNav {
  a: string;
  label: string;
  /**
   * El nombre completo, para donde no se ve el grupo: la cabecera del celular
   * y la barra de íconos. Dentro de Agenda basta "Configuración", pero sola,
   * en la cabecera, se confundiría con la del negocio.
   */
  titulo?: string;
  icono: NombreIcono;
  /**
   * Sin sección, el ítem es un grupo SIN pantalla propia (Agenda, Equipo,
   * Finanzas): se ve sólo si le quedan dos hijos o más, y su nombre lleva al
   * primero que se puede ver. Con uno solo, el hijo va suelto en su lugar.
   */
  seccion?: Seccion;
  /**
   * Otras secciones que también dan entrada a la pantalla: con cualquiera se
   * ve. Es el caso de Reportes, que junta los de todas las funcionalidades y
   * existe para quien tiene sólo los de la agenda (ver `SECCIONES_REPORTES`).
   */
  tambien?: readonly Seccion[];
  /**
   * Se marca activo sólo con la ruta EXACTA. Lo necesitan los ítems que tienen
   * sub-rutas colgando: sin esto, "Movimientos" queda encendido al mismo tiempo
   * que "Ingreso de mercadería" y la barra muestra dos lugares a la vez.
   */
  exacto?: boolean;
  /**
   * Otras rutas en las que el ítem también se enciende. Lo usa la
   * Configuración del instituto: una entrada en el menú para pantallas que
   * viven en rutas distintas (cursos, sedes, planilla), cada una una pestaña.
   */
  rutas?: readonly string[];
  /**
   * A dónde lleva el ítem para quien no tiene `seccion` pero sí una de las
   * otras (el que paga a los docentes sin ver Personal entra a los pagos).
   */
  alternativas?: readonly { seccion: Seccion; a: string }[];
  /** El número que va al lado es el de otra sección, que ahora es su pestaña. */
  cuenta?: Seccion;
  /**
   * Rutas que cuelgan de este ítem pero tienen su propia entrada en el menú:
   * ahí el ítem NO se enciende (sólo se enciende la otra). Ej.: «Seguimiento»
   * no se enciende en «/seguimiento/pagos», que es «Pagos pendientes».
   */
  fuera?: readonly string[];
  /**
   * El ítem se llama distinto según el rubro: `label` es el nombre de siempre
   * y esto es la palabra que lo reemplaza donde corresponda (ver `rubro.ts`).
   */
  termino?: Termino;
  /**
   * El nombre armado con el vocabulario del perfil, cuando no es UNA palabra:
   * "Carreras y planes" (o "Cursos y planes", si el instituto dice "curso").
   * Recibe `termino` ya atado al rubro y al perfil del negocio.
   */
  etiqueta?: (palabra: (clave: Termino) => string) => string;
  /**
   * Las pantallas que cuelgan de ésta. Antes la jerarquía era una sangría
   * (`nivel`) sobre una lista plana, y el padre se deducía por posición: si
   * Inventario quedaba oculto por el plan, Artículos se "colgaba" del ítem que
   * tuviera arriba. Declarada acá, el padre es siempre el que corresponde.
   */
  hijos?: ItemNav[];
}

/**
 * Bloques del menú, en este orden y en todos los rubros. Un bloque sin ítems no
 * dibuja su rótulo: cada rubro ve sólo los suyos.
 *
 * El del medio se llama "Stock" y no "Inventario" porque adentro vive el grupo
 * Inventario: el rótulo y el ítem se leían como un renglón repetido.
 */
export type Bloque = "agenda" | "vender" | "pantallas" | "stock" | "administracion" | "instituto";

export const TITULO_BLOQUE: Record<Bloque, string> = {
  // El del instituto (ver `ITEMS_ACADEMIA`): ningún otro rubro lo usa.
  instituto: "Instituto",
  // Sólo belleza con la feature `agenda` y el consultorio de nutrición (la
  // evaluación de pacientes): en los demás rubros no hay ningún ítem en este
  // bloque y el rótulo no se dibuja. No se llama "Agenda" por lo mismo que
  // Stock: adentro vive el grupo Agenda.
  agenda: "Atención",
  vender: "Vender",
  // Las TVs del local y el despacho (extra `tickets_pedido`).
  pantallas: "Pantallas",
  stock: "Stock",
  administracion: "Administración",
};

/**
 * Configuración: un grupo sin pantalla propia. En un salón tiene un solo hijo
 * (las reglas del negocio) y se ve suelto, como siempre; en una farmacia o un
 * billar junta los datos de las sucursales y el QR de cobro; en un instituto,
 * las carreras y los ajustes académicos.
 *
 * El restaurante no lo usa desde el 15-nov: ve UNA entrada que abre la lista
 * (`CONFIGURACION_RESTAURANTE`, abajo). Aparte de `ITEMS` para poder
 * reemplazarlo sin tocar el menú de los demás rubros.
 */
const GRUPO_CONFIGURACION: ItemNav & { bloque: Bloque } = {
  a: "/configuracion/negocio",
  label: "Configuración",
  icono: "settings",
  bloque: "administracion",
  hijos: [
    // A11: las reglas del negocio y las de la reserva online. Sólo el dueño.
    // Lleva a la pestaña Reglas de la Configuración de la agenda (ConfigNegocio).
    { a: "/configuracion/negocio", label: "Configuración", icono: "settings", seccion: "config_negocio" },
    // El recibo, el logo y los datos del negocio. Éste y los dos de abajo
    // existen sólo en el restaurante, que desde el 15-nov los abre desde su
    // lista y no desde este grupo; quedan con el nombre de su pantalla.
    { a: "/configuracion/recibo", label: "Ticket y recibo", icono: "printer", seccion: "config_recibo" },
    // La otra mitad de la configuración del restaurante (09-nov): si el
    // stock frena la venta, y el conteo para volver a controlarlo.
    { a: "/configuracion/inventario", label: "Inventario y stock", icono: "box", seccion: "config_inventario" },
    // Si se usa Despacho y cómo se numeran los tickets (10-nov): el dueño lo
    // busca en Configuración, no en las pantallas de la TV.
    { a: "/configuracion/tickets", label: "Tickets y despacho", icono: "ticket", seccion: "config_tickets" },
    // La ficha única de cada sucursal (02-nov): dirección, ubicación y horario.
    {
      a: "/configuracion/sucursales",
      // No "Sucursales" a secas: en farmacia así se llama Almacenes.
      label: "Datos de las sucursales",
      etiqueta: (palabra) => `Datos de las ${palabra("sucursales")}`,
      icono: "pin",
      seccion: "config_sucursales",
    },
    // La cuenta a la que entra la plata por QR. Antes sólo se cambiaba desde
    // la apertura de una caja (el dueño, 18-oct: "no es el lugar") y después
    // colgó de Finanzas; desde el 08-nov va con la configuración general,
    // para todos los rubros (el instituto, que no tiene este grupo, la lleva
    // en "Mi negocio").
    { a: "/configuracion/qr-cobro", label: "QR de cobro", icono: "qr", seccion: "qr_cobro" },
    // Qué día termina el mes del negocio (1-ene-2027). Por ahora, sólo el
    // billar: ver `cierre_mes` en permisos.ts.
    { a: "/configuracion/cierre-mes", label: "Cierre del mes", icono: "calendar", seccion: "cierre_mes" },
    // Qué se marca, el resumen del día y los equipos de cada sucursal (extra
    // `marcado_qr`).
    {
      a: "/configuracion/marcado",
      label: "Marcado de asistencia",
      icono: "perillas",
      seccion: "marcado_config",
    },
    // Las jaulas de espera de cada sucursal (feature `jaulas`): se arman una
    // vez, como las mesas, así que van con la configuración del negocio.
    { a: "/configuracion/jaulas", label: "Jaulas de espera", icono: "jaula", seccion: "jaulas_config" },
    // Pastelería: anticipación, anticipo mínimo, cancelación y el extra.
    { a: "/configuracion/pedidos", label: "Ajustes de pedidos", icono: "perillas", seccion: "ajustes_pedidos" },
    // E17: carreras, materias y planes de pago.
    {
      a: "/configuracion/carreras",
      label: "Cursos y planes",
      etiqueta: (palabra) => `${conMayuscula(palabra("carreras"))} y planes`,
      icono: "birrete",
      seccion: "academia_carreras",
    },
    {
      a: "/configuracion/academia",
      label: "Ajustes académicos",
      icono: "perillas",
      seccion: "academia_ajustes",
    },
  ],
};

/**
 * La «Configuración» del restaurante (15-nov, como en la app): una sola
 * entrada, sin hijos, que lleva a la lista (`/configuracion`) con Ticket y
 * recibo, Tickets y despacho, QR de cobro, Inventario y stock y Datos de las
 * sucursales. Antes era el grupo de arriba, con un hijo «Configuración» que se
 * leía "Configuración › Configuración", y el recibo venía con los extras de
 * las TVs: el dueño de un restaurante sin TVs no encontraba su logo.
 *
 * Se ve si la persona ve alguna de las opciones (la misma regla que filtraba
 * los hijos del grupo), y sin `exacto`: queda encendida en la lista y en cada
 * una de sus pantallas, que cuelgan de `/configuracion/`.
 */
const CONFIGURACION_RESTAURANTE: ItemNav & { bloque: Bloque } = {
  a: RUTA_CONFIGURACION,
  label: "Configuración",
  icono: "settings",
  seccion: SECCIONES_CONFIGURACION[0],
  tambien: SECCIONES_CONFIGURACION.slice(1),
  bloque: "administracion",
};

/**
 * El menú es UNO para todos los rubros: la división de la barbería, que el
 * 11-oct-2026 pasó a todos. Cada rubro ve sólo lo suyo porque cada ítem pide su
 * sección y `permisos.ts` decide si existe (permiso + plan + rubro); el orden y
 * los grupos, en cambio, son los mismos para todos:
 *
 *   ATENCIÓN        lo del día con el cliente (la agenda del salón)
 *   VENDER          el POS y lo que se vende o se atiende al lado
 *   STOCK           el inventario y lo que vigila el stock
 *   ADMINISTRACIÓN  Equipo → Finanzas → Reportes → Marketing → lo que se
 *                   arma una vez (las mesas) → Configuración
 *
 * Un grupo con un solo hijo visible no se dibuja: el hijo va suelto en su
 * lugar (ver `filtrar`). Así al cajero, que tiene sólo "Cuentas por cobrar",
 * no le aparece una carpeta "Finanzas" con una cosa adentro.
 *
 * Una pantalla nueva entra en el bloque y el grupo de su tema, nunca suelta al
 * final de Administración: así, módulo a módulo, la del restaurante llegó a
 * nueve renglones sueltos. Un rubro nuevo no toca este archivo: hereda la
 * división, y lo que es sólo suyo se encierra en `permisos.ts` (`SOLO_EN_RUBRO`,
 * `FUERA_DE_RUBRO`). `menuRubros.test.ts` recorre todos los rubros.
 */
const ITEMS: (ItemNav & { bloque: Bloque })[] = [
  // Agenda de belleza: primero, como en el lienzo aprobado (en un salón la
  // agenda es el día). Sólo existen en los rubros de belleza con la feature
  // `agenda` (ver permisos.ts), así que a los demás negocios no les mueven el
  // menú. Va como un grupo sin pantalla propia: sueltas eran siete renglones
  // de primer nivel arriba del POS. Las demás no cuelgan de la ruta /agenda a
  // propósito: así no se encienden junto con la del día.
  {
    a: "/agenda",
    label: "Agenda",
    icono: "calendar",
    bloque: "agenda",
    hijos: [
      { a: "/agenda", label: "Agenda del día", icono: "calendar", seccion: "agenda", exacto: true },
      // 26-dic: todas las reservas juntas, por día, sin ir de a una fecha.
      { a: "/reservas", label: "Reservas", titulo: "Todas las reservas", icono: "lista", seccion: "agenda" },
      {
        a: "/configuracion/agenda",
        label: "Configuración",
        titulo: "Configuración de la agenda",
        icono: "settings",
        seccion: "agenda_config",
      },
      // Belleza fase 4: qué gasta cada servicio (tinte, oxidante) y su margen.
      {
        a: "/configuracion/insumos-servicio",
        label: "Insumos por servicio",
        icono: "sack",
        seccion: "recetas_servicio",
      },
    ],
  },
  // Las jaulas de espera de la peluquería de mascotas (26-dic-2026): justo
  // debajo de la agenda, porque es lo otro que se mira todo el día —quién
  // espera, quién está en el baño, quién está listo—. Fuera del grupo: es su
  // propia feature (`jaulas`), y sin ella a nadie se le mueve el menú. El
  // historial cuelga de la misma ruta y la deja encendida.
  {
    a: "/jaulas",
    label: "Jaulas",
    titulo: "Jaulas de espera",
    icono: "jaula",
    seccion: "jaulas",
    bloque: "agenda",
  },
  // Fuera del grupo: la ficha es su propia feature (`clientes`) y la cartera
  // de clientes no es una pantalla de la agenda, es a quién se atiende.
  // Íconos distintos en la barra colapsada (QA VER-06). Los de Omar no
  // cambian: Clientes, Comisiones, Propinas y Promociones no existen para él.
  { a: "/clientes", label: "Clientes", icono: "userHeart", seccion: "clientes", bloque: "agenda" },
  // Nutrición (22-nov): los pacientes, su evaluación inicial y sus controles.
  // Es a quién se atiende, como Clientes en el salón. Sólo existe en
  // NUTRICION con la feature `nutricion` (estricta, ver permisos.ts): a los
  // demás rubros no les mueve el menú.
  {
    a: "/evaluacion",
    label: "Evaluación",
    titulo: "Evaluación de pacientes",
    icono: "evaluacion",
    seccion: "nutricion",
    bloque: "agenda",
  },
  // El seguimiento del tratamiento (23-nov): la hoja de cada paciente, semana
  // a semana. Justo debajo de Evaluación y con el mismo encierro (NUTRICION y
  // la feature `nutricion`).
  {
    a: "/seguimiento",
    label: "Seguimiento",
    titulo: "Seguimiento del tratamiento",
    icono: "seguimiento",
    seccion: "seguimiento",
    bloque: "agenda",
    fuera: ["/seguimiento/pagos"],
  },
  // 26-nov: el atajo del botón «Pagos pendientes» de Seguimiento, con su número
  // de pacientes que deben. Mismo permiso que Seguimiento; se esconde si el
  // negocio apagó los avisos de pago (ver MenuLateral).
  {
    a: "/seguimiento/pagos",
    label: "Pagos pendientes",
    icono: "coins",
    seccion: "seguimiento",
    bloque: "agenda",
  },
  // Los reportes del consultorio (25-nov): debajo del Seguimiento, con su
  // propio permiso. Mismo encierro (NUTRICION y la feature `nutricion`).
  {
    a: "/nutricion/reportes",
    label: "Reportes",
    titulo: "Reportes del consultorio",
    icono: "chart",
    seccion: "nutricion_reportes",
    bloque: "agenda",
  },
  // Educación (PLAN-ACADEMIAS §4): lo del día con el alumno, en Atención.
  // Sólo existen con la feature `academia` (estricta, ver permisos.ts): a los
  // demás rubros no les mueven el menú.
  {
    a: "/academia/hoy",
    label: "Hoy",
    titulo: "Hoy en la academia",
    icono: "clock",
    seccion: "academia_hoy",
    bloque: "agenda",
  },
  { a: "/academia/grupos", label: "Grupos", icono: "birrete", seccion: "academia_grupos", bloque: "agenda" },
  {
    a: "/academia/alumnos",
    label: "Alumnos",
    etiqueta: (palabra) => conMayuscula(palabra("clientes")),
    icono: "users",
    seccion: "academia_alumnos",
    bloque: "agenda",
    // E20 cuelga de Alumnos, con su contador (ver MenuLateral). Sin el
    // formulario de la página no existe, y Alumnos queda solo.
    hijos: [
      {
        a: "/academia/preinscripciones",
        label: "Preinscripciones",
        icono: "bell",
        seccion: "academia_preinscripciones",
      },
    ],
  },
  { a: "/pos", label: "Punto de venta", icono: "cart", seccion: "pos", bloque: "vender" },
  // Pastelería (PLAN-TORTAS): la agenda de pedidos por encargo, pegada a la
  // venta, que es donde se toman. Sólo existe en ese rubro (ver permisos.ts).
  { a: "/pedidos-encargo", label: "Pedidos", icono: "calendar", seccion: "pedidos_encargo", bloque: "vender" },
  // Supervisión del local (12-nov): lo que hacen los cajeros, en vivo, para el
  // dueño o el encargado. Pegada al Punto de venta, como la de la farmacia:
  // es lo que se mira todos los días, y el cajero no la ve (pide
  // `caja.ver_todas`). En la farmacia y el billar no existe: tienen la suya.
  {
    a: "/supervision-local",
    label: "Supervisión",
    icono: "ojo",
    seccion: "supervision_restaurante",
    bloque: "vender",
  },
  // Billar (extra `billar`): al lado del POS, porque en un billar es donde se
  // vende. Las pantallas que cuelgan (consumo, cierre, ventas) lo dejan
  // encendido: no lleva `exacto`.
  { a: "/billar", label: "Billar", icono: "bola", seccion: "billar", bloque: "vender" },
  // Supervisión (21-oct): lo mismo que el tablero pero sólo para mirar, del
  // administrador. Justo debajo de Billar: es lo que se mira todos los días, y
  // el cajero no lo ve (pide `billar.admin`).
  {
    a: "/supervision-billar",
    label: "Supervisión",
    icono: "ojo",
    seccion: "supervision_billar",
    bloque: "vender",
  },
  // Club de jugadores frecuentes (dic-2026): sus clientes, el avance hacia la
  // recompensa y el reporte. Al lado del billar: lo usa quien atiende.
  { a: "/club-billar", label: "Club de jugadores", icono: "userHeart", seccion: "club_billar", bloque: "vender" },
  // Supervisión de la farmacia (11-nov): lo mismo que la del billar, para el
  // dueño o el encargado. Debajo del Punto de venta: es lo que se mira todos
  // los días, y la auxiliar no lo ve (pide `caja.ver_todas`).
  {
    a: "/supervision",
    label: "Supervisión",
    icono: "ojo",
    seccion: "supervision_farmacia",
    bloque: "vender",
  },
  // Va segundo y no dentro de Inventario: en una farmacia no es una consulta
  // de catálogo, es parte de atender. Se usa más que ninguna otra pantalla.
  {
    a: "/buscar",
    label: "Buscar medicamento",
    icono: "search",
    seccion: "busqueda",
    bloque: "vender",
  },
  { a: "/reparto", label: "Mis entregas", icono: "truck", seccion: "reparto", bloque: "vender" },
  // Los pedidos que llegan de la página (13-nov), con su contador (ver MenuLateral).
  { a: "/pedidos-web", label: "Pedidos web", icono: "bolsa", seccion: "pedidos_web", bloque: "vender" },
  // Belleza fase 4: los vales se venden y se consultan al lado del POS.
  { a: "/gift-cards", label: "Gift cards", icono: "gift", seccion: "gift_cards", bloque: "vender" },
  { a: "/encargos", label: "Encargos", icono: "bell", seccion: "encargos", bloque: "vender" },
  // Pantallas del local (extra `tickets_pedido`, restaurante de mostrador): lo
  // que se ve en las TVs y quien despacha lo que llaman. Un bloque propio y no
  // dentro de Vender: son las pantallas del local, y así lo dibujó la maqueta
  // que aprobó el dueño. Sin la feature el bloque no existe.
  { a: "/menu-digital", label: "Menú digital", icono: "pantalla", seccion: "menu_digital", bloque: "pantallas" },
  { a: "/tickets", label: "Tickets y pedidos", icono: "ticket", seccion: "tickets", bloque: "pantallas" },
  { a: "/despacho", label: "Despacho", icono: "fuego", seccion: "despacho", bloque: "pantallas" },
  // Fuera de Inventario y no dentro: no es catálogo, es la plata que se está
  // por perder. Va donde se vea todos los días.
  {
    a: "/vencimientos",
    label: "Vencimientos",
    icono: "calendar",
    seccion: "vencimientos",
    bloque: "stock",
  },
  // Al lado de Vencimientos: las dos son lo que la farmacia le debe al SEDES.
  {
    a: "/controlados",
    label: "Libro de controlados",
    icono: "fileText",
    seccion: "controlados",
    bloque: "stock",
  },
  {
    a: "/inventario",
    label: "Inventario",
    icono: "archive",
    seccion: "inventario",
    exacto: true,
    bloque: "stock",
    hijos: [
      // Sólo farmacia: la primera pantalla de Inventario con nombre propio,
      // como Medicamentos o Categorías. Comparte la ruta con "Inventario", que
      // pasa a ser el título del grupo (ver `esTitulo`).
      { a: "/inventario", label: "Dashboard", icono: "tablero", seccion: "dashboard", exacto: true },
      {
        a: "/inventario/productos",
        label: "Artículos",
        icono: "box",
        seccion: "productos",
        termino: "articulos",
      },
      // Cuánto cuesta y cuánto deja cada plato con receta (27-nov): sólo con las
      // recetas prendidas en Configuración y para quien ve los costos; `puedeVer`
      // lo apaga sin el ajuste, así que el menú de siempre no cambia.
      { a: "/inventario/costos-platos", label: "Costos de platos", icono: "cubiertos", seccion: "costos_platos" },
      { a: "/inventario/categorias", label: "Categorías", icono: "grid", seccion: "productos" },
      // Pastelería: las listas de precios por número de personas.
      { a: "/inventario/precios-por-tamano", label: "Precios por tamaño", icono: "tag", seccion: "precios_tamano" },
      // Pastelería: lo que se prepara en el local entra al stock desde acá (no es una compra).
      { a: "/inventario/cargar-produccion", label: "Cargar producción", icono: "box", seccion: "cargar_produccion" },
      // Toppings y extras (PLAN-AGREGADOS §7.6): sólo con el ajuste de
      // Configuración prendido; `puedeVer` lo apaga sin él.
      { a: "/inventario/agregados", label: "Agregados", icono: "masCuadro", seccion: "agregados" },
      { a: "/inventario/insumos", label: "Insumos", icono: "sack", seccion: "insumos" },
      // Los preparados y lo que se preparó (29-nov): sólo con las recetas y
      // «Preparaciones y producción» prendidas; `puedeVer` lo apaga sin el
      // ajuste, así que el menú de siempre no cambia.
      { a: "/inventario/produccion", label: "Producción", icono: "fuego", seccion: "produccion" },
      {
        a: "/inventario/almacenes",
        label: "Almacenes",
        icono: "warehouse",
        seccion: "almacenes",
        termino: "almacenes",
      },
      // Mandar a otra sucursal lo que allá falta (27-dic-2026): rubros con
      // agenda y más de un local. La recepción, que no ve Inventario, lo
      // encuentra suelto en el menú.
      { a: "/inventario/traspasos", label: "Traspasos", icono: "truck", seccion: "traspasos" },
      // Sólo farmacia: a quién se le compra. Al lado de Movimientos, donde se elige.
      { a: "/inventario/proveedores", label: "Proveedores", icono: "truck", seccion: "proveedores" },
      {
        a: "/inventario/movimientos",
        label: "Movimientos",
        icono: "swap",
        seccion: "movimientos",
        exacto: true,
        // Sólo farmacia (ver `SOLO_EN_RUBRO` en permisos.ts): el registro
        // sigue siendo Movimientos, pero recibir del proveedor y dar de baja lo
        // vencido son las dos cosas que se hacen todos los días, y merecen
        // estar en el menú y no escondidas detrás de un botón "Nuevo". Un
        // restaurante no las ve: su Movimientos queda exactamente como está.
        hijos: [
          {
            a: "/inventario/movimientos/ingreso",
            label: "Ingreso de mercadería",
            icono: "trendingUp",
            seccion: "ingreso_mercaderia",
          },
          {
            a: "/inventario/movimientos/salida",
            label: "Salida de mercadería",
            icono: "trendingDown",
            seccion: "salida_mercaderia",
          },
          // Sólo con el plan de varias sucursales: con un solo local no hay a dónde.
          {
            a: "/inventario/movimientos/transferencia",
            label: "Transferir mercadería",
            icono: "swap",
            seccion: "transferencia_mercaderia",
          },
          // Sólo farmacia (11-nov): contar lo que hay en el estante, lote por
          // lote, y ajustar lo que no cuadra. Es el AJUSTE con pantalla propia.
          {
            a: "/inventario/movimientos/toma",
            label: "Toma de inventario",
            icono: "check",
            seccion: "toma_inventario",
          },
        ],
      },
      // Lo que se perdió sin venderse, con su motivo (29-nov): sólo con las
      // recetas prendidas; `puedeVer` lo apaga sin el ajuste, así que el menú
      // de siempre no cambia. Las mermas de la farmacia son otra cosa (Reportes).
      { a: "/inventario/mermas", label: "Mermas", icono: "trendingDown", seccion: "mermas" },
    ],
  },
  // ── Administración, agrupada por tema ──
  // Los grupos no tienen pantalla propia: su nombre lleva a la del primer hijo
  // que se ve. Nacieron en el salón, donde con la agenda se sumaban comisiones,
  // propinas, la página y el CRM, y sueltos eran diez renglones.
  {
    a: "/personal",
    label: "Equipo",
    icono: "users",
    bloque: "administracion",
    hijos: [
      // PLAN-ROLES §11: Personal es la puerta de entrada (la gente, con o sin
      // login); Usuarios queda como los accesos. Sólo con agenda.
      { a: "/personal", label: "Personal", icono: "users", seccion: "personal" },
      // Íconos distintos (QA VER-06): en la barra colapsada no hay grupo.
      { a: "/usuarios", label: "Usuarios", icono: "key", seccion: "usuarios" },
      // Qué puede hacer cada uno (PLAN-ROLES-NEGOCIO): el cargo de la gente es
      // uno de estos roles.
      { a: "/roles", label: "Roles", icono: "lock", seccion: "roles" },
      // Marcado de asistencia (extra `marcado_qr`): marcar lo propio es de
      // todos —al cajero le queda suelto, porque es lo único del grupo que
      // ve— y la asistencia del día, de quien la controla.
      { a: "/marcar", label: "Marcar asistencia", icono: "qr", seccion: "marcar" },
      {
        a: "/asistencia",
        label: "Asistencia de hoy",
        titulo: "Asistencia del equipo",
        icono: "clock",
        seccion: "marcado_hoy",
        fuera: ["/asistencia/por-persona"],
      },
      // La de cada persona, día por día (17-dic-2026): para los descuentos
      // por atraso y faltas. La pide el mismo permiso.
      {
        a: "/asistencia/por-persona",
        label: "Asistencia por persona",
        icono: "calendar",
        seccion: "marcado_hoy",
      },
      // Lo que se le paga a cada profesional (belleza, fase 2).
      { a: "/comisiones", label: "Comisiones", icono: "percent", seccion: "comisiones" },
      // Acá y no en Vender: en el salón las propinas son plata del equipo, no
      // del POS.
      { a: "/propinas", label: "Propinas", icono: "coins", seccion: "propinas" },
    ],
  },
  {
    a: "/creditos",
    label: "Finanzas",
    icono: "billetera",
    bloque: "administracion",
    hijos: [
      { a: "/creditos", label: "Cuentas por cobrar", icono: "dollar", seccion: "creditos" },
      // Educación: lo que se debe son cuotas (E8). Toma el lugar de las cuentas
      // por cobrar, que en un instituto no existen.
      { a: "/academia/cobranza", label: "Cobranza", icono: "coins", seccion: "academia_cobranza" },
      // Después de las cuentas por cobrar, igual que en el drawer de la app:
      // es plata del negocio, pero del libro del resultado y no de la caja.
      { a: "/gastos", label: "Gastos operativos", icono: "archive", seccion: "gastos" },
      // Lo que entró, salió y quedó cada día, y las metas de ahorro (2-dic).
      // Sólo en el restaurante y para quien además ve los costos (ver
      // `dia_a_dia` en permisos.ts): el menú de los demás no se mueve.
      { a: "/dia-a-dia", label: "Día a día", icono: "calendar", seccion: "dia_a_dia" },
      // Cuánto le toca a cada socio de la ganancia del mes (12-dic). Sólo el
      // dueño: ver `socios` en permisos.ts.
      { a: "/socios", label: "Reparto entre socios", icono: "percent", seccion: "socios" },
      // Cuánto hay en el QR y en efectivo (20-dic). Sólo el dueño y, por ahora,
      // sólo el billar: ver `mi_plata` en permisos.ts.
      { a: "/mi-plata", label: "Mi plata", icono: "coins", seccion: "mi_plata" },
    ],
  },
  // Reportes, suelto y de primer nivel (13-oct-2026): junta los de TODAS las
  // funcionalidades —ventas y plata, productos, inventario, la agenda, el
  // billar, la farmacia, el costo por servicio—, agrupados adentro. Antes
  // colgaba de Finanzas y la agenda tenía su propio "Reportes" que llevaba
  // ahí: el dueño entraba por la agenda y se le encendía Finanzas. Lo ve
  // quien ve al menos un reporte, aunque no tenga el permiso general.
  {
    a: "/reportes",
    label: "Reportes",
    icono: "chart",
    seccion: "reportes",
    tambien: SECCIONES_REPORTES,
    bloque: "administracion",
  },
  // La página pública del negocio (todas las verticales, con su feature), sus
  // enlaces cortos y el CRM (PLAN-CRM-Y-PROMOCIONES).
  {
    a: "/mi-pagina",
    label: "Marketing",
    icono: "home",
    bloque: "administracion",
    hijos: [
      { a: "/mi-pagina", label: "Mi página", icono: "home", seccion: "mi_pagina" },
      { a: "/mis-enlaces", label: "Mis enlaces", icono: "qr", seccion: "mis_enlaces" },
      { a: "/mi-asistente", label: "Mi asistente", icono: "info", seccion: "mi_asistente" },
      { a: "/promociones", label: "Promociones", icono: "tag", seccion: "promociones" },
      {
        a: "/clientes-que-no-vuelven",
        label: "Clientes que no vuelven",
        icono: "userX",
        seccion: "retencion",
      },
    ],
  },
  // Lo que se arma una vez va abajo, después de lo que se mira todos los días.
  // Mesas del salón es el ABM de mesas y zonas, que es del admin: el que
  // atiende el salón es el mesero, desde su propio panel. No va dentro de
  // Inventario: las mesas no son catálogo, son el salón.
  {
    a: "/mesas",
    label: "Mesas del salón",
    icono: "grid",
    seccion: "mesas",
    bloque: "administracion",
  },
  // Billar (extra `billar`): las mesas de pool, sus tarifas y los avisos. Al
  // lado de las del salón: es el mismo ABM, para otro tipo de mesa.
  {
    a: "/mesas-billar",
    label: "Mesas de billar",
    icono: "numeral",
    seccion: "mesas_billar",
    bloque: "administracion",
  },
  GRUPO_CONFIGURACION,
];

/** Un ítem de `ITEMS` por su ruta: el menú del instituto reusa los generales. */
function general(a: string, cambios: Partial<ItemNav> = {}): ItemNav {
  const buscar = (lista: ItemNav[]): ItemNav | undefined => {
    for (const i of lista) {
      if (i.a === a && (i.seccion || i.hijos)) return i;
      const dentro = buscar(i.hijos ?? []);
      if (dentro) return dentro;
    }
    return undefined;
  };
  const item = buscar(ITEMS);
  if (!item) throw new Error(`Falta el ítem general ${a}`);
  return { ...item, ...cambios };
}

/**
 * El menú del instituto: uno por rol, armado con las mismas reglas de siempre
 * (cada ítem pide su sección).
 *
 *   INSTITUTO       TODO lo que es sólo del instituto, junto bajo su título
 *                   (ningún otro rubro lo tiene): lo del día, cobrar, las
 *                   clases del docente, el control del dueño y lo que se
 *                   configura una vez. Sueltos, sin el desplegable «Academia»
 *                   que tenían encima (dueño, 7-dic: era un toque de más).
 *   VENDER          Punto de venta · Caja
 *   ADMINISTRACIÓN  "Mi negocio" (la gente: personal, usuarios y roles) y los
 *                   módulos generales que el dueño ya tenía: inventario,
 *                   gastos, reportes de ventas, Mi página. Hasta el 26-oct
 *                   colgaban de un grupo "Más", que con el título del bloque
 *                   encima era un click de más (el dueño).
 *
 * El docente ve sólo sus clases porque lo suyo pide el alcance PROPIO, y la
 * recepción no ve el control porque no tiene esos permisos: nada se decide
 * por el nombre del rol. Sólo existe en ACADEMIA; los demás rubros siguen con
 * `ITEMS`, sin enterarse.
 */
const ITEMS_ACADEMIA: (ItemNav & { bloque: Bloque })[] = [
  // Primero el Calendario: es la pantalla del instituto y arriba trae las
  // clases de hoy ("Hoy" salió del menú el 26-oct, lo más sencillo posible).
  { a: "/academia/calendario", label: "Calendario", icono: "calendar", seccion: "academia_calendario", bloque: "instituto" },
  {
    a: "/academia/alumnos",
    bloque: "instituto",
    label: "Estudiantes",
    etiqueta: (palabra) => conMayuscula(palabra("clientes")),
    icono: "users",
    seccion: "academia_alumnos",
    // Las inscripciones online (E20) y las fotos son pestañas desde el
    // 7-dic: el número de lo que espera sigue acá, en el menú.
    tambien: ["academia_preinscripciones"],
    alternativas: [{ seccion: "academia_preinscripciones", a: "/academia/preinscripciones" }],
    rutas: ["/academia/preinscripciones", "/academia/fotos"],
    cuenta: "academia_preinscripciones",
  },
  // Una sola entrada para la plata de los estudiantes (dueño, 26-oct):
  // Cobranza es quién debe y desde ahí se cobra. "Cobrar a estudiante"
  // (A1: las cuotas ya no se cobran en el POS) cuelga de su ruta, así que
  // estando ahí Cobranza queda encendida.
  { a: "/academia/cobranza", label: "Cobranza", icono: "coins", seccion: "academia_cobranza", bloque: "instituto" },
  // Los docentes del instituto (rediseño de noviembre): la gente de Personal
  // con el cargo de docente, con su acceso y sus grupos. Pide lo de Personal.
  {
    a: "/academia/docentes",
    bloque: "instituto",
    label: "Docentes",
    etiqueta: (palabra) => `${conMayuscula(palabra("profesional"))}s`,
    icono: "users",
    seccion: "personal",
    // Pagarles es una pestaña (7-dic), en la misma ruta de la planilla.
    tambien: ["academia_planilla"],
    alternativas: [{ seccion: "academia_planilla", a: "/academia/planilla" }],
    rutas: ["/academia/planilla"],
  },
  // Las del docente (su planilla ya no: sólo el admin la ve, D1 del 22-oct).
  // «Pasar lista» salió del menú (rediseño de noviembre): se pasa desde cada
  // clase de Mis clases, que también muestra las próximas (por eso ya no
  // dice «de hoy»). La ruta sigue.
  { a: "/academia/mis-clases", label: "Mis clases", icono: "birrete", seccion: "academia_mis_clases", bloque: "instituto" },
  { a: "/academia/mis-alumnos", label: "Mis estudiantes", etiqueta: (palabra) => `Mis ${palabra("clientes")}`,icono: "users", seccion: "academia_mis_alumnos", bloque: "instituto" },
  { a: "/academia/notas", label: "Notas", icono: "edit", seccion: "academia_notas", bloque: "instituto" },
  { a: "/academia/mi-qr", label: "Mi QR", icono: "qr", seccion: "academia_mi_qr", bloque: "instituto" },
  // El día de hoy, de un vistazo (3-dic). Lo que había en el Panel de
  // control del dueño es su pestaña «Control» (7-dic).
  { a: "/academia/supervision", label: "Supervisión", icono: "ojo", seccion: "academia_supervision", tambien: ["academia_control"], bloque: "instituto" },
  { a: "/academia/reportes", label: "Reportes", icono: "chart", seccion: "academia_reportes", bloque: "instituto" },
  // Lo que no se usa todos los días, en UNA entrada con pestañas (dueño,
  // 26-oct): cursos, sedes, la planilla de los docentes y los ajustes. Se
  // ve con cualquiera de esas secciones; adentro, cada pestaña pide la suya.
  {
    a: "/academia/configuracion",
    bloque: "instituto",
    label: "Configuración",
    icono: "settings",
    seccion: "academia_ajustes",
    tambien: ["academia_carreras"],
    rutas: PESTANAS_CONFIG_ACADEMIA.map((t) => t.a),
  },
  { a: "/pos", label: "Punto de venta", icono: "cart", seccion: "pos", bloque: "vender", exacto: true },
  // La caja del turno: el historial del POS, con el cierre. Es el mismo POS en
  // su propia ruta (ver RUTA_CAJA).
  { a: RUTA_CAJA, label: "Caja", icono: "billetera", seccion: "caja", bloque: "vender" },
  // "Mi negocio" (el dueño, 26-oct): la gente en un solo grupo, en vez de un
  // "Equipo". Es del administrador (M6, 02-nov): cada pantalla pide su
  // permiso (personal, usuarios, roles), que sólo él tiene de fábrica, así que
  // la recepción y el docente no ven el grupo ni entran por la URL. Los avisos
  // y la contraseña, que los usa cualquier rol, volvieron al menú de usuario
  // (el pie de la barra), como en los demás rubros. Lo propio del instituto
  // (cursos, sedes, ajustes) sigue en Configuración, bajo «Instituto».
  {
    a: "/personal",
    label: "Mi negocio",
    icono: "perillas",
    bloque: "administracion",
    hijos: [
      // El marcado de asistencia va con la gente, también en el instituto:
      // al docente le queda «Marcar asistencia» suelto, y al dueño la
      // asistencia del día y su configuración.
      ...(general("/personal").hijos ?? []).filter((h) =>
        ["/marcar", "/asistencia", "/asistencia/por-persona", "/personal", "/usuarios", "/roles"].includes(h.a),
      ),
      // Drick, 08-nov: el instituto no lo tenía en ningún lado del menú (sólo
      // desde la apertura de caja o Configuración rápida). Es del negocio, no
      // de un curso: va acá y no en la Configuración del instituto.
      general("/configuracion/qr-cobro"),
      general("/configuracion/marcado"),
    ],
  },
  // Sin Almacenes: en el instituto son las sedes, y están en Configuración.
  {
    ...general("/inventario", {
      hijos: general("/inventario").hijos?.filter((h) => h.a !== "/inventario/almacenes"),
    }),
    bloque: "administracion",
  },
  { ...general("/gastos"), bloque: "administracion" },
  // El de ventas y productos de siempre: "Reportes" es el del instituto.
  { ...general("/reportes", { label: "Reportes de ventas" }), bloque: "administracion" },
  { ...general("/mi-pagina"), bloque: "administracion" },
];

/** Un ítem ya filtrado por permisos, con su nombre según el rubro. */
export interface NodoMenu {
  item: ItemNav;
  /** Para `aria-controls` y para recordar si está abierto. */
  id: string;
  hijos: NodoMenu[];
  /**
   * Título de grupo: uno de sus hijos lleva a la misma ruta (Inventario →
   * Dashboard, sólo en farmacia). No se marca como "estás acá" —eso lo dice el
   * hijo—, o la barra marcaría dos lugares a la vez.
   */
  esTitulo: boolean;
}

export interface BloqueMenu {
  bloque: Bloque;
  nodos: NodoMenu[];
}

/**
 * Filtra un nivel del árbol. Lo que el plan o el rol no deja ver desaparece,
 * pero sus hijos visibles NO: suben a su lugar. Un negocio con catálogo y sin
 * la feature `inventario` sigue teniendo dónde cargar sus artículos.
 */
function filtrar(
  items: ItemNav[],
  puede: (s: Seccion) => boolean,
  rubro: string | undefined,
  vocabulario?: Vocabulario,
): NodoMenu[] {
  const salida: NodoMenu[] = [];
  for (const i of items) {
    const hijos = filtrar(i.hijos ?? [], puede, rubro, vocabulario);
    if (!i.seccion) {
      // Grupo sin pantalla propia: con un solo hijo, el hijo va suelto.
      if (hijos.length < 2) {
        salida.push(...hijos);
        continue;
      }
      // El nombre lleva al primer hijo visible, que es "su" pantalla: por eso
      // es título (no se marca activo, lo marca el hijo).
      salida.push({ item: { ...i, a: hijos[0].item.a }, id: `grupo:${i.label}`, hijos, esTitulo: true });
      continue;
    }
    if (!puede(i.seccion) && !(i.tambien ?? []).some(puede)) {
      salida.push(...hijos);
      continue;
    }
    const nombrado: ItemNav = i.termino
      ? { ...i, label: termino(rubro, i.termino, vocabulario) }
      : i.etiqueta
        ? { ...i, label: i.etiqueta((clave) => termino(rubro, clave, vocabulario)) }
        : i;
    const otra = puede(i.seccion) ? undefined : i.alternativas?.find((x) => puede(x.seccion));
    const item: ItemNav = otra ? { ...nombrado, a: otra.a } : nombrado;
    const id = `${i.seccion}:${i.a}`;

    // Un grupo de un solo hijo es un clic de más para llegar a una sola
    // pantalla: se muestra plano, el hijo al lado del padre. Si el único hijo
    // es la misma pantalla que el padre (el Dashboard), basta con el padre.
    if (hijos.length === 1) {
      salida.push({ item, id, hijos: [], esTitulo: false });
      if (hijos[0].item.a !== i.a) salida.push(hijos[0]);
      continue;
    }

    const esTitulo = hijos.some((h) => h.item.a === i.a);
    salida.push({ item, id, hijos, esTitulo });
  }
  return salida;
}

/**
 * Lo que entra al menú: lo que se puede ver, salvo Despacho si el local lo
 * apagó (Configuración › Tickets y despacho, 10-nov).
 *
 * Sólo el menú, no la ruta: `usaDespacho` viene del login y puede estar
 * viejo. Si la ruta se cerrara con él, la tablet de la cocina —que no
 * vuelve a entrar nunca— quedaría afuera después de que el dueño lo prenda
 * otra vez. La pantalla de Despacho mira el dato fresco del tablero y dice
 * ella misma que está apagado.
 */
export function puedeEnMenu(
  puede: (s: Seccion) => boolean,
  usaDespacho: boolean | undefined,
): (s: Seccion) => boolean {
  return (s) => (s === "despacho" && usaDespacho === false ? false : puede(s));
}

/**
 * El del restaurante: `ITEMS` con su «Configuración» de una entrada en lugar
 * del grupo (15-nov). Todo lo demás, idéntico y en el mismo orden.
 */
const ITEMS_RESTAURANTE = ITEMS.map((i) => (i === GRUPO_CONFIGURACION ? CONFIGURACION_RESTAURANTE : i));

/**
 * Qué árbol arma cada rubro. Una rama por rubro sólo donde el menú es otro:
 * el instituto tiene el suyo, y el restaurante cambia una sola entrada (la
 * Configuración en lista). Los demás rubros, `ITEMS` tal cual.
 */
function itemsDelRubro(rubro: string | undefined): (ItemNav & { bloque: Bloque })[] {
  if (rubro === "ACADEMIA") return ITEMS_ACADEMIA;
  if (configuracionEnLista(rubro)) return ITEMS_RESTAURANTE;
  return ITEMS;
}

export function construirMenu(
  puede: (s: Seccion) => boolean,
  rubro: string | undefined,
  vocabulario?: Vocabulario,
): BloqueMenu[] {
  const bloques: BloqueMenu[] = [];
  for (const i of itemsDelRubro(rubro)) {
    const nodos = filtrar([i], puede, rubro, vocabulario);
    if (nodos.length === 0) continue;
    const ultimo = bloques[bloques.length - 1];
    if (ultimo?.bloque === i.bloque) ultimo.nodos.push(...nodos);
    else bloques.push({ bloque: i.bloque, nodos });
  }
  return bloques;
}

/** El árbol aplanado, en el orden en que se dibuja. */
export function aplanar(nodos: NodoMenu[]): NodoMenu[] {
  return nodos.flatMap((n) => [n, ...aplanar(n.hijos)]);
}

/** ¿Este ítem es la pantalla en la que se está? */
export function esActivo(item: ItemNav, pathname: string): boolean {
  if (pathname === item.a) return true;
  if (item.fuera?.some((r) => pathname === r || pathname.startsWith(`${r}/`))) return false;
  if (item.rutas?.some((r) => pathname === r || pathname.startsWith(`${r}/`))) return true;
  return !item.exacto && pathname.startsWith(`${item.a}/`);
}

/**
 * El ítem que corresponde a la ruta. Se queda con la ruta MÁS LARGA que
 * coincide: "/inventario/productos" empieza con "/inventario", y quedarse con
 * la primera mostraría "Inventario" estando en Artículos. Ignora `exacto` a
 * propósito: en "/inventario/movimientos/5/editar" ningún ítem se marca, pero
 * el título y el grupo abierto son los de Movimientos.
 */
function nodoDeRuta(planos: NodoMenu[], pathname: string): NodoMenu | null {
  let mejor: NodoMenu | null = null;
  let largo = -1;
  for (const n of planos) {
    for (const a of [n.item.a, ...(n.item.rutas ?? [])]) {
      if (pathname === a || pathname.startsWith(`${a}/`)) {
        // `>=`: con dos ítems en la misma ruta gana el de abajo, que es el
        // sub-ítem ("Dashboard") y no el título del grupo ("Inventario").
        if (a.length >= largo) {
          mejor = n;
          largo = a.length;
        }
      }
    }
  }
  return mejor;
}

/**
 * Pantallas que no están en el menú (se llega desde otra) y que en el
 * celular quedaban con "BamarDev" arriba (QA ronda 2, B-28). Ganan a la ruta
 * del menú que las contenga: el grupo 43 no es "Calendario" ni "Grupos".
 */
const TITULOS_FUERA_DEL_MENU: [RegExp, string][] = [
  // Las solicitudes online se abren desde la agenda, sólo cuando hay alguna (13-dic).
  [/^\/solicitudes/, "Solicitudes online"],
  [/^\/academia\/grupos\/\d+\/notas\/?$/, "Notas"],
  [/^\/academia\/grupos\/\d+\/lista\/?$/, "Pasar lista"],
  // La del docente salió del menú (rediseño de noviembre): se llega desde Mis clases.
  [/^\/academia\/lista\/?$/, "Pasar lista"],
  [/^\/academia\/grupos\/\d+\/?$/, "Grupo"],
  [/^\/academia\/cobranza\/cobrar\/?$/, "Cobrar a estudiante"],
  // Es de la cuenta y no del negocio: va abajo, con "Cambiar mi contraseña".
  [/^\/notificaciones\/?$/, "Notificaciones"],
  // Lo mismo: se llega desde "Más opciones", al pie de la barra.
  [/^\/tutoriales\/?$/, "Tutoriales"],
  // Lo del cajero (18-nov): desde "Más opciones" o desde la cabecera del POS.
  [/^\/mi-punto-de-venta\/?$/, "Mi punto de venta"],
  // La evaluación de pacientes (22-nov): se llega desde la lista.
  [/^\/evaluacion\/nuevo\/?$/, "Nuevo paciente"],
  [/^\/evaluacion\/\d+\/editar\/?$/, "Editar evaluación"],
  [/^\/evaluacion\/\d+\/?$/, "Paciente"],
  // El seguimiento (23-nov): los pagos y la hoja de cada paciente, desde la lista.
  [/^\/seguimiento\/pagos\/?$/, "Pagos pendientes"],
  [/^\/seguimiento\/\d+\/?$/, "Hoja de seguimiento"],
];

/** Título de la barra móvil. */
export function tituloDe(planos: NodoMenu[], pathname: string): string {
  const suelto = TITULOS_FUERA_DEL_MENU.find(([ruta]) => ruta.test(pathname));
  if (suelto) return suelto[1];
  const n = nodoDeRuta(planos, pathname)?.item;
  return n ? (n.titulo ?? n.label) : "BamarDev";
}

/**
 * Los grupos a abrir para que se vea la pantalla actual: los que la contienen
 * y, si la pantalla es ella misma un grupo, ese también. Es lo mismo que hace
 * el clic en el nombre de un grupo: lleva a su pantalla y lo despliega.
 */
export function caminoA(nodos: NodoMenu[], pathname: string): string[] {
  const destino = nodoDeRuta(aplanar(nodos), pathname);
  if (!destino) return [];
  const buscar = (lista: NodoMenu[], camino: string[]): string[] | null => {
    for (const n of lista) {
      if (n === destino) return n.hijos.length ? [...camino, n.id] : camino;
      const dentro = buscar(n.hijos, [...camino, n.id]);
      if (dentro) return dentro;
    }
    return null;
  };
  return buscar(nodos, []) ?? [];
}

/** ¿La pantalla actual está dentro de este grupo (o es el grupo)? */
export function contieneRuta(nodo: NodoMenu, pathname: string): boolean {
  return (
    esActivo(nodo.item, pathname) ||
    pathname.startsWith(`${nodo.item.a}/`) ||
    nodo.hijos.some((h) => contieneRuta(h, pathname))
  );
}

// ── Grupos abiertos ─────────────────────────────────────────────────────────

/**
 * Qué grupos abrió o cerró cada quien. Va por negocio Y por usuario: en la PC
 * del mostrador entran el dueño y el cajero, y lo que uno despliega no tiene
 * por qué desordenarle la barra al otro. Es del equipo y no viaja al backend,
 * como la barra colapsada.
 */
const PREFIJO_ABIERTOS = "bamardev.menu.abiertos";

type Abiertos = Record<string, boolean>;

/**
 * localStorage puede no estar (modo privado de Safari, cuota llena, un
 * navegador con el almacenamiento bloqueado): ahí el menú arranca con todo
 * cerrado salvo el grupo de la pantalla actual, y sigue andando.
 */
function leerAbiertos(clave: string): Abiertos {
  try {
    const raw = localStorage.getItem(clave);
    const v: unknown = raw ? JSON.parse(raw) : null;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Abiertos) : {};
  } catch {
    return {};
  }
}

function guardarAbiertos(clave: string, abiertos: Abiertos) {
  try {
    localStorage.setItem(clave, JSON.stringify(abiertos));
  } catch {
    // Sin almacenamiento se pierde sólo el recuerdo; el menú funciona igual.
  }
}

function abrirTodos(abiertos: Abiertos, ids: string[]): Abiertos {
  if (ids.every((id) => abiertos[id])) return abiertos;
  const nuevo = { ...abiertos };
  for (const id of ids) nuevo[id] = true;
  return nuevo;
}

export interface Menu {
  bloques: BloqueMenu[];
  planos: NodoMenu[];
  pathname: string;
  estaAbierto: (id: string) => boolean;
  alternar: (id: string) => void;
  abrir: (id: string) => void;
  cerrar: (id: string) => void;
}

export function useMenu(): Menu {
  const { puede, rubro, vocabulario, usuario, negocio } = useAuth();
  const { pathname } = useLocation();

  // Se recalcula cuando cambian `puede` o el rubro: así, si el panel le apaga
  // una feature al negocio (`refrescarFeatures`), la sección se va del menú en
  // caliente. Lo guardado de un grupo que ya no existe queda en el storage sin
  // molestar; si la feature vuelve, el grupo vuelve como estaba.
  const usaDespacho = negocio?.usaDespacho;
  const bloques = useMemo(
    () => construirMenu(puedeEnMenu(puede, usaDespacho), rubro, vocabulario),
    [puede, usaDespacho, rubro, vocabulario],
  );
  const raices = useMemo(() => bloques.flatMap((b) => b.nodos), [bloques]);
  const planos = useMemo(() => aplanar(raices), [raices]);

  const clave = `${PREFIJO_ABIERTOS}.${negocio?.id ?? "-"}.${usuario?.id ?? "-"}`;

  // El camino a la pantalla actual se abre ya en el primer render y no en un
  // efecto: entrando por URL directa a Medicamentos, el grupo aparece abierto
  // de entrada en vez de desplegarse frente al usuario.
  const [abiertos, setAbiertos] = useState<Abiertos>(() =>
    abrirTodos(leerAbiertos(clave), caminoA(raices, pathname)),
  );

  // Al navegar se abre el grupo de la pantalla nueva. Se hace durante el render
  // (el patrón de React para "estado que depende de una prop") y sólo cuando
  // cambia la ruta: si dependiera del árbol, cada refresco de features volvería
  // a abrir un grupo que el usuario acababa de cerrar.
  const [rutaVista, setRutaVista] = useState(pathname);
  if (rutaVista !== pathname) {
    setRutaVista(pathname);
    setAbiertos((prev) => abrirTodos(prev, caminoA(raices, pathname)));
  }

  useEffect(() => {
    guardarAbiertos(clave, abiertos);
  }, [clave, abiertos]);

  return {
    bloques,
    planos,
    pathname,
    estaAbierto: (id) => !!abiertos[id],
    alternar: (id) => setAbiertos((prev) => ({ ...prev, [id]: !prev[id] })),
    abrir: (id) => setAbiertos((prev) => abrirTodos(prev, [id])),
    cerrar: (id) => setAbiertos((prev) => (prev[id] ? { ...prev, [id]: false } : prev)),
  };
}
