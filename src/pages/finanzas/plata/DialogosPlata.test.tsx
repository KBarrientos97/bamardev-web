import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «Anotar un movimiento» (Mi plata, 20-dic): sin precarga no viene nada
 * elegido, para que un pase o un retiro no se anote sin querer; desde «Ya lo
 * pasé» llega listo con el pase al QR y lo sugerido.
 */

const anotar = vi.hoisted(() => vi.fn());
const cuadrar = vi.hoisted(() => vi.fn());
const estado = vi.hoisted(() => vi.fn());
const ventasPorQr = vi.hoisted(() => vi.fn());
const ventaNoPagada = vi.hoisted(() => vi.fn());
const crearGasto = vi.hoisted(() => vi.fn());
const puede = vi.hoisted(() => vi.fn());
vi.mock("./apiPlata", () => ({ apiPlata: { anotar, cuadrar, estado, ventasPorQr, ventaNoPagada } }));
vi.mock("../../../store/AuthContext", () => ({ useAuth: () => ({ puede }) }));
vi.mock("../../../lib/api", () => ({
  api: {
    crearGasto,
    getCategoriasGasto: async () => [
      { codigo: "DESCARTABLES", nombre: "Descartables", tipoCosto: "VARIABLE" },
      { codigo: "SUELDOS", nombre: "Sueldos", tipoCosto: "FIJO" },
    ],
  },
}));
vi.mock("../../../lib/useSucursalGasto", () => ({
  useSucursalDelGasto: () => ({ elegir: false, validar: () => null, paraEnviar: () => null }),
}));

import { DialogoCuadre, DialogoMovimiento } from "./DialogosPlata";

const guardar = () => screen.getByRole("button", { name: /Guardar/ });

beforeEach(() => {
  anotar.mockReset();
  anotar.mockResolvedValue({});
  cuadrar.mockReset();
  cuadrar.mockResolvedValue({});
  estado.mockResolvedValue({ iniciado: true });
  ventasPorQr.mockReset();
  ventasPorQr.mockResolvedValue([]);
  ventaNoPagada.mockReset();
  ventaNoPagada.mockResolvedValue({});
  crearGasto.mockReset();
  crearGasto.mockResolvedValue({});
  puede.mockReset();
  puede.mockReturnValue(true);
});

/** Cuadrar con la caja abierta (27-dic): los QR del turno entran al cerrar, salvo que ya estén en el banco. */
describe("DialogoCuadre", () => {
  const abrir = (p: Partial<Parameters<typeof DialogoCuadre>[0]> = {}) =>
    render(
      <DialogoCuadre
        bolsillo="QR"
        sistema={793}
        hayCajaAbierta
        qrDelTurno={190}
        onClose={vi.fn()}
        onListo={vi.fn()}
        onAnotado={vi.fn()}
        onAnotar={vi.fn()}
        {...p}
      />,
    );
  const escribir = (v: string) => fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: v } });
  const tocarGuardar = () =>
    act(async () => {
      fireEvent.click(guardar());
    });

  it("el sistema no cuenta los QR del turno: con lo del banco, cuadra", async () => {
    abrir();
    expect(screen.getByText("Bs 793,00")).toBeInTheDocument();
    escribir("793");
    expect(screen.getByRole("status")).toHaveTextContent("Cuadra");
    await tocarGuardar();
    expect(cuadrar).toHaveBeenCalledWith([{ bolsillo: "QR", saldoReal: 793 }], undefined);
  });

  it("si sobra justo lo del turno lo dice, y con «Sí, ya están» cuadra y lo manda", async () => {
    abrir();
    escribir("983");
    expect(screen.getByRole("status")).toHaveTextContent("Sobran Bs 190,00");
    expect(screen.getByText(/Es justo lo del turno abierto/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sí, ya están" }));
    expect(screen.getByText("Bs 983,00")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cuadra");
    expect(screen.queryByText(/Es justo lo del turno abierto/)).not.toBeInTheDocument();
    await tocarGuardar();
    expect(cuadrar).toHaveBeenCalledWith([{ bolsillo: "QR", saldoReal: 983, turnoIncluido: true }], undefined);
  });

  it("si falta justo una venta por QR, pregunta si la pagaron y la anota desde ahí", async () => {
    ventasPorQr.mockResolvedValue([
      { id: 40, en: "2026-12-27T03:00:00.000Z", titulo: "Mesa 1 · 1 Coca", monto: 20 },
      { id: 41, en: "2026-12-27T02:00:00.000Z", titulo: "Mesa 3 · 6 Paceña", monto: 183 },
    ]);
    const onAnotado = vi.fn();
    abrir({ onAnotado });
    escribir("610");
    expect(screen.getByRole("status")).toHaveTextContent("Faltan Bs 183,00");
    expect(await screen.findByText("Mesa 3 · 6 Paceña")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "No me la pagaron" }));
    });
    expect(ventaNoPagada).toHaveBeenCalledExactlyOnceWith(41);
    expect(onAnotado).toHaveBeenCalled();
  });

  it("si no da por otra cosa, manda a anotarlo con lo ya escrito; y si cuadra no molesta", async () => {
    const onAnotar = vi.fn();
    abrir({ onAnotar, bolsillo: "EFECTIVO", sistema: 1910 });
    escribir("1910");
    expect(screen.queryByText("Antes de guardar, fijate:")).not.toBeInTheDocument();
    escribir("1900");
    fireEvent.click(await screen.findByRole("button", { name: "Anotarlo" }));
    expect(onAnotar).toHaveBeenCalledWith("1.900");
    expect(ventasPorQr).not.toHaveBeenCalled();
    // Guardar la diferencia igual se puede.
    expect(guardar()).toBeEnabled();
  });

  it("sin QR en el turno, o contando el efectivo, no pregunta nada de eso", () => {
    const { unmount } = abrir({ qrDelTurno: 0 });
    expect(screen.queryByText(/Ya están en tu banco/)).not.toBeInTheDocument();
    unmount();
    abrir({ bolsillo: "EFECTIVO", sistema: 1910 });
    expect(screen.queryByText(/ya están en tu banco/i)).not.toBeInTheDocument();
  });
});

describe("DialogoMovimiento", () => {
  it("sin precarga no hay nada elegido y no se puede guardar", () => {
    render(<DialogoMovimiento onClose={vi.fn()} onListo={vi.fn()} />);
    expect(screen.getByText("Elegí qué pasó con la plata.")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { pressed: true })).toHaveLength(0);
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50" } });
    expect(guardar()).toBeDisabled();
  });

  it("una entrada pide adónde entró antes de guardar, y manda lo elegido", async () => {
    const onListo = vi.fn();
    render(<DialogoMovimiento onClose={vi.fn()} onListo={onListo} />);
    fireEvent.click(screen.getByRole("button", { name: "Puse de mi bolsillo" }));
    expect(screen.getByText("¿Adónde entró?")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "50" } });
    expect(guardar()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    expect(guardar()).toBeEnabled();
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(anotar).toHaveBeenCalledWith({ tipo: "APORTE", bolsillo: "EFECTIVO", monto: 50 });
    expect(onListo).toHaveBeenCalled();
  });

  it("desde «Ya lo pasé» llega el pase al QR con el monto, listo para guardar", async () => {
    render(<DialogoMovimiento precarga={{ clave: "pase-al-qr", monto: 60 }} onClose={vi.fn()} onListo={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Pasé efectivo al QR" })).toHaveAttribute("aria-pressed", "true");
    expect((screen.getByPlaceholderText("0,00") as HTMLInputElement).value).toBe("60,00");
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(anotar).toHaveBeenCalledWith({ tipo: "PASE", bolsillo: "EFECTIVO", monto: 60 });
  });

  it("la compra de mercadería pregunta qué se compró y lo manda en la nota", async () => {
    render(<DialogoMovimiento onClose={vi.fn()} onListo={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Compré mercadería (reponer)" }));
    expect(screen.getByText("¿De dónde salió?")).toBeInTheDocument();
    expect(screen.getByText("¿Qué compraste? (opcional)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "QR" }));
    fireEvent.change(screen.getByPlaceholderText("0,00"), { target: { value: "150" } });
    fireEvent.change(screen.getByPlaceholderText("Ej. reponer cerveza, 2 cajas"), { target: { value: " reponer cerveza " } });
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(anotar).toHaveBeenCalledWith({ tipo: "PROVEEDOR", bolsillo: "QR", monto: 150, nota: "reponer cerveza" });
  });
});

/** «Pagué un gasto» (27-dic): el gasto operativo, ya pagado, sin salir de Mi plata. */
describe("Pagué un gasto", () => {
  const abrirGasto = () => {
    const onListo = vi.fn();
    render(<DialogoMovimiento onClose={vi.fn()} onListo={onListo} />);
    fireEvent.click(screen.getByRole("button", { name: "Pagué un gasto" }));
    return onListo;
  };
  const tocarGuardar = () =>
    act(async () => {
      fireEvent.click(guardar());
    });

  it("crea UN gasto ya pagado y trae la plata al día; no anota un movimiento", async () => {
    const onListo = abrirGasto();
    fireEvent.change(screen.getByLabelText("¿Qué pagaste?"), { target: { value: " Hielo " } });
    await screen.findByRole("option", { name: /Descartables/ });
    fireEvent.change(screen.getByLabelText("Categoría"), { target: { value: "DESCARTABLES" } });
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.change(screen.getByLabelText("Monto"), { target: { value: "25" } });
    await tocarGuardar();
    expect(crearGasto).toHaveBeenCalledExactlyOnceWith({
      concepto: "Hielo",
      categoria: "DESCARTABLES",
      monto: 25,
      fecha: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      pagado: true,
      metodoPago: "EFECTIVO",
      sucursalId: null,
    });
    expect(anotar).not.toHaveBeenCalled();
    expect(onListo).toHaveBeenCalledWith({ iniciado: true });
  });

  it("dice qué falta, y el sueldo no se ofrece: va en «Pagar al personal»", async () => {
    abrirGasto();
    await tocarGuardar();
    expect(screen.getByText("Escribí qué pagaste.")).toBeInTheDocument();
    await screen.findByRole("option", { name: /Descartables/ });
    expect(screen.queryByRole("option", { name: /Sueldos/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Los sueldos van en «Pagar al personal»/)).toBeInTheDocument();
    expect(crearGasto).not.toHaveBeenCalled();
  });

  it("sin Gastos operativos no se ofrece", () => {
    puede.mockReturnValue(false);
    render(<DialogoMovimiento onClose={vi.fn()} onListo={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Pagué un gasto" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Puse de mi bolsillo" })).toBeInTheDocument();
  });
});

/** «No me pagaron una venta» (27-dic): se elige la venta por QR que no llegó. */
describe("No me pagaron una venta", () => {
  it("se elige la venta, viene su monto, y se manda con la nota", async () => {
    ventasPorQr.mockResolvedValue([{ id: 41, en: "2026-12-27T02:00:00.000Z", titulo: "Mesa 3 · 6 Paceña", monto: 183 }]);
    render(<DialogoMovimiento onClose={vi.fn()} onListo={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "No me pagaron una venta" }));
    fireEvent.click(await screen.findByRole("button", { name: /Mesa 3 · 6 Paceña/ }));
    const monto = screen.getByLabelText("¿Cuánto no te pagaron?") as HTMLInputElement;
    expect(monto.value).toBe("183,00");
    fireEvent.change(monto, { target: { value: "200" } });
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(screen.getByText(/no puede ser más/)).toBeInTheDocument();
    fireEvent.change(monto, { target: { value: "183" } });
    fireEvent.change(screen.getByLabelText("Nota (opcional)"), { target: { value: "celular en prenda" } });
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(ventaNoPagada).toHaveBeenCalledExactlyOnceWith(41, { monto: 183, nota: "celular en prenda" });
  });
});
