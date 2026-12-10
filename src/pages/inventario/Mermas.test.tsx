import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ArticuloMerma, ListaMermas, Merma } from "../../lib/mermas/tipos";
import type { Almacen } from "../../types";

/**
 * «Mermas» del restaurante (CONTRATO-produccion-mermas §4.2): las tres cifras
 * del período (el resumen lo manda el backend), cada merma con su motivo, lo
 * que costó y «Anular», los chips del período y de la sucursal, y «Registrar
 * merma».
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
      recetas: { activas: true, elegirPresa: false, puroDoble: true },
    },
    rubro: "RESTAURANTE",
    puede: () => true,
  }),
}));

vi.mock("../../lib/api", () => ({
  api: { getSucursales: vi.fn() },
}));

vi.mock("../../lib/mermas/api", () => ({
  apiMermas: { listar: vi.fn(), anular: vi.fn(), articulos: vi.fn(), registrar: vi.fn() },
}));

vi.mock("../../lib/comidaPersonal/api", () => ({
  apiComidaPersonal: { listar: vi.fn(), anular: vi.fn(), cajas: vi.fn(), registrar: vi.fn() },
}));

vi.mock("../../lib/recetas/apiProduccion", () => ({
  apiProduccion: {},
  nuevaClaveDeEnvio: () => "clave-de-prueba",
}));

import { api } from "../../lib/api";
import { isoDia } from "../../lib/format";
import { apiComidaPersonal } from "../../lib/comidaPersonal/api";
import type { ComidaPersonal, ListaComidaPersonal } from "../../lib/comidaPersonal/tipos";
import { apiMermas } from "../../lib/mermas/api";
import { rangoDelPeriodo } from "../../lib/recetas/produccion";
import Mermas from "./Mermas";

const PRINCIPAL: Almacen = { id: 1, nombre: "Principal", grupo: null, activo: true, tipo: "SUCURSAL", esPrincipal: true, direccion: null, telefono: null };
const NORTE: Almacen = { ...PRINCIPAL, id: 2, nombre: "Sucursal norte", esPrincipal: false };

function merma(id: number, extra: Partial<Merma> = {}): Merma {
  return {
    id,
    fecha: "2026-11-28T14:00:00.000Z",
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
    ...extra,
  };
}

const PAPA = merma(3, { nota: "Estaban brotadas" });
const PRESAS = merma(4, {
  producto: { id: 8, nombre: "Pollo broaster", unidad: "Unidad" },
  cantidad: 0.375,
  porciones: 3,
  porcionNombre: "presa",
  motivo: "ACCIDENTE",
  usuario: "Cajera",
  costo: 9.9,
});
const ANULADA = merma(2, {
  producto: { id: 6, nombre: "Queso", unidad: "Kilogramo" },
  cantidad: 0.5,
  motivo: "PERSONAL",
  costo: 30,
  anulada: true,
});

/** El resumen, como lo manda el backend: de mayor a menor costo (las anuladas no cuentan). */
const LISTA: ListaMermas = {
  mermas: [PRESAS, PAPA, ANULADA],
  resumen: {
    veces: 4,
    costo: 85.5,
    porMotivo: [
      { motivo: "VENCIDO", veces: 2, costo: 45.5 },
      { motivo: "ACCIDENTE", veces: 2, costo: 40 },
    ],
  },
};

const VACIA: ListaMermas = { mermas: [], resumen: { veces: 0, costo: 0, porMotivo: [] } };

const ARTICULOS: ArticuloMerma[] = [
  {
    id: 5,
    nombre: "Papa",
    unidad: "Kilogramo",
    esInsumo: true,
    sePrepara: false,
    stock: 19.5,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    costo: 5.63,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  sesion.permisos = ["insumos.gestionar", "costos.ver"];
  sesion.features = [];
  vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL]);
  vi.mocked(apiMermas.listar).mockResolvedValue(LISTA);
  vi.mocked(apiMermas.anular).mockResolvedValue({ ...PAPA, anulada: true });
  vi.mocked(apiMermas.articulos).mockResolvedValue(ARTICULOS);
  vi.mocked(apiMermas.registrar).mockResolvedValue(merma(9));
});

afterEach(() => {
  vi.useRealTimers();
});

async function montar() {
  render(
    <MemoryRouter initialEntries={["/inventario/mermas"]}>
      <Mermas />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Mermas" });
  await act(async () => {});
}

const resumen = () => screen.getByRole("region", { name: "Resumen" });
const lista = () => screen.getByRole("region", { name: "Las mermas" });
const fila = (texto: string) => within(lista()).getByText(texto).closest("li")!;

describe("Mermas", () => {
  it("vacío: «Sin mermas en estos días.»; arranca en «7 días», de todas las sucursales", async () => {
    vi.mocked(apiMermas.listar).mockResolvedValue(VACIA);
    await montar();
    expect(screen.getByText("Lo que se perdió sin venderse")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar merma" })).toBeInTheDocument();
    expect(within(lista()).getByText("Sin mermas en estos días.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "7 días" })).toHaveAttribute("aria-pressed", "true");
    expect(apiMermas.listar).toHaveBeenCalledWith({ ...rangoDelPeriodo("SEMANA", isoDia(new Date())), sucursalId: null });
    expect(resumen()).toHaveTextContent("Mermas0");
    expect(resumen()).toHaveTextContent("Lo que más—");
    // Con un solo local, no hay chips de sucursal.
    expect(screen.queryByRole("button", { name: "Todas las sucursales" })).not.toBeInTheDocument();
  });

  it("las tres cifras: cuántas, cuánto se perdió y el motivo que más pesó (lo que manda el backend)", async () => {
    await montar();
    expect(resumen()).toHaveTextContent("Mermas4");
    expect(resumen()).toHaveTextContent("PerdisteBs 85,50");
    expect(resumen()).toHaveTextContent("Lo que másSe vencióBs 45,50");
  });

  it("cada merma: cuándo y quién, qué y cuánto, el motivo, lo que costó y la nota; la anulada, sin «Anular»", async () => {
    await montar();
    const papa = fila("Papa · 2 kg");
    expect(within(papa).getByText(/Dueño/)).toBeInTheDocument();
    expect(within(papa).getByText("Se venció")).toBeInTheDocument();
    expect(within(papa).getByText("Bs 11,26")).toBeInTheDocument();
    expect(within(papa).getByText("Estaban brotadas")).toBeInTheDocument();
    expect(within(papa).getByRole("button", { name: "Anular" })).toBeInTheDocument();
    // Con un solo local no se dice la sucursal.
    expect(within(papa).queryByText(/Principal/)).not.toBeInTheDocument();

    // Cargada en porciones: «3 presas».
    const presas = fila("Pollo broaster · 3 presas");
    expect(within(presas).getByText("Se cayó o se quemó")).toBeInTheDocument();
    expect(within(presas).getByText(/Cajera/)).toBeInTheDocument();

    const anulada = fila("Queso · 500 g");
    expect(within(anulada).getByText("Comida del personal")).toBeInTheDocument();
    expect(within(anulada).getByText("Anulada")).toBeInTheDocument();
    expect(within(anulada).queryByRole("button", { name: "Anular" })).not.toBeInTheDocument();
  });

  it("sin «costos.ver» no hay plata: «Lo que más» va por las veces", async () => {
    sesion.permisos = ["insumos.gestionar"];
    vi.mocked(apiMermas.listar).mockResolvedValue({
      mermas: LISTA.mermas.map((m) => ({ ...m, costo: null })),
      resumen: { veces: 4, costo: null, porMotivo: [{ motivo: "VENCIDO", veces: 2, costo: null }] },
    });
    await montar();
    expect(resumen()).not.toHaveTextContent("Perdiste");
    expect(resumen()).toHaveTextContent("Lo que másSe venció2 veces");
    expect(screen.queryByText(/Bs/)).not.toBeInTheDocument();
  });

  it("«Anular» pregunta, anula y vuelve a traer la lista", async () => {
    await montar();
    fireEvent.click(within(fila("Papa · 2 kg")).getByRole("button", { name: "Anular" }));
    const pregunta = screen.getByRole("dialog", { name: "Anular la merma" });
    expect(within(pregunta).getByText("¿Anular esta merma? Lo perdido vuelve al stock.")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(pregunta).getByRole("button", { name: "Anular" }));
    });
    expect(apiMermas.anular).toHaveBeenCalledWith(3);
    expect(screen.queryByRole("dialog", { name: "Anular la merma" })).not.toBeInTheDocument();
    expect(apiMermas.listar).toHaveBeenCalledTimes(2);
  });

  it("si no se puede anular, dice lo que dijo el backend", async () => {
    vi.mocked(apiMermas.anular).mockRejectedValueOnce(new Error("Esta merma ya está anulada"));
    await montar();
    fireEvent.click(within(fila("Papa · 2 kg")).getByRole("button", { name: "Anular" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog", { name: "Anular la merma" })).getByRole("button", { name: "Anular" }));
    });
    expect(screen.getByText("Esta merma ya está anulada")).toBeInTheDocument();
  });

  it("«Registrar merma»: al guardarla se cierra, avisa lo que se descontó y vuelve a traer la lista", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Registrar merma" }));
    const hoja = screen.getByRole("dialog", { name: "Registrar merma" });
    const buscador = within(hoja).getByRole("combobox", { name: "Buscar artículo" });
    await waitFor(() => expect(buscador).not.toBeDisabled());
    fireEvent.change(buscador, { target: { value: "papa" } });
    fireEvent.mouseDown(within(screen.getByRole("listbox")).getByText("Papa"));
    fireEvent.change(within(hoja).getByRole("textbox", { name: "Cuánto se perdió" }), { target: { value: "2" } });
    fireEvent.click(within(within(hoja).getByRole("group", { name: "¿Por qué?" })).getByRole("button", { name: "Se venció" }));
    await act(async () => {
      fireEvent.click(within(hoja).getByRole("button", { name: "Guardar" }));
    });
    expect(apiMermas.registrar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "Registrar merma" })).not.toBeInTheDocument();
    expect(screen.getByText("Listo: se descontaron 2 kg de Papa.")).toBeInTheDocument();
    expect(apiMermas.listar).toHaveBeenCalledTimes(2);
  });
});

describe("Mermas · el período y la sucursal", () => {
  it("«Hoy» y «Este mes» piden sus días", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 20, 10, 0, 0));
    await montar();
    expect(apiMermas.listar).toHaveBeenLastCalledWith({ desde: "2026-11-14", hasta: "2026-11-20", sucursalId: null });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Hoy" }));
    });
    expect(apiMermas.listar).toHaveBeenLastCalledWith({ desde: "2026-11-20", hasta: "2026-11-20", sucursalId: null });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Este mes" }));
    });
    expect(apiMermas.listar).toHaveBeenLastCalledWith({ desde: "2026-11-01", hasta: "2026-11-20", sucursalId: null });
  });

  it("el día 7, «7 días» y «Este mes» son los mismos días: la lista no se queda esperando", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 7, 10, 0, 0));
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Este mes" }));
    });
    expect(fila("Papa · 2 kg")).toBeInTheDocument();
    expect(apiMermas.listar).toHaveBeenCalledTimes(1);
  });

  it("con más de una sucursal, la organización filtra por sucursal y ve de dónde es cada merma", async () => {
    sesion.features = ["multi_almacen"];
    vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL, NORTE]);
    vi.mocked(apiMermas.listar).mockResolvedValue({
      ...LISTA,
      mermas: [PAPA, { ...PRESAS, almacen: { id: 2, nombre: "Sucursal norte" } }],
    });
    await montar();
    const todas = await screen.findByRole("button", { name: "Todas las sucursales" });
    expect(todas).toHaveAttribute("aria-pressed", "true");
    expect(within(fila("Papa · 2 kg")).getByText(/· Principal/)).toBeInTheDocument();
    expect(within(fila("Pollo broaster · 3 presas")).getByText(/· Sucursal norte/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sucursal norte" }));
    });
    expect(apiMermas.listar).toHaveBeenLastCalledWith(expect.objectContaining({ sucursalId: 2 }));
  });
});

/**
 * La pestaña «Comida del personal» (CONTRATO-comida-personal §2, 10-dic). Pedido de
 * Kevin: «mermas dejarlo para producto dañado»; lo que come el personal va aparte,
 * con su botón, sus números y su lista.
 */
describe("Mermas · pestaña «Comida del personal»", () => {
  const comida = (id: number, extra: Partial<ComidaPersonal> = {}): ComidaPersonal => ({
    id,
    fecha: "2026-12-10T15:00:00.000Z",
    para: "Juan",
    nota: null,
    registradoPor: "Omar",
    sucursal: { id: 1, nombre: "Principal" },
    caja: { id: 4, cajero: "Ana" },
    costo: 15.5,
    sinStock: false,
    anulada: false,
    anuladaEn: null,
    motivoAnulacion: null,
    lineas: [
      { productoId: 1, nombre: "Broaster económico", cantidad: 2, armadoTexto: "sin arroz", costo: 12 },
      { productoId: 2, nombre: "Coca-Cola 2 L", cantidad: 1, armadoTexto: null, costo: 3.5 },
    ],
    ...extra,
  });
  const LISTA_COMIDA: ListaComidaPersonal = {
    comidas: [comida(1), comida(2, { para: null, caja: null, anulada: true, motivoAnulacion: "Se cargó dos veces" })],
    resumen: { veces: 1, platos: 3, costo: 15.5, masSeguido: "Broaster económico" },
  };

  async function montarPersonal() {
    render(
      <MemoryRouter initialEntries={["/inventario/mermas?ver=personal"]}>
        <Mermas />
      </MemoryRouter>,
    );
    await screen.findByRole("region", { name: "La comida del personal" });
    await act(async () => {});
  }

  beforeEach(() => {
    vi.mocked(apiComidaPersonal.listar).mockResolvedValue(LISTA_COMIDA);
    vi.mocked(apiComidaPersonal.anular).mockResolvedValue(comida(1, { anulada: true }));
  });

  it("la pestaña viene de la URL: su botón, sus tarjetas y sin pedir las mermas", async () => {
    await montarPersonal();
    expect(screen.getByRole("button", { name: "Registrar comida del personal" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registrar merma" })).not.toBeInTheDocument();
    const r = screen.getByRole("region", { name: "Resumen" });
    expect(r).toHaveTextContent("Veces1");
    expect(r).toHaveTextContent("CostóBs 15,50");
    expect(r).toHaveTextContent("Lo que más saleBroaster económico3 platos");
    expect(apiComidaPersonal.listar).toHaveBeenCalledWith({ ...rangoDelPeriodo("SEMANA", isoDia(new Date())), sucursalId: null });
    expect(apiMermas.listar).not.toHaveBeenCalled();
  });

  it("cada comida: qué, para quién, quién la cargó, el turno y lo que costó; la anulada, tachada con su motivo", async () => {
    await montarPersonal();
    const lista = screen.getByRole("region", { name: "La comida del personal" });
    const una = within(lista).getAllByText("2 × Broaster económico (sin arroz) · 1 × Coca-Cola 2 L", { selector: "p" })[0].closest("li")!;
    expect(within(una).getByText("Para: Juan")).toBeInTheDocument();
    expect(within(una).getByText(/Cargó: Omar · Caja de Ana/)).toBeInTheDocument();
    expect(within(una).getByText("Bs 15,50")).toBeInTheDocument();
    expect(within(una).getByRole("button", { name: "Anular" })).toBeInTheDocument();
    expect(within(lista).getByText("Anulada")).toBeInTheDocument();
    expect(within(lista).getByText("Se cargó dos veces")).toBeInTheDocument();
    expect(within(lista).getByText(/Sin turno/)).toBeInTheDocument();
    expect(within(lista).getAllByRole("button", { name: "Anular" })).toHaveLength(1);
  });

  it("sin «costos.ver» no hay plata", async () => {
    sesion.permisos = ["insumos.gestionar"];
    vi.mocked(apiComidaPersonal.listar).mockResolvedValue({
      comidas: [comida(1, { costo: null })],
      resumen: { veces: 1, platos: 3, costo: null, masSeguido: "Broaster económico" },
    });
    await montarPersonal();
    expect(screen.getByRole("region", { name: "Resumen" })).not.toHaveTextContent("Costó");
    expect(screen.queryByText("Bs 15,50")).not.toBeInTheDocument();
  });

  it("anular pide el motivo, no deja anular sin él y lo manda", async () => {
    await montarPersonal();
    fireEvent.click(screen.getByRole("button", { name: "Anular" }));
    const dialogo = screen.getByRole("dialog", { name: "Anular la comida del personal" });
    const anular = within(dialogo).getByRole("button", { name: "Anular" });
    expect(within(dialogo).getByRole("textbox", { name: "Motivo" })).toHaveValue("");
    expect(anular).toBeDisabled();
    fireEvent.change(within(dialogo).getByRole("textbox", { name: "Motivo" }), { target: { value: "Se cargó dos veces" } });
    await act(async () => {
      fireEvent.click(anular);
    });
    expect(apiComidaPersonal.anular).toHaveBeenCalledWith(1, "Se cargó dos veces");
    expect(apiComidaPersonal.listar).toHaveBeenCalledTimes(2);
  });

  it("cambiar de pestaña cambia la lista y la URL", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Comida del personal" }));
    });
    expect(await screen.findByRole("region", { name: "La comida del personal" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Registrar comida del personal" })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Mermas" }));
    });
    expect(await screen.findByRole("button", { name: "Registrar merma" })).toBeInTheDocument();
  });
});
