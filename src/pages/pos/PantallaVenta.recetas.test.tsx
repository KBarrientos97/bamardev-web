import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogoAgregados } from "../../lib/agregados/tipos";
import type { Producto } from "../../types";

/**
 * El POS con platos con receta (CONTRATO-recetas-plato §4.2): el cuarto de
 * pollo dice «Elegí la presa» y tocarlo abre su hoja; el plato sin presa que
 * elegir entra directo y se marca desde el botón de la línea, que dice lo que
 * abre («Guarnición», «Presa y guarnición»: CONTRATO-pos-rapido §5.5); lo
 * demás, como siempre. Con el ajuste apagado el POS no cambia en nada: ni un
 * rótulo, ni una clave de línea, ni un campo del pedido.
 */

const sesion = vi.hoisted(() => ({
  negocio: {} as Record<string, unknown>,
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    negocio: sesion.negocio,
    usuario: { username: "caja", permisos: [] },
    rubro: "RESTAURANTE",
    incluye: () => false,
    puede: () => true,
  }),
}));

vi.mock("../../lib/api", () => ({
  api: { productosPausados: vi.fn(async () => ({ sucursal: { id: 3, nombre: "Local" }, pausados: [] })) },
}));

import PantallaVenta from "./PantallaVenta";
import { claveDeLinea, useCarrito, type Carrito } from "./useCarrito";

const guarnicion = [
  { insumoId: 7, nombre: "Arroz", puro: true },
  { insumoId: 8, nombre: "Papa", puro: true },
  { insumoId: 9, nombre: "Fideo", puro: true },
];
const base = { tipoProducto: "SERVICIO", stockTotal: 0, stockMinimo: 0, habilitado: true, componentes: [], icono: null, categoria: null };
const cuarto = {
  ...base,
  id: 12,
  nombre: "Broaster cuarto",
  precio: 28,
  conReceta: true,
  receta: { presas: 2, partes: "POLLO_8", guarnicion, alcanza: 120 },
} as unknown as Producto;
const milanesa = {
  ...base,
  id: 13,
  nombre: "Milanesa",
  precio: 30,
  conReceta: true,
  receta: { presas: 0, partes: null, guarnicion: guarnicion.slice(0, 2), alcanza: 15 },
} as unknown as Producto;
const gaseosa = { ...base, id: 2, nombre: "Gaseosa", precio: 8, tipoProducto: "ALMACENABLE", stockTotal: 10 } as unknown as Producto;
/** Una presa del pollo en 8, y con lo que hay salen 157 (CONTRATO-pos-rapido §0: «¿puede salir también en económico?»). */
const economico = {
  ...base,
  id: 14,
  nombre: "Brasa económico",
  precio: 18,
  conReceta: true,
  receta: { presas: 1, partes: "POLLO_8", guarnicion, alcanza: 157 },
} as unknown as Producto;
const catalogo = [cuarto, milanesa, gaseosa, economico];

function conRecetas(recetas: { activas: boolean; elegirPresa: boolean; puroDoble?: boolean } | null) {
  sesion.negocio = {
    alias: "demo",
    tipoNegocio: "RESTAURANTE",
    ...(recetas ? { recetas: { puroDoble: true, ...recetas } } : {}),
  };
}

/** Configuración › Punto de venta: las notas rápidas del negocio (y lo demás que se pida). */
function conPos(pos: Record<string, unknown>) {
  sesion.negocio = { ...sesion.negocio, pos };
}

/** El ancho de la pantalla y si se maneja con el dedo, para las media queries. */
function pantalla({ ancho = 1366, dedo = false }: { ancho?: number; dedo?: boolean } = {}) {
  vi.stubGlobal("matchMedia", (q: string) => {
    // «Desde» (`min-width`) y su contrario exacto (`not all and (min-width: …)`, el carrito como hoja).
    const desde = ancho >= Number(/min-width:\s*(\d+)px/.exec(q)?.[1] ?? Infinity);
    return {
      matches: q === "(pointer: coarse)" ? dedo : q.startsWith("not all and ") ? !desde : desde,
      addEventListener: () => {},
      removeEventListener: () => {},
    };
  });
}

let carrito: Carrito;

/** El carrito de verdad (no un mock): lo que se ve es lo que se vendería. */
function Pantalla({ toppings, modificando }: { toppings?: CatalogoAgregados; modificando?: boolean }) {
  const c = useCarrito("LOCAL", catalogo, true, undefined, toppings ?? null);
  carrito = c;
  return (
    <PantallaVenta
      productos={catalogo}
      categorias={[]}
      carrito={c}
      onCobrar={() => {}}
      sucursalId={3}
      catalogoAgregados={toppings ?? null}
      modificacion={
        modificando ? { titulo: "Cambio de V-000001", resumen: null, etiqueta: "Continuar", vacio: "Sin nada" } : undefined
      }
    />
  );
}

async function montar(props: { toppings?: CatalogoAgregados; modificando?: boolean } = {}) {
  render(
    <MemoryRouter>
      <Pantalla {...props} />
    </MemoryRouter>,
  );
  await act(async () => {});
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  conRecetas({ activas: true, elegirPresa: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const tarjeta = (nombre: string) => screen.getByRole("heading", { name: nombre }).closest("li")!;
const tocar = (nombre: string) => fireEvent.click(within(tarjeta(nombre)).getAllByRole("button")[0]);
const filaDelCarrito = (nombre: string) =>
  screen.getAllByRole("listitem").find((li) => within(li).queryByText(/c\/u/) && within(li).queryByText(nombre))!;
/** El botón de la línea que abre la hoja del plato (antes «Cambiar»). */
const botonesDeArmar = () => screen.queryAllByRole("button", { name: /^(Presa y guarnición|Presa|Guarnición) de |^Cambiar/ });

describe("la grilla con platos con receta", () => {
  it("el cuarto dice «Elegí la presa»; el plato sin presa que elegir, no; y todos dicen «N disp.», en ámbar si son pocos", async () => {
    await montar();
    expect(within(tarjeta("Broaster cuarto")).getByText("Elegí la presa")).toBeInTheDocument();
    // Hasta el 1-dic sólo con 20 o menos: el cuarto, con 120, no decía nada.
    expect(within(tarjeta("Broaster cuarto")).getByText("120 disp.").className).toContain("bg-primary-50");
    expect(within(tarjeta("Milanesa")).queryByText("Elegí la presa")).not.toBeInTheDocument();
    expect(within(tarjeta("Milanesa")).getByText("15 disp.").className).toContain("bg-warning-bg");
    expect(within(tarjeta("Gaseosa")).queryByText("Elegí la presa")).not.toBeInTheDocument();
    expect(screen.queryByText(/Agotado/)).not.toBeInTheDocument();
  });

  it("tocar el cuarto abre la hoja; tocar la presa lo agrega con su armado y la cierra", async () => {
    await montar();
    tocar("Broaster cuarto");
    const hoja = screen.getByRole("dialog", { name: "Broaster cuarto" });
    fireEvent.click(within(hoja).getByRole("button", { name: "Pierna (pierna y contra)" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas).toHaveLength(1);
    expect(carrito.lineas[0].armado).toEqual({ piezas: { pierna: 1, contra: 1 } });
    expect(within(filaDelCarrito("Broaster cuarto")).getByText("+ Pierna y contra")).toBeInTheDocument();
    expect(carrito.aDetalles()).toEqual([
      { productoId: 12, cantidad: 1, precio: 28, consumo: "MESA", armado: { piezas: { pierna: 1, contra: 1 } } },
    ]);
  });

  it("dos presas distintas son dos líneas; la misma otra vez suma a la suya", async () => {
    await montar();
    for (const presa of ["Ala (pecho y ala)", "Pierna (pierna y contra)", "Ala (pecho y ala)"]) {
      tocar("Broaster cuarto");
      fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: presa }));
    }
    expect(carrito.lineas.map((l) => [l.armado?.piezas, l.cantidad])).toEqual([
      [{ ala: 1, pecho: 1 }, 2],
      [{ pierna: 1, contra: 1 }, 1],
    ]);
    expect(carrito.total).toBe(84);
    // La tarjeta suma las dos líneas.
    expect(within(tarjeta("Broaster cuarto")).getByText("3")).toBeInTheDocument();
  });

  it("el plato sin presa que elegir entra directo; «Guarnición» abre su hoja y «+ Sin papa» queda en la línea", async () => {
    await montar();
    tocar("Milanesa");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas[0].armado).toBeUndefined();
    // Dice lo que abre: la milanesa no tiene presa, sólo guarnición.
    expect(within(filaDelCarrito("Milanesa")).getByRole("button", { name: "Guarnición de Milanesa" })).toHaveTextContent(/^Guarnición$/);
    fireEvent.click(within(filaDelCarrito("Milanesa")).getByRole("button", { name: "Guarnición de Milanesa" }));
    const hoja = screen.getByRole("dialog", { name: "Milanesa" });
    expect(within(hoja).getByText(/marcá lo que cambió/)).toBeInTheDocument();
    expect(within(hoja).queryByText("Presa")).not.toBeInTheDocument();
    fireEvent.click(within(hoja).getByRole("button", { name: "Papa" }));
    fireEvent.click(within(hoja).getByRole("button", { name: "Guardar cambios" }));
    expect(carrito.lineas).toHaveLength(1);
    expect(carrito.lineas[0].armado).toEqual({ sin: [8] });
    expect(within(filaDelCarrito("Milanesa")).getByText("+ Sin papa")).toBeInTheDocument();
  });

  it("tocar lo elegido en la línea reabre la hoja para cambiar la presa", async () => {
    await montar();
    tocar("Broaster cuarto");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Pierna (pierna y contra)" }));
    fireEvent.click(screen.getByRole("button", { name: "Cambiar la presa o la guarnición de Broaster cuarto" }));
    const hoja = screen.getByRole("dialog", { name: "Broaster cuarto" });
    fireEvent.click(within(hoja).getByRole("button", { name: "Ala (pecho y ala)" }));
    // Al editar, la presa sólo se marca.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(within(hoja).getByRole("button", { name: "Guardar cambios" }));
    expect(carrito.lineas).toHaveLength(1);
    expect(carrito.lineas[0].armado).toEqual({ piezas: { ala: 1, pecho: 1 } });
  });

  it("sin preguntar la presa (ajuste) el cuarto entra directo, y la línea trae «Presa y guarnición»", async () => {
    conRecetas({ activas: true, elegirPresa: false });
    await montar();
    expect(screen.queryByText("Elegí la presa")).not.toBeInTheDocument();
    tocar("Broaster cuarto");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas).toHaveLength(1);
    expect(
      within(filaDelCarrito("Broaster cuarto")).getByRole("button", { name: "Presa y guarnición de Broaster cuarto" }),
    ).toBeInTheDocument();
  });

  it("un plato con toppings abre la hoja de toppings de siempre, no la de la presa", async () => {
    const toppings: CatalogoAgregados = {
      activo: true,
      grupos: [
        {
          id: 70,
          nombre: "Salsas",
          incluidos: 1,
          precioExtra: null,
          maximo: null,
          opciones: [{ productoId: 2, nombre: "Gaseosa", precio: 8, icono: null }],
        },
      ],
      productos: [{ productoId: 12, grupos: [{ grupoId: 70, incluidos: 1 }] }],
    };
    await montar({ toppings });
    expect(within(tarjeta("Broaster cuarto")).getByText("Incluye 1 salsa")).toBeInTheDocument();
    tocar("Broaster cuarto");
    expect(screen.getByRole("dialog", { name: /Toppings de Broaster cuarto/ })).toBeInTheDocument();
  });

  it("modificando una venta ya cobrada, el plato entra directo, como siempre", async () => {
    await montar({ modificando: true });
    expect(screen.queryByText("Elegí la presa")).not.toBeInTheDocument();
    tocar("Broaster cuarto");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas[0].armado).toBeUndefined();
    expect(botonesDeArmar()).toEqual([]);
  });
});

describe("con el ajuste apagado el POS es el de siempre", () => {
  for (const [caso, recetas] of [
    ["apagado", { activas: false, elegirPresa: true }],
    ["un backend que no manda el ajuste", null],
  ] as const) {
    it(`${caso}: sin rótulos, tocar suma directo, la clave es el id y el pedido no lleva armado`, async () => {
      conRecetas(recetas);
      await montar();
      expect(screen.queryByText("Elegí la presa")).not.toBeInTheDocument();
      // La gaseosa dice su stock como siempre; los platos, nada.
      expect(within(tarjeta("Milanesa")).queryByText(/disp\./)).not.toBeInTheDocument();
      expect(within(tarjeta("Brasa económico")).queryByText(/disp\./)).not.toBeInTheDocument();
      expect(within(tarjeta("Gaseosa")).getByText("10 disp.")).toBeInTheDocument();
      tocar("Broaster cuarto");
      tocar("Milanesa");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(carrito.lineas.map((l) => claveDeLinea(l))).toEqual([12, 13]);
      expect(botonesDeArmar()).toEqual([]);
      // Ni siquiera un `armado: undefined`: el pedido es byte por byte el de antes.
      expect(carrito.aDetalles()).toStrictEqual([
        { productoId: 12, cantidad: 1, precio: 28, consumo: "MESA" },
        { productoId: 13, cantidad: 1, precio: 30, consumo: "MESA" },
      ]);
      expect(sessionStorage.getItem("bamar.carrito.LOCAL")).not.toContain("armado");
    });
  }
});

describe("el punto de venta rápido: la presa a pedido y las notas rápidas (CONTRATO-pos-rapido §5.5)", () => {
  const NOTAS = ["Extra ají", "Sin ají", "Para compartir"];
  const filaEconomico = () => filaDelCarrito("Brasa económico");
  /** Abre la nota de la línea («+ Nota») y escribe en ella, sin salir del campo. */
  function escribirNota(nombre: string, texto: string) {
    fireEvent.click(within(filaDelCarrito(nombre)).getByRole("button", { name: "Nota" }));
    fireEvent.change(within(filaDelCarrito(nombre)).getByRole("textbox", { name: `Nota de ${nombre}` }), {
      target: { value: texto },
    });
  }

  beforeEach(() => {
    // Lo de fábrica: el plato entra con un toque.
    conRecetas({ activas: true, elegirPresa: false });
  });

  it("con el ajuste apagado, «Brasa económico» entra directo y su línea trae «Presa y guarnición», con su ícono", async () => {
    await montar();
    expect(within(tarjeta("Brasa económico")).queryByText("Elegí la presa")).not.toBeInTheDocument();
    tocar("Brasa económico");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas).toHaveLength(1);
    const boton = within(filaEconomico()).getByRole("button", { name: "Presa y guarnición de Brasa económico" });
    expect(boton).toHaveTextContent(/^Presa y guarnición$/);
    expect(boton.querySelector("svg")).not.toBeNull();
    // El mismo borde punteado verde que tenía «Cambiar».
    expect(boton.className).toContain("border-dashed");
    expect(boton.className).toContain("border-primary");
  });

  it("desde la hoja se marca «Pierna» + «Extra ají»: la línea queda con «+ Pierna» y la nota, y así viaja", async () => {
    conPos({ notasRapidas: NOTAS });
    await montar();
    tocar("Brasa económico");
    fireEvent.click(within(filaEconomico()).getByRole("button", { name: "Presa y guarnición de Brasa económico" }));
    const hoja = screen.getByRole("dialog", { name: "Brasa económico" });
    expect(within(hoja).getByText("Sólo si el cliente pidió una")).toBeInTheDocument();
    fireEvent.click(within(hoja).getByRole("button", { name: "Pierna" }));
    fireEvent.click(within(hoja).getByRole("button", { name: "Extra ají" }));
    expect(within(hoja).getByRole("textbox", { name: "Nota para la cocina" })).toHaveValue("Extra ají");
    fireEvent.click(within(hoja).getByRole("button", { name: "Guardar cambios" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas).toHaveLength(1);
    expect(carrito.lineas[0]).toMatchObject({ armado: { piezas: { pierna: 1 } }, nota: "Extra ají" });
    expect(within(filaEconomico()).getByText("+ Pierna")).toBeInTheDocument();
    expect(within(filaEconomico()).getByText("Extra ají")).toBeInTheDocument();
    expect(carrito.aDetalles()).toEqual([
      { productoId: 14, cantidad: 1, precio: 18, consumo: "MESA", nota: "Extra ají", armado: { piezas: { pierna: 1 } } },
    ]);
  });

  it("la hoja trae lo que el cajero estaba escribiendo en la nota, y cancelarla no lo pierde", async () => {
    conPos({ notasRapidas: NOTAS });
    await montar();
    tocar("Brasa económico");
    escribirNota("Brasa económico", "sin cebolla ");
    fireEvent.click(within(filaEconomico()).getByRole("button", { name: "Presa y guarnición de Brasa económico" }));
    const hoja = screen.getByRole("dialog", { name: "Brasa económico" });
    expect(within(hoja).getByRole("textbox", { name: "Nota para la cocina" })).toHaveValue("sin cebolla");
    fireEvent.click(within(hoja).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas[0].nota).toBe("sin cebolla");
    expect(within(filaEconomico()).getByText("sin cebolla")).toBeInTheDocument();
  });

  it("la trampa del campo abierto: abrir la hoja lo cierra, y salir de él ya no pisa la nota guardada desde la hoja", async () => {
    conPos({ notasRapidas: NOTAS });
    await montar();
    tocar("Brasa económico");
    escribirNota("Brasa económico", "sin cebolla");
    fireEvent.click(within(filaEconomico()).getByRole("button", { name: "Presa y guarnición de Brasa económico" }));
    const hoja = screen.getByRole("dialog", { name: "Brasa económico" });
    // Sólo la nota: la línea no cambia de clave, así que la fila NO se vuelve a montar.
    fireEvent.click(within(hoja).getByRole("button", { name: "Extra ají" }));
    fireEvent.click(within(hoja).getByRole("button", { name: "Guardar cambios" }));
    expect(carrito.lineas[0].nota).toBe("sin cebolla, Extra ají");
    // Con el campo de la fila abierto detrás, con «sin cebolla», salir de él
    // (`onBlur` guarda) pisaba lo que se acababa de guardar desde la hoja.
    for (const campo of screen.queryAllByRole("textbox", { name: "Nota de Brasa económico" })) fireEvent.blur(campo);
    expect(carrito.lineas[0].nota).toBe("sin cebolla, Extra ají");
    expect(screen.queryByRole("textbox", { name: "Nota de Brasa económico" })).not.toBeInTheDocument();
    expect(within(filaEconomico()).getByText("sin cebolla, Extra ají")).toBeInTheDocument();
  });

  it("si al marcar la presa la línea se junta con otra que ya tenía nota, quedan las dos notas", async () => {
    conPos({ notasRapidas: NOTAS });
    await montar();
    // Una con «Pierna» y «sin sal»…
    tocar("Brasa económico");
    fireEvent.click(within(filaEconomico()).getByRole("button", { name: "Presa y guarnición de Brasa económico" }));
    let hoja = screen.getByRole("dialog", { name: "Brasa económico" });
    fireEvent.click(within(hoja).getByRole("button", { name: "Pierna" }));
    fireEvent.change(within(hoja).getByRole("textbox", { name: "Nota para la cocina" }), { target: { value: "sin sal" } });
    fireEvent.click(within(hoja).getByRole("button", { name: "Guardar cambios" }));
    // …y otra que entra directo; desde su hoja, «Extra ají» y «Pierna» en el mismo «Guardar cambios».
    tocar("Brasa económico");
    expect(carrito.lineas).toHaveLength(2);
    const sinPresa = screen
      .getAllByRole("listitem")
      .find((li) => within(li).queryByText(/c\/u/) && within(li).queryByText("Brasa económico") && !within(li).queryByText("+ Pierna"))!;
    fireEvent.click(within(sinPresa).getByRole("button", { name: "Presa y guarnición de Brasa económico" }));
    hoja = screen.getByRole("dialog", { name: "Brasa económico" });
    fireEvent.click(within(hoja).getByRole("button", { name: "Extra ají" }));
    fireEvent.click(within(hoja).getByRole("button", { name: "Pierna" }));
    fireEvent.click(within(hoja).getByRole("button", { name: "Guardar cambios" }));
    expect(carrito.lineas).toHaveLength(1);
    expect(carrito.lineas[0]).toMatchObject({ cantidad: 2, armado: { piezas: { pierna: 1 } }, nota: "sin sal, Extra ají" });
    expect(within(filaEconomico()).getByText("sin sal, Extra ají")).toBeInTheDocument();
  });

  it("en una línea sin receta, los atajos van debajo del campo: cambian la nota y la guardan sin cerrarlo", async () => {
    conPos({ notasRapidas: NOTAS });
    await montar();
    tocar("Gaseosa");
    // Con el campo cerrado no hay atajos: la línea se ve como siempre.
    expect(within(filaDelCarrito("Gaseosa")).queryByRole("group", { name: "Notas rápidas" })).not.toBeInTheDocument();
    escribirNota("Gaseosa", "bien fría");
    const campo = within(filaDelCarrito("Gaseosa")).getByRole("textbox", { name: "Nota de Gaseosa" });
    // Con mouse, el campo toma el foco como siempre.
    expect(campo).toHaveFocus();
    const atajos = within(filaDelCarrito("Gaseosa")).getByRole("group", { name: "Notas rápidas" });
    // Debajo del campo, no en su lugar.
    expect(campo.compareDocumentPosition(atajos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(atajos).getByRole("button", { name: "Para compartir" }));
    expect(campo).toHaveValue("bien fría, Para compartir");
    expect(carrito.lineas[0].nota).toBe("bien fría, Para compartir");
    // Sigue abierto: es el mismo campo, y Cobrar ya lleva la nota.
    expect(within(filaDelCarrito("Gaseosa")).getByRole("textbox", { name: "Nota de Gaseosa" })).toBe(campo);
    expect(carrito.aDetalles()).toEqual([
      { productoId: 2, cantidad: 1, precio: 8, consumo: "MESA", nota: "bien fría, Para compartir" },
    ]);
    // Tocarlo otra vez lo saca y deja lo escrito a mano.
    fireEvent.click(within(atajos).getByRole("button", { name: "Para compartir" }));
    expect(carrito.lineas[0].nota).toBe("bien fría");
    expect(within(atajos).getByRole("button", { name: "Para compartir" })).toHaveAttribute("aria-pressed", "false");
  });

  it("sin notas rápidas configuradas no hay pastillas: la nota es la de siempre, con su foco", async () => {
    await montar();
    tocar("Gaseosa");
    escribirNota("Gaseosa", "bien fría");
    const campo = within(filaDelCarrito("Gaseosa")).getByRole("textbox", { name: "Nota de Gaseosa" });
    expect(campo).toHaveFocus();
    expect(screen.queryByRole("group", { name: "Notas rápidas" })).not.toBeInTheDocument();
    // El campo y su ✓ son lo último de la fila, como antes.
    expect(campo.closest("li")!.lastElementChild).toBe(campo.parentElement);
  });

  it("con el dedo y notas rápidas, el campo no toma el foco: el teclado taparía los atajos", async () => {
    pantalla({ ancho: 390, dedo: true });
    conPos({ notasRapidas: NOTAS });
    await montar();
    tocar("Gaseosa");
    fireEvent.click(within(filaDelCarrito("Gaseosa")).getByRole("button", { name: "Nota" }));
    expect(within(filaDelCarrito("Gaseosa")).getByRole("textbox", { name: "Nota de Gaseosa" })).not.toHaveFocus();
    expect(within(filaDelCarrito("Gaseosa")).getByRole("group", { name: "Notas rápidas" })).toBeInTheDocument();
  });

  it("con el dedo y sin notas rápidas, el foco de siempre", async () => {
    pantalla({ ancho: 390, dedo: true });
    await montar();
    tocar("Gaseosa");
    fireEvent.click(within(filaDelCarrito("Gaseosa")).getByRole("button", { name: "Nota" }));
    expect(within(filaDelCarrito("Gaseosa")).getByRole("textbox", { name: "Nota de Gaseosa" })).toHaveFocus();
  });
});

describe("«N disp.» del plato, siempre que algo se cuente (CONTRATO-pos-rapido §5.5 y §5.6)", () => {
  beforeEach(() => {
    conRecetas({ activas: true, elegirPresa: false });
  });

  it("«157 disp.» en la tarjeta, en el verde suave del stock que sobra", async () => {
    await montar();
    const disp = within(tarjeta("Brasa económico")).getByText("157 disp.");
    expect(disp.className).toContain("bg-primary-50");
    expect(disp.className).toContain("text-primary-700");
    expect(disp.className).not.toContain("bg-warning-bg");
  });

  it("y en la fila de las columnas, que no crece al tocarla; con pocos, en ámbar", async () => {
    pantalla();
    conPos({ vista: "COLUMNAS" });
    await montar();
    const fila = (nombre: string) => screen.getByRole("button", { name: nombre }).closest("li")!;
    expect(screen.queryByRole("heading", { name: "Brasa económico" })).not.toBeInTheDocument();
    const disp = within(fila("Brasa económico")).getByText("157 disp.");
    expect(disp.className).toContain("bg-primary-50");
    expect(disp.className).toContain("text-primary-700");
    expect(within(fila("Milanesa")).getByText("15 disp.").className).toContain("bg-warning-bg");
    // Viene del catálogo, no del carrito: tocarla no le suma ni le saca el renglón.
    fireEvent.click(screen.getByRole("button", { name: "Brasa económico" }));
    expect(carrito.lineas).toHaveLength(1);
    expect(within(fila("Brasa económico")).getByText("157 disp.")).toBeInTheDocument();
    expect(fila("Brasa económico").children).toHaveLength(1);
  });
});

describe("la lista por categoría del celular (2-dic): la presa y «N disp.», como en la de la compu", () => {
  it("el cuarto dice «Elegí la presa» y «120 disp.»; tocarlo abre su hoja y entra con su armado; la cantidad, debajo del precio", async () => {
    pantalla({ ancho: 390, dedo: true });
    conPos({ vista: "COLUMNAS" });
    await montar();
    const fila = (nombre: string) => screen.getByRole("button", { name: nombre }).closest("li")!;
    // La lista y no las tarjetas, con la fila del celular.
    expect(screen.queryByRole("heading", { name: "Broaster cuarto" })).not.toBeInTheDocument();
    expect(fila("Broaster cuarto").firstElementChild!.className).toContain("min-h-[3.625rem]");
    expect(within(fila("Broaster cuarto")).getByText("Elegí la presa")).toBeInTheDocument();
    expect(within(fila("Broaster cuarto")).getByText("120 disp.").className).toContain("bg-primary-50");
    expect(within(fila("Milanesa")).getByText("15 disp.").className).toContain("bg-warning-bg");

    fireEvent.click(screen.getByRole("button", { name: "Broaster cuarto" }));
    const hoja = screen.getByRole("dialog", { name: "Broaster cuarto" });
    fireEvent.click(within(hoja).getByRole("button", { name: "Pierna (pierna y contra)" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas).toHaveLength(1);
    expect(carrito.lineas[0].armado).toEqual({ piezas: { pierna: 1, contra: 1 } });
    // En el carrito: la cantidad con su «−» debajo del precio, y «N disp.» sigue (viene del catálogo).
    const menos = within(fila("Broaster cuarto")).getByRole("button", { name: "Quitar Broaster cuarto del pedido" });
    expect(menos.parentElement!.parentElement).toBe(within(fila("Broaster cuarto")).getByText("Bs 28,00", { exact: false }).parentElement);
    expect(within(fila("Broaster cuarto")).getByText("120 disp.")).toBeInTheDocument();
  });
});

describe("«Al tocar un plato» (Configuración › Punto de venta, pedido de Kevin, 9-dic)", () => {
  it("«Entra directo»: ni el cuarto ni la milanesa abren nada, y no dice «Elegí la presa»", async () => {
    // Aunque la sesión de las recetas siga diciendo que pregunta la presa (un backend viejo): manda lo nuevo.
    conRecetas({ activas: true, elegirPresa: true });
    conPos({ alTocarPlato: "DIRECTO" });
    await montar();
    expect(screen.queryByText("Elegí la presa")).not.toBeInTheDocument();
    tocar("Broaster cuarto");
    tocar("Milanesa");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas).toHaveLength(2);
  });

  it("«Pregunta la presa»: el cuarto abre su hoja y la milanesa entra directo", async () => {
    conRecetas({ activas: true, elegirPresa: false });
    conPos({ alTocarPlato: "PRESA" });
    await montar();
    expect(within(tarjeta("Broaster cuarto")).getByText("Elegí la presa")).toBeInTheDocument();
    tocar("Milanesa");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    tocar("Broaster cuarto");
    expect(screen.getByRole("dialog", { name: "Broaster cuarto" })).toBeInTheDocument();
  });

  it("«Pregunta presa y guarnición»: también la milanesa abre su hoja, con «Agregar al pedido» y sin presa", async () => {
    conRecetas({ activas: true, elegirPresa: false });
    conPos({ alTocarPlato: "HOJA" });
    await montar();
    // «Elegí la presa» sólo donde la hoja tiene presa que elegir.
    expect(within(tarjeta("Broaster cuarto")).getByText("Elegí la presa")).toBeInTheDocument();
    expect(within(tarjeta("Milanesa")).queryByText("Elegí la presa")).not.toBeInTheDocument();
    expect(within(tarjeta("Gaseosa")).queryByText("Elegí la presa")).not.toBeInTheDocument();
    tocar("Milanesa");
    const hoja = screen.getByRole("dialog", { name: "Milanesa" });
    expect(within(hoja).queryByText("Presa")).not.toBeInTheDocument();
    fireEvent.click(within(hoja).getByRole("button", { name: "Papa" }));
    fireEvent.click(within(hoja).getByRole("button", { name: "Agregar al pedido" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas).toHaveLength(1);
    expect(carrito.lineas[0].armado).toEqual({ sin: [8] });
    // La gaseosa (sin receta) sigue entrando directo.
    tocar("Gaseosa");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("sin el dato (un backend viejo) se deduce de la sesión: con la presa prendida, «pregunta la presa»", async () => {
    conRecetas({ activas: true, elegirPresa: true });
    await montar();
    tocar("Broaster cuarto");
    expect(screen.getByRole("dialog", { name: "Broaster cuarto" })).toBeInTheDocument();
  });

  it("editar una línea de 3 platos abre la hoja plato por plato y guarda una línea por combinación", async () => {
    conRecetas({ activas: true, elegirPresa: false });
    conPos({ alTocarPlato: "DIRECTO" });
    await montar();
    for (let i = 0; i < 3; i++) tocar("Broaster cuarto");
    expect(carrito.lineas).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Presa y guarnición de Broaster cuarto" }));
    fireEvent.click(screen.getByRole("button", { name: "Plato 1: Pierna (pierna y contra)" }));
    fireEvent.click(screen.getByRole("button", { name: "Plato 3: Fideo" }));
    fireEvent.click(screen.getByRole("button", { name: "Guardar los 3 platos" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(carrito.lineas.map((l) => [l.cantidad, l.armado ?? null])).toEqual([
      [1, { piezas: { pierna: 1, contra: 1 } }],
      [1, null],
      [1, { sin: [9] }],
    ]);
    expect(carrito.total).toBe(84);
  });
});
