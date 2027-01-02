import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CierresVista, type CierreFila } from "./CierresVista";

vi.mock("../pos/PantallaCierre", () => ({
  ProductosDelTurno: () => <p>productos del turno</p>,
}));

// Un rol sin rentabilidad: la lista de siempre (el cuadro con costos tiene su test).
vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({ rubro: "RESTAURANTE", usuario: { permisos: [] }, negocio: null, incluye: () => false }),
}));

function cierre(p: Partial<CierreFila>): CierreFila {
  return {
    id: 1,
    fecha: "24 sept 2026",
    fechaApertura: "2026-09-24T12:00:00.000Z",
    fechaCierre: "2026-09-25T03:00:00.000Z",
    cajero: "Administrador",
    duracion: "15h",
    totalDia: 500,
    apertura: 100,
    efectivo: 300,
    qr: 200,
    esperado: 400,
    conteo: 400,
    ...p,
  };
}

describe("cierres de caja (web)", () => {
  it("la diferencia se nombra: cuadró, sobrante o faltante", () => {
    render(
      <CierresVista
        historial={[
          cierre({ id: 1 }),
          cierre({ id: 2, conteo: 420 }),
          cierre({ id: 3, conteo: 380 }),
        ]}
      />,
    );
    expect(screen.getByText("Cuadró")).toBeInTheDocument();
    expect(screen.getByText(/Sobrante/)).toBeInTheDocument();
    expect(screen.getByText(/Faltante/)).toBeInTheDocument();
  });

  it("una diferencia de centavos cuenta como que cuadró", () => {
    render(<CierresVista historial={[cierre({ conteo: 400.004 })]} />);
    expect(screen.getByText("Cuadró")).toBeInTheDocument();
  });

  it("tocar un turno abre su arqueo, y de ahí lo que se vendió", () => {
    // Antes era una tabla plana: no se podía abrir un turno.
    render(<CierresVista historial={[cierre({})]} />);
    fireEvent.click(screen.getByText(/24 sept 2026 · Administrador/));
    expect(screen.getByText("Arqueo del turno")).toBeInTheDocument();
    // Como la app: un turno de 12:00 a 03:00 tiene que decir cuánto duró y que cruzó de día.
    expect(screen.getByText("Duración: 15h")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Productos vendidos"));
    expect(screen.getByText("productos del turno")).toBeInTheDocument();
  });

  /** Las filas del arqueo que dan el esperado (sin el total vendido ni el QR, que no van al cajón). */
  const filasDelCajon = () =>
    Array.from(document.querySelectorAll("dt"))
      .map((dt) => [dt.textContent ?? "", dt.nextElementSibling?.textContent ?? ""] as const)
      .filter(([e]) => ["Fondo de apertura", "Ventas en efectivo", "Devuelto en efectivo"].includes(e))
      .map(([e, v]) => [e, Number(v.replace(/[^\d,-]/g, "").replace(",", "."))] as const);

  it("17-nov: con plata devuelta por ventas modificadas, lo cobrado y lo devuelto suman el esperado", () => {
    // Bs 20 cobrados en efectivo y Bs 5 devueltos al modificar la venta: el
    // efectivo neto que manda el servidor es 15.
    render(<CierresVista historial={[cierre({ efectivo: 15, devueltoEfectivo: 5, esperado: 115, conteo: 115 })]} />);
    fireEvent.click(screen.getByText(/24 sept 2026 · Administrador/));
    const filas = filasDelCajon();
    expect(filas).toEqual([
      ["Fondo de apertura", 100],
      ["Ventas en efectivo", 20],
      ["Devuelto en efectivo", -5],
    ]);
    expect(filas.reduce((s, [, m]) => s + m, 0)).toBe(115);
    expect(screen.getByText("Por ventas modificadas")).toBeInTheDocument();
  });

  it("sin el dato, el arqueo es el de siempre", () => {
    render(<CierresVista historial={[cierre({})]} />);
    fireEvent.click(screen.getByText(/24 sept 2026 · Administrador/));
    expect(filasDelCajon()).toEqual([
      ["Fondo de apertura", 100],
      ["Ventas en efectivo", 300],
    ]);
    expect(screen.queryByText("Por ventas modificadas")).not.toBeInTheDocument();
  });
});

describe("el arqueo con la comida que sobró (1-ene-2027)", () => {
  it("la dice si se anotó; si no, el arqueo es el de siempre", () => {
    const sobras = { items: [{ nombre: "Pierna", cantidad: 3 }, { nombre: "Ala", cantidad: 0 }], por: "Ana", en: 1 };
    const { unmount } = render(<CierresVista historial={[cierre({ sobras })]} />);
    fireEvent.click(screen.getByText(/24 sept 2026 · Administrador/));
    const s = screen.getByRole("region", { name: "Comida que sobró" });
    expect(s).toHaveTextContent("Pierna3");
    expect(s).not.toHaveTextContent("Ala");
    unmount();
    render(<CierresVista historial={[cierre({})]} />);
    fireEvent.click(screen.getByText(/24 sept 2026 · Administrador/));
    expect(screen.queryByText("Comida que sobró")).not.toBeInTheDocument();
  });
});
