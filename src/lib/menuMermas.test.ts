import { describe, expect, it } from "vitest";
import { ctxDe, PERMISOS_NUEVOS, type Plantilla } from "../test/sesiones";
import { aplanar, construirMenu, type NodoMenu } from "./menu";
import { permisoDeSeccion, puedeVer, rutaInicial, type ContextoPermisos } from "./permisos";
import { RUBROS } from "./rubro";

/**
 * «Mermas» del restaurante (CONTRATO-produccion-mermas §4.2, 29-nov): sólo en el
 * restaurante, para quien maneja los insumos y con las recetas prendidas (no
 * depende de «Preparaciones y producción»). Con las recetas apagadas —el de
 * fábrica— el menú de todos queda idéntico (los snapshots de
 * `omarPermisos.test.ts` lo siguen vigilando); acá se suma el caso prendido.
 * Las mermas de la farmacia son otra cosa: viven en Reportes.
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

const MERMAS = "Mermas /inventario/mermas";
const tieneMermas = (ctx: ContextoPermisos) =>
  aplanar(construirMenu((s) => puedeVer(ctx, s), ctx.rubro).flatMap((b) => b.nodos)).some(
    (n) => `${n.item.label} ${n.item.a}` === MERMAS,
  );

describe("«Mermas» en el menú", () => {
  it("con las recetas apagadas, o sin el dato, el menú de todos queda idéntico", () => {
    for (const plantilla of PLANTILLAS) {
      for (const plan of [PROFESIONAL, COMPLETO]) {
        const ctx = ctxDe(plantilla, "RESTAURANTE", plan, { extra: plantilla === "ADMIN" ? PERMISOS_NUEVOS : [] });
        expect(menu({ ...ctx, recetas: false }), `${plantilla}`).toEqual(menu(ctx));
        expect(rutaInicial({ ...ctx, recetas: false })).toBe(rutaInicial(ctx));
        expect(tieneMermas(ctx)).toBe(false);
        // Ni aunque viniera prendida la producción.
        expect(tieneMermas({ ...ctx, recetas: false, produccion: true })).toBe(false);
      }
    }
  });

  it("prendidas, el dueño la ve en Inventario, después de Movimientos, y nada más se mueve", () => {
    const sin = ctxDe("ADMIN", "RESTAURANTE", PROFESIONAL);
    const con = { ...sin, recetas: true };
    const stock = menu(con).find((b) => b.bloque === "stock")?.items ?? [];
    expect(stock.slice(-2)).toEqual(["  Movimientos /inventario/movimientos", `  ${MERMAS}`]);
    expect(menu(con).filter((b) => b.bloque !== "stock")).toEqual(menu(sin).filter((b) => b.bloque !== "stock"));
    // Entra donde entraba.
    expect(rutaInicial(con)).toBe(rutaInicial(sin));
  });

  it("no depende de «Preparaciones y producción»: con las recetas, está con o sin ella", () => {
    const ctx = { ...ctxDe("ADMIN", "RESTAURANTE", PROFESIONAL), recetas: true };
    expect(tieneMermas(ctx)).toBe(true);
    expect(tieneMermas({ ...ctx, produccion: false })).toBe(true);
    expect(tieneMermas({ ...ctx, produccion: true })).toBe(true);
  });

  it("es de quien maneja los insumos (dueño y encargado), no de la caja", () => {
    const ve = (p: Plantilla) => tieneMermas({ ...ctxDe(p, "RESTAURANTE", COMPLETO), recetas: true });
    expect(ve("ADMIN")).toBe(true);
    expect(ve("SUPERVISOR")).toBe(true);
    expect(ve("CAJERO")).toBe(false);
    expect(ve("MESERO")).toBe(false);
    expect(ve("REPARTIDOR")).toBe(false);
  });

  it("sólo existe en el restaurante, aunque llegara el dato prendido (la farmacia tiene las suyas en Reportes)", () => {
    for (const rubro of [...RUBROS.filter((r) => r !== "RESTAURANTE"), "RUBRO_NUEVO"]) {
      expect(tieneMermas({ ...ctxDe("ADMIN", rubro, []), recetas: true }), rubro).toBe(false);
    }
  });
});

describe("la sección mermas", () => {
  const ctx = (permisos: string[], recetas?: boolean, rubro = "RESTAURANTE"): ContextoPermisos => ({
    permisos,
    permisosPropios: [],
    rubro,
    features: ["catalogo", "inventario"],
    recetas,
  });

  it("pide `insumos.gestionar`, sin feature del plan", () => {
    expect(permisoDeSeccion("mermas")).toBe("insumos.gestionar");
    expect(puedeVer(ctx(["insumos.gestionar"], true), "mermas")).toBe(true);
    // Sin la feature `insumos` también: que el negocio la use lo decide el ajuste de las recetas.
    expect(puedeVer({ ...ctx(["insumos.gestionar"], true), features: ["pos"] }, "mermas")).toBe(true);
    expect(puedeVer(ctx(["costos.ver", "inventario.mover"], true), "mermas")).toBe(false);
  });

  it("con las recetas apagadas, o sin saberlo, no", () => {
    expect(puedeVer(ctx(["insumos.gestionar"], false), "mermas")).toBe(false);
    expect(puedeVer(ctx(["insumos.gestionar"]), "mermas")).toBe(false);
  });

  it("fuera del restaurante, o sin rubro, no", () => {
    expect(puedeVer(ctx(["insumos.gestionar"], true, "FARMACIA"), "mermas")).toBe(false);
    expect(puedeVer({ ...ctx(["insumos.gestionar"], true), rubro: undefined }, "mermas")).toBe(false);
  });
});
