import { describe, expect, it } from "vitest";
import { ctxDe, PERMISOS_NUEVOS, type Plantilla } from "../test/sesiones";
import { aplanar, construirMenu, type NodoMenu } from "./menu";
import { permisoDeSeccion, puedeVer, rutaInicial, type ContextoPermisos } from "./permisos";
import { RUBROS } from "./rubro";

/**
 * «Producción» (CONTRATO-produccion-mermas §3.5, 29-nov): sólo en el
 * restaurante, para quien maneja los insumos y con las recetas Y
 * «Preparaciones y producción» prendidas. Con el ajuste apagado —el de fábrica—
 * el menú de todos queda idéntico (los snapshots de `omarPermisos.test.ts` y
 * `menuRecetas.test.ts` lo siguen vigilando); acá se suma el caso prendido.
 */

/** Los planes de `menuRecetas.test.ts`: el Profesional de un restaurante y uno con todo. */
const PROFESIONAL = [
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
const COMPLETO = [...PROFESIONAL, "multi_almacen", "salon", "gastos", "reportes_operacion", "reportes_rentabilidad", "exportacion"];

const PLANTILLAS: Plantilla[] = ["ADMIN", "SUPERVISOR", "CAJERO", "MESERO", "REPARTIDOR"];

const plano = (n: NodoMenu[], d = 0): string[] =>
  n.flatMap((x) => [`${"  ".repeat(d)}${x.item.label} ${x.item.a}`, ...plano(x.hijos, d + 1)]);

function menu(ctx: ContextoPermisos) {
  return construirMenu((s) => puedeVer(ctx, s), ctx.rubro).map((b) => ({ bloque: b.bloque, items: plano(b.nodos) }));
}

const PRODUCCION = "Producción /inventario/produccion";
const tieneProduccion = (ctx: ContextoPermisos) =>
  aplanar(construirMenu((s) => puedeVer(ctx, s), ctx.rubro).flatMap((b) => b.nodos)).some(
    (n) => `${n.item.label} ${n.item.a}` === PRODUCCION,
  );

describe("«Producción» en el menú", () => {
  it("con el ajuste apagado, o sin el dato, el menú de todos queda idéntico (con o sin las recetas)", () => {
    for (const plantilla of PLANTILLAS) {
      for (const plan of [PROFESIONAL, COMPLETO]) {
        for (const recetas of [false, true]) {
          const ctx = { ...ctxDe(plantilla, "RESTAURANTE", plan, { extra: plantilla === "ADMIN" ? PERMISOS_NUEVOS : [] }), recetas };
          expect(menu({ ...ctx, produccion: false }), `${plantilla}`).toEqual(menu(ctx));
          expect(rutaInicial({ ...ctx, produccion: false })).toBe(rutaInicial(ctx));
          expect(tieneProduccion(ctx)).toBe(false);
          expect(tieneProduccion({ ...ctx, produccion: false })).toBe(false);
        }
      }
    }
  });

  it("con las recetas apagadas no aparece aunque el ajuste viniera prendido", () => {
    expect(tieneProduccion({ ...ctxDe("ADMIN", "RESTAURANTE", PROFESIONAL), recetas: false, produccion: true })).toBe(false);
  });

  it("prendido, el dueño la ve en Inventario, justo después de Insumos, y nada más se mueve", () => {
    const sin = { ...ctxDe("ADMIN", "RESTAURANTE", PROFESIONAL), recetas: true };
    const con = { ...sin, produccion: true };
    expect(menu(con).find((b) => b.bloque === "stock")?.items).toEqual([
      "Inventario /inventario",
      "  Artículos /inventario/productos",
      "  Costos de platos /inventario/costos-platos",
      "  Categorías /inventario/categorias",
      "  Insumos /inventario/insumos",
      `  ${PRODUCCION}`,
      "  Almacenes /inventario/almacenes",
      "  Movimientos /inventario/movimientos",
      // Ésta llega con las recetas, haya o no producción (`menuMermas.test.ts`).
      "  Mermas /inventario/mermas",
    ]);
    expect(menu(con).filter((b) => b.bloque !== "stock")).toEqual(menu(sin).filter((b) => b.bloque !== "stock"));
    // Entra donde entraba.
    expect(rutaInicial(con)).toBe(rutaInicial(sin));
  });

  it("es de quien maneja los insumos (dueño y encargado), no de la caja", () => {
    const ve = (p: Plantilla) => tieneProduccion({ ...ctxDe(p, "RESTAURANTE", COMPLETO), recetas: true, produccion: true });
    expect(ve("ADMIN")).toBe(true);
    expect(ve("SUPERVISOR")).toBe(true);
    expect(ve("CAJERO")).toBe(false);
    expect(ve("MESERO")).toBe(false);
    expect(ve("REPARTIDOR")).toBe(false);
  });

  it("sólo existe en el restaurante, aunque llegara el dato prendido", () => {
    for (const rubro of [...RUBROS.filter((r) => r !== "RESTAURANTE"), "RUBRO_NUEVO"]) {
      expect(tieneProduccion({ ...ctxDe("ADMIN", rubro, []), recetas: true, produccion: true }), rubro).toBe(false);
    }
  });
});

describe("la sección produccion", () => {
  const ctx = (permisos: string[], recetas?: boolean, produccion?: boolean, rubro = "RESTAURANTE"): ContextoPermisos => ({
    permisos,
    permisosPropios: [],
    rubro,
    features: ["catalogo", "inventario"],
    recetas,
    produccion,
  });

  it("pide `insumos.gestionar`, sin feature del plan", () => {
    expect(permisoDeSeccion("produccion")).toBe("insumos.gestionar");
    expect(puedeVer(ctx(["insumos.gestionar"], true, true), "produccion")).toBe(true);
    // Sin la feature `insumos` también: que el negocio prepare lo decide el ajuste.
    expect(puedeVer({ ...ctx(["insumos.gestionar"], true, true), features: ["pos"] }, "produccion")).toBe(true);
    expect(puedeVer(ctx(["costos.ver", "catalogo.editar"], true, true), "produccion")).toBe(false);
  });

  it("con las recetas o el ajuste apagados, o sin saberlo, no", () => {
    expect(puedeVer(ctx(["insumos.gestionar"], true, false), "produccion")).toBe(false);
    expect(puedeVer(ctx(["insumos.gestionar"], true), "produccion")).toBe(false);
    expect(puedeVer(ctx(["insumos.gestionar"], false, true), "produccion")).toBe(false);
    expect(puedeVer(ctx(["insumos.gestionar"]), "produccion")).toBe(false);
  });

  it("fuera del restaurante, o sin rubro, no", () => {
    expect(puedeVer(ctx(["insumos.gestionar"], true, true, "FARMACIA"), "produccion")).toBe(false);
    expect(puedeVer({ ...ctx(["insumos.gestionar"], true, true), rubro: undefined }, "produccion")).toBe(false);
  });
});
