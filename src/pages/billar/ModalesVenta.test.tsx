import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { horaDe } from "./calculo";
import type { EstadoBillar } from "./store";
import type { VentaBillar } from "./tipos";
import { ModalTicket, ModalVenta } from "./ModalesVenta";

/**
 * 20-dic, Kevin: un cliente decía que jugó "2 horas clavado" y el sistema
 * cobraba 2 h 15 min. Con la mesa ya cerrada, Ventas › Ver y el ticket decían
 * sólo la hora del cobro: el inicio estaba únicamente en Supervisión
 * ("Jugaron de 00:01 a 02:05"). Ahora lo dicen los tres.
 */

const estado = vi.hoisted(() => ({ ventas: [] as unknown[] }));

vi.mock("./store", async (original) => ({
  ...(await original<typeof import("./store")>()),
  useBillar: () =>
    ({
      ventas: estado.ventas,
      tipos: { pool: { id: "pool", nombre: "Pool", tarifa: 20, fraccion: 15, tolerancia: 0, minimo: 30, paquetes: [], promos: [] } },
      sucursal: "Principal",
    }) as unknown as EstadoBillar,
}));

vi.mock("./dialogos", () => ({ useDialogos: () => ({ abrir: vi.fn() }) }));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({ negocio: { nombre: "Billar de prueba" } }),
}));

// En hora local, como la ve el cajero: el caso de la captura de Supervisión.
const DESDE = new Date(2026, 11, 20, 0, 1).getTime();
const HASTA = new Date(2026, 11, 20, 2, 5).getTime();

const mesa: VentaBillar = {
  id: 2,
  codigo: "V-000002",
  hora: HASTA,
  cajero: "Ana",
  origen: "mesa",
  mesaId: 3,
  tipoMesa: "pool",
  juego: { desde: DESDE, hasta: HASTA },
  tiempoMin: 135,
  tiempoBs: 45,
  pausaMin: 2,
  items: [{ productoId: 9, nombre: "Paceña botella 710 ml", precio: 25, cant: 1 }],
  consumosBs: 25,
  total: 70,
  pagos: [{ id: "p1", hora: HASTA, metodo: "QR", monto: 70 }],
};

const rapida: VentaBillar = {
  id: 3,
  codigo: "V-000003",
  hora: HASTA,
  cajero: "Ana",
  origen: "rapida",
  tiempoMin: 0,
  tiempoBs: 0,
  items: [{ productoId: 9, nombre: "Paceña botella 710 ml", precio: 25, cant: 1 }],
  consumosBs: 25,
  total: 25,
  pagos: [{ id: "p2", hora: HASTA, metodo: "Efectivo", monto: 25 }],
};

// "a. m." lleva un espacio fino que `toHaveTextContent` vuelve espacio común.
const deHoraAHora = `de ${horaDe(DESDE)} a ${horaDe(HASTA)}`.replace(/\s+/g, " ");

describe("la venta de una mesa ya cobrada dice a qué hora se jugó", () => {
  it("Ventas › Ver: de qué hora a qué hora, el tiempo cobrado y la pausa", () => {
    estado.ventas = [mesa];
    render(<ModalVenta codigo="V-000002" onClose={() => {}} />);
    const renglon = screen.getByText("Jugaron").parentElement!;
    expect(renglon).toHaveTextContent(deHoraAHora);
    expect(deHoraAHora).toMatch(/^de 12:01 .+ a 02:05 /);
    expect(screen.getByText("Tiempo de mesa (2:15)")).toBeInTheDocument();
    expect(screen.getByText("En pausa 0:02 · no se cobra")).toBeInTheDocument();
  });

  it("el ticket también, para que el cliente lo lea", () => {
    estado.ventas = [mesa];
    render(<ModalTicket codigo="V-000002" onClose={() => {}} />);
    const ticket = document.getElementById("area-impresion")!;
    expect(within(ticket).getByText("Jugaron").parentElement).toHaveTextContent(deHoraAHora);
  });

  it("si vino de otra mesa, dice que la hora es la de esta", () => {
    estado.ventas = [{ ...mesa, tiempoPrevioMin: 45 }];
    render(<ModalVenta codigo="V-000002" onClose={() => {}} />);
    expect(screen.getByText("En esta mesa").parentElement).toHaveTextContent(deHoraAHora);
    expect(screen.queryByText("Jugaron")).not.toBeInTheDocument();
  });

  it("una venta rápida no tiene hora de juego", () => {
    estado.ventas = [rapida];
    render(<ModalVenta codigo="V-000003" onClose={() => {}} />);
    expect(screen.getByText("1× Paceña botella 710 ml")).toBeInTheDocument();
    expect(screen.queryByText("Jugaron")).not.toBeInTheDocument();
  });

  it("una venta vieja sin el dato se ve como antes", () => {
    estado.ventas = [{ ...mesa, juego: undefined }];
    render(<ModalTicket codigo="V-000002" onClose={() => {}} />);
    expect(screen.queryByText("Jugaron")).not.toBeInTheDocument();
    expect(screen.getByText("Tiempo de mesa 2:15")).toBeInTheDocument();
  });
});
