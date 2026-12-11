import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Configuración › Punto de venta, lo del 18-nov (CONTRATO-DELIVERY-FULL-18NOV
 * §9): «Pedidos de Yango y PedidosYa» sólo con alguna de esas features y
 * «Delivery propio» sólo con `delivery`. Los dos apagados de fábrica.
 *
 * Y la misma pantalla como «Mi punto de venta» del cajero
 * (CONTRATO-pos-por-cajero §3.2): sin `negocio.configurar` cambia sólo lo suyo.
 *
 * Desde el 1-dic (CONTRATO-pos-rapido §4.2), «Notas rápidas del pedido»: las
 * frases que el cajero toca en vez de escribir, sólo en la pantalla del dueño.
 */

const sesion = vi.hoisted(() => ({
  features: [] as string[],
  // El dueño, de fábrica: lo de siempre. Los casos del cajero se lo sacan.
  permisos: ["negocio.configurar"] as string[],
  fijarConfigPos: vi.fn(),
  // Las recetas en uso (sólo con ellas sale «Al tocar un plato»).
  recetas: undefined as undefined | { activas: boolean; elegirPresa: boolean; puroDoble: boolean },
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    rubro: "RESTAURANTE",
    negocio: { id: 1, nombre: "Nombre del negocio", tipoNegocio: "RESTAURANTE", features: sesion.features, recetas: sesion.recetas },
    usuario: { id: 7, username: "quien", permisos: sesion.permisos },
    fijarConfigPos: sesion.fijarConfigPos,
  }),
}));
vi.mock("../../lib/api", () => ({
  api: {
    configPos: vi.fn(),
    guardarConfigPos: vi.fn(),
    miConfigPos: vi.fn(),
    guardarMiConfigPos: vi.fn(),
    borrarMiConfigPos: vi.fn(),
    getCategorias: vi.fn(async () => []),
  },
}));

import { api } from "../../lib/api";
import { NOTAS_RAPIDAS_SUGERIDAS, type ConfigPos } from "../../lib/configPos";
import ConfigPuntoDeVenta from "./ConfigPuntoDeVenta";

async function montar() {
  render(
    <MemoryRouter>
      <ConfigPuntoDeVenta />
    </MemoryRouter>,
  );
  await act(async () => {});
}

beforeEach(() => {
  vi.clearAllMocks();
  sesion.features = ["pos", "caja"];
  sesion.permisos = ["negocio.configurar"];
  sesion.recetas = undefined;
  // Un backend de antes de estos ajustes: no los trae.
  vi.mocked(api.configPos).mockResolvedValue({ vista: "TARJETAS", cobro: "APARTE" });
  vi.mocked(api.guardarConfigPos).mockImplementation(async (c) => ({ vista: "TARJETAS", cobro: "APARTE", ...c }));
});

describe("las secciones del 18-nov", () => {
  it("sin Yango, PedidosYa ni delivery: la pantalla de siempre", async () => {
    await montar();
    expect(screen.getByRole("heading", { name: "Punto de venta" })).toBeInTheDocument();
    // El dueño sabe que lo que cambia es de todos, y que cada cajero tiene lo suyo.
    expect(
      screen.getByText("Vale para todo el negocio. Cada cajero puede ajustar lo suyo en «Mi punto de venta»."),
    ).toBeInTheDocument();
    expect(screen.getByText("Orden de las categorías")).toBeInTheDocument();
    expect(screen.queryByText("Pedidos de Yango y PedidosYa")).not.toBeInTheDocument();
    expect(screen.queryByText("Delivery propio")).not.toBeInTheDocument();
    expect(api.miConfigPos).not.toHaveBeenCalled();
  });

  it.each([["pedidos_yango"], ["pedidos_pedidosya"]])("con %s sale «Imprimir el pedido al registrarlo», apagado", async (f) => {
    sesion.features = ["pos", "caja", f];
    await montar();
    expect(screen.getByText("Pedidos de Yango y PedidosYa")).toBeInTheDocument();
    expect(
      screen.getByText("Al registrar un pedido de Yango o PedidosYa se abre su ticket para imprimirlo. Apagado, se registra y listo, como siempre."),
    ).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Imprimir el pedido al registrarlo" })).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByText("Delivery propio")).not.toBeInTheDocument();
  });

  it("con delivery sale «Controlar la plata de los repartidores», apagado", async () => {
    sesion.features = ["pos", "caja", "delivery"];
    await montar();
    expect(screen.getByText("Delivery propio")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Lo que el repartidor cobra en efectivo figura como plata en su poder hasta que la caja la recibe. La caja no se cierra con plata sin recibir.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Controlar la plata de los repartidores" })).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByText("Pedidos de Yango y PedidosYa")).not.toBeInTheDocument();
  });

  it("prender cada uno guarda sólo ése y la sesión se entera", async () => {
    sesion.features = ["pos", "caja", "pedidos_yango", "delivery"];
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Imprimir el pedido al registrarlo" }));
    });
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ imprimirPlataformas: true });
    expect(screen.getByRole("switch", { name: "Imprimir el pedido al registrarlo" })).toHaveAttribute("aria-checked", "true");
    expect(sesion.fijarConfigPos).toHaveBeenLastCalledWith(expect.objectContaining({ imprimirPlataformas: true, rendirRepartidores: false }));
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Controlar la plata de los repartidores" }));
    });
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ rendirRepartidores: true });
  });
});

/**
 * 2-dic: el dueño elegía «Columnas por categoría» o «En la misma pantalla» y en
 * el celular no veía cambio («el ajuste no funciona»). Desde ese día el
 * celular los respeta, y lo que dice cada opción también.
 */
describe("lo que dicen la vista y el cobro del celular (2-dic)", () => {
  it("columnas: una sola lista en el celular; en la misma pantalla: adentro del carrito en el celular y la tablet vertical", async () => {
    await montar();
    const columnas = screen.getByRole("radio", { name: /Columnas por categoría/ });
    expect(
      within(columnas).getByText(
        "Una columna por categoría, en lista. Entra más a la vista. En el celular, una sola lista con las categorías una debajo de otra.",
      ),
    ).toBeInTheDocument();
    const enLaVenta = screen.getByRole("radio", { name: /En la misma pantalla/ });
    expect(
      within(enLaVenta).getByText(
        "El medio de pago, el efectivo y Confirmar quedan al lado de los productos. En el celular y la tablet vertical, adentro del carrito.",
      ),
    ).toBeInTheDocument();
    // Lo de antes, que ya no es así, no se dice más.
    expect(screen.queryByText(/tarjetas de siempre/)).not.toBeInTheDocument();
    expect(screen.queryByText(/se cobra como siempre/)).not.toBeInTheDocument();
  });
});

describe("«Mi punto de venta»: el cajero cambia sólo lo suyo (18-nov)", () => {
  /** Lo que eligió el negocio. */
  const DEL_NEGOCIO = { vista: "TARJETAS", cobro: "APARTE", iconos: true, filtros: true, ordenCategorias: [] };
  /** Lo propio del cajero que tiene el servidor: un valor queda suyo, `null` lo vuelve al negocio. */
  let suyo: Record<string, unknown> = {};
  const mia = () => ({ config: { ...DEL_NEGOCIO, ...suyo }, propios: Object.keys(suyo), esDelNegocio: false });

  beforeEach(() => {
    sesion.permisos = ["ventas.vender", "caja.operar"];
    suyo = {};
    vi.mocked(api.miConfigPos).mockImplementation(async () => mia());
    vi.mocked(api.guardarMiConfigPos).mockImplementation(async (cambios) => {
      for (const [campo, valor] of Object.entries(cambios)) {
        if (valor === null) delete suyo[campo];
        else suyo[campo] = valor;
      }
      return mia();
    });
    vi.mocked(api.borrarMiConfigPos).mockImplementation(async () => {
      suyo = {};
      return mia();
    });
    vi.mocked(api.getCategorias).mockResolvedValue([
      { id: 1, nombre: "C", activo: true },
      { id: 2, nombre: "M", activo: true },
    ]);
  });

  it("lee y guarda en lo suyo, sin «Delivery propio»; la sesión se entera", async () => {
    sesion.features = ["pos", "caja", "delivery", "pedidos_yango"];
    await montar();
    expect(screen.getByRole("heading", { name: "Mi punto de venta" })).toBeInTheDocument();
    expect(screen.getByText("Cómo ves los productos y cómo cobrás vos.")).toBeInTheDocument();
    expect(
      screen.getByText("Estos ajustes son sólo tuyos. Lo que no cambies sigue como lo eligió el negocio."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Vale para todo el negocio/)).not.toBeInTheDocument();
    // La plata de los repartidores es un control sobre la caja: no es del cajero (R3).
    expect(screen.queryByText("Delivery propio")).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Imprimir el pedido al registrarlo" })).toBeInTheDocument();
    expect(api.configPos).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole("radio", { name: /Columnas por categoría/ }));
    });
    expect(api.guardarMiConfigPos).toHaveBeenLastCalledWith({ vista: "COLUMNAS" });
    expect(api.guardarConfigPos).not.toHaveBeenCalled();
    expect(sesion.fijarConfigPos).toHaveBeenLastCalledWith(expect.objectContaining({ vista: "COLUMNAS" }));
    // Ya cambió algo: al pie se ofrece volver a lo del negocio.
    expect(screen.getByRole("button", { name: "Volver a lo que eligió el negocio" })).toBeInTheDocument();
  });

  it("el orden: vuelve al del negocio con `null`, y «Volver a lo que eligió el negocio» pregunta antes de borrar todo", async () => {
    suyo = { vista: "COLUMNAS", ordenCategorias: [2, 1] };
    await montar();
    expect(screen.getByText(/mantené apretada una categoría y arrastrala/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Orden de las categorías" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("M"),
      expect.stringContaining("C"),
    ]);
    // No es «el de siempre»: lo de él vuelve a lo del negocio.
    expect(screen.queryByRole("button", { name: "Volver al orden de siempre" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Volver al orden del negocio" }));
    });
    expect(api.guardarMiConfigPos).toHaveBeenLastCalledWith({ ordenCategorias: null });
    expect(screen.queryByRole("button", { name: "Volver al orden del negocio" })).not.toBeInTheDocument();

    // La vista sigue siendo suya: al pie se ofrece volver a todo lo del negocio.
    fireEvent.click(screen.getByRole("button", { name: "Volver a lo que eligió el negocio" }));
    const dialogo = screen.getByRole("dialog", { name: "¿Volver a lo del negocio?" });
    expect(
      within(dialogo).getByText("Se borran tus ajustes del punto de venta y lo ves como lo eligió el negocio."),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Sí, volver" }));
    });
    expect(api.borrarMiConfigPos).toHaveBeenCalledTimes(1);
    expect(sesion.fijarConfigPos).toHaveBeenLastCalledWith(expect.objectContaining({ vista: "TARJETAS", ordenCategorias: [] }));
    // Sin nada suyo, ya no hay a qué volver.
    expect(screen.queryByRole("button", { name: "Volver a lo que eligió el negocio" })).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("no ve «Notas rápidas del pedido»: la lista es del negocio, aunque su sesión la traiga", async () => {
    vi.mocked(api.miConfigPos).mockResolvedValue({
      config: { ...DEL_NEGOCIO, notasRapidas: ["Sin sal"] },
      propios: [],
      esDelNegocio: false,
    });
    await montar();
    expect(screen.getByRole("heading", { name: "Mi punto de venta" })).toBeInTheDocument();
    expect(screen.queryByText("Notas rápidas del pedido")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Nota rápida nueva" })).not.toBeInTheDocument();
    expect(screen.queryByText("Sugeridas:")).not.toBeInTheDocument();
  });
});

describe("«Notas rápidas del pedido» (1-dic)", () => {
  /** Lo que tiene el backend: el GET lo lee y el PATCH lo pisa con lo que llega y lo devuelve entero. */
  let guardada: Partial<ConfigPos>;

  const campo = () => screen.getByRole("textbox", { name: "Nota rápida nueva" });
  const botonAgregar = () => screen.getByRole("button", { name: "Agregar" });
  const frasesEnPantalla = () =>
    within(screen.getByRole("list", { name: "Notas rápidas" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
  const tarjeta = () => screen.getByRole("heading", { name: "Notas rápidas del pedido" }).closest("section") as HTMLElement;
  const sugeridas = () => screen.queryAllByRole("button", { name: /^Agregar «/ });

  beforeEach(() => {
    guardada = { vista: "TARJETAS", cobro: "APARTE", notasRapidas: [] };
    vi.mocked(api.configPos).mockImplementation(async () => guardada);
    vi.mocked(api.guardarConfigPos).mockImplementation(async (c) => (guardada = { ...guardada, ...c }));
  });

  it("el dueño la ve después de «Qué se muestra»: vacía, con el campo vacío y sin foco, y las ocho sugeridas", async () => {
    // Un backend de antes, que no la manda: la tarjeta sale igual, vacía.
    guardada = { vista: "TARJETAS", cobro: "APARTE" };
    await montar();
    const titulos = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(titulos.indexOf("Notas rápidas del pedido")).toBe(titulos.indexOf("Qué se muestra") + 1);
    // 2-dic: con comanda el recibo del cliente no lleva la nota; decía «en la comanda y en el recibo».
    expect(
      within(tarjeta()).getByText(
        "Atajos para la nota de cada producto: en el punto de venta se tocan en vez de escribir («Extra ají»). Salen con la nota del producto: en la comanda de cocina o, si no usás comanda, en el recibo.",
      ),
    ).toBeInTheDocument();
    expect(within(tarjeta()).getByText("Todavía no cargaste ninguna.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Notas rápidas" })).not.toBeInTheDocument();

    expect(campo()).toHaveValue("");
    expect(campo()).toHaveAttribute("placeholder", "Ej. Extra ají");
    expect((campo() as HTMLInputElement).maxLength).toBe(30);
    // Con el dedo el teclado sube sólo si se toca el campo.
    expect(campo()).not.toHaveFocus();
    expect(campo()).toBeEnabled();

    expect(within(tarjeta()).getByText("Sugeridas:")).toBeInTheDocument();
    expect(sugeridas().map((b) => b.textContent)).toEqual([...NOTAS_RAPIDAS_SUGERIDAS]);
    expect(api.guardarConfigPos).not.toHaveBeenCalled();
  });

  it("el campo dice cuántas letras lleva de las 30, y en el tope el contador se pone ámbar (2-dic: cortaba sin avisar)", async () => {
    await montar();
    const contador = () => within(tarjeta()).getByText(/^\d+\/30$/);
    expect(contador()).toHaveTextContent("0/30");
    expect(campo()).toHaveAttribute("aria-describedby", contador().id);
    expect(contador().className).not.toContain("text-warning-text");
    fireEvent.change(campo(), { target: { value: "Sin cebolla" } });
    expect(contador()).toHaveTextContent("11/30");
    expect(contador().className).not.toContain("text-warning-text");
    fireEvent.change(campo(), { target: { value: "x".repeat(30) } });
    expect(contador()).toHaveTextContent("30/30");
    expect(contador().className).toContain("text-warning-text");
    // Al agregarla, el campo y el contador vuelven a cero.
    await act(async () => {
      fireEvent.click(botonAgregar());
    });
    expect(contador()).toHaveTextContent("0/30");
  });

  it("escribir una y tocar «Agregar» guarda la lista entera, limpia; la pastilla sale con su «×» y la sesión se entera", async () => {
    guardada = { ...guardada, notasRapidas: ["Extra ají"] };
    await montar();
    expect(frasesEnPantalla()).toEqual(["Extra ají"]);
    expect(screen.getByRole("button", { name: "Quitar «Extra ají»" })).toBeInTheDocument();

    fireEvent.change(campo(), { target: { value: "  Sin   cebolla, " } });
    await act(async () => {
      fireEvent.click(botonAgregar());
    });
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ notasRapidas: ["Extra ají", "Sin cebolla"] });
    expect(sesion.fijarConfigPos).toHaveBeenLastCalledWith(expect.objectContaining({ notasRapidas: ["Extra ají", "Sin cebolla"] }));
    expect(frasesEnPantalla()).toEqual(["Extra ají", "Sin cebolla"]);
    expect(screen.getByRole("button", { name: "Quitar «Sin cebolla»" })).toBeInTheDocument();
    expect(campo()).toHaveValue("");
    expect(screen.getByText("Guardado")).toBeInTheDocument();
    // La sugerida que ya está no se vuelve a ofrecer.
    expect(screen.queryByRole("button", { name: "Agregar «Sin cebolla»" })).not.toBeInTheDocument();
  });

  it("Enter también agrega; vacía o con puros espacios no hace nada", async () => {
    await montar();
    fireEvent.keyDown(campo(), { key: "Enter" });
    fireEvent.click(botonAgregar());
    fireEvent.change(campo(), { target: { value: "   " } });
    fireEvent.keyDown(campo(), { key: "Enter" });
    fireEvent.click(botonAgregar());
    expect(api.guardarConfigPos).not.toHaveBeenCalled();
    expect(screen.queryByText("Esa nota ya está.")).not.toBeInTheDocument();

    fireEvent.change(campo(), { target: { value: "Bien jugoso" } });
    await act(async () => {
      fireEvent.keyDown(campo(), { key: "Enter" });
    });
    expect(api.guardarConfigPos).toHaveBeenCalledTimes(1);
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ notasRapidas: ["Bien jugoso"] });
    expect(frasesEnPantalla()).toEqual(["Bien jugoso"]);
  });

  it("una repetida, sin mirar mayúsculas ni tildes, avisa y no se manda; escribir de nuevo borra el aviso", async () => {
    guardada = { ...guardada, notasRapidas: ["Extra ají"] };
    await montar();
    fireEvent.change(campo(), { target: { value: "EXTRA  AJI" } });
    fireEvent.click(botonAgregar());
    expect(within(tarjeta()).getByText("Esa nota ya está.")).toBeInTheDocument();
    expect(api.guardarConfigPos).not.toHaveBeenCalled();
    // Lo escrito queda, para corregirlo.
    expect(campo()).toHaveValue("EXTRA  AJI");

    fireEvent.change(campo(), { target: { value: "Extra ají picante" } });
    expect(screen.queryByText("Esa nota ya está.")).not.toBeInTheDocument();
  });

  it("la «×» la quita y guarda la lista sin ella; la sugerida vuelve a ofrecerse", async () => {
    guardada = { ...guardada, notasRapidas: ["Extra ají", "Sin sal", "Bien jugoso"] };
    await montar();
    expect(screen.queryByRole("button", { name: "Agregar «Sin sal»" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Quitar «Sin sal»" }));
    });
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ notasRapidas: ["Extra ají", "Bien jugoso"] });
    expect(sesion.fijarConfigPos).toHaveBeenLastCalledWith(expect.objectContaining({ notasRapidas: ["Extra ají", "Bien jugoso"] }));
    expect(frasesEnPantalla()).toEqual(["Extra ají", "Bien jugoso"]);
    expect(screen.getByRole("button", { name: "Agregar «Sin sal»" })).toBeInTheDocument();
  });

  it("las sugeridas: sólo las que faltan (sin mirar mayúsculas ni tildes) y una se suma al final con un toque", async () => {
    guardada = { ...guardada, notasRapidas: ["extra aji"] };
    await montar();
    expect(sugeridas().map((b) => b.textContent)).toEqual(NOTAS_RAPIDAS_SUGERIDAS.filter((s) => s !== "Extra ají"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Agregar «Sin sal»" }));
    });
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ notasRapidas: ["extra aji", "Sin sal"] });
    expect(frasesEnPantalla()).toEqual(["extra aji", "Sin sal"]);
    expect(screen.queryByRole("button", { name: "Agregar «Sin sal»" })).not.toBeInTheDocument();
  });

  it("con todas las sugeridas cargadas, el bloque no se dibuja", async () => {
    guardada = { ...guardada, notasRapidas: [...NOTAS_RAPIDAS_SUGERIDAS] };
    await montar();
    expect(frasesEnPantalla()).toEqual([...NOTAS_RAPIDAS_SUGERIDAS]);
    expect(screen.queryByText("Sugeridas:")).not.toBeInTheDocument();
    expect(sugeridas()).toEqual([]);
  });

  it("con 12 se apagan el campo, «Agregar» y las sugeridas, y lo dice; quitar una los vuelve a prender", async () => {
    const ONCE = Array.from({ length: 11 }, (_, i) => `Nota ${i + 1}`);
    guardada = { ...guardada, notasRapidas: ONCE };
    await montar();
    expect(screen.queryByText("Llegaste a 12, el máximo.")).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Agregar «Extra ají»" }));
    });
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ notasRapidas: [...ONCE, "Extra ají"] });
    expect(within(tarjeta()).getByText("Llegaste a 12, el máximo.")).toBeInTheDocument();
    expect(campo()).toBeDisabled();
    expect(botonAgregar()).toBeDisabled();
    expect(sugeridas().length).toBe(NOTAS_RAPIDAS_SUGERIDAS.length - 1);
    for (const b of sugeridas()) expect(b).toBeDisabled();
    // Las «×» siguen andando: es la forma de hacer lugar.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Quitar «Nota 3»" }));
    });
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ notasRapidas: [...ONCE.filter((n) => n !== "Nota 3"), "Extra ají"] });
    expect(screen.queryByText("Llegaste a 12, el máximo.")).not.toBeInTheDocument();
    expect(campo()).toBeEnabled();
    expect(botonAgregar()).toBeEnabled();
    for (const b of sugeridas()) expect(b).toBeEnabled();
  });

  it("mientras viaja dice «Guardando…»; si el servidor no la guarda, vuelve a lo guardado y lo dice en la tarjeta", async () => {
    guardada = { ...guardada, notasRapidas: ["Extra ají"] };
    let rechazar: (e: Error) => void = () => {};
    vi.mocked(api.guardarConfigPos).mockImplementationOnce(
      () =>
        new Promise((_, r) => {
          rechazar = r;
        }),
    );
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Agregar «Sin sal»" }));
    });
    // Lo tocado se ve ya, mientras viaja.
    expect(frasesEnPantalla()).toEqual(["Extra ají", "Sin sal"]);
    expect(screen.getByText("Guardando…")).toBeInTheDocument();

    await act(async () => {
      rechazar(new Error("Sin conexión"));
    });
    expect(screen.queryByText("Guardando…")).not.toBeInTheDocument();
    expect(within(tarjeta()).getByText("Sin conexión")).toBeInTheDocument();
    expect(frasesEnPantalla()).toEqual(["Extra ají"]);
    expect(screen.getByRole("button", { name: "Agregar «Sin sal»" })).toBeInTheDocument();
    expect(sesion.fijarConfigPos).not.toHaveBeenCalled();
  });

  it("dos toques seguidos: el segundo sale cuando vuelve el primero, con la lista entera", async () => {
    let soltar: () => void = () => {};
    vi.mocked(api.guardarConfigPos).mockImplementationOnce(
      (c) =>
        new Promise((r) => {
          soltar = () => r((guardada = { ...guardada, ...c }));
        }),
    );
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Agregar «Extra ají»" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Agregar «Sin sal»" }));
    });
    expect(api.guardarConfigPos).toHaveBeenCalledTimes(1);
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ notasRapidas: ["Extra ají"] });
    expect(frasesEnPantalla()).toEqual(["Extra ají", "Sin sal"]);

    await act(async () => {
      soltar();
    });
    await waitFor(() => expect(api.guardarConfigPos).toHaveBeenCalledTimes(2));
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ notasRapidas: ["Extra ají", "Sin sal"] });
    await waitFor(() =>
      expect(sesion.fijarConfigPos).toHaveBeenLastCalledWith(expect.objectContaining({ notasRapidas: ["Extra ají", "Sin sal"] })),
    );
    expect(frasesEnPantalla()).toEqual(["Extra ají", "Sin sal"]);
  });
});

/**
 * «Al tocar un plato» (9-dic, pedido de Kevin): el interruptor «Preguntar la
 * presa» de Inventario y stock pasó acá, con tres opciones y por cajero. Sólo
 * con las recetas en uso.
 */
describe("«Al tocar un plato» (9-dic)", () => {
  const RECETAS = { activas: true, elegirPresa: false, puroDoble: true };
  const opcion = (n: RegExp) => screen.getByRole("radio", { name: n });

  it("sin las recetas en uso la sección no existe", async () => {
    await montar();
    expect(screen.queryByText("Platos con receta")).not.toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Al tocar un plato" })).not.toBeInTheDocument();
  });

  it("con las recetas: tres opciones con sus textos, y de fábrica «Entra directo»", async () => {
    sesion.recetas = RECETAS;
    await montar();
    expect(screen.getByText("Platos con receta")).toBeInTheDocument();
    expect(opcion(/Entra directo/)).toHaveAttribute("aria-checked", "true");
    expect(opcion(/Pregunta la presa/)).toHaveAttribute("aria-checked", "false");
    expect(opcion(/Pregunta presa y guarnición/)).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByText("Lo más rápido: un toque y el plato entra. La presa y la guarnición se marcan después en el pedido, plato por plato."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Los platos de 1 o 2 presas abren su hoja: tocás la presa y entra. Los demás entran directo."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Todo plato con presa o guarnición abre su hoja antes de entrar. Un toque más por plato."),
    ).toBeInTheDocument();
  });

  it("un backend que no manda el dato: se deduce de la sesión (preguntar la presa prendido = «Pregunta la presa»)", async () => {
    sesion.recetas = { ...RECETAS, elegirPresa: true };
    await montar();
    expect(opcion(/Pregunta la presa/)).toHaveAttribute("aria-checked", "true");
  });

  it("el dueño elige una: se guarda sólo ésa y la sesión se entera", async () => {
    sesion.recetas = RECETAS;
    await montar();
    await act(async () => {
      fireEvent.click(opcion(/Pregunta presa y guarnición/));
    });
    expect(api.guardarConfigPos).toHaveBeenLastCalledWith({ alTocarPlato: "HOJA" });
    expect(opcion(/Pregunta presa y guarnición/)).toHaveAttribute("aria-checked", "true");
    expect(sesion.fijarConfigPos).toHaveBeenLastCalledWith(expect.objectContaining({ alTocarPlato: "HOJA" }));
  });

  it("el cajero lo cambia para él (`/pos/config/mia`) y puede volver a lo del negocio", async () => {
    sesion.permisos = [];
    sesion.recetas = RECETAS;
    let suyo: Record<string, unknown> = {};
    const mia = () => ({
      config: { vista: "TARJETAS", cobro: "APARTE", alTocarPlato: "PRESA", ...suyo },
      propios: Object.keys(suyo),
      esDelNegocio: false,
    });
    vi.mocked(api.miConfigPos).mockImplementation(async () => mia());
    vi.mocked(api.guardarMiConfigPos).mockImplementation(async (c) => {
      suyo = c.alTocarPlato === null ? {} : { ...suyo, ...c };
      return mia();
    });
    await montar();
    expect(opcion(/Pregunta la presa/)).toHaveAttribute("aria-checked", "true");
    expect(screen.queryByRole("button", { name: "Volver a lo del negocio" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(opcion(/Entra directo/));
    });
    expect(api.guardarMiConfigPos).toHaveBeenLastCalledWith({ alTocarPlato: "DIRECTO" });
    expect(api.guardarConfigPos).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Volver a lo del negocio" }));
    });
    expect(api.guardarMiConfigPos).toHaveBeenLastCalledWith({ alTocarPlato: null });
    expect(opcion(/Pregunta la presa/)).toHaveAttribute("aria-checked", "true");
  });
});

describe("«Imprimir al cobrar» por cajero (Kevin, 11-dic)", () => {
  const PRENDIDO = "Al cobrar, el papel sale automáticamente, como lo eligió el negocio en «Ticket y recibo».";
  const APAGADO = "Al cobrar no sale ningún papel. Si el cliente lo pide, imprimilo desde el recibo.";
  let suyo: Record<string, unknown>;
  /** `conClave`: un backend de antes no manda `imprimirAlCobrar`. */
  const mia = (conClave = true) => ({
    config: { vista: "TARJETAS", cobro: "APARTE", ...(conClave ? { imprimirAlCobrar: true } : {}), ...suyo },
    propios: Object.keys(suyo),
    esDelNegocio: false,
  });

  beforeEach(() => {
    suyo = {};
    vi.mocked(api.miConfigPos).mockImplementation(async () => mia());
    vi.mocked(api.guardarMiConfigPos).mockImplementation(async (c) => {
      for (const [campo, valor] of Object.entries(c)) {
        if (valor === null) delete suyo[campo];
        else suyo[campo] = valor;
      }
      return mia();
    });
  });

  it("el dueño no la ve: el papel lo decide en «Ticket y recibo»", async () => {
    await montar();
    expect(screen.queryByText("Impresión")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Imprimir al cobrar" })).not.toBeInTheDocument();
  });

  it("el cajero la ve prendida, con su detalle", async () => {
    sesion.permisos = [];
    await montar();
    expect(screen.getByText("Impresión")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Imprimir al cobrar" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(PRENDIDO)).toBeInTheDocument();
  });

  it("si el servidor no manda la clave (backend viejo) la sección no se muestra", async () => {
    sesion.permisos = [];
    vi.mocked(api.miConfigPos).mockImplementation(async () => mia(false));
    await montar();
    expect(screen.queryByText("Impresión")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Imprimir al cobrar" })).not.toBeInTheDocument();
  });

  it("apagar manda false y prender manda null (vuelve a lo del negocio)", async () => {
    sesion.permisos = [];
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Imprimir al cobrar" }));
    });
    expect(api.guardarMiConfigPos).toHaveBeenLastCalledWith({ imprimirAlCobrar: false });
    expect(api.guardarConfigPos).not.toHaveBeenCalled();
    expect(screen.getByRole("switch", { name: "Imprimir al cobrar" })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText(APAGADO)).toBeInTheDocument();
    expect(sesion.fijarConfigPos).toHaveBeenLastCalledWith(expect.objectContaining({ imprimirAlCobrar: false }));
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: "Imprimir al cobrar" }));
    });
    expect(api.guardarMiConfigPos).toHaveBeenLastCalledWith({ imprimirAlCobrar: null });
    expect(screen.getByText(PRENDIDO)).toBeInTheDocument();
  });
});
