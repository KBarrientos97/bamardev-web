import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «Cuentas claras» (Mi plata, Kevin, 25-dic): cuánta plata hay, si cuadra, de
 * dónde sale y para qué es; lo que falta reponer, a lo que cuesta hoy y con lo
 * que subió o bajó cada costo.
 */

const cuentas = vi.hoisted(() => vi.fn());
const guardarInicio = vi.hoisted(() => vi.fn());
const bajarPdf = vi.hoisted(() => vi.fn(async () => "descargado"));
vi.mock("./apiPlata", () => ({ apiPlata: { cuentas, guardarInicio } }));
vi.mock("../../../store/AuthContext", () => ({ useAuth: () => ({ negocio: { nombre: "La Tacada" } }) }));
vi.mock("../../../lib/pdf/tablaPdf", async (original) => ({ ...(await original<object>()), bajarPdf }));

import CuentasClaras from "./CuentasClaras";
import { LA_TACADA } from "./cuentas.muestra";

const anotar = vi.fn();
const abrir = () => render(<CuentasClaras version={0} onAnotarCompra={anotar} />);
/** La tarjeta que lleva ese título. */
const tarjeta = async (titulo: string) => within((await screen.findByRole("heading", { name: titulo })).closest("section")!);

beforeEach(() => {
  for (const f of [cuentas, guardarInicio, bajarPdf, anotar]) f.mockClear();
  cuentas.mockResolvedValue(LA_TACADA);
});

describe("Cuentas claras", () => {
  it("dice cuánta plata hay, que cuadra y de dónde sale", async () => {
    abrir();
    expect(await screen.findByText("Plata que hay ahora")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cuadra. Lo que hay es justo lo que debería haber.");
    const sale = await tarjeta("De dónde sale");
    expect(sale.getByText("Compra de mercadería, pagada con las ventas")).toBeInTheDocument();
    expect(sale.getByText("−Bs 190,00")).toBeInTheDocument();
    expect(sale.getByText("+Bs 1.837,00")).toBeInTheDocument();
    expect(sale.getByText("Debería haber")).toBeInTheDocument();
  });

  it("con la caja abierta, lo del turno va aparte y no en la cuenta", async () => {
    cuentas.mockResolvedValue({ ...LA_TACADA, turno: { qr: 190, efectivo: 75 } });
    abrir();
    expect(await screen.findByText("En el turno abierto: QR Bs 190,00 · efectivo Bs 75,00.")).toBeInTheDocument();
    expect(screen.getByText(/Entra acá cuando cierren la caja/)).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Cuadra");
  });

  it("dice para qué es, y cuánto falta juntar para lo que viene", async () => {
    abrir();
    const para = await tarjeta("Para qué es esa plata");
    expect(para.getByText("Bs 427,67")).toBeInTheDocument();
    expect(para.getByText("Bs 819,33")).toBeInTheDocument();
    expect(para.getByText(/todavía falta juntar/)).toHaveTextContent("Bs 1.380,67");
    expect(para.getByText("sin monto")).toBeInTheDocument();
  });

  it("reponer: el costo de antes, el de hoy, cuánto subió y la suma", async () => {
    abrir();
    const reponer = await tarjeta("Lo que falta reponer");
    expect(reponer.getByText("A los costos del inicio")).toBeInTheDocument();
    expect(reponer.getByText("Bs 387,54")).toBeInTheDocument();
    expect(reponer.getByText("Subieron los costos")).toBeInTheDocument();
    expect(reponer.getByText("+Bs 40,13")).toBeInTheDocument();
    expect(reponer.getByText("(antes Bs 14,29)")).toBeInTheDocument();
    expect(reponer.getByText("+10,8 %")).toBeInTheDocument();
    expect(reponer.getByText("Bs 411,67")).toBeInTheDocument();
    const costos = await tarjeta("Cómo cambiaron los costos");
    expect(costos.getByText(/compraste 12 a Bs 15,83 cada una/)).toBeInTheDocument();
  });

  it("si nada cambió de costo, un solo número y sin la tarjeta de costos", async () => {
    cuentas.mockResolvedValue({
      ...LA_TACADA,
      costos: [],
      reposicion: { ...LA_TACADA.reposicion, porCostos: 0, aHoy: 387.54 },
    });
    abrir();
    const reponer = await tarjeta("Lo que falta reponer");
    expect(reponer.queryByText("A los costos del inicio")).not.toBeInTheDocument();
    expect(reponer.getByText("Para reponer hoy")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Cómo cambiaron los costos" })).not.toBeInTheDocument();
  });

  it("la compra sin anotar se avisa y se anota con su monto", async () => {
    cuentas.mockResolvedValue({ ...LA_TACADA, diferencia: 14, sinAnotar: 14 });
    abrir();
    expect(await screen.findByRole("status")).toHaveTextContent("Sobran Bs 14,00");
    fireEvent.click(screen.getByRole("button", { name: "Anotar el pago" }));
    expect(anotar).toHaveBeenCalledWith(14);
  });

  it("baja el PDF con el nombre del negocio", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Descargar PDF" }));
    await waitFor(() => expect(bajarPdf).toHaveBeenCalledTimes(1));
    const [nombre, doc] = bajarPdf.mock.calls[0] as unknown as [string, { negocio: string }];
    expect(nombre).toBe("cuentas-claras-2026-12-25.pdf");
    expect(doc.negocio).toBe("La Tacada");
  });

  it("se puede contar desde otro día, con la plata que había, y volver", async () => {
    const otra = { ...LA_TACADA, desde: "2026-12-20", desdeElegido: true, plataInicial: 300 };
    guardarInicio.mockResolvedValue(otra);
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar" }));
    fireEvent.change(screen.getByLabelText(/^Día/), { target: { value: "2026-12-20" } });
    fireEvent.change(screen.getByLabelText(/^Plata que ya había/), { target: { value: "300" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(guardarInicio).toHaveBeenCalledWith("2026-12-20", 300));
    expect(await screen.findByText("Listo: se cuenta desde el domingo 20 de diciembre.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cambiar" }));
    fireEvent.click(screen.getByRole("button", { name: "Volver a contar desde la primera venta" }));
    await waitFor(() => expect(guardarInicio).toHaveBeenLastCalledWith(null, 0));
  });
});
