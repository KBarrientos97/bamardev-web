import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InsumoReceta } from "../../lib/recetas/tipos";
import type { LineaPreparado, ListaPreparados, Preparado, Produccion as ProduccionHecha } from "../../lib/recetas/tiposProduccion";
import type { Almacen, Insumo, UnidadMedida } from "../../types";

/**
 * «Producción» (CONTRATO-produccion-mermas §3.5): los preparados con lo que
 * hay, su receta y lo que cuestan; lo que se preparó en el período, con
 * «Anular»; y las tres hojas (el formulario del preparado, su receta y «¿Qué
 * preparás hoy?»), de a una por vez.
 */

vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  permisos: ["insumos.gestionar", "costos.ver"] as string[],
  features: [] as string[],
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, sucursalId: null, sucursal: null, permisos: sesion.permisos },
    negocio: {
      id: 1,
      tipoNegocio: "RESTAURANTE",
      features: sesion.features,
      recetas: { activas: true, elegirPresa: false, puroDoble: true, produccion: true },
    },
    rubro: "RESTAURANTE",
    puede: (s: string) => s === "insumos" || s === "produccion",
  }),
}));

vi.mock("../../lib/api", () => ({
  api: {
    getCategorias: vi.fn(),
    getUnidades: vi.fn(),
    getSucursales: vi.fn(),
    crearInsumo: vi.fn(),
    actualizarInsumo: vi.fn(),
  },
}));

vi.mock("../../lib/recetas/apiProduccion", () => ({
  apiProduccion: {
    preparados: vi.fn(),
    producciones: vi.fn(),
    anular: vi.fn(),
    producir: vi.fn(),
    guardarReceta: vi.fn(),
  },
  nuevaClaveDeEnvio: () => "clave-de-prueba",
}));

vi.mock("../../lib/recetas/api", () => ({
  apiRecetas: { insumos: vi.fn() },
}));

import { api } from "../../lib/api";
import { apiRecetas } from "../../lib/recetas/api";
import { apiProduccion } from "../../lib/recetas/apiProduccion";
import { isoDia } from "../../lib/format";
import { rangoDelPeriodo } from "../../lib/recetas/produccion";
import Produccion from "./Produccion";

const KG: UnidadMedida = { id: 1, nombre: "Kilogramo", abreviatura: "kg", activo: true };
const LITRO: UnidadMedida = { id: 2, nombre: "Litro", abreviatura: "L", activo: true };
const UNIDAD: UnidadMedida = { id: 3, nombre: "Unidad", abreviatura: "und", activo: true };

function linea(insumoId: number, nombre: string, unidad: string, medida: Partial<LineaPreparado>): LineaPreparado {
  return {
    insumoId,
    nombre,
    unidad,
    sePrepara: false,
    porciones: null,
    cantidad: null,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    costoBase: null,
    costo: null,
    ...medida,
  };
}

function preparado(id: number, nombre: string, extra: Partial<Preparado> = {}): Preparado {
  return {
    id,
    nombre,
    categoriaId: 1,
    unidad: "Unidad",
    stock: 0,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    porciones: null,
    seCuenta: true,
    partes: null,
    rinde: null,
    costo: null,
    enPlatos: 0,
    sinCosto: [],
    lineas: [],
    ...extra,
  };
}

/** Para 1 unidad: 1 pollo (Bs 26) y 20 g de sal (Bs 20 el kilo). Rinde 8 presas. */
const BROASTER = preparado(8, "Pollo broaster", {
  stock: 12,
  porciones: 96,
  porcionNombre: "presa",
  rindeCantidad: 1,
  rindePorciones: 8,
  partes: "POLLO_8",
  rinde: 1,
  costo: 26.4,
  enPlatos: 4,
  lineas: [
    linea(5, "Pollo", "Unidad", { cantidad: 1, costoBase: 26, costo: 26 }),
    linea(9, "Sal", "Kilogramo", { cantidad: 0.02, costoBase: 20, costo: 0.4 }),
  ],
});
/** Todavía sin receta. */
const LLAJUA = preparado(11, "Llajua", { unidad: "Litro", stock: 2.5, seCuenta: false });
/** Con un insumo sin compras. */
const SILPANCHO = preparado(20, "Silpancho empanizado", {
  stock: 0,
  rinde: 30,
  costo: null,
  enPlatos: 1,
  sinCosto: ["Carne"],
  lineas: [linea(1, "Carne", "Kilogramo", { cantidad: 3 })],
});

const LISTA: ListaPreparados = {
  preparados: [BROASTER, LLAJUA, SILPANCHO],
  insumos: [
    { id: 5, nombre: "Pollo", unidad: "Unidad", stock: 50 },
    { id: 9, nombre: "Sal", unidad: "Kilogramo", stock: 19.5 },
    { id: 1, nombre: "Carne", unidad: "Kilogramo", stock: 10 },
  ],
};

const PRINCIPAL: Almacen = { id: 1, nombre: "Principal", grupo: null, activo: true, tipo: "SUCURSAL", esPrincipal: true, direccion: null, telefono: null };
const NORTE: Almacen = { ...PRINCIPAL, id: 2, nombre: "Sucursal norte", esPrincipal: false };

const HECHA: ProduccionHecha = {
  id: 77,
  fecha: "2026-11-28T14:00:00.000Z",
  estado: "HECHA",
  nota: "Para el sábado",
  usuario: "Dueño",
  almacen: { id: 1, nombre: "Principal" },
  lineas: [
    { preparadoId: 8, nombre: "Pollo broaster", unidad: "Unidad", cantidad: 30 },
    { preparadoId: 10, nombre: "Pollo brasa", unidad: "Unidad", cantidad: 20 },
  ],
  usados: [
    { insumoId: 5, nombre: "Pollo", unidad: "Unidad", cantidad: 50 },
    { insumoId: 9, nombre: "Sal", unidad: "Kilogramo", cantidad: 1 },
  ],
  costo: 1320,
};
const ANULADA: ProduccionHecha = {
  ...HECHA,
  id: 76,
  estado: "ANULADA",
  nota: null,
  almacen: { id: 2, nombre: "Sucursal norte" },
  lineas: [{ preparadoId: 11, nombre: "Llajua", unidad: "Litro", cantidad: 2 }],
  usados: [],
  costo: 30,
};

const INSUMOS_RECETA: InsumoReceta[] = [
  { id: 5, nombre: "Pollo", unidad: "Unidad", porcionNombre: null, rindeCantidad: null, rindePorciones: null, configurado: false, seCuenta: true, partes: null, costoPorcion: null, costoBase: 26 },
];

beforeEach(() => {
  vi.clearAllMocks();
  sesion.permisos = ["insumos.gestionar", "costos.ver"];
  sesion.features = [];
  vi.mocked(api.getCategorias).mockResolvedValue([{ id: 1, nombre: "Cocina" } as never]);
  vi.mocked(api.getUnidades).mockResolvedValue([KG, LITRO, UNIDAD]);
  vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL]);
  vi.mocked(apiProduccion.preparados).mockResolvedValue(LISTA);
  vi.mocked(apiProduccion.producciones).mockResolvedValue({ producciones: [HECHA, ANULADA] });
  vi.mocked(apiProduccion.anular).mockResolvedValue({ ...HECHA, estado: "ANULADA" });
  vi.mocked(apiProduccion.producir).mockResolvedValue(HECHA);
  vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS_RECETA);
});

async function montar() {
  render(
    <MemoryRouter initialEntries={["/inventario/produccion"]}>
      <Produccion />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Producción" });
  await act(async () => {});
}

const tarjeta = (nombre: string) => screen.getByRole("heading", { name: nombre, level: 3 }).closest("li")!;
const loPreparado = () => screen.getByRole("region", { name: "Lo que se preparó" });

describe("Producción", () => {
  it("sin preparados: lo explica y ofrece crear el primero; «Preparar» apagado", async () => {
    vi.mocked(apiProduccion.preparados).mockResolvedValue({ preparados: [], insumos: [] });
    vi.mocked(apiProduccion.producciones).mockResolvedValue({ producciones: [] });
    await montar();
    expect(screen.getByText("Lo que dejás listo antes de vender")).toBeInTheDocument();
    expect(screen.getByText("Todavía no tenés ningún preparado.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Crear el primero" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preparar" })).toBeDisabled();
    expect(within(loPreparado()).getByText("Todavía no preparaste nada en estos días.")).toBeInTheDocument();
    // Arranca en «7 días»: hoy y los 6 anteriores.
    expect(within(loPreparado()).getByRole("button", { name: "7 días" })).toHaveAttribute("aria-pressed", "true");
    expect(apiProduccion.producciones).toHaveBeenCalledWith(rangoDelPeriodo("SEMANA", isoDia(new Date())));
  });

  it("cada preparado con lo que hay, su receta en una línea, lo que cuesta y cuántos platos lo usan", async () => {
    await montar();
    const broaster = tarjeta("Pollo broaster");
    expect(within(broaster).getByText("Hay 12 unidades · 96 presas")).toBeInTheDocument();
    expect(within(broaster).getByText("Para 1 unidad: 1 Pollo y 20 g de Sal")).toBeInTheDocument();
    expect(within(broaster).getByText("Cada unidad Bs 26,40 · cada presa Bs 3,30")).toBeInTheDocument();
    expect(within(broaster).getByText("Lo usan 4 platos")).toBeInTheDocument();
    expect(within(broaster).queryByText("Falta su receta")).not.toBeInTheDocument();

    const llajua = tarjeta("Llajua");
    expect(within(llajua).getByText("Falta su receta")).toBeInTheDocument();
    expect(within(llajua).getByText("Debería haber 2,5 litros")).toBeInTheDocument();
    expect(within(llajua).getByText("Todavía no está en ningún plato")).toBeInTheDocument();

    expect(within(tarjeta("Silpancho empanizado")).getByText("Costo incompleto")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preparar" })).toBeEnabled();
  });

  it("lo que se preparó: qué, lo que usó, lo que costó y la nota; la anulada, tachada y sin «Anular»", async () => {
    await montar();
    const hechas = loPreparado();
    const hecha = within(hechas).getByText("30 Pollo broaster · 20 Pollo brasa").closest("li")!;
    expect(within(hecha).getByText(/Dueño/)).toBeInTheDocument();
    expect(within(hecha).getByText("Usó 50 unidades de Pollo y 1 kg de Sal")).toBeInTheDocument();
    expect(within(hecha).getByText("Bs 1.320,00")).toBeInTheDocument();
    expect(within(hecha).getByText("Para el sábado")).toBeInTheDocument();
    expect(within(hecha).getByRole("button", { name: "Anular" })).toBeInTheDocument();
    // Con un solo local, no se dice la sucursal.
    expect(within(hecha).queryByText(/Principal/)).not.toBeInTheDocument();

    const anulada = within(hechas).getByText("2 L de Llajua").closest("li")!;
    expect(within(anulada).getByText("Anulada")).toBeInTheDocument();
    expect(within(anulada).queryByRole("button", { name: "Anular" })).not.toBeInTheDocument();
  });

  it("sin «costos.ver» no hay plata", async () => {
    sesion.permisos = ["insumos.gestionar"];
    await montar();
    expect(screen.queryByText(/Bs/)).not.toBeInTheDocument();
  });

  it("«Anular» pregunta, anula y vuelve a traer las dos listas", async () => {
    await montar();
    const pedidos = vi.mocked(apiProduccion.preparados).mock.calls.length;
    fireEvent.click(within(loPreparado()).getByRole("button", { name: "Anular" }));
    const pregunta = screen.getByRole("dialog", { name: "Anular la producción" });
    // Desde el 2-dic dice qué vuelve y qué se saca.
    expect(
      within(pregunta).getByText(
        "¿Anular esta producción? Vuelven a tu stock 50 unidades de Pollo y 1 kg de Sal, y se sacan 30 Pollo broaster y 20 Pollo brasa.",
      ),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(pregunta).getByRole("button", { name: "Anular" }));
    });
    expect(apiProduccion.anular).toHaveBeenCalledWith(77);
    expect(screen.queryByRole("dialog", { name: "Anular la producción" })).not.toBeInTheDocument();
    expect(apiProduccion.producciones).toHaveBeenCalledTimes(2);
    expect(vi.mocked(apiProduccion.preparados).mock.calls.length).toBe(pedidos + 1);
  });

  it("si no se puede anular, lo dice", async () => {
    vi.mocked(apiProduccion.anular).mockRejectedValueOnce(new Error("Ya se usó parte de lo preparado."));
    await montar();
    fireEvent.click(within(loPreparado()).getByRole("button", { name: "Anular" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog", { name: "Anular la producción" })).getByRole("button", { name: "Anular" }));
    });
    expect(screen.getByText("Ya se usó parte de lo preparado.")).toBeInTheDocument();
  });

  it("si no se puede anular, el motivo sale en un aviso a la vista, con «Entendido»", async () => {
    vi.mocked(apiProduccion.anular).mockRejectedValueOnce(new Error("Ya se usó parte de lo preparado."));
    await montar();
    fireEvent.click(within(loPreparado()).getByRole("button", { name: "Anular" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog", { name: "Anular la producción" })).getByRole("button", { name: "Anular" }));
    });
    const aviso = screen.getByRole("dialog", { name: "No se pudo anular" });
    expect(within(aviso).getByText("Ya se usó parte de lo preparado.")).toBeInTheDocument();
    fireEvent.click(within(aviso).getByRole("button", { name: "Entendido" }));
    expect(screen.queryByRole("dialog", { name: "No se pudo anular" })).not.toBeInTheDocument();
  });

  it("con más de una sucursal, la organización ve de dónde es cada producción", async () => {
    sesion.features = ["multi_almacen"];
    vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL, NORTE]);
    await montar();
    expect(await within(loPreparado()).findByText(/· Principal/)).toBeInTheDocument();
    expect(within(loPreparado()).getByText(/· Sucursal norte/)).toBeInTheDocument();
  });
});

describe("Producción · el período", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("«Hoy» y «Este mes» piden sus días", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 10, 0, 0));
    await montar();
    expect(apiProduccion.producciones).toHaveBeenLastCalledWith({ desde: "2026-11-14", hasta: "2026-11-20" });
    await act(async () => {
      fireEvent.click(within(loPreparado()).getByRole("button", { name: "Hoy" }));
    });
    expect(apiProduccion.producciones).toHaveBeenLastCalledWith({ desde: "2026-11-20", hasta: "2026-11-20" });
    await act(async () => {
      fireEvent.click(within(loPreparado()).getByRole("button", { name: "Este mes" }));
    });
    expect(apiProduccion.producciones).toHaveBeenLastCalledWith({ desde: "2026-11-01", hasta: "2026-11-20" });
  });

  it("el día 7, «7 días» y «Este mes» son los mismos días: la lista no se queda esperando", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 7, 10, 0, 0));
    await montar();
    expect(apiProduccion.producciones).toHaveBeenCalledWith({ desde: "2026-11-01", hasta: "2026-11-07" });
    await act(async () => {
      fireEvent.click(within(loPreparado()).getByRole("button", { name: "Este mes" }));
    });
    expect(within(loPreparado()).getByText("30 Pollo broaster · 20 Pollo brasa")).toBeInTheDocument();
  });
});

describe("Producción · las hojas, de a una", () => {
  it("«Nuevo preparado»: el formulario y, al crearlo, enseguida su receta en su lugar", async () => {
    const creado: Insumo = {
      id: 40,
      nombre: "Pollo marinado",
      codigo: null,
      categoria: { id: 1, nombre: "Cocina" },
      categoriaId: 1,
      unidad: { id: 3, nombre: "Unidad", abreviatura: "und" },
      unidadMedidaId: 3,
      stock: 0,
      costoCompra: 0,
      puntoReorden: 0,
      proveedor: null,
      vencimiento: null,
      almacen: null,
      habilitado: true,
      sePrepara: true,
      preparaRinde: null,
    };
    vi.mocked(api.crearInsumo).mockResolvedValue(creado);
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo preparado" }));
    const form = screen.getByRole("dialog", { name: "Nuevo preparado" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Nombre" }), { target: { value: "Pollo marinado" } });
    fireEvent.change(within(form).getByRole("combobox", { name: "Categoría" }), { target: { value: "1" } });
    fireEvent.click(within(within(form).getByRole("group", { name: "En qué lo medís" })).getByRole("button", { name: "Unidad" }));
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(api.crearInsumo).toHaveBeenCalledWith(expect.objectContaining({ nombre: "Pollo marinado", sePrepara: true }));
    expect(await screen.findByRole("dialog", { name: "Receta · Pollo marinado" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("«Su receta»: al guardarla, se cierra, avisa y vuelve a traer los preparados", async () => {
    vi.mocked(apiProduccion.guardarReceta).mockResolvedValue({ ...LLAJUA, rinde: 1 });
    await montar();
    const pedidos = vi.mocked(apiProduccion.preparados).mock.calls.length;
    fireEvent.click(within(tarjeta("Llajua")).getByRole("button", { name: "Su receta" }));
    const receta = await screen.findByRole("dialog", { name: "Receta · Llajua" });
    fireEvent.change(within(receta).getByRole("textbox", { name: "Con esta receta salen" }), { target: { value: "1" } });
    fireEvent.click(within(receta).getByRole("button", { name: "Agregar un insumo" }));
    fireEvent.click(await within(receta).findByRole("button", { name: /^\+ Pollo/ }));
    fireEvent.change(within(receta).getByRole("textbox", { name: "Cuánto Pollo" }), { target: { value: "1" } });
    await act(async () => {
      fireEvent.click(within(receta).getByRole("button", { name: "Guardar" }));
    });
    expect(apiProduccion.guardarReceta).toHaveBeenCalledWith(11, { rinde: 1, lineas: [{ insumoId: 5, cantidad: 1 }] });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Receta de Llajua guardada.")).toBeInTheDocument();
    expect(vi.mocked(apiProduccion.preparados).mock.calls.length).toBe(pedidos + 1);
  });

  it("«Preparar»: al guardar, avisa lo que quedó listo y vuelve a traer las dos listas", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Preparar" }));
    const hoja = screen.getByRole("dialog", { name: "¿Qué preparás hoy?" });
    const campo = await within(hoja).findByRole("textbox", { name: "Cuánto preparás de Pollo broaster" });
    fireEvent.change(campo, { target: { value: "30" } });
    await act(async () => {
      fireEvent.click(within(hoja).getByRole("button", { name: "Guardar" }));
    });
    expect(apiProduccion.producir).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Listo: 30 Pollo broaster y 20 Pollo brasa.")).toBeInTheDocument();
    expect(apiProduccion.producciones).toHaveBeenCalledTimes(2);
  });

  it("«Armarla» desde «¿Qué preparás hoy?» abre la receta en lugar del modal", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Preparar" }));
    const hoja = screen.getByRole("dialog", { name: "¿Qué preparás hoy?" });
    fireEvent.click(await within(hoja).findByRole("button", { name: "Armarla" }));
    expect(await screen.findByRole("dialog", { name: "Receta · Llajua" })).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("«Editar»: el formulario del preparado, con su unidad; «Pasarlo a Insumos» lo saca de acá y avisa", async () => {
    vi.mocked(api.actualizarInsumo).mockImplementation(async (id) => ({
      id,
      nombre: "Llajua",
      codigo: null,
      categoria: null,
      categoriaId: 1,
      unidad: { id: 2, nombre: "Litro", abreviatura: "L" },
      unidadMedidaId: 2,
      stock: 2.5,
      costoCompra: 0,
      puntoReorden: 0,
      proveedor: null,
      vencimiento: null,
      almacen: null,
      habilitado: true,
      sePrepara: false,
    }));
    await montar();
    fireEvent.click(within(tarjeta("Llajua")).getByRole("button", { name: "Editar" }));
    const form = screen.getByRole("dialog", { name: "Editar preparado" });
    expect(within(within(form).getByRole("group", { name: "En qué lo medís" })).getByRole("button", { name: "Litro" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(within(form).getByRole("button", { name: "Pasarlo a Insumos (lo voy a comprar hecho)" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog", { name: "Pasarlo a Insumos" })).getByRole("button", { name: "Pasarlo a Insumos" }));
    });
    expect(api.actualizarInsumo).toHaveBeenCalledWith(11, { sePrepara: false });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Llajua pasó a Insumos.")).toBeInTheDocument();
  });
});
