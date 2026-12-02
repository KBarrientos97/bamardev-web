import { describe, expect, it } from "vitest";
import { ctxDe, PERMISOS_NUEVOS, type Plantilla } from "../test/sesiones";
import { opcionesConfiguracion } from "./configuracion";
import { aplanar, construirMenu, type NodoMenu } from "./menu";
import { puedeVer, rutaInicial } from "./permisos";

/**
 * Pollos Don Omar con las plantillas nuevas (PLAN-ROLES-NEGOCIO §5, decisión
 * 1): tiene que ver EXACTAMENTE las mismas pantallas que antes. Las sesiones se
 * arman con los permisos de las plantillas de restaurante de `catalogo.ts`
 * (cruzados con su plan, como lo hace el backend en el login), y lo esperado
 * son las pantallas que dibujaba la web antes —por rol y módulos de PROD—,
 * capturadas el 06-oct-2026 corriendo el `permisos.ts` viejo.
 *
 * El 11-oct Administración pasó a agruparse por tema en todos los rubros (la
 * división de la barbería, pedido de Kevin): cambió DÓNDE está cada pantalla,
 * no CUÁLES ve. `PANTALLAS_06_OCT` es lo que no se puede mover; `HOY`, cómo
 * se dibuja.
 */

/** BASICO + las 12 cortesías del 01-sep (memoria "Features de Omar en prod"). */
const OMAR = [
  "pos",
  "caja",
  "catalogo",
  "usuarios",
  "offline",
  "reportes",
  "inventario",
  "insumos",
  "delivery",
  "recoger",
  "fiado",
  "pago_qr_mixto",
  "combos",
  "mesa_llevar",
  "movimientos_caja",
  "autorizacion_pin",
  "recibo_pdf",
  "aprobacion_inventario",
];
/** Un restaurante con todo: salón, gastos y varias sucursales. */
const COMPLETO = [
  ...OMAR,
  "multi_almacen",
  "salon",
  "gastos",
  "reportes_operacion",
  "reportes_rentabilidad",
  "exportacion",
  "lotes",
  "encargos",
];

const plano = (n: NodoMenu[], d = 0): string[] =>
  n.flatMap((x) => [`${"  ".repeat(d)}${x.item.label} ${x.item.a}`, ...plano(x.hijos, d + 1)]);

function menuDe(plantilla: Plantilla, features: string[], extra: string[] = []) {
  const ctx = ctxDe(plantilla, "RESTAURANTE", features, { extra });
  return { ctx, bloques: construirMenu((s) => puedeVer(ctx, s), "RESTAURANTE") };
}

function loQueVe(plantilla: Plantilla, features: string[], extra: string[] = []) {
  const { ctx, bloques } = menuDe(plantilla, features, extra);
  return {
    ruta: rutaInicial(ctx),
    menu: bloques.map((b) => ({ bloque: b.bloque, items: plano(b.nodos) })),
  };
}

/** Las pantallas, sin los títulos de grupo (Equipo, Finanzas) y sin importar dónde están. */
function pantallas(plantilla: Plantilla, features: string[]) {
  const { bloques } = menuDe(plantilla, features);
  return aplanar(bloques.flatMap((b) => b.nodos))
    .filter((n) => n.item.seccion)
    .map((n) => `${n.item.label} ${n.item.a}`)
    .sort();
}

/** «Configuración» del restaurante (15-nov): una entrada que abre la lista, sin hijos. */
const CONFIGURACION = "Configuración /configuracion";

const INVENTARIO_OMAR = [
  "Inventario /inventario",
  "Artículos /inventario/productos",
  "Categorías /inventario/categorias",
  "Insumos /inventario/insumos",
  "Movimientos /inventario/movimientos",
];

/** Lo que dibujaba la web el 06-oct (rol + módulos de PROD), aplanado. */
const PANTALLAS_06_OCT = {
  OMAR_ADMIN: [
    "Punto de venta /pos",
    ...INVENTARIO_OMAR,
    "Cuentas por cobrar /creditos",
    "Reportes /reportes",
    "Usuarios /usuarios",
  ],
  COMPLETO_ADMIN: [
    "Punto de venta /pos",
    ...INVENTARIO_OMAR,
    "Almacenes /inventario/almacenes",
    "Mesas del salón /mesas",
    "Cuentas por cobrar /creditos",
    "Gastos operativos /gastos",
    "Reportes /reportes",
    "Usuarios /usuarios",
  ],
};

/** Cómo se dibuja desde el 11-oct. Vender y Stock, igual que antes. */
const HOY = {
  OMAR_ADMIN: {
    ruta: "/inventario",
    menu: [
      // Desde el 12-nov, la Supervisión del local, pegada al Punto de venta:
      // el administrador tiene `caja.ver_todas` y su plan trae `caja`. Es una
      // pantalla más para mirar; no cambia a dónde entra ni le saca nada.
      { bloque: "vender", items: ["Punto de venta /pos", "Supervisión /supervision-local"] },
      {
        bloque: "stock",
        items: [
          "Inventario /inventario",
          "  Artículos /inventario/productos",
          "  Categorías /inventario/categorias",
          "  Insumos /inventario/insumos",
          // Desde el 15-oct (pedido de Kevin): ve su almacén aunque no tenga
          // varias sucursales; lo que no tiene es el botón de registrar otro.
          "  Almacenes /inventario/almacenes",
          "  Movimientos /inventario/movimientos",
        ],
      },
      {
        bloque: "administracion",
        // Sin Roles, Equipo tiene un solo hijo y no se dibuja: Usuarios va
        // suelto en su lugar. Lo mismo Finanzas desde que Reportes es de
        // primer nivel (13-oct): le queda sólo Cuentas por cobrar.
        // Desde el 02-nov, la ficha única de sus sucursales (dirección,
        // ubicación y horario): el dueño decidió que es para todos los rubros
        // y sin flag del panel, así que Omar también la ve.
        // Desde el 04-nov, el QR de cobro (pedido de Kevin): el administrador
        // que nunca abre caja no tenía dónde cargarlo. Colgó de Finanzas
        // hasta el 08-nov; desde entonces va con la configuración general en
        // todos los rubros (pedido del dueño), y con la ficha de sucursales
        // arma la carpeta Configuración. Finanzas vuelve a un solo hijo.
        // Desde el 09-nov, además, «Inventario y stock» (pedido de Kevin: la
        // otra mitad de la configuración, para vender sin stock). Es una
        // pantalla más y nada cambia mientras el control siga prendido.
        // Desde el 15-nov (Kevin: "Android y web deben quedar igual") la
        // carpeta pasó a ser UNA entrada, «Configuración», que abre la lista
        // con esas tres y «Ticket y recibo», de base en el restaurante (ver
        // `menuConfiguracion.test.ts`). Las pantallas son las mismas más el
        // recibo; cambia dónde se entra.
        items: ["Usuarios /usuarios", "Cuentas por cobrar /creditos", "Reportes /reportes", CONFIGURACION],
      },
    ],
  },
  CAJERO: {
    ruta: "/pos",
    menu: [
      { bloque: "vender", items: ["Punto de venta /pos"] },
      // Una carpeta "Finanzas" con una sola cosa adentro sería un clic de más.
      { bloque: "administracion", items: ["Cuentas por cobrar /creditos"] },
    ],
  },
  REPARTIDOR: { ruta: "/reparto", menu: [{ bloque: "vender", items: ["Mis entregas /reparto"] }] },
  COMPLETO_ADMIN: {
    ruta: "/inventario",
    menu: [
      { bloque: "vender", items: ["Punto de venta /pos", "Supervisión /supervision-local"] },
      {
        bloque: "stock",
        items: [
          "Inventario /inventario",
          "  Artículos /inventario/productos",
          "  Categorías /inventario/categorias",
          "  Insumos /inventario/insumos",
          "  Almacenes /inventario/almacenes",
          "  Movimientos /inventario/movimientos",
        ],
      },
      {
        bloque: "administracion",
        items: [
          "Usuarios /usuarios",
          "Finanzas /creditos",
          "  Cuentas por cobrar /creditos",
          "  Gastos operativos /gastos",
          // Desde el 2-dic, «Día a día» (lo que entró, salió y quedó cada día,
          // y las metas de ahorro): pide gastos y costos, que el administrador
          // tiene. Omar, sin la feature `gastos`, no lo ve.
          "  Día a día /dia-a-dia",
          "Reportes /reportes",
          // Lo que se arma una vez, abajo. «Configuración» es la lista desde
          // el 15-nov (ver OMAR_ADMIN).
          "Mesas del salón /mesas",
          CONFIGURACION,
        ],
      },
    ],
  },
  MESERO: { ruta: "/salon", menu: [] },
};

describe("Omar ve lo mismo que hoy con las plantillas de restaurante", () => {
  it("Administrador (omar): mismo menú y entra a Inventario", () => {
    expect(loQueVe("ADMIN", OMAR)).toEqual(HOY.OMAR_ADMIN);
  });

  it("Cajero: mismo menú y entra al POS", () => {
    expect(loQueVe("CAJERO", OMAR)).toEqual(HOY.CAJERO);
  });

  it("Repartidor (omardelivery): sólo sus entregas", () => {
    expect(loQueVe("REPARTIDOR", OMAR)).toEqual(HOY.REPARTIDOR);
  });

  it("con el plan completo tampoco cambia nada (salón, gastos, varias sucursales)", () => {
    expect(loQueVe("ADMIN", COMPLETO)).toEqual(HOY.COMPLETO_ADMIN);
    expect(loQueVe("CAJERO", COMPLETO)).toEqual(HOY.CAJERO);
    expect(loQueVe("MESERO", COMPLETO)).toEqual(HOY.MESERO);
    expect(loQueVe("REPARTIDOR", COMPLETO)).toEqual(HOY.REPARTIDOR);
  });

  it("la división por tema (11-oct) cambia de lugar las pantallas, no cuáles ve", () => {
    // Lo único que se suma desde el 06-oct es Almacenes (15-oct, pedido de
    // Kevin), la ficha de Sucursales (02-nov, para todos los rubros) y el QR
    // de cobro (04-nov, pedido de Kevin), e Inventario y stock (09-nov, pedido
    // de Kevin: vender sin stock; prendido, nada cambia), y la Supervisión
    // del local (12-nov: mirar a los cajeros en vivo; el cajero no la ve).
    // Desde el 15-nov esas tres de configuración se abren desde la lista
    // «Configuración», con «Ticket y recibo» (de base en el restaurante; su
    // recibo no cambia mientras no lo configure, ver `reglasRecibo.test.ts`).
    const SUPERVISION = "Supervisión /supervision-local";
    expect(pantallas("ADMIN", OMAR)).toEqual(
      [...PANTALLAS_06_OCT.OMAR_ADMIN, "Almacenes /inventario/almacenes", CONFIGURACION, SUPERVISION].sort(),
    );
    // Con el plan completo (que trae `gastos`), desde el 2-dic también «Día a día».
    expect(pantallas("ADMIN", COMPLETO)).toEqual(
      [...PANTALLAS_06_OCT.COMPLETO_ADMIN, CONFIGURACION, SUPERVISION, "Día a día /dia-a-dia"].sort(),
    );
    // Desde el 16-nov la lista empieza por «Punto de venta» (cómo se ve y cómo
    // cobra el POS): lo de fábrica es el POS de siempre, así que nada cambia
    // para quien no entra ahí.
    // Desde el 17-nov le sigue «Caja» (si se cuentan los billetes al abrir y
    // al cerrar): mismo permiso y rubro que «Punto de venta», y de fábrica los
    // dos ajustes van prendidos, así que la caja de quien no entra no cambia.
    const EN_LA_LISTA = [
      "Punto de venta",
      "Caja",
      "Ticket y recibo",
      "QR de cobro",
      "Inventario y stock",
      "Datos de las sucursales",
    ];
    for (const plan of [OMAR, COMPLETO]) {
      const { ctx } = menuDe("ADMIN", plan);
      expect(opcionesConfiguracion((s) => puedeVer(ctx, s), ctx.rubro).map((o) => o.titulo)).toEqual(EN_LA_LISTA);
    }
    // El cajero, igual que siempre: es a quien se supervisa, y no configura nada.
    expect(pantallas("CAJERO", OMAR)).not.toContain(SUPERVISION);
    expect(pantallas("CAJERO", OMAR)).not.toContain(CONFIGURACION);
  });

  it("los permisos nuevos sólo le suman la pantalla de Roles, al lado de Usuarios", () => {
    // El Administrador recibe `roles.gestionar` y compañía en la migración:
    // lo único que se le suma es el ítem nuevo, que con Usuarios arma Equipo.
    const conNuevos = loQueVe("ADMIN", OMAR, PERMISOS_NUEVOS);
    expect(conNuevos.ruta).toBe("/inventario");
    expect(conNuevos.menu).toEqual(
      HOY.OMAR_ADMIN.menu.map((b) =>
        b.bloque === "administracion"
          ? {
              ...b,
              items: [
                "Equipo /usuarios",
                "  Usuarios /usuarios",
                "  Roles /roles",
                "Cuentas por cobrar /creditos",
                "Reportes /reportes",
                CONFIGURACION,
              ],
            }
          : b,
      ),
    );
  });
});
