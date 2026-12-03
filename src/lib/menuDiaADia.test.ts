import { describe, expect, it } from "vitest";
import { ctxDe, PERMISOS_NUEVOS, type Plantilla } from "../test/sesiones";
import { aplanar, construirMenu, type NodoMenu } from "./menu";
import { permisoDeSeccion, puedeVer, rutaInicial, type ContextoPermisos } from "./permisos";
import { RUBROS } from "./rubro";

/**
 * Finanzas › «Día a día» (CONTRATO-dia-a-dia-tablero-movil-2dic §5.1): sólo en
 * el restaurante, con la feature `gastos` y para quien tiene `gastos.gestionar`
 * Y `costos.ver` (los dos a la vez). Va después de «Gastos operativos». Los
 * demás rubros, y quien no ve costos, quedan con el menú de siempre.
 */

/** El plan Profesional de un restaurante (sin `gastos`) y uno con todo. */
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

const DIA_A_DIA = "Día a día /dia-a-dia";
const tieneDiaADia = (ctx: ContextoPermisos) =>
  aplanar(construirMenu((s) => puedeVer(ctx, s), ctx.rubro).flatMap((b) => b.nodos)).some(
    (n) => `${n.item.label} ${n.item.a}` === DIA_A_DIA,
  );

describe("«Día a día» en el menú", () => {
  it("el dueño de un restaurante con gastos lo ve en Finanzas, después de «Gastos operativos»", () => {
    const ctx = ctxDe("ADMIN", "RESTAURANTE", COMPLETO);
    const administracion = menu(ctx).find((b) => b.bloque === "administracion")?.items ?? [];
    const finanzas = administracion.indexOf("Finanzas /creditos");
    expect(administracion.slice(finanzas, finanzas + 4)).toEqual([
      "Finanzas /creditos",
      "  Cuentas por cobrar /creditos",
      "  Gastos operativos /gastos",
      `  ${DIA_A_DIA}`,
    ]);
    expect(puedeVer(ctx, "dia_a_dia")).toBe(true);
    // El encargado de fábrica también gestiona gastos y ve costos.
    expect(tieneDiaADia(ctxDe("SUPERVISOR", "RESTAURANTE", COMPLETO))).toBe(true);
  });

  it("pide los dos permisos a la vez: sin `costos.ver` no aparece, y sin `gastos.gestionar` tampoco", () => {
    const sinCostos = ctxDe("ADMIN", "RESTAURANTE", COMPLETO, { sin: ["costos.ver"] });
    expect(puedeVer(sinCostos, "dia_a_dia")).toBe(false);
    expect(tieneDiaADia(sinCostos)).toBe(false);
    // Gastos operativos sigue donde estaba.
    expect(puedeVer(sinCostos, "gastos")).toBe(true);

    const sinGastos = ctxDe("ADMIN", "RESTAURANTE", COMPLETO, { sin: ["gastos.gestionar"] });
    expect(puedeVer(sinGastos, "dia_a_dia")).toBe(false);
    expect(permisoDeSeccion("dia_a_dia")).toBe("gastos.gestionar");
  });

  it("sin la feature `gastos` en el plan no aparece", () => {
    expect(tieneDiaADia(ctxDe("ADMIN", "RESTAURANTE", PROFESIONAL))).toBe(false);
  });

  it("los cajeros, meseros y repartidores no lo ven", () => {
    for (const plantilla of ["CAJERO", "MESERO", "REPARTIDOR"] as Plantilla[]) {
      expect(tieneDiaADia(ctxDe(plantilla, "RESTAURANTE", COMPLETO)), plantilla).toBe(false);
    }
  });

  it("ningún otro rubro lo tiene, ni con todos los permisos; y sin rubro tampoco", () => {
    for (const rubro of RUBROS.filter((r) => r !== "RESTAURANTE")) {
      for (const plantilla of PLANTILLAS) {
        const ctx = ctxDe(plantilla, rubro, COMPLETO, { extra: ["gastos.gestionar", "costos.ver"] });
        expect(puedeVer(ctx, "dia_a_dia"), `${rubro} · ${plantilla}`).toBe(false);
        expect(tieneDiaADia(ctx), `${rubro} · ${plantilla}`).toBe(false);
      }
    }
    expect(puedeVer(ctxDe("ADMIN", undefined, COMPLETO), "dia_a_dia")).toBe(false);
  });

  it("no cambia a dónde entra nadie", () => {
    for (const plantilla of PLANTILLAS) {
      const ctx = ctxDe(plantilla, "RESTAURANTE", COMPLETO, { extra: plantilla === "ADMIN" ? PERMISOS_NUEVOS : [] });
      const sinCostos = ctxDe(plantilla, "RESTAURANTE", COMPLETO, { sin: ["costos.ver"] });
      expect(rutaInicial(ctx)).not.toBe("/dia-a-dia");
      expect(rutaInicial(sinCostos)).not.toBe("/dia-a-dia");
    }
  });
});
