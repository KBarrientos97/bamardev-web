import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArticuloMerma, Merma } from "../../../lib/mermas/tipos";
import { avisaAlCerrar, historialDePrueba } from "../../../test/historial";
import type { Almacen } from "../../../types";

/**
 * «Registrar merma» (CONTRATO-produccion-mermas §4.2): todo arranca vacío y sin
 * motivo, «¿Cuánto?» se mide con `Medida` (en porciones viaja también
 * `porciones`), el resumen dice lo que se descuenta y lo que queda (en ámbar si
 * queda en negativo, y se guarda igual), con «Otro» hay que contar qué pasó, y
 * se manda una sola vez con su clave. El mensaje del backend se muestra tal cual.
 */

vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  permisos: ["insumos.gestionar", "costos.ver"] as string[],
  sucursalId: null as number | null,
  features: [] as string[],
}));

vi.mock("../../../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, sucursalId: sesion.sucursalId, sucursal: null, permisos: sesion.permisos },
    negocio: {
      id: 1,
      tipoNegocio: "RESTAURANTE",
      features: sesion.features,
      recetas: { activas: true, elegirPresa: false, puroDoble: true },
    },
    rubro: "RESTAURANTE",
  }),
}));

vi.mock("../../../lib/api", () => ({
  api: { getSucursales: vi.fn(async () => []) },
}));

vi.mock("../../../lib/mermas/api", () => ({
  apiMermas: { articulos: vi.fn(), registrar: vi.fn() },
}));

vi.mock("../../../lib/recetas/apiProduccion", () => ({
  apiProduccion: {},
  nuevaClaveDeEnvio: () => "clave-de-prueba",
}));

import { api } from "../../../lib/api";
import { apiMermas } from "../../../lib/mermas/api";
import FormMerma from "./FormMerma";

function articulo(id: number, nombre: string, extra: Partial<ArticuloMerma> = {}): ArticuloMerma {
  return {
    id,
    nombre,
    unidad: "Kilogramo",
    esInsumo: true,
    sePrepara: false,
    stock: 0,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    costo: null,
    ...extra,
  };
}

// Papa a Bs 5,63 el kilo; un pollo broaster preparado (Bs 26,40) que rinde 8 presas; una bebida.
const PAPA = articulo(5, "Papa", { stock: 19.5, costo: 5.63 });
const BROASTER = articulo(8, "Pollo broaster", {
  unidad: "Unidad",
  sePrepara: true,
  stock: 12,
  porcionNombre: "presa",
  rindeCantidad: 1,
  rindePorciones: 8,
  costo: 26.4,
});
const COCA = articulo(20, "Coca Cola 2L", { unidad: "Unidad", esInsumo: false, stock: 24, costo: 9 });
const ARTICULOS = [BROASTER, COCA, PAPA];

const REGISTRADA: Merma = {
  id: 3,
  fecha: "2026-11-29T14:00:00.000Z",
  producto: { id: 5, nombre: "Papa", unidad: "Kilogramo" },
  cantidad: 2,
  porciones: null,
  porcionNombre: null,
  motivo: "VENCIDO",
  nota: null,
  almacen: { id: 1, nombre: "Principal" },
  usuario: "Dueño",
  costo: 11.26,
  anulada: false,
};

function almacen(id: number, nombre: string, extra: Partial<Almacen> = {}): Almacen {
  return { id, nombre, grupo: null, activo: true, tipo: "SUCURSAL", esPrincipal: false, direccion: null, telefono: null, ...extra };
}

beforeEach(() => {
  vi.clearAllMocks();
  sesion.permisos = ["insumos.gestionar", "costos.ver"];
  sesion.sucursalId = null;
  sesion.features = [];
  vi.mocked(api.getSucursales).mockResolvedValue([almacen(1, "Principal", { esPrincipal: true })]);
  vi.mocked(apiMermas.articulos).mockResolvedValue(ARTICULOS);
  vi.mocked(apiMermas.registrar).mockResolvedValue(REGISTRADA);
});

async function montar() {
  const onClose = vi.fn();
  const onRegistrada = vi.fn();
  // Dentro de un router: el atrás del navegador con algo escrito pregunta (3-dic).
  render(
    <MemoryRouter>
      <FormMerma onClose={onClose} onRegistrada={onRegistrada} />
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

/** El número de «¿Cuánto?», en la unidad que tenga elegida. */
const cuanto = () => screen.getByRole("textbox", { name: "Cuánto se perdió" }) as HTMLInputElement;
const motivo = (nombre: string) => within(screen.getByRole("group", { name: "¿Por qué?" })).getByRole("button", { name: nombre });
const guardar = () => screen.getByRole("button", { name: "Guardar" });

describe("Registrar merma", () => {
  it("arranca vacío: sin producto, sin motivo marcado, sin foco puesto; Guardar apagado", async () => {
    const { buscador } = await montar();
    expect(screen.getByRole("dialog", { name: "Registrar merma" })).toBeInTheDocument();
    expect(
      screen.getByText("Lo que se echó a perder o se cayó. Se descuenta del stock."),
    ).toBeInTheDocument();
    expect(screen.getByText("¿Qué se perdió?")).toBeInTheDocument();
    expect(buscador).toHaveAttribute("placeholder", "Buscá qué se perdió…");
    expect((buscador as HTMLInputElement).value).toBe("");
    // «¿Cuánto?» llega al elegir qué se perdió.
    expect(screen.queryByText("¿Cuánto?")).not.toBeInTheDocument();
    const chips = within(screen.getByRole("group", { name: "¿Por qué?" })).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual([
      "Se venció",
      "Se dañó",
      "Se desperdició al preparar",
      "Se cayó o se quemó",
      "Otro",
    ]);
    // Kevin (10-dic): «mermas dejarlo para producto dañado». Lo que comió el personal tiene su propio registro.
    expect(screen.queryByRole("button", { name: "Comida del personal" })).not.toBeInTheDocument();
    for (const c of chips) expect(c).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("textbox", { name: "Nota (opcional)" })).toHaveValue("");
    expect(document.activeElement?.tagName).not.toBe("INPUT");
    expect(guardar()).toBeDisabled();
    // Un solo local: no se pregunta la sucursal.
    expect(screen.queryByRole("combobox", { name: "Sucursal" })).not.toBeInTheDocument();
    expect(apiMermas.articulos).toHaveBeenCalledWith(null);
  });

  it("el buscador trae insumos, preparados y artículos con stock", async () => {
    const { buscador } = await montar();
    fireEvent.click(buscador);
    const lista = screen.getByRole("listbox");
    expect(within(lista).getByText("Papa").closest("button")).toHaveTextContent("insumo");
    expect(within(lista).getByText("Pollo broaster").closest("button")).toHaveTextContent("preparado");
    expect(within(lista).getByText("Coca Cola 2L")).toBeInTheDocument();
  });

  it("2 kg de Papa que se vencieron: lo que hay, el resumen, lo que se pierde, y Guardar manda la merma", async () => {
    const { buscador, onRegistrada } = await montar();
    elegir(buscador, "papa", "Papa");
    expect(screen.getByText("Papa · hay 19,5 kg")).toBeInTheDocument();
    // Vacío y en la unidad de su stock.
    expect(cuanto().value).toBe("");
    expect(screen.getByRole("combobox", { name: "Unidad de Papa" })).toHaveValue("BASE");
    fireEvent.change(cuanto(), { target: { value: "2" } });
    expect(screen.getByText("Se descuentan 2 kg de Papa. Quedan 17,5 kg.")).toBeInTheDocument();
    expect(screen.getByText("Perdés Bs 11,26.")).toBeInTheDocument();
    // Falta el motivo.
    expect(guardar()).toBeDisabled();
    fireEvent.click(motivo("Se venció"));
    expect(motivo("Se venció")).toHaveAttribute("aria-pressed", "true");
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiMermas.registrar).toHaveBeenCalledTimes(1);
    expect(apiMermas.registrar).toHaveBeenCalledWith({
      productoId: 5,
      cantidad: 2,
      motivo: "VENCIDO",
      clienteRequestId: "clave-de-prueba",
    });
    expect(onRegistrada).toHaveBeenCalledWith(REGISTRADA);
  });

  it("en gramos: 300 g viajan como 0,3 kg", async () => {
    const { buscador } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(screen.getByRole("combobox", { name: "Unidad de Papa" }), { target: { value: "CHICA" } });
    fireEvent.change(cuanto(), { target: { value: "300" } });
    expect(screen.getByText("Se descuentan 300 g de Papa. Quedan 19,2 kg.")).toBeInTheDocument();
    fireEvent.click(motivo("Se desperdició al preparar"));
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiMermas.registrar).toHaveBeenCalledWith(expect.objectContaining({ productoId: 5, cantidad: 0.3, motivo: "PREPARACION" }));
    expect(vi.mocked(apiMermas.registrar).mock.calls[0][0]).not.toHaveProperty("porciones");
  });

  it("en porciones: 3 presas viajan como 0,375 pollos y, además, las 3 porciones", async () => {
    const { buscador } = await montar();
    elegir(buscador, "broaster", "Pollo broaster");
    expect(screen.getByText("Pollo broaster · hay 12 unidades")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("combobox", { name: "Unidad de Pollo broaster" }), { target: { value: "PORCION" } });
    fireEvent.change(cuanto(), { target: { value: "3" } });
    expect(screen.getByText("Se descuentan 3 presas de Pollo broaster. Quedan 93 presas.")).toBeInTheDocument();
    // 0,375 × 26,40.
    expect(screen.getByText("Perdés Bs 9,90.")).toBeInTheDocument();
    fireEvent.click(motivo("Se cayó o se quemó"));
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiMermas.registrar).toHaveBeenCalledWith({
      productoId: 8,
      cantidad: 0.375,
      porciones: 3,
      motivo: "ACCIDENTE",
      clienteRequestId: "clave-de-prueba",
    });
  });

  it("si queda en negativo, se avisa en ámbar y se guarda igual", async () => {
    const { buscador } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "20" } });
    expect(
      screen.getByText("Se descuentan 20 kg de Papa. Queda en −0,5 kg: revisá el stock con un conteo."),
    ).toBeInTheDocument();
    fireEvent.click(motivo("Se dañó"));
    expect(guardar()).toBeEnabled();
  });

  it("con «Otro» hay que contar qué pasó: la nota deja de ser opcional", async () => {
    const { buscador } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "1" } });
    fireEvent.click(motivo("Otro"));
    const nota = screen.getByRole("textbox", { name: "Contá qué pasó" });
    expect(screen.queryByRole("textbox", { name: "Nota (opcional)" })).not.toBeInTheDocument();
    expect(guardar()).toBeDisabled();
    fireEvent.change(nota, { target: { value: "   " } });
    expect(guardar()).toBeDisabled();
    fireEvent.change(nota, { target: { value: "  Se la llevaron sin pagar  " } });
    expect(guardar()).toBeEnabled();
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiMermas.registrar).toHaveBeenCalledWith(
      expect.objectContaining({ motivo: "OTRO", nota: "Se la llevaron sin pagar" }),
    );
  });

  it("lo mal escrito se marca, dice por qué y no deja guardar", async () => {
    const { buscador } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "0,0005" } });
    expect(cuanto()).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText("Revisá la cantidad de «Papa»: tiene que ser más de 0 y hasta 100.000 kg, con 3 decimales como mucho."),
    ).toBeInTheDocument();
    fireEvent.click(motivo("Se venció"));
    expect(guardar()).toBeDisabled();
    // Sin el resumen (el subtítulo también dice «Se descuenta del stock»: por eso el «^»).
    expect(screen.queryByText(/^Se descuentan? /)).not.toBeInTheDocument();
  });

  it("«Cambiar» vuelve al buscador y lo escrito vuelve a empezar", async () => {
    const { buscador } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar Papa" }));
    expect(screen.queryByText("Papa · hay 19,5 kg")).not.toBeInTheDocument();
    elegir(screen.getByRole("combobox", { name: "Buscar artículo" }), "coca", "Coca Cola 2L");
    expect(screen.getByText("Coca Cola 2L · hay 24 unidades")).toBeInTheDocument();
    expect(cuanto().value).toBe("");
  });

  it("sin «costos.ver» no hay plata", async () => {
    sesion.permisos = ["insumos.gestionar"];
    vi.mocked(apiMermas.articulos).mockResolvedValue(ARTICULOS.map((a) => ({ ...a, costo: null })));
    const { buscador } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "2" } });
    expect(screen.getByText("Se descuentan 2 kg de Papa. Quedan 17,5 kg.")).toBeInTheDocument();
    expect(screen.queryByText(/Perdés|Bs/)).not.toBeInTheDocument();
  });

  it("un producto sin costo no dice «Perdés Bs 0,00»", async () => {
    vi.mocked(apiMermas.articulos).mockResolvedValue([{ ...PAPA, costo: 0 }]);
    const { buscador } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "2" } });
    expect(screen.queryByText(/Perdés/)).not.toBeInTheDocument();
  });

  it("si el backend no la guarda, dice lo que dijo él y se puede reintentar con la MISMA clave", async () => {
    vi.mocked(apiMermas.registrar).mockRejectedValueOnce(new Error('"Combo familiar" no lleva stock: no se da de merma'));
    const { buscador, onRegistrada } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "2" } });
    fireEvent.click(motivo("Se venció"));
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(screen.getByText('"Combo familiar" no lleva stock: no se da de merma')).toBeInTheDocument();
    expect(onRegistrada).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(guardar());
    });
    const claves = vi.mocked(apiMermas.registrar).mock.calls.map(([input]) => input.clienteRequestId);
    expect(claves).toEqual(["clave-de-prueba", "clave-de-prueba"]);
    expect(onRegistrada).toHaveBeenCalledWith(REGISTRADA);
  });

  it("un doble toque manda una sola vez", async () => {
    let soltar: (m: Merma) => void = () => {};
    vi.mocked(apiMermas.registrar).mockImplementation(() => new Promise<Merma>((r) => (soltar = r)));
    const { buscador, onRegistrada } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "2" } });
    fireEvent.click(motivo("Se venció"));
    const boton = guardar();
    fireEvent.click(boton);
    fireEvent.click(boton);
    expect(apiMermas.registrar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    await act(async () => soltar(REGISTRADA));
    expect(onRegistrada).toHaveBeenCalledTimes(1);
  });
});

describe("Registrar merma · con más de una sucursal", () => {
  beforeEach(() => {
    sesion.features = ["multi_almacen"];
    vi.mocked(api.getSucursales).mockResolvedValue([
      almacen(1, "Principal", { esPrincipal: true }),
      almacen(2, "Sucursal norte"),
    ]);
  });

  it("la organización elige dónde (arranca en la principal) y lo que hay es de esa", async () => {
    await montar();
    const sucursal = await screen.findByRole("combobox", { name: "Sucursal" });
    await act(async () => {});
    expect(sucursal).toHaveValue("1");
    expect(apiMermas.articulos).toHaveBeenLastCalledWith(1);
    await act(async () => {
      fireEvent.change(sucursal, { target: { value: "2" } });
    });
    await waitFor(() => expect(apiMermas.articulos).toHaveBeenLastCalledWith(2));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Buscar artículo" })).not.toBeDisabled());
    elegir(screen.getByRole("combobox", { name: "Buscar artículo" }), "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "2" } });
    fireEvent.click(motivo("Se venció"));
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiMermas.registrar).toHaveBeenCalledWith(expect.objectContaining({ almacenId: 2 }));
  });

  it("quien es de un local no elige: se manda sin sucursal (el backend usa la suya)", async () => {
    sesion.sucursalId = 2;
    const { buscador } = await montar();
    expect(screen.queryByRole("combobox", { name: "Sucursal" })).not.toBeInTheDocument();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "2" } });
    fireEvent.click(motivo("Se venció"));
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiMermas.registrar).toHaveBeenCalledWith(expect.not.objectContaining({ almacenId: expect.anything() }));
  });
});

describe("Registrar merma · salir sin guardar (2-dic)", () => {
  it("sin nada escrito, Cancelar cierra directo", async () => {
    const { onClose } = await montar();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Salir sin guardar" })).not.toBeInTheDocument();
  });

  it("con algo escrito pregunta; Escape cierra la pregunta y no la merma", async () => {
    const { onClose, buscador } = await montar();
    elegir(buscador, "papa", "Papa");
    fireEvent.change(cuanto(), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).not.toHaveBeenCalled();
    const pregunta = screen.getByRole("dialog", { name: "Salir sin guardar" });
    expect(within(pregunta).getByText("Tenés una merma a medio cargar. Si salís ahora, se pierde lo que escribiste.")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Salir sin guardar" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(cuanto().value).toBe("2");

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(apiMermas.registrar).not.toHaveBeenCalled();
  });
});

// 3-dic: el atrás del navegador (el gesto del teléfono) se llevaba la merma a medio cargar.
describe("Registrar merma · el atrás del navegador", () => {
  let h: ReturnType<typeof historialDePrueba>;
  beforeEach(() => {
    h = historialDePrueba(5);
  });
  afterEach(() => h.limpiar());

  it("con algo escrito se queda y pregunta; «Salir sin guardar» cierra la merma sin repetir el viaje", async () => {
    const { onClose, buscador } = await montar();
    elegir(buscador, "papa", "Papa");
    h.viajar(4);
    expect(h.go).toHaveBeenCalledWith(1);
    h.viajar(5);
    expect(h.router).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(h.go).toHaveBeenCalledTimes(1);
  });

  it("sin nada escrito el atrás hace lo de siempre, y cerrar la pestaña avisa sólo con algo escrito", async () => {
    const { onClose, buscador } = await montar();
    expect(avisaAlCerrar()).toBe(false);
    h.viajar(4);
    expect(h.router).toHaveBeenCalledTimes(1);
    expect(h.go).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    elegir(buscador, "papa", "Papa");
    expect(avisaAlCerrar()).toBe(true);
  });
});
