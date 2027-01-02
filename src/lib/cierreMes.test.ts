import { describe, expect, it } from "vitest";
import {
  cierreMesDe,
  mesAnterior,
  mesDeDia,
  mesEnPalabras,
  mesSiguiente,
  normalizarCierre,
  primerDiaDelMes,
  tramoCorto,
  ultimoDiaDelMes,
} from "./cierreMes";
import { finDeMes, inicioDeMes, proximosAutomaticos } from "./gastos";
import { aplanar, construirMenu } from "./menu";
import { puedeVer } from "./permisos";
import { RUBROS } from "./rubro";
import type { PlantillaGasto } from "../types";

/** El cierre del mes del negocio (Kevin, 1-ene-2027): su billar cierra cada 10. */

describe("qué cierre rige", () => {
  it("sólo en un billar; los demás rubros siguen con el calendario aunque llegue el dato", () => {
    for (const tipoNegocio of ["BILLAR", "RESTAURANTE"]) {
      expect(cierreMesDe({ tipoNegocio, diaCierreMes: 10 })).toBe(10);
      expect(cierreMesDe({ tipoNegocio })).toBe(0);
    }
    for (const tipoNegocio of ["FARMACIA", "ACADEMIA", "PASTELERIA"]) expect(cierreMesDe({ tipoNegocio, diaCierreMes: 10 })).toBe(0);
    expect(cierreMesDe(null)).toBe(0);
  });

  it("un valor raro es fin de mes", () => {
    for (const v of [0, 29, 31, -1, 1.5, "10", null, undefined]) expect(normalizarCierre(v)).toBe(0);
    expect(normalizarCierre(28)).toBe(28);
  });
});

describe("el mes que cierra el 10", () => {
  it("enero va del 11 de diciembre al 10 de enero, los dos incluidos", () => {
    expect(primerDiaDelMes("2027-01", 10)).toBe("2026-12-11");
    expect(ultimoDiaDelMes("2027-01", 10)).toBe("2027-01-10");
    expect(mesDeDia("2027-01-01", 10)).toBe("2027-01");
    expect(mesDeDia("2027-01-10", 10)).toBe("2027-01");
    expect(mesDeDia("2027-01-11", 10)).toBe("2027-02");
    expect(mesDeDia("2026-12-10", 10)).toBe("2026-12");
  });

  it("se lee en corto y en una frase", () => {
    expect(tramoCorto("2026-12-11", "2027-01-10")).toBe("11 dic – 10 ene");
    expect(mesEnPalabras("2027-01", 10)).toBe("del 11 de diciembre al 10 de enero");
    expect(mesEnPalabras("2027-02")).toBe("del 1 de febrero al 28 de febrero");
  });

  it("los gastos del mes: desde el 11 y hasta el 11 que sigue, sin incluirlo", () => {
    expect(inicioDeMes("2027-01-01", 10)).toBe("2026-12-11");
    expect(finDeMes("2027-01-01", 10)).toBe("2027-01-11");
  });

  it("el alquiler automático del 10 es de este mes y no del que viene", () => {
    const regla = (proximaCarga: string) => ({ activa: true, concepto: "Alquiler", proximaCarga }) as PlantillaGasto;
    // El 1 de enero se mira febrero (11 ene – 10 feb).
    expect(proximosAutomaticos([regla("2027-01-10")], "2027-02", "2027-01-01", 10)).toEqual([]);
    expect(proximosAutomaticos([regla("2027-02-10")], "2027-02", "2027-01-01", 10)).toHaveLength(1);
    expect(proximosAutomaticos([regla("2027-01-10")], "2027-01", "2027-01-01", 10)).toHaveLength(1);
    expect(proximosAutomaticos([regla("2027-01-10")], "2026-12", "2027-01-01", 10)).toEqual([]);
  });
});

describe("con cualquier cierre", () => {
  it("con 0 es exactamente el calendario", () => {
    expect([primerDiaDelMes("2027-02"), ultimoDiaDelMes("2027-02"), mesDeDia("2027-02-28")]).toEqual(["2027-02-01", "2027-02-28", "2027-02"]);
    expect([inicioDeMes("2026-12-31"), finDeMes("2026-12-31")]).toEqual(["2026-12-01", "2027-01-01"]);
    expect([mesAnterior("2027-01"), mesSiguiente("2026-12")]).toEqual(["2026-12", "2027-01"]);
  });

  it("ningún día queda afuera ni en dos meses, también en febrero", () => {
    for (const cierre of [0, 1, 10, 27, 28]) {
      for (let i = 0; i < 180; i++) {
        // De noviembre de 2027 a abril de 2028: cruza el año y un 29 de febrero.
        const dia = new Date(Date.UTC(2027, 10, 1 + i)).toISOString().slice(0, 10);
        const mes = mesDeDia(dia, cierre);
        expect(primerDiaDelMes(mes, cierre) <= dia && dia <= ultimoDiaDelMes(mes, cierre)).toBe(true);
      }
      // Entre un mes y el otro no hay hueco.
      for (let mes = "2027-11"; mes < "2028-04"; mes = mesSiguiente(mes)) {
        const sigue = new Date(`${ultimoDiaDelMes(mes, cierre)}T12:00:00Z`);
        sigue.setUTCDate(sigue.getUTCDate() + 1);
        expect(primerDiaDelMes(mesSiguiente(mes), cierre)).toBe(sigue.toISOString().slice(0, 10));
      }
    }
  });
});

describe("quién lo ve en el menú", () => {
  const ve = (rubro: string, permisos: string[]) =>
    aplanar(construirMenu((s) => puedeVer({ rubro, permisos, features: [] }, s), rubro).flatMap((b) => b.nodos)).some(
      (n) => n.item.a === "/configuracion/cierre-mes",
    );

  it("el dueño del billar; ni su cajera ni los demás rubros", () => {
    expect(ve("BILLAR", ["negocio.configurar"])).toBe(true);
    expect(ve("BILLAR", ["ventas.vender"])).toBe(false);
    for (const rubro of RUBROS.filter((r) => r !== "BILLAR")) expect(ve(rubro, ["negocio.configurar"]), rubro).toBe(false);
  });
});
