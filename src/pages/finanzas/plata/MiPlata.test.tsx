import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * «Lo que movió la plata» por período (Mi plata, Kevin, 20-dic): arranca en
 * el mes, como Reportes, con los totales por tipo arriba de la lista
 * («compras de mercadería», «saqué para mí»), y cambia con los chips.
 */

const estado = vi.hoisted(() => vi.fn());
const movimientos = vi.hoisted(() => vi.fn());
const dejarEnEfectivo = vi.hoisted(() => vi.fn());
const pagarCompra = vi.hoisted(() => vi.fn());
const cuadrar = vi.hoisted(() => vi.fn());
const anotar = vi.hoisted(() => vi.fn());
const ventasPorQr = vi.hoisted(() => vi.fn());
vi.mock("./apiPlata", () => ({
  apiPlata: { estado, movimientos, dejarEnEfectivo, pagarCompra, cuadrar, anotar, ventasPorQr },
}));
const negocio = vi.hoisted(() => ({ tipoNegocio: "BILLAR", diaCierreMes: 0 }));
vi.mock("../../../store/AuthContext", () => ({ useAuth: () => ({ puede: () => true, negocio }) }));

import MiPlata from "./MiPlata";

const cuadre = { id: 1, en: "2026-12-20T18:00:00.000Z", saldo: 0 };
const ESTADO = {
  iniciado: true,
  fondoFijo: 55,
  corteMin: 360,
  qr: { saldo: 739, cuadre: { ...cuadre, saldo: 889 } },
  efectivo: { saldo: 55, guardado: 55, enCajas: 0, cuadre: { ...cuadre, saldo: 55 } },
  total: 794,
  cajasAbiertas: [],
  turno: null,
  comprasPorAnotar: [],
  teDeben: [],
  aPasar: null,
  dejadoEnEfectivoEn: null,
  hechos: [],
  cuadres: [],
};

const compra = {
  clave: "mov-1",
  tipo: "MANUAL",
  en: "2026-12-20T19:00:00.000Z",
  dia: null,
  titulo: "Compra de mercadería",
  detalle: "reponer cerveza",
  qr: -150,
  efectivo: 0,
  movimientoId: 1,
  anulado: false,
  turnoAbierto: false,
};

const periodo = (hechos: unknown[], totales: unknown[]) => ({
  desde: "2026-12-01",
  hasta: "2026-12-20",
  corteMin: 360,
  recortado: false,
  hechos,
  totales,
});

beforeEach(() => {
  sessionStorage.clear();
  estado.mockReset();
  movimientos.mockReset();
  dejarEnEfectivo.mockReset();
  estado.mockResolvedValue(ESTADO);
  negocio.diaCierreMes = 0;
  // Un día fijo: el 1 de cada mes «Mes» y «Hoy» son lo mismo y no se pide de nuevo.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 20, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Mi plata: lo que movió la plata, por período", () => {
  it("si el mes del negocio cierra el 10, arranca el 11", async () => {
    negocio.diaCierreMes = 10;
    movimientos.mockResolvedValue(periodo([], []));
    render(<MiPlata />);
    expect(await screen.findByText(/el mes cierra el 10 de enero/)).toBeInTheDocument();
    expect(movimientos).toHaveBeenCalledWith("2026-12-11", "2026-12-20");
  });

  it("arranca en el mes y muestra los totales y lo que se anotó", async () => {
    movimientos.mockResolvedValue(
      periodo(
        [compra],
        [{ grupo: "PROVEEDOR", titulo: "Compras de mercadería", qr: -150, efectivo: 0, cantidad: 1 }],
      ),
    );
    render(<MiPlata />);
    expect(await screen.findByText("Compras de mercadería")).toBeInTheDocument();
    expect(screen.getByText("En este período")).toBeInTheDocument();
    expect(screen.getByText(/reponer cerveza/)).toBeInTheDocument();
    expect(screen.getAllByText("QR −Bs 150,00")).toHaveLength(2);
    const [desde, hasta] = movimientos.mock.calls[0] as [string, string];
    expect(desde).toMatch(/^\d{4}-\d{2}-01$/);
    expect(hasta >= desde).toBe(true);
  });

  it("con «Hoy» pide un solo día; sin nada en el período, lo dice", async () => {
    movimientos.mockResolvedValue(periodo([], []));
    render(<MiPlata />);
    expect(await screen.findByText("No pasó nada en este período.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
    await waitFor(() => expect(movimientos).toHaveBeenCalledTimes(2));
    const [desde, hasta] = movimientos.mock.calls[1] as [string, string];
    expect(desde).toBe(hasta);
  });
});

/**
 * Con la caja abierta (Kevin, 27-dic): lo del turno se ve aparte y en gris, y
 * el efectivo suma sólo el cambio con que se abrió.
 */
describe("Mi plata: con la caja abierta", () => {
  const ABIERTA = {
    ...ESTADO,
    qr: { ...ESTADO.qr, saldo: 793 },
    efectivo: { ...ESTADO.efectivo, saldo: 2010, guardado: 1910, enCajas: 100 },
    total: 2803,
    cajasAbiertas: [
      { cajaId: 7, cajero: "Miguel", abiertaEn: "2026-12-27T20:00:00.000Z", cambio: 100, esperado: 175, qr: 190 },
    ],
    turno: { qr: 190, efectivo: 75 },
  };
  const turno = {
    ...compra,
    clave: "turno-7",
    tipo: "TURNO",
    titulo: "Turno de Miguel",
    detalle: "Sigue abierto",
    qr: 190,
    efectivo: 75,
    movimientoId: null,
    turnoAbierto: true,
  };

  beforeEach(() => {
    estado.mockResolvedValue(ABIERTA);
    movimientos.mockResolvedValue(periodo([turno], []));
  });

  it("dice lo que lleva el turno sin sumarlo, y el cambio de la caja en el efectivo", async () => {
    render(<MiPlata />);
    expect(await screen.findByText("En el turno abierto: QR Bs 190,00 · efectivo Bs 75,00.")).toBeInTheDocument();
    expect(screen.getByText(/Entra acá cuando cierren la caja/)).toBeInTheDocument();
    expect(screen.getByText("Bs 2.803,00")).toBeInTheDocument();
    expect(screen.getByText("Cambio en la caja · Miguel").nextElementSibling).toHaveTextContent("Bs 100,00");
    expect(await screen.findByText("Entra al cerrar la caja")).toBeInTheDocument();
    expect(screen.queryByText("En este período")).not.toBeInTheDocument();
  });

  it("sin caja abierta no hay nada del turno", async () => {
    estado.mockResolvedValue(ESTADO);
    movimientos.mockResolvedValue(periodo([compra], []));
    render(<MiPlata />);
    expect(await screen.findByText("Compra de mercadería")).toBeInTheDocument();
    expect(screen.queryByText(/En el turno abierto/)).not.toBeInTheDocument();
  });
});

/**
 * Lo que sobra del efectivo (Kevin, 20-dic): «Pasá Bs X al QR», o «Lo dejo
 * en efectivo» y queda un recordatorio con el botón para anotar el pase.
 */
describe("Mi plata: lo que sobra del efectivo", () => {
  const SOBRA = { ...ESTADO, efectivo: { ...ESTADO.efectivo, saldo: 255, guardado: 255 }, total: 994, aPasar: 200 };
  const DEJADO = { ...SOBRA, dejadoEnEfectivoEn: "2026-12-20T20:00:00.000Z" };

  beforeEach(() => movimientos.mockResolvedValue(periodo([], [])));

  it("«Lo dejo en efectivo» deja de pedir el pase y queda el recordatorio", async () => {
    estado.mockResolvedValue(SOBRA);
    dejarEnEfectivo.mockResolvedValue(DEJADO);
    render(<MiPlata />);
    expect(await screen.findByText("Pasá Bs 200,00 al QR")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Lo dejo en efectivo" }));
    expect(await screen.findByText("Quedan Bs 200,00 en efectivo")).toBeInTheDocument();
    expect(dejarEnEfectivo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Pasá Bs 200,00 al QR")).not.toBeInTheDocument();
    expect(screen.getByText(/sin contar el fondo de Bs 55,00/)).toBeInTheDocument();
  });

  it("con lo dejado, «Ya lo pasé al QR» abre el pase con lo que hay", async () => {
    estado.mockResolvedValue(DEJADO);
    render(<MiPlata />);
    fireEvent.click(await screen.findByRole("button", { name: "Ya lo pasé al QR" }));
    expect(await screen.findByRole("button", { name: "Pasé efectivo al QR" })).toHaveAttribute("aria-pressed", "true");
    expect((screen.getByPlaceholderText("0,00") as HTMLInputElement).value).toBe("200,00");
  });
});

/**
 * Cuando el cuadre no da (Kevin, 27-dic): antes de guardar la diferencia, qué
 * puede ser, y se anota ahí mismo.
 */
describe("Mi plata: un cuadre que no da", () => {
  const compraSinAnotar = {
    id: 5,
    dia: "2026-12-26",
    titulo: "24 Paceña",
    total: 392,
    falta: 392,
    contada: { qr: false, efectivo: false },
  };
  const CON_COMPRA = { ...ESTADO, comprasPorAnotar: [compraSinAnotar] };
  const real = () => screen.getByPlaceholderText("0,00") as HTMLInputElement;

  beforeEach(() => {
    movimientos.mockResolvedValue(periodo([], []));
    estado.mockResolvedValue(CON_COMPRA);
    ventasPorQr.mockReset();
    ventasPorQr.mockResolvedValue([]);
    anotar.mockReset();
  });

  it("la compra sin anotar se paga desde el cuadre y ahí mismo pasa a cuadrar", async () => {
    pagarCompra.mockResolvedValue({ ...ESTADO, qr: { ...ESTADO.qr, saldo: 347 } });
    render(<MiPlata />);
    fireEvent.click(await screen.findByRole("button", { name: "Cuadrar con el banco" }));
    fireEvent.change(real(), { target: { value: "347" } });
    const pistas = within(await screen.findByRole("region", { name: "Qué puede ser" }));
    expect(pistas.getByText("Es justo lo de esta compra sin anotar:")).toBeInTheDocument();
    fireEvent.click(pistas.getByRole("button", { name: "QR" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Cuadra"));
    expect(pagarCompra).toHaveBeenCalledWith(5, 0, 392);
    expect(screen.queryByRole("region", { name: "Qué puede ser" })).not.toBeInTheDocument();
    expect(real().value).toBe("347");
  });

  it("«Anotarlo» abre los movimientos y vuelve al cuadre con lo escrito", async () => {
    estado.mockResolvedValue(ESTADO);
    anotar.mockResolvedValue({ ...ESTADO, efectivo: { ...ESTADO.efectivo, guardado: 40 } });
    render(<MiPlata />);
    fireEvent.click(await screen.findByRole("button", { name: "Contar el efectivo" }));
    fireEvent.change(real(), { target: { value: "40" } });
    fireEvent.click(await screen.findByRole("button", { name: "Anotarlo" }));
    fireEvent.click(await screen.findByRole("button", { name: "Saqué para mí" }));
    fireEvent.click(screen.getByRole("button", { name: "Efectivo" }));
    fireEvent.change(real(), { target: { value: "15" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByText("¿Cuánto efectivo contaste?")).toBeInTheDocument();
    expect(anotar).toHaveBeenCalledWith({ tipo: "RETIRO", bolsillo: "EFECTIVO", monto: 15 });
    expect(real().value).toBe("40");
    expect(screen.getByRole("status")).toHaveTextContent("Cuadra");
  });
});
