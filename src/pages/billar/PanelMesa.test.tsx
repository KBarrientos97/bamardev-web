import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { EstadoBillar } from "./store";
import type { Mesa, TipoMesa } from "./tipos";
import PanelMesa from "./PanelMesa";
import { vistaDe } from "./vista";

/**
 * 20-dic, Kevin con una pantalla de 1366×720: del panel de la mesa sólo se
 * veían el reloj y el "Inicio"; el pie fijo (totales y seis botones) se comía
 * el resto. En una pantalla baja de compu el panel se aprieta; en el monitor
 * grande, la tablet y el celular queda como siempre.
 */

const POOL: TipoMesa = { id: "pool", nombre: "Pool", tarifa: 20, fraccion: 15, tolerancia: 0, minimo: 30, paquetes: [], promos: [] };
const AHORA = Date.UTC(2026, 11, 20, 20, 40);
const estado = {
  tipos: { pool: POOL },
  ajustes: { avisos: [10, 5, 1] },
  ajustesNegocio: {},
  club: { activo: false },
} as unknown as EstadoBillar;

vi.mock("./store", async (original) => ({
  ...(await original<typeof import("./store")>()),
  useBillar: () => estado,
}));

vi.mock("./dialogos", () => ({ useDialogos: () => ({ abrir: vi.fn() }) }));

const mesa: Mesa = {
  id: 1,
  idInterno: 10,
  tipo: "pool",
  estado: "abierta",
  sesion: {
    id: "s1",
    start: AHORA - 10 * 60_000,
    abierta: AHORA - 10 * 60_000,
    pausedAt: null,
    pausedTotal: 0,
    prepago: null,
    prev: null,
    consumos: [],
    pagos: [],
  },
};

/** Una ventana de `ancho`×`alto`: responde las `min-`/`max-` de ancho y alto de la consulta. */
function ventana(ancho: number, alto: number) {
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: [...q.matchAll(/\((min|max)-(width|height):\s*(\d+)px\)/g)].every(([, lim, eje, n]) => {
      const v = eje === "width" ? ancho : alto;
      return lim === "min" ? v >= Number(n) : v <= Number(n);
    }),
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function montar() {
  render(
    <MemoryRouter>
      <PanelMesa v={vistaDe(estado, mesa, AHORA)} ahora={AHORA} onCerrar={() => {}} />
    </MemoryRouter>,
  );
}

const reloj = () => screen.getByText(/^\d+:\d\d:\d\d$/);
const BOTONES = [/Agregar consumo/, /Registrar pago/, /Dividir/, /Pausar/, /Cambiar mesa/, /Finalizar mesa/];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("el panel de la mesa en una pantalla baja", () => {
  it("monitor grande (1920×1030): igual que siempre, con el desglose en el pie", () => {
    ventana(1920, 1030);
    montar();
    expect(reloj()).toHaveClass("text-[34px]");
    expect(screen.getByText("PAGADO")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Finalizar mesa/ })).toHaveClass("min-h-12");
  });

  it("compu baja (1366×720): reloj más chico, Total y Saldo en un renglón y los mismos botones", () => {
    ventana(1366, 720);
    montar();
    expect(reloj()).toHaveClass("text-[28px]");
    // El desglose ya está arriba (tiempo cobrado, consumos y pagos).
    expect(screen.queryByText("PAGADO")).not.toBeInTheDocument();
    const totales = screen.getByText("Total").closest("div")!;
    expect(totales).toHaveTextContent(/^TotalBs\s10,00SaldoBs\s10,00$/);
    for (const b of BOTONES) expect(screen.getByRole("button", { name: b })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Finalizar mesa/ })).toHaveClass("min-h-10");
    expect(screen.getByRole("button", { name: /Registrar pago/ })).toHaveClass("min-h-9");
    // Nada de lo de arriba se esconde: el inicio, la tarifa y lo cobrado siguen.
    expect(screen.getByText("Inicio")).toBeInTheDocument();
    expect(screen.getByText("Tiempo cobrado")).toBeInTheDocument();
  });

  it("celular (375×700, también bajo): la hoja de abajo no cambia", () => {
    ventana(375, 700);
    montar();
    expect(reloj()).toHaveClass("text-[34px]");
    expect(screen.getByText("PAGADO")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Finalizar mesa/ })).toHaveClass("min-h-12");
  });

  it("tablet acostada (1024×768): al costado y baja, se aprieta", () => {
    ventana(1024, 768);
    montar();
    expect(reloj()).toHaveClass("text-[28px]");
  });
});
