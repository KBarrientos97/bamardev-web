import { describe, expect, it } from "vitest";
import { ctxDe, PERMISOS_NUEVOS, type Plantilla } from "../test/sesiones";
import { aplanar, caminoA, construirMenu, esActivo, puedeEnMenu, tituloDe, type Bloque, type BloqueMenu } from "./menu";
import { puedeVer } from "./permisos";
import { RUBROS } from "./rubro";

/**
 * La división del menú es la misma en todos los rubros (11-oct-2026: la de la
 * barbería, que Kevin pidió para todos). Cada rubro ve lo suyo —eso lo decide
 * `permisos.ts`—, pero los bloques y los grupos salen en el mismo orden.
 *
 * Recorre `RUBROS` y uno inventado: un rubro nuevo entra solo a estos tests y
 * nace con la división. Si alguno falla después de agregar una pantalla, casi
 * seguro quedó suelta al final de Administración: va dentro del grupo de su
 * tema (ver `ITEMS` en menu.ts).
 */

/**
 * Todas las features que abren una pantalla del menú: el dueño con el plan
 * más grande. Que un rubro vea algo que el backend no le da (mesas de salón en
 * un minimarket) no importa acá: lo que se mira es el orden, no el contenido.
 */
const TODAS = [
  "pos",
  "caja",
  "catalogo",
  "usuarios",
  "inventario",
  "insumos",
  "multi_almacen",
  "reportes",
  "gastos",
  "fiado",
  "delivery",
  "salon",
  "billar",
  "lotes",
  "encargos",
  "agenda",
  "clientes",
  "reserva_online",
  "comisiones",
  "propinas",
  "gift_cards",
  "consumo_servicio",
  "pagina_publica",
  "enlaces_cortos",
  "asistente_pagina",
  "promociones",
  "clientes_retencion",
  // Educación: sólo compatibles con EDUCACION en el backend; acá van para
  // todos porque lo que se mira es el orden.
  "academia",
  "asistencia",
  "notas",
  "planilla_docente",
  "preinscripcion_online",
  // Tickets y despacho: sólo restaurante (permisos.ts lo encierra en el rubro).
  "tickets_pedido",
];

const BLOQUES: Bloque[] = ["agenda", "vender", "pantallas", "stock", "administracion"];
// Reportes va entre los grupos, de primer nivel: junta los de todas las
// funcionalidades y ya no cuelga de Finanzas (13-oct-2026).
const GRUPOS = ["Equipo", "Finanzas", "Reportes", "Marketing"];
/** Lo que se arma una vez: suelto, debajo de los grupos y en este orden. */
const SUELTOS = ["Mesas del salón", "Mesas de billar", "Configuración"];

function menu(rol: Plantilla, rubro: string): BloqueMenu[] {
  const c = ctxDe(rol, rubro, TODAS, { extra: rol === "ADMIN" ? PERMISOS_NUEVOS : [] });
  return construirMenu((s) => puedeVer(c, s), rubro);
}

const administracion = (m: BloqueMenu[]) =>
  m.find((b) => b.bloque === "administracion")?.nodos.map((n) => n.item.label) ?? [];

// El instituto tiene su propio menú por rol (ronda 2, `ITEMS_ACADEMIA`): se
// prueba aparte, abajo.
describe.each([...RUBROS.filter((r) => r !== "ACADEMIA"), "RUBRO_NUEVO"])("menú de %s", (rubro) => {
  it("los bloques van en el orden de siempre", () => {
    const orden = menu("ADMIN", rubro).map((b) => b.bloque);
    expect(orden).toEqual(BLOQUES.filter((b) => orden.includes(b)));
  });

  it("Administración: Equipo, Finanzas, Reportes y Marketing, y abajo lo que se arma una vez", () => {
    const items = administracion(menu("ADMIN", rubro));
    expect(items.slice(0, GRUPOS.length)).toEqual(GRUPOS);
    // Nada suelto fuera de esa lista: una pantalla nueva va en su grupo.
    const resto = items.slice(GRUPOS.length);
    expect(resto).toEqual(SUELTOS.filter((s) => resto.includes(s)));
  });

  it("ningún rol ve un grupo con una sola pantalla adentro", () => {
    // Al cajero, con sólo "Cuentas por cobrar", una carpeta "Finanzas" le
    // agregaría un clic para llegar a lo único que tiene.
    for (const rol of ["ADMIN", "SUPERVISOR", "CAJERO"] as Plantilla[]) {
      for (const n of aplanar(menu(rol, rubro).flatMap((b) => b.nodos))) {
        if (n.hijos.length) expect(n.hijos.length, `${rol}: ${n.item.label}`).toBeGreaterThan(1);
      }
    }
  });

  it("hay UNA sola entrada a reportes, suelta, y ningún grupo esconde otra", () => {
    const todos = aplanar(menu("ADMIN", rubro).flatMap((b) => b.nodos));
    const reportes = todos.filter((n) => n.item.a.startsWith("/reportes"));
    expect(reportes.map((n) => [n.item.a, n.item.label, n.hijos.length])).toEqual([["/reportes", "Reportes", 0]]);
    const finanzas = todos.find((n) => n.item.label === "Finanzas");
    expect(finanzas?.hijos.map((h) => h.item.label) ?? []).not.toContain("Reportes");
  });
});

/**
 * Supervisión del billar (21-oct): va en Vender, justo debajo de Billar, y la
 * ve quien administra el billar —no la cajera—, en los mismos rubros donde
 * existe Billar. No es un grupo ni queda suelta en Administración.
 */
describe("menú: Supervisión del billar", () => {
  const vender = (m: BloqueMenu[]) => m.find((b) => b.bloque === "vender")?.nodos.map((n) => n.item.label) ?? [];
  const SIN_BILLAR = ["FARMACIA", "PELUQUERIA", "BARBERIA", "SPA", "UNAS", "LICORERIA", "NUTRICION", "PASTELERIA"];

  it.each(RUBROS.filter((r) => r !== "ACADEMIA" && !SIN_BILLAR.includes(r)))("%s: el administrador la ve debajo de Billar", (rubro) => {
    const v = vender(menu("ADMIN", rubro));
    expect(v).toContain("Billar");
    expect(v[v.indexOf("Billar") + 1]).toBe("Supervisión");
  });

  it.each(RUBROS.filter((r) => r !== "ACADEMIA" && !SIN_BILLAR.includes(r)))("%s: la cajera no la ve", (rubro) => {
    expect(vender(menu("CAJERO", rubro))).not.toContain("Supervisión");
  });

  it.each(SIN_BILLAR.filter((r) => RUBROS.includes(r as never)))("%s: sin billar, sin Supervisión del billar", (rubro) => {
    for (const rol of ["ADMIN", "SUPERVISOR", "CAJERO"] as Plantilla[]) {
      const nodos = aplanar(menu(rol, rubro).flatMap((b) => b.nodos));
      expect(nodos.map((n) => n.item.a)).not.toContain("/supervision-billar");
      // La farmacia tiene la suya desde el 11-nov (otra ruta, abajo); en los
      // demás rubros sin billar (belleza) no hay ninguna "Supervisión": la del
      // local (12-nov) tampoco existe ahí. La licorería sí tiene la del local,
      // como un minimarket: lo que no tiene es la del billar (la ruta, arriba).
      // Nutrición y la pastelería, igual.
      if (rubro !== "FARMACIA" && rubro !== "LICORERIA" && rubro !== "NUTRICION" && rubro !== "PASTELERIA") expect(nodos.map((n) => n.item.label)).not.toContain("Supervisión");
    }
  });

  it("FARMACIA: la Supervisión de la farmacia la ven el dueño y el encargado (caja.ver_todas), la auxiliar no", () => {
    // 11-nov: lo que hace la auxiliar en vivo. Va en Vender como la del
    // billar, pero es otra pantalla con otra ruta y otro permiso; la del
    // billar no aparece en una farmacia (test de arriba).
    for (const rol of ["ADMIN", "SUPERVISOR"] as Plantilla[]) {
      const v = menu(rol, "FARMACIA").find((b) => b.bloque === "vender")?.nodos ?? [];
      expect(v.map((n) => n.item.label), rol).toContain("Supervisión");
      expect(v.find((n) => n.item.label === "Supervisión")?.item.a).toBe("/supervision");
    }
    expect(vender(menu("CAJERO", "FARMACIA"))).not.toContain("Supervisión");
  });

  it("el encargado (billar.admin) también la ve, sin pedir caja", () => {
    expect(vender(menu("SUPERVISOR", "BILLAR"))).toContain("Supervisión");
  });
});

/**
 * Supervisión del local (12-nov): la del restaurante y los negocios de
 * mostrador. Va en Vender, pegada al Punto de venta, para el dueño y el
 * encargado (`caja.ver_todas`); el cajero no la ve. Donde ya hay otra
 * Supervisión (farmacia, billar) o no se pidió (belleza), no existe.
 */
describe("menú: Supervisión del local", () => {
  const vender = (m: BloqueMenu[]) => m.find((b) => b.bloque === "vender")?.nodos.map((n) => n.item.label) ?? [];
  const rutasDeVender = (m: BloqueMenu[]) => m.find((b) => b.bloque === "vender")?.nodos.map((n) => n.item.a) ?? [];
  const CON_LA_DEL_LOCAL = ["MINIMARKET", "RESTAURANTE", "FERRETERIA", "REPUESTOS", "RUBRO_NUEVO"];
  const SIN_LA_DEL_LOCAL = ["FARMACIA", "BILLAR", "PELUQUERIA", "BARBERIA", "SPA", "UNAS"];

  it.each(CON_LA_DEL_LOCAL)("%s: el dueño y el encargado la ven justo debajo del Punto de venta", (rubro) => {
    for (const rol of ["ADMIN", "SUPERVISOR"] as Plantilla[]) {
      const r = rutasDeVender(menu(rol, rubro));
      expect(r, rol).toContain("/supervision-local");
      expect(r[r.indexOf("/pos") + 1], rol).toBe("/supervision-local");
      const item = menu(rol, rubro)
        .find((b) => b.bloque === "vender")
        ?.nodos.find((n) => n.item.a === "/supervision-local")?.item;
      expect(item?.label).toBe("Supervisión");
    }
  });

  it.each(CON_LA_DEL_LOCAL)("%s: el cajero no la ve", (rubro) => {
    expect(aplanar(menu("CAJERO", rubro).flatMap((b) => b.nodos)).map((n) => n.item.a)).not.toContain("/supervision-local");
  });

  it.each(SIN_LA_DEL_LOCAL)("%s: no existe, ni para el dueño", (rubro) => {
    for (const rol of ["ADMIN", "SUPERVISOR", "CAJERO"] as Plantilla[]) {
      expect(aplanar(menu(rol, rubro).flatMap((b) => b.nodos)).map((n) => n.item.a), rol).not.toContain("/supervision-local");
    }
  });

  it("FARMACIA y BILLAR siguen con la suya, una sola «Supervisión»", () => {
    expect(vender(menu("ADMIN", "FARMACIA")).filter((l) => l === "Supervisión")).toHaveLength(1);
    expect(vender(menu("ADMIN", "BILLAR")).filter((l) => l === "Supervisión")).toHaveLength(1);
  });
});

/**
 * El instituto: un menú por rol. Todo lo que es sólo del instituto vive en UN
 * grupo "Academia" (dueño, 26-oct); afuera quedan vender, "Mi negocio" (la
 * gente, sólo del administrador) y, para el dueño, los módulos generales
 * sueltos (no se le quita ninguno). Nada de lo que no existe en el rubro.
 */
describe("menú de ACADEMIA", () => {
  const SOLO_ACADEMIA = ["pos", "caja", "catalogo", "usuarios", "inventario", "multi_almacen", "reportes",
    "gastos", "fiado", "salon", "insumos", "pagina_publica", "academia", "asistencia", "notas",
    "planilla_docente", "preinscripcion_online"];
  const menuDe = (rol: Plantilla, vocabulario?: Record<string, string>) => {
    const c = ctxDe(rol, "ACADEMIA", SOLO_ACADEMIA, { extra: rol === "ADMIN" ? PERMISOS_NUEVOS : [] });
    return construirMenu((s) => puedeVer(c, s), "ACADEMIA", vocabulario);
  };
  const bloque = (m: BloqueMenu[], b: Bloque) => m.find((x) => x.bloque === b)?.nodos.map((n) => n.item.label);
  const todos = (m: BloqueMenu[]) => aplanar(m.flatMap((b) => b.nodos)).map((n) => n.item.label);
  /** Lo que hay dentro de "Mi negocio". */
  const miNegocio = (m: BloqueMenu[]) =>
    m.find((x) => x.bloque === "administracion")?.nodos.find((n) => n.item.label === "Mi negocio")?.hijos
      .map((n) => n.item.label);
  /** Lo que hay dentro del grupo Academia. */
  const academia = (m: BloqueMenu[]) => {
    const grupo = m.find((x) => x.bloque === "instituto")?.nodos;
    expect(grupo?.map((n) => n.item.label)).toEqual(["Academia"]);
    return grupo![0].hijos.map((n) => n.item.label);
  };

  it("la recepción: el grupo Academia con lo del día y Cobranza, y aparte Punto de venta y Caja", () => {
    const m = menuDe("CAJERO");
    expect(m.map((b) => b.bloque)).toEqual(["instituto", "vender"]);
    // A1 (22-oct): cobrar a un estudiante es aparte del POS, que queda para
    // productos; desde el 26-oct se entra por Cobranza, sin un "Cobrar" suelto.
    // 26-oct: sin "Hoy" (sus clases del día están arriba del Calendario).
    expect(academia(m)).toEqual(["Calendario", "Estudiantes", "Cobranza"]);
    expect(bloque(m, "vender")).toEqual(["Punto de venta", "Caja"]);
    // M6 (02-nov): "Mi negocio" es del administrador. La recepción no tiene
    // personal, usuarios ni roles, así que el grupo no existe para ella (ni su
    // ruta: cada pantalla pide su permiso). Sus avisos y su contraseña viven
    // en el menú de usuario, al pie de la barra.
    expect(bloque(m, "administracion")).toBeUndefined();
    expect(todos(m)).not.toContain("Mi negocio");
    expect(todos(m)).not.toContain("Notificaciones");
  });

  it("Caja tiene su ruta: se enciende ella y no Punto de venta (26-oct)", () => {
    const planos = aplanar(menuDe("CAJERO").flatMap((b) => b.nodos));
    const caja = planos.find((n) => n.item.label === "Caja")!;
    const pos = planos.find((n) => n.item.label === "Punto de venta")!;
    expect(caja.item.a).toBe("/pos/caja");
    expect(esActivo(caja.item, "/pos/caja")).toBe(true);
    expect(esActivo(pos.item, "/pos/caja")).toBe(false);
    expect(esActivo(caja.item, "/pos")).toBe(false);
    expect(tituloDe(planos, "/pos/caja")).toBe("Caja");
  });

  it("estando en Cobrar a estudiante se enciende Cobranza y la barra del celular dice dónde está", () => {
    const m = menuDe("CAJERO");
    const planos = aplanar(m.flatMap((b) => b.nodos));
    const cobranza = planos.find((n) => n.item.label === "Cobranza")!;
    expect(esActivo(cobranza.item, "/academia/cobranza/cobrar")).toBe(true);
    expect(tituloDe(planos, "/academia/cobranza/cobrar")).toBe("Cobrar a estudiante");
  });

  it("el administrador: TODO lo del instituto en Academia, lo que no es del día en Configuración, y abajo Mi negocio", () => {
    const m = menuDe("ADMIN");
    expect(m.map((b) => b.bloque)).toEqual(["instituto", "vender", "administracion"]);
    // 7-dic: Inscripciones online es pestaña de Estudiantes, los pagos son pestaña de
    // Docentes y lo del Panel de control se repartió.
    expect(academia(m)).toEqual(["Calendario", "Estudiantes", "Cobranza", "Docentes", "Supervisión", "Reportes", "Configuración"]);
    expect(bloque(m, "vender")).toEqual(["Punto de venta", "Caja"]);
    // Sin el grupo "Más" (26-oct): con el título del bloque encima era un
    // click de más.
    expect(bloque(m, "administracion")).toEqual([
      "Mi negocio", "Inventario", "Gastos operativos", "Reportes de ventas", "Mi página",
    ]);
    expect(miNegocio(m)).toEqual(["Personal", "Usuarios", "Roles"]);
    // Con el QR en el plan, el QR de cobro también va en Mi negocio (Drick, 08-nov): antes
    // el instituto no lo tenía en ningún lado del menú.
    const conQr = construirMenu(
      (s) => puedeVer(ctxDe("ADMIN", "ACADEMIA", [...SOLO_ACADEMIA, "pago_qr_mixto"], { extra: PERMISOS_NUEVOS }), s),
      "ACADEMIA",
    );
    expect(miNegocio(conQr)).toEqual(["Personal", "Usuarios", "Roles", "QR de cobro"]);
    const nombres = todos(m);
    // Cursos, sedes y ajustes son pestañas de Configuración, no renglones del
    // menú (26-oct); las sedes tampoco se repiten en Inventario.
    for (const no of ["Inscripciones online", "Pagos a docentes", "Panel de control", "Cuentas por cobrar", "Mesas del salón", "Insumos", "Billar", "Grupos", "Mis clases de hoy",
      "Hoy", "Cursos", "Sedes", "Almacenes", "Planilla docentes", "Ajustes", "Más", "Equipo"]) {
      expect(nombres).not.toContain(no);
    }
  });

  it("el grupo Academia lleva a su primera pantalla y se abre estando en cualquiera de las suyas", () => {
    const m = menuDe("ADMIN");
    const grupo = m[0].nodos[0];
    expect(grupo.item.a).toBe("/academia/calendario");
    expect(caminoA(m.flatMap((b) => b.nodos), "/academia/planilla")).toEqual([grupo.id]);
    expect(caminoA(m.flatMap((b) => b.nodos), "/configuracion/carreras")).toEqual([grupo.id]);
  });

  it("Configuración se enciende en cualquiera de sus pestañas, también en las sedes", () => {
    const planos = aplanar(menuDe("ADMIN").flatMap((b) => b.nodos));
    const config = planos.find((n) => n.item.label === "Configuración")!;
    expect(config.item.a).toBe("/academia/configuracion");
    for (const ruta of ["/configuracion/carreras", "/configuracion/sedes", "/configuracion/academia"]) {
      expect(esActivo(config.item, ruta), ruta).toBe(true);
      expect(tituloDe(planos, ruta), ruta).toBe("Configuración");
    }
    expect(esActivo(config.item, "/academia/planilla")).toBe(false);
  });

  it("lo que ahora es pestaña enciende su entrada: pagos en Docentes, inscripciones y fotos en Estudiantes (7-dic)", () => {
    const planos = aplanar(menuDe("ADMIN").flatMap((b) => b.nodos));
    const docentes = planos.find((n) => n.item.label === "Docentes")!;
    for (const ruta of ["/academia/docentes", "/academia/planilla", "/academia/planilla/195"]) {
      expect(esActivo(docentes.item, ruta), ruta).toBe(true);
      expect(tituloDe(planos, ruta), ruta).toBe("Docentes");
    }
    const estudiantes = planos.find((n) => n.item.label === "Estudiantes")!;
    for (const ruta of ["/academia/alumnos", "/academia/preinscripciones", "/academia/fotos"]) {
      expect(esActivo(estudiantes.item, ruta), ruta).toBe(true);
    }
    // El número de lo que espera en la bandeja sigue a la vista en el menú.
    expect(estudiantes.item.cuenta).toBe("academia_preinscripciones");
  });

  it("quien sólo paga a los docentes, sin ver Personal, entra directo a los pagos", () => {
    const c = { permisos: ["planilla.ver", "academia.ver"], permisosPropios: [], rubro: "ACADEMIA", features: SOLO_ACADEMIA };
    const planos = aplanar(construirMenu((s) => puedeVer(c, s), "ACADEMIA").flatMap((b) => b.nodos));
    expect(planos.find((n) => n.item.label === "Docentes")!.item.a).toBe("/academia/planilla");
  });

  it("el docente ve sólo sus clases, dentro de Academia (sin «Mi planilla»: es del admin, D1 del 22-oct)", () => {
    const m = menuDe("PROFESIONAL");
    // M6: sin "Mi negocio" (es del administrador); el docente cierra en Academia.
    expect(m.map((b) => b.bloque)).toEqual(["instituto"]);
    expect(todos(m)).not.toContain("Mi negocio");
    // Rediseño de noviembre: «Pasar lista» se pasa desde cada clase y «Mis clases» también muestra las próximas.
    // 3-dic: sus estudiantes (con el uniforme) y el QR con el que le pagan.
    expect(academia(m)).toEqual(["Mis clases", "Mis estudiantes", "Notas", "Mi QR"]);
    expect(todos(m)).not.toContain("Docentes");
    expect(todos(m)).not.toContain("Pagos a docentes");
    expect(m[0].nodos[0].item.a).toBe("/academia/mis-clases");
  });

  it("la barra del celular lleva siempre el título de la pantalla, también las que no están en el menú (QA ronda 2, B-28)", () => {
    for (const rol of ["PROFESIONAL", "CAJERO", "ADMIN"] as Plantilla[]) {
      const planos = aplanar(menuDe(rol).flatMap((b) => b.nodos));
      expect(tituloDe(planos, "/academia/grupos/43")).toBe("Grupo");
      expect(tituloDe(planos, "/academia/grupos/43/notas")).toBe("Notas");
      expect(tituloDe(planos, "/academia/grupos/43/lista")).toBe("Pasar lista");
    }
    const docente = aplanar(menuDe("PROFESIONAL").flatMap((b) => b.nodos));
    expect(tituloDe(docente, "/academia/notas")).toBe("Notas");
    // Fuera del menú, la del docente sigue con su título.
    expect(tituloDe(docente, "/academia/lista")).toBe("Pasar lista");
    expect(tituloDe(docente, "/academia/mis-clases")).toBe("Mis clases");
  });

  it("el vocabulario del perfil nombra las cosas", () => {
    const nombres = todos(menuDe("ADMIN", { carrera: "carrera", clientes: "alumnos" }));
    // "Carreras" ya no es un renglón: es la pestaña de Configuración (26-oct).
    expect(nombres).toContain("Alumnos");
  });

  it("ningún rol ve un grupo con una sola pantalla adentro", () => {
    for (const rol of ["ADMIN", "SUPERVISOR", "CAJERO", "PROFESIONAL"] as Plantilla[]) {
      for (const n of aplanar(menuDe(rol).flatMap((b) => b.nodos))) {
        if (n.hijos.length) expect(n.hijos.length, `${rol}: ${n.item.label}`).toBeGreaterThan(1);
      }
    }
  });

  it("los demás rubros no cambian: un restaurante no ve bloques del instituto", () => {
    const c = ctxDe("ADMIN", "RESTAURANTE", SOLO_ACADEMIA);
    const m = construirMenu((s) => puedeVer(c, s), "RESTAURANTE");
    for (const b of m) expect(b.bloque).not.toBe("instituto");
    expect(todos(m)).not.toContain("Academia");
  });
});

/**
 * Tickets y despacho (29-oct): el bloque Pantallas, después de Vender, sólo en
 * un restaurante con el extra. El encargado ve las dos pantallas; la caja,
 * que también entrega, sólo Despacho.
 */
describe("menú: Pantallas (tickets y despacho)", () => {
  const pantallas = (rol: Plantilla, rubro: string, features: string[]) => {
    const c = ctxDe(rol, rubro, features);
    return (
      construirMenu((s) => puedeVer(c, s), rubro)
        .find((b) => b.bloque === "pantallas")
        ?.nodos.map((n) => n.item.label) ?? []
    );
  };
  const CON = ["pos", "caja", "catalogo", "usuarios", "tickets_pedido"];

  it("el restaurante con el extra ve el bloque después de Vender", () => {
    const c = ctxDe("ADMIN", "RESTAURANTE", CON);
    const orden = construirMenu((s) => puedeVer(c, s), "RESTAURANTE").map((b) => b.bloque);
    expect(orden.indexOf("pantallas")).toBe(orden.indexOf("vender") + 1);
    expect(pantallas("ADMIN", "RESTAURANTE", CON)).toEqual(["Tickets y pedidos", "Despacho"]);
    expect(pantallas("SUPERVISOR", "RESTAURANTE", CON)).toEqual(["Tickets y pedidos", "Despacho"]);
  });

  it("la caja ve Despacho, no el diseño de la TV", () => {
    expect(pantallas("CAJERO", "RESTAURANTE", CON)).toEqual(["Despacho"]);
  });

  it("sin el extra no existe, aunque la lista de features venga vacía", () => {
    // Fail-open de siempre: con la lista vacía todo se ve, salvo lo estricto.
    expect(pantallas("ADMIN", "RESTAURANTE", ["pos", "caja"])).toEqual([]);
    expect(pantallas("ADMIN", "RESTAURANTE", [])).toEqual([]);
  });

  it.each(["FARMACIA", "BILLAR", "PELUQUERIA"])("%s no lo ve aunque le prendan el extra", (rubro) => {
    expect(pantallas("ADMIN", rubro, CON)).toEqual([]);
  });
});

/**
 * Configuración › Ticket y recibo (el recibo y el logo), con su permiso desde
 * el 31-oct: el logo es también el de la página pública y quién lo cambia lo
 * decide el dueño en Roles (Kevin). Antes entraba cualquiera que configurara
 * la TV de tickets o el menú. Desde el 15-nov es de base en el restaurante
 * (ver abajo y `menuConfiguracion.test.ts`).
 */
describe("menú: Configuración del recibo y el logo", () => {
  const CON = ["pos", "caja", "catalogo", "usuarios", "tickets_pedido", "menu_digital"];

  it("de fábrica la ven el dueño y el encargado, no la caja", () => {
    expect(puedeVer(ctxDe("ADMIN", "RESTAURANTE", CON), "config_recibo")).toBe(true);
    expect(puedeVer(ctxDe("SUPERVISOR", "RESTAURANTE", CON), "config_recibo")).toBe(true);
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", CON), "config_recibo")).toBe(false);
  });

  it("sacado el permiso, el encargado sigue con la TV de tickets y el menú", () => {
    const c = ctxDe("SUPERVISOR", "RESTAURANTE", CON, { sin: ["recibo.configurar"] });
    expect(puedeVer(c, "config_recibo")).toBe(false);
    expect(puedeVer(c, "tickets")).toBe(true);
    expect(puedeVer(c, "menu_digital")).toBe(true);
  });

  it("con uno solo de los dos extras el dueño la ve igual", () => {
    expect(puedeVer(ctxDe("ADMIN", "RESTAURANTE", ["pos", "caja", "menu_digital"]), "config_recibo")).toBe(true);
    expect(puedeVer(ctxDe("ADMIN", "RESTAURANTE", ["pos", "caja", "tickets_pedido"]), "config_recibo")).toBe(true);
  });

  it("y sin ninguno también: desde el 15-nov el recibo es de base en el restaurante", () => {
    // Cambió a propósito (backend `c3e880f`, Android `ff2aa5c`): hasta acá un
    // restaurante sin «Tickets y pedidos» ni «Menú digital» daba false, y el
    // dueño que vende desde una terminal con impresora, sin TVs, no tenía
    // dónde poner su logo ni achicar el recibo.
    expect(puedeVer(ctxDe("ADMIN", "RESTAURANTE", ["pos", "caja"]), "config_recibo")).toBe(true);
    expect(puedeVer(ctxDe("SUPERVISOR", "RESTAURANTE", ["pos", "caja"]), "config_recibo")).toBe(true);
    // La caja lo usa al cobrar, pero no lo cambia.
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", ["pos", "caja"]), "config_recibo")).toBe(false);
  });

  it.each(["FARMACIA", "MINIMARKET", "BILLAR", "PELUQUERIA", "ACADEMIA"])(
    "%s no lo tiene, ni con los extras: es del restaurante",
    (rubro) => {
      expect(puedeVer(ctxDe("ADMIN", rubro, ["pos", "caja"]), "config_recibo")).toBe(false);
      expect(puedeVer(ctxDe("ADMIN", rubro, ["pos", "caja", "tickets_pedido", "menu_digital"]), "config_recibo")).toBe(false);
    },
  );
});

/**
 * Configuración › Inventario y stock (09-nov): vender sin stock. Nació para la
 * pollería que no tiene un día para contar sus bebidas.
 */
describe("menú: Configuración del inventario y stock", () => {
  it("la ve el dueño del restaurante, sin ningún extra: es cómo trabaja el local", () => {
    expect(puedeVer(ctxDe("ADMIN", "RESTAURANTE", ["pos", "caja"]), "config_inventario")).toBe(true);
  });

  it("la caja no: apagar el stock cambia cómo vende todo el local", () => {
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", ["pos", "caja"]), "config_inventario")).toBe(false);
  });

  it("fuera del restaurante no existe: la farmacia vive del lote, y el resto no la pidió", () => {
    const todo = ["pos", "caja", "catalogo", "inventario", "lotes"];
    expect(puedeVer(ctxDe("ADMIN", "FARMACIA", todo), "config_inventario")).toBe(false);
    expect(puedeVer(ctxDe("ADMIN", "MINIMARKET", todo), "config_inventario")).toBe(false);
  });
});

/**
 * Configuración › Tickets y despacho (10-nov): una pollería que todavía no usa
 * la pantalla de Despacho no podía cerrar sesión con los pedidos esperando.
 * El encargado elige si se usa Despacho y cuándo vuelve a 001 el número.
 */
describe("menú: Configuración de tickets y despacho", () => {
  const CON = ["pos", "caja", "catalogo", "usuarios", "tickets_pedido"];

  it("la ve quien configura los tickets en un restaurante con el extra", () => {
    expect(puedeVer(ctxDe("ADMIN", "RESTAURANTE", CON), "config_tickets")).toBe(true);
    expect(puedeVer(ctxDe("SUPERVISOR", "RESTAURANTE", CON), "config_tickets")).toBe(true);
  });

  it("la caja no: apagar el despacho cambia cómo trabaja todo el local", () => {
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", CON), "config_tickets")).toBe(false);
  });

  it("sin el extra o fuera del restaurante no existe", () => {
    expect(puedeVer(ctxDe("ADMIN", "RESTAURANTE", ["pos", "caja"]), "config_tickets")).toBe(false);
    expect(puedeVer(ctxDe("ADMIN", "FARMACIA", CON), "config_tickets")).toBe(false);
  });

  it("con el despacho apagado, Despacho se va del menú pero no de las rutas", () => {
    const c = ctxDe("CAJERO", "RESTAURANTE", CON);
    const pantallas = (usaDespacho: boolean | undefined) =>
      construirMenu(puedeEnMenu((s) => puedeVer(c, s), usaDespacho), "RESTAURANTE")
        .find((b) => b.bloque === "pantallas")
        ?.nodos.map((n) => n.item.label) ?? [];
    expect(pantallas(false)).toEqual([]);
    // Sin el dato (una sesión de antes del 10-nov) se ve como siempre.
    expect(pantallas(undefined)).toEqual(["Despacho"]);
    expect(pantallas(true)).toEqual(["Despacho"]);
    // La ruta no se cierra con un dato que puede estar viejo: la tablet de la
    // cocina no vuelve a entrar, y quedaría afuera cuando lo prendan otra vez.
    expect(puedeVer(c, "despacho")).toBe(true);
  });
});

/**
 * «Mi punto de venta» (18-nov, CONTRATO-pos-por-cajero §3.2): cada cajero
 * ajusta lo suyo. La ve quien ve el punto de venta, en el restaurante, salvo
 * quien configura el negocio: lo suyo ES lo del negocio (R2) y ya tiene
 * Configuración › Punto de venta.
 */
describe("menú: «Mi punto de venta», la del cajero", () => {
  const PLAN = ["pos", "caja", "catalogo", "delivery", "recoger"];

  it("la ve la caja y el encargado del restaurante", () => {
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", PLAN), "mi_pos")).toBe(true);
    expect(puedeVer(ctxDe("SUPERVISOR", "RESTAURANTE", PLAN), "mi_pos")).toBe(true);
    // Con la lista de features vacía, como el punto de venta (falla abierta).
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", []), "mi_pos")).toBe(true);
  });

  it("el dueño no: tiene la del negocio. Ni el encargado al que le dan `negocio.configurar`", () => {
    const dueno = ctxDe("ADMIN", "RESTAURANTE", PLAN);
    expect(puedeVer(dueno, "mi_pos")).toBe(false);
    expect(puedeVer(dueno, "config_pos")).toBe(true);
    const encargado = ctxDe("SUPERVISOR", "RESTAURANTE", PLAN, { extra: ["negocio.configurar"] });
    expect(puedeVer(encargado, "mi_pos")).toBe(false);
    expect(puedeVer(encargado, "config_pos")).toBe(true);
  });

  it("quien no vende no la ve: el mesero, el repartidor, o un plan sin punto de venta", () => {
    expect(puedeVer(ctxDe("MESERO", "RESTAURANTE", [...PLAN, "salon"]), "mi_pos")).toBe(false);
    expect(puedeVer(ctxDe("REPARTIDOR", "RESTAURANTE", PLAN), "mi_pos")).toBe(false);
    expect(puedeVer(ctxDe("CAJERO", "RESTAURANTE", ["caja", "catalogo"]), "mi_pos")).toBe(false);
  });

  it.each(["FARMACIA", "MINIMARKET", "BILLAR", "PELUQUERIA", "ACADEMIA"])(
    "%s no la tiene: el punto de venta configurable es del restaurante",
    (rubro) => {
      expect(puedeVer(ctxDe("CAJERO", rubro, PLAN), "mi_pos")).toBe(false);
      expect(puedeVer(ctxDe("CAJERO", rubro, []), "mi_pos")).toBe(false);
    },
  );

  it("no es una entrada del árbol del menú: va en «Más opciones», con lo de la cuenta", () => {
    const c = ctxDe("CAJERO", "RESTAURANTE", PLAN);
    const rutas = aplanar(construirMenu((s) => puedeVer(c, s), "RESTAURANTE").flatMap((b) => b.nodos)).map((n) => n.item.a);
    expect(rutas).not.toContain("/mi-punto-de-venta");
    // Pero la cabecera del celular dice dónde se está.
    expect(tituloDe([], "/mi-punto-de-venta")).toBe("Mi punto de venta");
  });
});
