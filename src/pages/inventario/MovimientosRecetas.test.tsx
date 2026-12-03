import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fmtMoney, fmtNum } from "../../lib/format";
import type { Almacen, ArticuloMovimiento, Movimiento, SesionRecetas } from "../../types";

/**
 * Movimientos con las recetas del plato prendidas (27-nov).
 *
 * La entrada de un insumo que se compra por bulto se carga como el papel de la
 * compra: «2 quintales, Bs 580». Viaja en la unidad del insumo (92 kg) con lo
 * que se pagó, y el bulto queda escrito en el detalle («2 Quintal · Bs
 * 580,00»). Lo demás del formulario —productos, salidas, insumos sin bulto— no
 * cambia. Apagadas, nada de esto aparece.
 */

// El formulario entero y después el detalle: con otras suites en paralelo,
// los 5 s de fábrica se quedaban cortos.
vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  recetas: { activas: true, elegirPresa: false, puroDoble: true } as SesionRecetas | undefined,
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    // Sin el doble control: guardar aprueba de una.
    incluye: (c: string) => c !== "aprobacion_inventario",
    usuario: { sucursalId: 1, sucursal: "Sede propia", permisos: ["inventario.mover"] },
    rubro: "RESTAURANTE",
    negocio: { id: 1, nombre: "Cocina de prueba", tipoNegocio: "RESTAURANTE", features: [], recetas: sesion.recetas },
  }),
}));

vi.mock("../../lib/api", () => ({
  api: {
    getMovimientos: vi.fn(),
    getMovimiento: vi.fn(),
    getSucursales: vi.fn(async () => []),
    getArticulosMovimiento: vi.fn(),
    crearMovimiento: vi.fn(async () => ({ id: 900 })),
    aprobarMovimiento: vi.fn(async () => ({})),
    agregarDetalleMovimiento: vi.fn(async () => ({})),
    actualizarDetalleMovimiento: vi.fn(async () => ({})),
    eliminarDetalleMovimiento: vi.fn(async () => ({})),
  },
}));

import { api } from "../../lib/api";
import Movimientos from "./Movimientos";

const PRINCIPAL: Almacen = {
  id: 1,
  nombre: "Principal",
  grupo: null,
  activo: true,
  tipo: "SUCURSAL",
  esPrincipal: true,
  direccion: null,
  telefono: null,
};

function articulo(id: number, nombre: string, extra: Partial<ArticuloMovimiento> = {}): ArticuloMovimiento {
  return { id, nombre, esInsumo: false, costo: 10, precio: 15, stock: 20, unidad: "Unidad", ...extra };
}

const RINDE_ARROZ = { rindeCantidad: 1, rindePorciones: 12, porcionNombre: "porción" };
const ARROZ = articulo(1, "Arroz", {
  esInsumo: true,
  unidad: "Kilogramo",
  costo: 6,
  stock: 10,
  compraUnidad: "Quintal",
  compraContenido: 46,
  ...RINDE_ARROZ,
});
/** Se compra por kilo: el bulto es la unidad misma. */
const SAL = articulo(2, "Sal", {
  esInsumo: true,
  unidad: "Kilogramo",
  costo: 3,
  compraUnidad: "Kilo",
  compraContenido: 1,
  rindeCantidad: 1,
  rindePorciones: 200,
  porcionNombre: "porción",
});
/** Un insumo de antes: no dice cómo se compra. */
const ACEITE = articulo(3, "Aceite", { esInsumo: true, unidad: "Litro", costo: 16 });
const COCA = articulo(4, "Coca Cola 2L", { costo: 9 });

function movimiento(id: number, extra: Partial<Movimiento> = {}): Movimiento {
  return {
    id,
    tipo: "ENTRADA",
    comprobante: `MOV-${id}`,
    descripcion: null,
    estado: "APROBADO",
    fecha: new Date().toISOString(),
    fechaAprobacion: null,
    origen: "INSUMO",
    almacen: { id: PRINCIPAL.id, nombre: PRINCIPAL.nombre },
    items: 1,
    monto: 100,
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  sesion.recetas = { activas: true, elegirPresa: false, puroDoble: true };
  vi.mocked(api.getMovimientos).mockResolvedValue([movimiento(1)]);
  vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL]);
  vi.mocked(api.getArticulosMovimiento).mockResolvedValue([ARROZ, SAL, ACEITE, COCA]);
});

function montar() {
  return render(
    <MemoryRouter initialEntries={["/inventario/movimientos"]}>
      <Movimientos />
    </MemoryRouter>,
  );
}

/** Abre «Nuevo» y espera a que lleguen los artículos del almacén. */
async function abrirNuevo() {
  montar();
  await screen.findByText("MOV-1");
  fireEvent.click(screen.getByRole("button", { name: "Nuevo" }));
  const form = screen.getByRole("dialog", { name: "Nuevo movimiento" });
  const buscador = within(form).getByRole("combobox", { name: "Buscar artículo" });
  await waitFor(() => expect(buscador).not.toBeDisabled());
  return { form, buscador };
}

function agregar(buscador: HTMLElement, texto: string, nombre: string) {
  fireEvent.change(buscador, { target: { value: texto } });
  fireEvent.mouseDown(within(screen.getByRole("listbox")).getByText(nombre));
}

/** El renglón de un artículo en el formulario. */
function linea(form: HTMLElement, nombre: string) {
  return within(form).getByText(nombre, { selector: "span" }).closest("li")!;
}

describe("la entrada de un insumo por bulto", () => {
  it("cantidad, en qué, total pagado y cada kilo; abajo, lo que entra y para cuántas porciones", async () => {
    const { form, buscador } = await abrirNuevo();
    agregar(buscador, "arroz", "Arroz");
    const l = linea(form, "Arroz");

    const unidad = within(l).getByRole("combobox", { name: "Viene en" });
    expect(unidad).toHaveValue("Quintal");
    expect(within(unidad).getByRole("option", { name: "Quintal" })).toBeInTheDocument();
    expect(within(unidad).getByRole("option", { name: "Kilogramo" })).toBeInTheDocument();
    // Lo que se pagó esta vez lo dice el papel: arranca vacío.
    const total = within(l).getByRole("textbox", { name: "Total pagado" });
    expect(total).toHaveValue("");
    expect(within(l).queryByRole("textbox", { name: "Costo" })).not.toBeInTheDocument();
    expect(within(l).getByText("Cada kilo")).toBeInTheDocument();
    expect(within(l).getByText("Entran 46 kg, unas 552 porciones.")).toBeInTheDocument();

    fireEvent.change(within(l).getByRole("textbox", { name: "Cantidad" }), { target: { value: "2" } });
    fireEvent.change(total, { target: { value: "580" } });
    expect(within(l).getByText(fmtMoney(6.3))).toBeInTheDocument();
    expect(
      within(l).getByText(`Entran 92 kg, unas ${fmtNum(1104)} porciones. Cada porción te sale ${fmtMoney(0.525)}.`),
    ).toBeInTheDocument();
    // El total del movimiento es lo que se pagó, no 92 × 6,30.
    expect(within(form).getByText(fmtMoney(580))).toBeInTheDocument();

    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.aprobarMovimiento).toHaveBeenCalledWith(900));
    expect(vi.mocked(api.crearMovimiento).mock.calls[0][0].detalles).toEqual([
      { productoId: 1, cantidad: 92, costo: 6.3, totalPagado: 580, presentacion: "Quintal", cantidadPresentacion: 2 },
    ]);
  });

  it("en la unidad del insumo (kilos) no lleva el bulto", async () => {
    const { form, buscador } = await abrirNuevo();
    agregar(buscador, "arroz", "Arroz");
    const l = linea(form, "Arroz");
    fireEvent.change(within(l).getByRole("combobox", { name: "Viene en" }), { target: { value: "base" } });
    fireEvent.change(within(l).getByRole("textbox", { name: "Cantidad" }), { target: { value: "10" } });
    fireEvent.change(within(l).getByRole("textbox", { name: "Total pagado" }), { target: { value: "63" } });
    expect(within(l).getByText(/^Entran 10 kg, unas 120 porciones\./)).toBeInTheDocument();

    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.crearMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.crearMovimiento).mock.calls[0][0].detalles).toEqual([
      { productoId: 1, cantidad: 10, costo: 6.3, totalPagado: 63 },
    ]);
  });

  it("sin el total pagado no se guarda, y dice de cuál", async () => {
    const { form, buscador } = await abrirNuevo();
    agregar(buscador, "arroz", "Arroz");
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(await within(form).findByText('Escribí cuánto pagaste por "Arroz".')).toBeInTheDocument();
    expect(api.crearMovimiento).not.toHaveBeenCalled();
  });

  it("lo que se compra por kilo arranca en kilos, y puede venir en quintal o bolsa", async () => {
    const { form, buscador } = await abrirNuevo();
    agregar(buscador, "sal", "Sal");
    const l = linea(form, "Sal");
    const vieneEn = within(l).getByRole("combobox", { name: "Viene en" });
    expect(vieneEn).toHaveValue("base");
    expect(within(vieneEn).getByRole("option", { name: "Quintal" })).toBeInTheDocument();
    expect(within(vieneEn).getByRole("option", { name: "Bolsa" })).toBeInTheDocument();
    fireEvent.change(within(l).getByRole("textbox", { name: "Cantidad" }), { target: { value: "10" } });
    fireEvent.change(within(l).getByRole("textbox", { name: "Total pagado" }), { target: { value: "30" } });
    expect(within(l).getByText(fmtMoney(3))).toBeInTheDocument();

    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.crearMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.crearMovimiento).mock.calls[0][0].detalles).toEqual([
      { productoId: 2, cantidad: 10, costo: 3, totalPagado: 30 },
    ]);
  });

  it("un producto y un insumo sin ficha: cantidad y costo como siempre, con el total al lado", async () => {
    const { form, buscador } = await abrirNuevo();
    agregar(buscador, "coca", "Coca Cola 2L");
    agregar(buscador, "aceite", "Aceite");
    for (const nombre of ["Coca Cola 2L", "Aceite"]) {
      const l = linea(form, nombre);
      expect(within(l).getByRole("textbox", { name: "Costo" })).toBeInTheDocument();
      expect(within(l).getByRole("combobox", { name: "Viene en" })).toHaveValue("base");
    }
    // El total sale solo del último costo.
    expect(within(linea(form, "Coca Cola 2L")).getByRole("textbox", { name: "Total pagado" })).toHaveValue("9");
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.crearMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.crearMovimiento).mock.calls[0][0].detalles).toEqual([
      { productoId: 4, cantidad: 1, costo: 9 },
      { productoId: 3, cantidad: 1, costo: 16 },
    ]);
  });

  it("un paquete de 6 a Bs 80: la cuenta sale sola y se guarda lo pagado", async () => {
    const { form, buscador } = await abrirNuevo();
    agregar(buscador, "coca", "Coca Cola 2L");
    const l = linea(form, "Coca Cola 2L");
    fireEvent.change(within(l).getByRole("combobox", { name: "Viene en" }), { target: { value: "Paquete" } });
    // El último costo no se toma como precio del paquete.
    const total = within(l).getByRole("textbox", { name: "Total pagado" });
    expect(total).toHaveValue("");
    expect(within(l).queryByRole("textbox", { name: "Costo" })).not.toBeInTheDocument();
    fireEvent.change(within(l).getByRole("textbox", { name: "Unidades por paquete" }), { target: { value: "6" } });
    fireEvent.change(total, { target: { value: "80" } });
    expect(within(l).getByText(`Entran 6 unidades. Cada unidad: ${fmtMoney(13.33)}.`)).toBeInTheDocument();
    // La plata son los Bs 80, no 6 × 13,33.
    expect(within(form).getByText(fmtMoney(80))).toBeInTheDocument();

    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.crearMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.crearMovimiento).mock.calls[0][0].detalles).toEqual([
      { productoId: 4, cantidad: 6, costo: 13.33, totalPagado: 80, presentacion: "Paquete", cantidadPresentacion: 1 },
    ]);
  });

  it("escribiendo el total, el costo de cada una sale solo; escribiendo el costo, el total", async () => {
    const { form, buscador } = await abrirNuevo();
    agregar(buscador, "coca", "Coca Cola 2L");
    const l = linea(form, "Coca Cola 2L");
    const cantidad = within(l).getByRole("textbox", { name: "Cantidad" });
    const costo = within(l).getByRole("textbox", { name: "Costo" });
    const total = within(l).getByRole("textbox", { name: "Total pagado" });
    fireEvent.change(cantidad, { target: { value: "6" } });
    fireEvent.change(total, { target: { value: "80" } });
    expect(costo).toHaveValue("13.33");
    fireEvent.change(costo, { target: { value: "13" } });
    expect(total).toHaveValue("78");
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.crearMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.crearMovimiento).mock.calls[0][0].detalles).toEqual([{ productoId: 4, cantidad: 6, costo: 13 }]);
  });

  it("en una salida, la línea del insumo es la de siempre", async () => {
    const { form, buscador } = await abrirNuevo();
    fireEvent.change(within(form).getByRole("combobox", { name: "Tipo" }), { target: { value: "SALIDA" } });
    agregar(buscador, "arroz", "Arroz");
    const l = linea(form, "Arroz");
    expect(within(l).getByRole("textbox", { name: "Costo" })).toBeInTheDocument();
    expect(within(l).queryByRole("textbox", { name: "Total pagado" })).not.toBeInTheDocument();
  });

  it("el buscador vuelve a mostrar el stock del insumo: la venta ahora lo descuenta", async () => {
    const { buscador } = await abrirNuevo();
    fireEvent.change(buscador, { target: { value: "arroz" } });
    expect(within(screen.getByRole("listbox")).getByText("10 Kilogramo")).toBeInTheDocument();
  });
});

describe("con las recetas apagadas", () => {
  beforeEach(() => {
    sesion.recetas = undefined;
  });

  it("el insumo con bulto se carga como siempre, y su stock no se muestra", async () => {
    const { form, buscador } = await abrirNuevo();
    fireEvent.change(buscador, { target: { value: "arroz" } });
    expect(within(screen.getByRole("listbox")).queryByText("10 Kilogramo")).not.toBeInTheDocument();
    fireEvent.mouseDown(within(screen.getByRole("listbox")).getByText("Arroz"));
    const l = linea(form, "Arroz");
    expect(within(l).getByRole("textbox", { name: "Costo" })).toBeInTheDocument();
    expect(within(l).queryByText("Cada kilo")).not.toBeInTheDocument();
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.crearMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.crearMovimiento).mock.calls[0][0].detalles).toEqual([{ productoId: 1, cantidad: 1, costo: 6 }]);
  });
});

describe("el detalle de un movimiento con una compra por bulto", () => {
  const PENDIENTE = movimiento(7, {
    estado: "PENDIENTE",
    comprobante: "PEN-7",
    detalles: [
      {
        id: 71,
        productoId: 1,
        producto: "Arroz",
        cantidad: 92,
        costo: 6.3,
        // 92 × 6,30: lo que daría la cuenta, no lo que se pagó.
        subtotal: 579.6,
        descripcion: null,
        presentacion: "Quintal",
        cantidadPresentacion: 2,
        totalPagado: 580,
      },
      { id: 72, productoId: 4, producto: "Coca Cola 2L", cantidad: 3, costo: 9, descripcion: null },
    ],
  });

  async function abrirDetalle() {
    vi.mocked(api.getMovimientos).mockResolvedValue([PENDIENTE]);
    vi.mocked(api.getMovimiento).mockResolvedValue(PENDIENTE);
    montar();
    fireEvent.click(await screen.findByText("PEN-7"));
    const detalle = await screen.findByRole("dialog", { name: "Detalle del movimiento" });
    await within(detalle).findByText("Arroz");
    return detalle;
  }

  it("dice el bulto y lo pagado, y la plata es lo que se pagó", async () => {
    const detalle = await abrirDetalle();
    expect(within(detalle).getByText(`2 quintales · ${fmtMoney(580)}`)).toBeInTheDocument();
    const filaArroz = within(detalle).getByText("Arroz").closest("tr")!;
    expect(within(filaArroz).getByText(fmtMoney(580), { selector: "td" })).toBeInTheDocument();
    expect(within(filaArroz).queryByText(fmtMoney(579.6))).not.toBeInTheDocument();
    // Total: 580 + 3 × 9.
    expect(within(detalle).getByText(fmtMoney(607))).toBeInTheDocument();
  });

  it("esa línea se edita con sus mismos campos: 2 quintales, Bs 580", async () => {
    const detalle = await abrirDetalle();
    fireEvent.click(within(detalle).getByRole("button", { name: "Editar Arroz" }));
    const dialogo = screen.getByRole("dialog", { name: "Editar artículo" });
    await waitFor(() => expect(within(dialogo).getByRole("combobox", { name: "Viene en" })).toHaveValue("Quintal"));
    expect(within(dialogo).getByRole("textbox", { name: "Cantidad" })).toHaveValue("2");
    expect(within(dialogo).getByRole("textbox", { name: "Total pagado" })).toHaveValue("580");
    fireEvent.change(within(dialogo).getByRole("textbox", { name: "Total pagado" }), { target: { value: "600" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.actualizarDetalleMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.actualizarDetalleMovimiento).mock.calls[0]).toEqual([
      71,
      {
        productoId: 1,
        cantidad: 92,
        costo: 6.52,
        totalPagado: 600,
        presentacion: "Quintal",
        cantidadPresentacion: 2,
        descripcion: "",
      },
    ]);
  });

  it("una línea cargada por costo se edita como siempre, sin nulls de más", async () => {
    const detalle = await abrirDetalle();
    fireEvent.click(within(detalle).getByRole("button", { name: "Editar Coca Cola 2L" }));
    const dialogo = screen.getByRole("dialog", { name: "Editar artículo" });
    fireEvent.change(within(dialogo).getByRole("textbox", { name: "Costo unitario" }), { target: { value: "10" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.actualizarDetalleMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.actualizarDetalleMovimiento).mock.calls[0]).toEqual([
      72,
      { productoId: 4, cantidad: 3, costo: 10, descripcion: "" },
    ]);
  });

  it("pasar la del quintal a kilos borra el bulto viejo", async () => {
    const detalle = await abrirDetalle();
    fireEvent.click(within(detalle).getByRole("button", { name: "Editar Arroz" }));
    const dialogo = screen.getByRole("dialog", { name: "Editar artículo" });
    const vieneEn = await within(dialogo).findByRole("combobox", { name: "Viene en" });
    fireEvent.change(vieneEn, { target: { value: "base" } });
    fireEvent.change(within(dialogo).getByRole("textbox", { name: "Cantidad" }), { target: { value: "100" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.actualizarDetalleMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.actualizarDetalleMovimiento).mock.calls[0]).toEqual([
      71,
      {
        productoId: 1,
        cantidad: 100,
        costo: 5.8,
        totalPagado: 580,
        presentacion: null,
        cantidadPresentacion: null,
        descripcion: "",
      },
    ]);
  });

  it("«Agregar artículo» de un insumo con ficha pide quintal y total pagado, como el alta", async () => {
    const detalle = await abrirDetalle();
    fireEvent.click(within(detalle).getByRole("button", { name: "Agregar artículo" }));
    const dialogo = screen.getByRole("dialog", { name: "Agregar artículo" });
    fireEvent.change(within(dialogo).getByRole("combobox", { name: "Buscar artículo" }), { target: { value: "arroz" } });
    fireEvent.mouseDown(within(dialogo).getByText("Arroz", { selector: "span" }));
    expect(within(dialogo).getByRole("combobox", { name: "Viene en" })).toHaveValue("Quintal");
    fireEvent.change(within(dialogo).getByRole("textbox", { name: "Cantidad" }), { target: { value: "1" } });
    fireEvent.change(within(dialogo).getByRole("textbox", { name: "Total pagado" }), { target: { value: "276" } });
    expect(within(dialogo).getByText("Cada kilo")).toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.agregarDetalleMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.agregarDetalleMovimiento).mock.calls[0]).toEqual([
      7,
      {
        productoId: 1,
        cantidad: 46,
        costo: 6,
        totalPagado: 276,
        presentacion: "Quintal",
        cantidadPresentacion: 1,
        descripcion: "",
      },
    ]);
  });

  it("el «1 × 276» de un kilo se arregla eligiendo Quintal", async () => {
    const mal = movimiento(7, {
      estado: "PENDIENTE",
      comprobante: "PEN-7",
      detalles: [{ id: 73, productoId: 1, producto: "Arroz", cantidad: 1, costo: 276, descripcion: null }],
    });
    vi.mocked(api.getMovimientos).mockResolvedValue([mal]);
    vi.mocked(api.getMovimiento).mockResolvedValue(mal);
    montar();
    fireEvent.click(await screen.findByText("PEN-7"));
    const detalle = await screen.findByRole("dialog", { name: "Detalle del movimiento" });
    fireEvent.click(await within(detalle).findByRole("button", { name: "Editar Arroz" }));
    const dialogo = screen.getByRole("dialog", { name: "Editar artículo" });
    await waitFor(() => expect(within(dialogo).getByText("Cada kilo")).toBeInTheDocument());
    fireEvent.change(within(dialogo).getByRole("combobox", { name: "Viene en" }), { target: { value: "Quintal" } });
    expect(within(dialogo).getByRole("textbox", { name: "Total pagado" })).toHaveValue("276");
    expect(within(dialogo).getByText(fmtMoney(6))).toBeInTheDocument();
  });

  it("«Agregar artículo» muestra el stock del insumo", async () => {
    const detalle = await abrirDetalle();
    fireEvent.click(within(detalle).getByRole("button", { name: "Agregar artículo" }));
    const dialogo = screen.getByRole("dialog", { name: "Agregar artículo" });
    fireEvent.change(within(dialogo).getByRole("combobox", { name: "Buscar artículo" }), { target: { value: "arroz" } });
    fireEvent.mouseDown(within(dialogo).getByText("Arroz", { selector: "span" }));
    expect(within(dialogo).getByText("10 Kilogramo en stock")).toBeInTheDocument();
  });
});

describe("el buscador, con insumos y productos (30-nov)", () => {
  const opciones = () => within(screen.getByRole("listbox")).getAllByRole("option");

  it("«Insumos» y «Productos» muestran sólo lo suyo, y el elegido se queda al ir agregando", async () => {
    const { form, buscador } = await abrirNuevo();
    fireEvent.click(within(form).getByRole("button", { name: "Insumos" }));
    expect(opciones()).toHaveLength(3);
    expect(within(screen.getByRole("listbox")).queryByText("Coca Cola 2L")).not.toBeInTheDocument();

    fireEvent.mouseDown(within(screen.getByRole("listbox")).getByText("Arroz"));
    fireEvent.click(buscador);
    expect(opciones()).toHaveLength(2);
    expect(within(form).getByRole("button", { name: "Insumos" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(within(form).getByRole("button", { name: "Productos" }));
    expect(opciones()).toHaveLength(1);
    fireEvent.click(within(form).getByRole("button", { name: "Todo" }));
    expect(opciones()).toHaveLength(3);
  });

  it("sin insumos en la lista no hay botones", async () => {
    vi.mocked(api.getArticulosMovimiento).mockResolvedValue([COCA]);
    const { form } = await abrirNuevo();
    expect(within(form).queryByRole("button", { name: "Insumos" })).not.toBeInTheDocument();
    expect(within(form).queryByRole("button", { name: "Todo" })).not.toBeInTheDocument();
  });
});

describe("con «Preparaciones y producción» prendido (29-nov)", () => {
  // Un preparado: no se compra, se prepara en Producción. Sólo con el ajuste viene `sePrepara`.
  const BROASTER = articulo(8, "Pollo broaster", { esInsumo: true, sePrepara: true, stock: 30 });

  beforeEach(() => {
    sesion.recetas = { activas: true, elegirPresa: false, puroDoble: true, produccion: true };
    vi.mocked(api.getArticulosMovimiento).mockResolvedValue([ARROZ, SAL, ACEITE, COCA, BROASTER]);
  });

  it("una entrada no ofrece los preparados; una salida sí, con la marca «preparado»", async () => {
    const { form, buscador } = await abrirNuevo();
    // ENTRADA (la de arranque): el preparado no está.
    fireEvent.change(buscador, { target: { value: "pollo" } });
    expect(within(screen.getByRole("listbox")).getByText("Ningún artículo coincide con «pollo».")).toBeInTheDocument();
    fireEvent.change(buscador, { target: { value: "" } });

    fireEvent.change(within(form).getByRole("combobox", { name: "Tipo" }), { target: { value: "SALIDA" } });
    fireEvent.change(buscador, { target: { value: "pollo" } });
    const opcion = within(screen.getByRole("listbox")).getByRole("option");
    expect(opcion).toHaveTextContent("Pollo broaster");
    expect(within(opcion).getByText("preparado")).toBeInTheDocument();
    expect(within(opcion).queryByText("insumo")).not.toBeInTheDocument();
    // Un insumo de siempre sigue con su marca.
    fireEvent.change(buscador, { target: { value: "arroz" } });
    expect(within(screen.getByRole("listbox")).getByText("insumo")).toBeInTheDocument();
  });
});

describe("un costo con seis decimales (CONTRATO-costo-6-decimales, 3-dic)", () => {
  // Un paquete de 6 por Bs 80 cargado por total: el servidor guarda 13,333333.
  const SODA = articulo(5, "Soda", { costo: 13.333333 });

  beforeEach(() => {
    vi.mocked(api.getArticulosMovimiento).mockResolvedValue([ARROZ, SAL, ACEITE, COCA, SODA]);
  });

  it("en una entrada nueva el último costo se precarga a centavos, y viaja así", async () => {
    const { form, buscador } = await abrirNuevo();
    agregar(buscador, "soda", "Soda");
    const l = linea(form, "Soda");
    expect(within(l).getByRole("textbox", { name: "Costo" })).toHaveValue("13.33");
    expect(within(l).getByRole("textbox", { name: "Total pagado" })).toHaveValue("13.33");
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.crearMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.crearMovimiento).mock.calls[0][0].detalles).toEqual([{ productoId: 5, cantidad: 1, costo: 13.33 }]);
  });

  it("en una salida, el costo también va a centavos", async () => {
    const { form, buscador } = await abrirNuevo();
    fireEvent.change(within(form).getByRole("combobox", { name: "Tipo" }), { target: { value: "SALIDA" } });
    agregar(buscador, "soda", "Soda");
    expect(within(linea(form, "Soda")).getByRole("textbox", { name: "Costo" })).toHaveValue("13.33");
  });

  it("al editar la línea guardada con ese costo, el campo dice 13.33", async () => {
    const pendiente = movimiento(8, {
      estado: "PENDIENTE",
      comprobante: "PEN-8",
      detalles: [{ id: 81, productoId: 5, producto: "Soda", cantidad: 6, costo: 13.333333, descripcion: null }],
    });
    vi.mocked(api.getMovimientos).mockResolvedValue([pendiente]);
    vi.mocked(api.getMovimiento).mockResolvedValue(pendiente);
    montar();
    fireEvent.click(await screen.findByText("PEN-8"));
    const detalle = await screen.findByRole("dialog", { name: "Detalle del movimiento" });
    fireEvent.click(await within(detalle).findByRole("button", { name: "Editar Soda" }));
    const dialogo = screen.getByRole("dialog", { name: "Editar artículo" });
    expect(within(dialogo).getByRole("textbox", { name: "Costo unitario" })).toHaveValue("13.33");
  });
});

describe("el total que muestra el formulario es el que queda (4-dic)", () => {
  // Un quintal de 46 kg pagado Bs 290: el servidor guarda 6,304348 el kilo.
  const HARINA = articulo(6, "Harina", { esInsumo: true, unidad: "Kilogramo", costo: 6.304348, stock: 100 });
  const PAQUETE = articulo(5, "Soda", { costo: 13.333333 });

  beforeEach(() => {
    vi.mocked(api.getArticulosMovimiento).mockResolvedValue([ARROZ, HARINA, PAQUETE, COCA]);
  });

  it("una salida de 46 kg con el costo precargado («6.3») dice Bs 290; y con «6,3» (coma) también", async () => {
    const { form, buscador } = await abrirNuevo();
    fireEvent.change(within(form).getByRole("combobox", { name: "Tipo" }), { target: { value: "SALIDA" } });
    agregar(buscador, "harina", "Harina");
    const l = linea(form, "Harina");
    expect(within(l).getByRole("textbox", { name: "Costo" })).toHaveValue("6.3");
    fireEvent.change(within(l).getByRole("textbox", { name: "Cantidad" }), { target: { value: "46" } });
    expect(within(l).getByText(fmtMoney(290))).toBeInTheDocument();
    fireEvent.change(within(l).getByRole("textbox", { name: "Costo" }), { target: { value: "6,3" } });
    expect(within(l).getByText(fmtMoney(290))).toBeInTheDocument();
    // Otro costo vale a centavos.
    fireEvent.change(within(l).getByRole("textbox", { name: "Costo" }), { target: { value: "6.5" } });
    expect(within(l).getByText(fmtMoney(299))).toBeInTheDocument();
    // Lo que viaja es a centavos.
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.crearMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.crearMovimiento).mock.calls[0][0].detalles).toEqual([{ productoId: 6, cantidad: 46, costo: 6.5 }]);
  });

  it("una entrada por unidad: 13,333333 con «13.33» × 6 es Bs 80, y el pie suma lo mismo", async () => {
    const { form, buscador } = await abrirNuevo();
    agregar(buscador, "soda", "Soda");
    const l = linea(form, "Soda");
    fireEvent.change(within(l).getByRole("textbox", { name: "Cantidad" }), { target: { value: "6" } });
    expect(within(l).getByRole("textbox", { name: "Total pagado" })).toHaveValue("80");
    expect(within(form).getByText(fmtMoney(80))).toBeInTheDocument();
  });
});

describe("editar una línea sin tocar la compra (4-dic)", () => {
  const PENDIENTE = movimiento(7, {
    estado: "PENDIENTE",
    comprobante: "PEN-7",
    detalles: [
      {
        id: 71,
        productoId: 1,
        producto: "Arroz",
        cantidad: 92,
        costo: 6.304348,
        subtotal: 580,
        descripcion: null,
        presentacion: "Quintal",
        cantidadPresentacion: 2,
        totalPagado: 580,
      },
      { id: 72, productoId: 5, producto: "Soda", cantidad: 6, costo: 13.333333, descripcion: null },
    ],
  });

  async function abrir(nombre: string) {
    vi.mocked(api.getMovimientos).mockResolvedValue([PENDIENTE]);
    vi.mocked(api.getMovimiento).mockResolvedValue(PENDIENTE);
    vi.mocked(api.getArticulosMovimiento).mockResolvedValue([ARROZ, articulo(5, "Soda", { costo: 13.333333 })]);
    montar();
    fireEvent.click(await screen.findByText("PEN-7"));
    const detalle = await screen.findByRole("dialog", { name: "Detalle del movimiento" });
    fireEvent.click(await within(detalle).findByRole("button", { name: `Editar ${nombre}` }));
    const dialogo = screen.getByRole("dialog", { name: "Editar artículo" });
    await waitFor(() => expect(within(dialogo).getByRole("textbox", { name: "Cantidad" })).toBeInTheDocument());
    return dialogo;
  }

  it("la del quintal pagado, guardada sin tocar nada, sólo manda el artículo y el detalle", async () => {
    const dialogo = await abrir("Arroz");
    fireEvent.change(within(dialogo).getByLabelText(/^Detalle/), { target: { value: "Bolsa rota" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.actualizarDetalleMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.actualizarDetalleMovimiento).mock.calls[0]).toEqual([71, { productoId: 1, descripcion: "Bolsa rota" }]);
  });

  it("la de una soda por costo, sin tocar nada, tampoco cambia el costo", async () => {
    const dialogo = await abrir("Soda");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.actualizarDetalleMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.actualizarDetalleMovimiento).mock.calls[0]).toEqual([72, { productoId: 5, descripcion: "" }]);
  });

  it("teclear en el costo lo mismo que ya decía no cambia la compra", async () => {
    const dialogo = await abrir("Soda");
    const costo = within(dialogo).getByRole("textbox", { name: "Costo unitario" });
    fireEvent.change(costo, { target: { value: "13.3" } });
    fireEvent.change(costo, { target: { value: "13.33" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.actualizarDetalleMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.actualizarDetalleMovimiento).mock.calls[0]).toEqual([72, { productoId: 5, descripcion: "" }]);
  });

  it("si se cambia la cantidad, la compra sí viaja, con el costo completo de la línea a centavos", async () => {
    const dialogo = await abrir("Soda");
    fireEvent.change(within(dialogo).getByRole("textbox", { name: "Cantidad" }), { target: { value: "12" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.actualizarDetalleMovimiento).toHaveBeenCalled());
    expect(vi.mocked(api.actualizarDetalleMovimiento).mock.calls[0]).toEqual([72, { productoId: 5, cantidad: 12, costo: 13.33, descripcion: "" }]);
  });
});
