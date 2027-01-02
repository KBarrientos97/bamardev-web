import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * El mes de Reportes cuando el negocio cierra otro día (Kevin, 2-ene-2027).
 *
 * Al abrir, «Mes» iba del 11 al 10; al tocar «Hoy» y volver a «Mes» contaba
 * desde el 1, porque la pantalla no le pasaba el cierre a la barra. Por eso se
 * prueba la pantalla entera, tocando los botones, y no sólo la cuenta.
 */

const jornada = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ apiReportes: { jornada } }));
vi.mock("./vistas/Resumen", () => ({ default: () => null }));
vi.mock("../../lib/useSucursales", () => ({
  useSucursales: () => ({ elegir: false, cargandoLocales: false, sucursalId: null, nombre: "", todas: "Todas", miSede: null }),
}));
const negocio = vi.hoisted(() => ({ tipoNegocio: "BILLAR", diaCierreMes: 10, features: [] as string[] }));
vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    rubro: negocio.tipoNegocio,
    negocio,
    usuario: { permisos: ["reportes"] },
    puede: () => true,
    incluye: () => true,
    vocabulario: undefined,
  }),
}));

import Reportes from "./Reportes";

const abrir = () =>
  render(
    <MemoryRouter initialEntries={["/reportes"]}>
      <Reportes />
    </MemoryRouter>,
  );
// El período se lee arriba y en el título del reporte: se mira la pantalla entera.
const pantalla = () => document.body.textContent;
const tocar = (nombre: string) => fireEvent.click(screen.getByRole("button", { name: nombre }));

beforeEach(() => {
  sessionStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 2, 15, 0));
  Object.assign(negocio, { tipoNegocio: "BILLAR", diaCierreMes: 10 });
  jornada.mockResolvedValue({ corteMin: 360 });
});
afterEach(() => vi.useRealTimers());

describe("«Mes» en Reportes con el cierre elegido", () => {
  it.each([
    ["BILLAR", 360],
    ["RESTAURANTE", 0],
  ])("%s: volver a «Mes» desde «Hoy» sigue siendo el mes del negocio", async (rubro, corteMin) => {
    negocio.tipoNegocio = rubro;
    jornada.mockResolvedValue({ corteMin });
    abrir();
    await waitFor(() => expect(pantalla()).toContain("11/12/2026 – 02/01/2027"));

    tocar("Hoy");
    expect(pantalla()).not.toContain("11/12/2026");

    tocar("Mes");
    expect(pantalla()).toContain("11/12/2026 – 02/01/2027");
  });

  it("sin cierre elegido, «Mes» arranca el 1, como siempre", async () => {
    negocio.diaCierreMes = 0;
    abrir();
    await waitFor(() => expect(pantalla()).toContain("01/01 – 02/01/2027"));
    tocar("Hoy");
    tocar("Mes");
    expect(pantalla()).toContain("01/01 – 02/01/2027");
  });

  it("en otro rubro el cierre no cuenta ni se pide la jornada", async () => {
    Object.assign(negocio, { tipoNegocio: "FARMACIA", diaCierreMes: 10 });
    jornada.mockClear();
    abrir();
    tocar("Hoy");
    tocar("Mes");
    expect(pantalla()).toContain("01/01 – 02/01/2027");
    expect(jornada).not.toHaveBeenCalled();
  });
});
