import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** «Pagar la semana» (billar, Kevin, 27-dic): quién, qué días, cuánto y con qué. */

const semana = vi.hoisted(() => vi.fn());
const pagarSemana = vi.hoisted(() => vi.fn());
const auth = vi.hoisted(() => ({ rubro: "BILLAR", puede: (_: string): boolean => true }));
vi.mock("./apiSueldos", () => ({ apiSueldos: { semana, pagarSemana } }));
vi.mock("../../../store/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../../lib/useSucursalGasto", () => ({
  useSucursalDelGasto: () => ({ elegir: false, validar: () => null, paraEnviar: () => null }),
}));

import { BotonPagarSemana } from "./BotonPagarSemana";
import PagarSemana from "./PagarSemana";

const MIGUEL = { id: 1, nombre: "Miguel", cargo: null, sueldoDiaBs: 100, horaExtraBs: 12.5, pagados: [], sueltos: [] };
const ANA = {
  id: 2,
  nombre: "Ana",
  cargo: null,
  sueldoDiaBs: null,
  horaExtraBs: null,
  pagados: [{ dia: "2026-12-22", por: "CAJA", monto: 80 }],
  sueltos: [{ id: 7, concepto: "Sueldo Ana", dia: "2026-12-27", monto: 480 }],
};
const SEMANA = {
  lunes: "2026-12-21",
  domingo: "2026-12-27",
  texto: "21 al 27 dic",
  dias: ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"],
  anterior: "2026-12-14",
  siguiente: null,
  personas: [MIGUEL, ANA],
};
const tocar = (nombre: string | RegExp) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: nombre }));
  });

beforeEach(() => {
  auth.rubro = "BILLAR";
  auth.puede = () => true;
  semana.mockReset();
  semana.mockResolvedValue(SEMANA);
  pagarSemana.mockReset();
  pagarSemana.mockResolvedValue({ gastoId: 9, semana: SEMANA });
});

describe("PagarSemana", () => {
  const abrir = async (persona: string) => {
    const onPagado = vi.fn();
    render(<PagarSemana onClose={vi.fn()} onPagado={onPagado} />);
    await screen.findByText("Semana del 21 al 27 dic");
    await tocar(persona);
    return onPagado;
  };

  it("propone el sueldo de su ficha, suma los días y las horas, y manda un solo pago", async () => {
    const onPagado = await abrir("Miguel");
    expect((screen.getByLabelText("Sueldo por día") as HTMLInputElement).value).toBe("100,00");
    expect(screen.getByTestId("total-semana")).toHaveTextContent("Bs 0,00");
    expect(screen.getByRole("button", { name: "Pagar a Miguel" })).toBeDisabled();
    await tocar("Todos");
    await tocar("Dom 27");
    await tocar("Media hora más");
    await tocar("Media hora más");
    expect(screen.getByTestId("total-semana")).toHaveTextContent("Bs 612,50");
    expect(screen.getByText("6 días × Bs 100,00 + 1 h extra × Bs 12,50")).toBeInTheDocument();
    await tocar("Pagar a Miguel");
    expect(screen.getByText("Elegí cómo le pagaste.")).toBeInTheDocument();
    await tocar("QR");
    const pagar = screen.getByRole("button", { name: "Pagar a Miguel" });
    await act(async () => {
      fireEvent.click(pagar);
      fireEvent.click(pagar);
    });
    expect(pagarSemana).toHaveBeenCalledExactlyOnceWith({
      personalId: 1,
      lunes: "2026-12-21",
      dias: SEMANA.dias.slice(0, 6),
      sueldoDiaBs: 100,
      horasExtra: 1,
      monto: 612.5,
      metodoPago: "QR",
      sucursalId: null,
    });
    // Queda abierto para pagarle al que sigue.
    expect(screen.getByText("Listo: Miguel, Bs 612,50 por QR.")).toBeInTheDocument();
    expect(screen.queryByTestId("total-semana")).not.toBeInTheDocument();
    expect(onPagado).toHaveBeenCalledTimes(1);
  });

  it("avisa lo que ya le pagó; «Los que faltan» saltea ese día, y repetirlo se dice", async () => {
    await abrir("Ana");
    expect(screen.getByText(/ya le pagaste 1 día de la caja \(Bs 80,00\)/)).toBeInTheDocument();
    expect(screen.getByText(/ya hay «Sueldo Ana» de Bs 480,00/)).toBeInTheDocument();
    // Sin valor de hora extra cargado no se suman horas.
    expect(screen.getByRole("button", { name: "Media hora más" })).toBeDisabled();
    await tocar("Los que faltan");
    expect(screen.getByRole("button", { name: "Mar 22, ya pagado" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.change(screen.getByLabelText(/^Sueldo por día/), { target: { value: "80" } });
    expect(screen.getByTestId("total-semana")).toHaveTextContent("Bs 480,00");
    expect(screen.queryByText(/se le va a pagar otra vez/)).not.toBeInTheDocument();
    await tocar("Mar 22, ya pagado");
    expect(screen.getByText(/se le va a pagar otra vez/)).toBeInTheDocument();
    await tocar("Todavía no le pagué");
    await tocar("Anotar lo que le debo");
    expect(pagarSemana).toHaveBeenCalledWith(expect.objectContaining({ metodoPago: null, monto: 560, confirmarRepetido: true }));
    expect(screen.getByText(/a Ana le debés Bs 560,00/)).toBeInTheDocument();
  });

  it("se puede ir a la semana anterior; a una que no empezó, no", async () => {
    render(<PagarSemana onClose={vi.fn()} onPagado={vi.fn()} />);
    await screen.findByText("Semana del 21 al 27 dic");
    expect(screen.getByRole("button", { name: "Semana siguiente" })).toBeDisabled();
    semana.mockResolvedValue({ ...SEMANA, lunes: "2026-12-14", texto: "14 al 20 dic", siguiente: "2026-12-21" });
    await tocar("Semana anterior");
    expect(await screen.findByText("Semana del 14 al 20 dic")).toBeInTheDocument();
    expect(semana).toHaveBeenLastCalledWith("2026-12-14");
  });

  it("si el servidor dice que no, se ve por qué y no se pierde lo cargado", async () => {
    pagarSemana.mockRejectedValue(new Error("A Miguel ya le pagaste alguno de esos días"));
    await abrir("Miguel");
    await tocar("Lun 21");
    await tocar("Efectivo");
    await tocar("Pagar a Miguel");
    expect(screen.getByText("A Miguel ya le pagaste alguno de esos días")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lun 21" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("el botón es sólo del billar", () => {
  it("en el billar abre; en otro rubro, o sin el permiso, no dibuja nada", async () => {
    const { container, rerender } = render(<BotonPagarSemana onPagado={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Pagar la semana" })).toBeInTheDocument();
    auth.rubro = "RESTAURANTE";
    rerender(<BotonPagarSemana onPagado={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
    auth.rubro = "BILLAR";
    auth.puede = (s) => s !== "mesas_billar";
    rerender(<BotonPagarSemana onPagado={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
