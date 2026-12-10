import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Almacen, Producto, RecetaPlatoPos } from "../../../types";

/**
 * «Registrar comida del personal» (CONTRATO-comida-personal §2, 10-dic): se elige
 * del menú del punto de venta, un plato con presa abre la MISMA hoja del POS,
 * el turno sólo se pregunta con 2 o más cajas abiertas y todo arranca vacío.
 */

vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  permisos: ["insumos.gestionar", "costos.ver"] as string[],
}));

vi.mock("../../../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, sucursalId: null, sucursal: null, permisos: sesion.permisos },
    negocio: {
      id: 1,
      tipoNegocio: "RESTAURANTE",
      features: [],
      recetas: { activas: true, elegirPresa: true, puroDoble: true },
    },
    rubro: "RESTAURANTE",
    puede: () => true,
  }),
}));

vi.mock("../../../lib/api", () => ({
  api: { getSucursales: vi.fn(), getProductos: vi.fn() },
}));

vi.mock("../../../lib/comidaPersonal/api", () => ({
  apiComidaPersonal: { cajas: vi.fn(), registrar: vi.fn(), listar: vi.fn(), anular: vi.fn() },
}));

import { api } from "../../../lib/api";
import { apiComidaPersonal } from "../../../lib/comidaPersonal/api";
import type { ComidaPersonal } from "../../../lib/comidaPersonal/tipos";
import FormComidaPersonal from "./FormComidaPersonal";

const RECETA: RecetaPlatoPos = {
  presas: 1,
  partes: "POLLO_8",
  guarnicion: [
    { insumoId: 7, nombre: "Arroz", puro: true },
    { insumoId: 8, nombre: "Papa", puro: true },
  ],
  alcanza: 0,
};

function producto(id: number, nombre: string, extra: Partial<Producto> = {}): Producto {
  return {
    id,
    nombre,
    descripcion: null,
    codBarra: null,
    tipoProducto: "SERVICIO",
    precio: 18,
    costo: 6,
    stockMinimo: 0,
    habilitado: true,
    icono: null,
    categoria: null,
    unidadMedida: null,
    stockTotal: 0,
    componentes: [],
    ...extra,
  } as Producto;
}

const ECONOMICO = producto(1, "Broaster económico", { conReceta: true, receta: RECETA });
const COCA = producto(2, "Coca-Cola 2 L", { tipoProducto: "ALMACENABLE", precio: 14, costo: 9 });
const COMBO = producto(3, "Combo familiar", { tipoProducto: "COMPUESTO" });
const CATALOGO = [ECONOMICO, COCA, COMBO];

const REGISTRADA: ComidaPersonal = {
  id: 5,
  fecha: "2026-12-10T15:00:00.000Z",
  para: null,
  nota: null,
  registradoPor: "Omar",
  sucursal: { id: 1, nombre: "Principal" },
  caja: null,
  costo: 15,
  sinStock: false,
  anulada: false,
  anuladaEn: null,
  motivoAnulacion: null,
  lineas: [],
};

const caja = (id: number, cajero: string) => ({ id, cajero, abiertaEn: "2026-12-10T12:00:00.000Z" });
const PRINCIPAL: Almacen = { id: 1, nombre: "Principal", grupo: null, activo: true, tipo: "SUCURSAL", esPrincipal: true, direccion: null, telefono: null };

beforeEach(() => {
  vi.clearAllMocks();
  sesion.permisos = ["insumos.gestionar", "costos.ver"];
  vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL]);
  vi.mocked(api.getProductos).mockResolvedValue(CATALOGO);
  vi.mocked(apiComidaPersonal.cajas).mockResolvedValue([caja(10, "Ana")]);
  vi.mocked(apiComidaPersonal.registrar).mockResolvedValue(REGISTRADA);
});

async function montar() {
  const onClose = vi.fn();
  const onRegistrada = vi.fn();
  render(
    <MemoryRouter>
      <FormComidaPersonal onClose={onClose} onRegistrada={onRegistrada} />
    </MemoryRouter>,
  );
  const buscador = screen.getByRole("combobox", { name: "Buscar artículo" });
  await waitFor(() => expect(buscador).not.toBeDisabled());
  await act(async () => {});
  return { onClose, onRegistrada, buscador };
}

function elegir(buscador: HTMLElement, texto: string, nombre: string) {
  fireEvent.change(buscador, { target: { value: texto } });
  fireEvent.mouseDown(within(screen.getByRole("listbox")).getByText(nombre));
}

const guardar = () => screen.getByRole("button", { name: /Guardar/ });

describe("Registrar comida del personal", () => {
  it("arranca vacío: sin renglones, sin «¿Para quién?», Guardar apagado; pide el menú del punto de venta", async () => {
    await montar();
    expect(screen.getByRole("dialog", { name: "Registrar comida del personal" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Lo que comió el personal. Se descuenta del stock con su receta, como una venta, pero no entra a la caja.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "¿Para quién? (opcional)" })).toHaveValue("");
    expect(screen.getByRole("textbox", { name: "Nota (opcional)" })).toHaveValue("");
    expect(guardar()).toBeDisabled();
    expect(api.getProductos).toHaveBeenCalledWith(false, null, true);
  });

  it("el buscador ofrece platos y bebidas, no combos", async () => {
    const { buscador } = await montar();
    fireEvent.change(buscador, { target: { value: "" } });
    fireEvent.click(buscador);
    const lista = within(screen.getByRole("listbox"));
    expect(lista.getByText("Broaster económico")).toBeInTheDocument();
    expect(lista.getByText("Coca-Cola 2 L")).toBeInTheDocument();
    expect(lista.queryByText("Combo familiar")).not.toBeInTheDocument();
  });

  it("una bebida entra directo; guardar manda la línea y el turno único lo toma el servidor", async () => {
    const { buscador, onRegistrada } = await montar();
    elegir(buscador, "coca", "Coca-Cola 2 L");
    expect(screen.getByRole("button", { name: "Quitar Coca-Cola 2 L" })).toBeInTheDocument();
    // Con una sola caja abierta se dice a cuál va, sin preguntar.
    expect(screen.getByText("Va al turno de Ana")).toBeInTheDocument();
    // Costo aproximado con costos.ver: 9 × 1.
    expect(screen.getByText(/Costo aproximado Bs\s9,00/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Una más de Coca-Cola 2 L" }));
    fireEvent.change(screen.getByRole("textbox", { name: "¿Para quién? (opcional)" }), { target: { value: " Juan " } });
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiComidaPersonal.registrar).toHaveBeenCalledTimes(1);
    expect(apiComidaPersonal.registrar).toHaveBeenCalledWith({
      clienteRequestId: expect.any(String),
      para: "Juan",
      lineas: [{ productoId: 2, cantidad: 2 }],
    });
    expect(onRegistrada).toHaveBeenCalledWith(REGISTRADA);
  });

  it("un plato con presa abre la hoja del punto de venta y el armado viaja con la línea", async () => {
    const { buscador } = await montar();
    elegir(buscador, "broaster", "Broaster económico");
    // La MISMA hoja del POS (HojaReceta): la presa y la guarnición.
    const hoja = await screen.findByRole("dialog", { name: "Broaster económico" });
    fireEvent.click(within(hoja).getByRole("button", { name: "Arroz" }));
    fireEvent.click(within(hoja).getByRole("button", { name: /^Pierna/ }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Broaster económico" })).not.toBeInTheDocument());
    expect(screen.getByText(/sin arroz/i)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiComidaPersonal.registrar).toHaveBeenCalledWith(
      expect.objectContaining({
        lineas: [{ productoId: 1, cantidad: 1, armado: { piezas: { pierna: 1 }, sin: [7] } }],
      }),
    );
  });

  it("con 2 cajas abiertas pregunta a cuál va, ninguna marcada, y no deja guardar hasta elegir", async () => {
    vi.mocked(apiComidaPersonal.cajas).mockResolvedValue([caja(10, "Ana"), caja(11, "Luis")]);
    const { buscador } = await montar();
    elegir(buscador, "coca", "Coca-Cola 2 L");
    const grupo = screen.getByRole("group", { name: "¿A qué turno va?" });
    const chips = within(grupo).getAllByRole("button");
    expect(chips).toHaveLength(2);
    for (const c of chips) expect(c).toHaveAttribute("aria-pressed", "false");
    expect(guardar()).toBeDisabled();
    fireEvent.click(chips[1]);
    expect(guardar()).toBeEnabled();
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiComidaPersonal.registrar).toHaveBeenCalledWith(expect.objectContaining({ cajaId: 11 }));
  });

  it("sin caja abierta lo dice y se puede guardar: queda sin turno", async () => {
    vi.mocked(apiComidaPersonal.cajas).mockResolvedValue([]);
    const { buscador } = await montar();
    elegir(buscador, "coca", "Coca-Cola 2 L");
    expect(screen.getByText("No hay caja abierta: queda sin turno")).toBeInTheDocument();
    expect(guardar()).toBeEnabled();
  });

  it("sin costos.ver no se muestra ningún costo", async () => {
    sesion.permisos = ["insumos.gestionar"];
    const { buscador } = await montar();
    elegir(buscador, "coca", "Coca-Cola 2 L");
    expect(screen.queryByText(/Costo aproximado/)).not.toBeInTheDocument();
  });

  it("un doble toque en Guardar registra una sola vez", async () => {
    let resolver: (c: ComidaPersonal) => void = () => {};
    vi.mocked(apiComidaPersonal.registrar).mockReturnValue(new Promise((r) => (resolver = r)));
    const { buscador } = await montar();
    elegir(buscador, "coca", "Coca-Cola 2 L");
    const boton = guardar();
    fireEvent.click(boton);
    fireEvent.click(boton);
    expect(apiComidaPersonal.registrar).toHaveBeenCalledTimes(1);
    await act(async () => resolver(REGISTRADA));
  });

  it("si falla, dice el mensaje del servidor y el reintento con lo mismo manda la MISMA clave", async () => {
    vi.mocked(apiComidaPersonal.registrar).mockRejectedValueOnce(new Error("Ese turno ya no está abierto"));
    const { buscador } = await montar();
    elegir(buscador, "coca", "Coca-Cola 2 L");
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(await screen.findByText("Ese turno ya no está abierto")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(guardar());
    });
    const [primero, segundo] = vi.mocked(apiComidaPersonal.registrar).mock.calls.map((c) => c[0].clienteRequestId);
    expect(segundo).toBe(primero);
  });
});
