import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Producto, RecetaVenta } from "../../types";

/**
 * El carrito del punto de venta es el mismo para los dos rubros. En la
 * farmacia la cantidad se escribe y cada renglón dice de qué lote sale; en
 * bamardev-restaurant tiene que quedar exactamente como estaba: el contador
 * con − y +, y ni una consulta de lotes.
 */

const sesion = vi.hoisted(() => ({
  rubro: "FARMACIA" as string,
  features: new Set<string>(["lotes"]),
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    negocio: { alias: "prueba" },
    usuario: { username: "cajero" },
    rubro: sesion.rubro,
    incluye: (f: string) => sesion.features.has(f),
    puede: () => true,
  }),
}));

vi.mock("../../lib/api", () => ({
  api: {
    buscarProductos: vi.fn(async () => ({ items: [], total: 0, limite: 30, offset: 0 })),
    lotesParaVender: vi.fn(),
  },
}));

import { api } from "../../lib/api";
import { ContextoVentaFarmacia, type VentaFarmacia } from "../farmacia/ventaFarmacia";
import PantallaVenta, { type ProfesionalesDelCarrito } from "./PantallaVenta";
import type { Carrito, LineaCarrito } from "./useCarrito";

function med(over: Partial<Producto>): Producto {
  return {
    id: 1,
    nombre: "Amoxicilina 500 mg",
    descripcion: null,
    codBarra: null,
    tipoProducto: "ALMACENABLE",
    precio: 1.3,
    costo: 0.42,
    stockMinimo: 10,
    habilitado: true,
    icono: null,
    categoria: null,
    unidadMedida: null,
    stockTotal: 140,
    componentes: [],
    manejaLote: true,
    ...over,
  } as Producto;
}

const amoxicilina = med({});
const barbijo = med({ id: 2, nombre: "Barbijo quirúrgico x10", manejaLote: false });

function carritoCon(productos: Producto[]): Carrito {
  const lineas = productos.map((producto) => ({ producto, cantidad: 2, enMesa: 0, nota: "" }));
  return {
    lineas,
    unidades: lineas.length * 2,
    subtotal: 0,
    total: 0,
    agregar: vi.fn(),
    setCantidad: vi.fn(),
    setAgregados: vi.fn(),
    setNota: vi.fn(),
    setEnMesa: vi.fn(),
    setConsumo: vi.fn(),
    setConsumoTodo: vi.fn(),
    quitar: vi.fn(),
    vaciar: vi.fn(),
    aDetalles: vi.fn(() => []),
  };
}

const fijarCantidad = vi.fn();
const pedirReceta = vi.fn();
const onCobrar = vi.fn();

async function montar(
  productos: Producto[],
  recetas = new Map<number, RecetaVenta>(),
  profesionales?: ProfesionalesDelCarrito,
) {
  const carrito = carritoCon(productos);
  const pantalla = (
    <PantallaVenta
      productos={productos}
      categorias={[]}
      carrito={carrito}
      onCobrar={onCobrar}
      sucursalId={917}
      profesionales={profesionales}
    />
  );
  const venta: VentaFarmacia = {
    carrito,
    agregar: vi.fn(),
    fijarCantidad,
    recetas,
    pedirReceta,
  };
  render(
    <MemoryRouter>
      {sesion.rubro === "FARMACIA" ? (
        <ContextoVentaFarmacia.Provider value={venta}>{pantalla}</ContextoVentaFarmacia.Provider>
      ) : (
        pantalla
      )}
    </MemoryRouter>,
  );
  await act(async () => {});
  return carrito;
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  sesion.rubro = "FARMACIA";
  sesion.features = new Set(["lotes"]);
  vi.mocked(api.lotesParaVender).mockResolvedValue([
    {
      productoId: 1,
      lotes: [
        {
          codigo: "AMX-2601",
          vencimiento: "2028-04-30T00:00:00.000Z",
          dias: 580,
          tramo: "LEJOS",
          cantidad: 100,
        },
      ],
    },
  ]);
});

describe("el carrito de la farmacia", () => {
  it("cada renglón dice de qué lote sale, en la sucursal de la caja", async () => {
    await montar([amoxicilina, barbijo]);
    expect(api.lotesParaVender).toHaveBeenCalledWith([1, 2], 917);
    expect((await screen.findByText(/FEFO/)).closest("li")).toHaveTextContent("FEFO · AMX-2601 · vence 04/2028");
    // El barbijo no maneja lote: no dice nada, ni "sin lote asignado".
    expect(screen.getAllByText(/FEFO/)).toHaveLength(1);
  });

  it("la cantidad se escribe: un blíster de 10 son 10 unidades", async () => {
    await montar([amoxicilina]);
    const campo = screen.getByRole("textbox", { name: "Cantidad de Amoxicilina 500 mg" });
    fireEvent.focus(campo);
    fireEvent.change(campo, { target: { value: "10" } });
    expect(fijarCantidad).toHaveBeenLastCalledWith(amoxicilina, 10);
  });

  it("sin la feature de lotes no los pide ni los muestra", async () => {
    sesion.features = new Set();
    await montar([amoxicilina]);
    expect(api.lotesParaVender).not.toHaveBeenCalled();
    expect(screen.queryByText(/FEFO/)).not.toBeInTheDocument();
  });

  it("la concentración va al lado del nombre si el nombre no la trae", async () => {
    const acido = med({ id: 3, nombre: "Ácido fólico", concentracion: "5 mg", manejaLote: false });
    await montar([acido, med({ concentracion: "500 mg" })]);
    expect(screen.getByText("5 mg")).toBeInTheDocument();
    // "Amoxicilina 500 mg" ya la trae: no se repite.
    expect(screen.queryByText("500 mg")).not.toBeInTheDocument();
  });
});

describe("la receta de un controlado", () => {
  const clonazepam = med({
    id: 14,
    nombre: "Clonazepam 2 mg",
    manejaLote: false,
    condicionVenta: "RECETA_VALORADA",
    controlado: true,
  });

  it("sin receta, el renglón lo dice y Cobrar la pide en vez de cobrar", async () => {
    await montar([clonazepam]);
    const falta = screen.getByRole("button", { name: /Falta la receta/ });
    fireEvent.click(falta);
    expect(pedirReceta).toHaveBeenCalledWith(clonazepam);

    pedirReceta.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Cobrar/ }));
    expect(pedirReceta).toHaveBeenCalledWith(clonazepam);
    expect(onCobrar).not.toHaveBeenCalled();
  });

  it("con receta, se ve de quién es, se puede corregir, y se cobra", async () => {
    await montar(
      [clonazepam],
      new Map([
        [
          14,
          {
            pacienteNombre: "Juan Pérez",
            medicoNombre: "Dra. Ana Rojas",
            medicoMatricula: "R-1234",
            recetaNumero: "V-981",
            recetaFecha: "2026-09-28",
          },
        ],
      ]),
    );
    const receta = screen.getByRole("button", { name: /Receta N° V-981 · Juan Pérez/ });
    fireEvent.click(receta);
    expect(pedirReceta).toHaveBeenCalledWith(clonazepam);

    fireEvent.click(screen.getByRole("button", { name: /Cobrar/ }));
    expect(onCobrar).toHaveBeenCalled();
  });
});

describe("el carrito de bamardev-restaurant no cambia", () => {
  it("el contador de siempre, sin campo para escribir ni lotes", async () => {
    sesion.rubro = "RESTAURANTE";
    sesion.features = new Set(["lotes", "mesa_llevar"]);
    const pollo = med({ id: 7, nombre: "1/4 Pollo", manejaLote: false });
    const carrito = await montar([pollo]);

    expect(screen.queryByRole("textbox", { name: /Cantidad de/ })).not.toBeInTheDocument();
    expect(api.lotesParaVender).not.toHaveBeenCalled();
    expect(screen.queryByText(/FEFO/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Agregar una unidad" }));
    expect(carrito.setCantidad).toHaveBeenCalledWith(7, 3);
  });

  it("el renglón dice sólo el nombre, como siempre", async () => {
    sesion.rubro = "RESTAURANTE";
    // Aunque un artículo tuviera concentración cargada, acá no se dibuja.
    await montar([med({ id: 7, nombre: "1/4 Pollo", concentracion: "x", manejaLote: false })]);
    // El renglón del carrito es el <p>; el <h3> es la tarjeta de la grilla.
    expect(screen.getByText("1/4 Pollo", { selector: "p" }).textContent).toBe("1/4 Pollo");
  });

  it("el nombre de la tarjeta reparte sus renglones parejo, sin cambiar cuántos entran (16-nov)", async () => {
    // «Leche condensada M» dejaba la M sola abajo; `text-balance` la baja con
    // la palabra de antes. Sigue con su tope de tres renglones.
    sesion.rubro = "RESTAURANTE";
    await montar([med({ id: 7, nombre: "Leche condensada M", manejaLote: false })]);
    const nombre = screen.getByText("Leche condensada M", { selector: "h3" });
    expect(nombre).toHaveClass("text-balance");
    expect(nombre).toHaveClass("line-clamp-3");
  });
});

describe("QA PER-07b: el profesional de cada línea (belleza con agenda)", () => {
  const marco = { id: 3, nombre: "Marco", precios: {}, servicioIds: [7], comisionaProductos: false };
  const nico = { id: 4, nombre: "Nico", precios: {}, servicioIds: [7], comisionaProductos: false };
  const corte = med({ id: 7, nombre: "Corte clásico", tipoProducto: "SERVICIO", manejaLote: false });
  const pomada = med({ id: 8, nombre: "Pomada", manejaLote: false });

  it("dice quién tiene la línea y se cambia tocándolo; la que no lleva no dice nada", async () => {
    sesion.rubro = "BARBERIA";
    sesion.features = new Set();
    const onCambiar = vi.fn();
    await montar([corte, pomada], undefined, {
      de: (l) =>
        l.producto.id === 7 ? { actual: 4, nombre: "Nico", opciones: [marco, nico] } : null,
      onCambiar,
    });
    const linea = screen.getByLabelText("Quién atendió Corte clásico") as HTMLSelectElement;
    expect(linea.value).toBe("4");
    expect(linea.selectedOptions[0].textContent).toBe("Nico");
    expect(Array.from(linea.options).map((o) => o.textContent)).toEqual(["sin asignar", "Marco", "Nico"]);
    expect(screen.queryByLabelText("Quién atendió Pomada")).not.toBeInTheDocument();
    fireEvent.change(linea, { target: { value: "3" } });
    expect(onCambiar).toHaveBeenCalledWith(7, 3);
    fireEvent.change(linea, { target: { value: "" } });
    expect(onCambiar).toHaveBeenLastCalledWith(7, null);
  });

  it("sin profesionales (Omar) el renglón es el de siempre", async () => {
    sesion.rubro = "RESTAURANTE";
    await montar([med({ id: 7, nombre: "1/4 Pollo", manejaLote: false })]);
    expect(screen.queryByLabelText(/Quién atendió/)).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });
});

/** El POS del restaurante con las líneas que se le pasen (el carrito es un doble). */
async function montarRestaurante(productos: Producto[], lineas: LineaCarrito[] = []) {
  sesion.rubro = "RESTAURANTE";
  sesion.features = new Set(["mesa_llevar"]);
  const carrito: Carrito = {
    ...carritoCon([]),
    lineas,
    unidades: lineas.reduce((s, l) => s + l.cantidad, 0),
  };
  render(
    <MemoryRouter>
      <PantallaVenta productos={productos} categorias={[]} carrito={carrito} onCobrar={onCobrar} />
    </MemoryRouter>,
  );
  await act(async () => {});
  return carrito;
}

const linea = (producto: Producto, cantidad: number, nota = ""): LineaCarrito => ({
  producto,
  cantidad,
  enMesa: 0,
  nota,
});

/** La card de la grilla con ese nombre (el <h3>; el <p> es el renglón del carrito). */
const card = (nombre: string) => within(screen.getByText(nombre, { selector: "h3" }).closest("li")!);

const combo = (over: Partial<Producto> = {}) =>
  med({ id: 20, nombre: "Combo familiar", tipoProducto: "COMPUESTO", stockTotal: 3, stockMinimo: 0, manejaLote: false, ...over });
const elaborado = med({ id: 21, nombre: "Sopa del día", tipoProducto: "SERVICIO", stockTotal: 0, manejaLote: false });

describe("POS-2: el combo tiene su propio stock, como en la app", () => {
  // Desde el 25-ago el backend descuenta el stock propio del combo y rechaza la
  // venta de mostrador que no alcanza. La web lo trataba como un elaborado: no
  // decía cuántos quedaban y el cobro rebotaba al confirmar.
  it("la card del combo dice cuántos quedan", async () => {
    await montarRestaurante([combo()]);
    expect(card("Combo familiar").getByText("3 disp.")).toBeInTheDocument();
  });

  it("un combo en 0 dice Agotado y la card no se puede tocar", async () => {
    const sinCombos = combo({ stockTotal: 0 });
    const carrito = await montarRestaurante([sinCombos]);
    const c = card("Combo familiar");
    // En sus tres lugares (arriba, chica en la fila, debajo del nombre): cuál
    // se ve lo decide el CSS por el ancho de la tarjeta (18-nov).
    expect(c.getAllByText("Agotado").length).toBeGreaterThan(0);
    const cuerpo = c.getByText("Combo familiar").closest("button")!;
    expect(cuerpo).toBeDisabled();
    fireEvent.click(cuerpo);
    expect(carrito.agregar).not.toHaveBeenCalled();
  });

  it("el elaborado no muestra stock ni se agota", async () => {
    // Guarda: el SERVICIO se prepara al vender, con stock 0 se sigue ofreciendo.
    const carrito = await montarRestaurante([elaborado]);
    const c = card("Sopa del día");
    expect(c.queryByText("Agotado")).not.toBeInTheDocument();
    expect(c.queryByText(/disp\./)).not.toBeInTheDocument();
    fireEvent.click(c.getByText("Sopa del día").closest("button")!);
    expect(carrito.agregar).toHaveBeenCalledWith(elaborado);
  });

  it("«N disp.» nunca se parte, y si no entra al lado del ícono baja entera a su renglón, lejos del «⋯» (2-dic)", async () => {
    // En la tarjeta angosta de 1024, 1280 y 1366 (con el menú y el carrito) se
    // partía en «69» / «disp.» y se metía debajo del «⋯».
    await montarRestaurante([combo()]);
    const disp = card("Combo familiar").getByText("3 disp.");
    expect(disp.className).toContain("whitespace-nowrap");
    // La fila del ícono deja bajar lo que no entra (el renglón de abajo ya queda debajo del «⋯»).
    expect(disp.parentElement!.className.split(" ")).toContain("flex-wrap");
  });
});

describe("vender sin stock (Configuración › Inventario y stock, 09-nov)", () => {
  // La pollería que todavía no contó sus bebidas: con el control apagado, el
  // backend marca cada artículo con stock (`vendeSinStock`) y la venta lo deja
  // pasar. La caja no puede decir "Agotado" a una gaseosa que está en la
  // heladera, ni un "-3 disp." que no significa nada.
  const coca = med({
    id: 30,
    nombre: "Coca Cola 2L",
    stockTotal: -3,
    stockMinimo: 5,
    manejaLote: false,
    vendeSinStock: true,
  });

  it("la bebida en negativo se ofrece igual, sin Agotado y sin cuántos quedan", async () => {
    const carrito = await montarRestaurante([coca]);
    const c = card("Coca Cola 2L");
    expect(c.queryByText("Agotado")).not.toBeInTheDocument();
    expect(c.queryByText(/disp\./)).not.toBeInTheDocument();
    fireEvent.click(c.getByText("Coca Cola 2L").closest("button")!);
    expect(carrito.agregar).toHaveBeenCalledWith(coca);
  });

  it("el «+» no se apaga por stock", async () => {
    await montarRestaurante([coca], [linea(coca, 12)]);
    expect(card("Coca Cola 2L").getByRole("button", { name: "Uno más" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Agregar una unidad" })).toBeEnabled();
  });
});

describe("POS-10: el «+» se apaga al llegar al stock disponible", () => {
  it("en la card y en la línea del carrito, cuando ya está todo lo que hay", async () => {
    // Antes el "+" se veía igual y el carrito ignoraba el toque en silencio:
    // el cajero tocaba y no pasaba nada, sin saber por qué.
    const dos = combo({ stockTotal: 2 });
    await montarRestaurante([dos], [linea(dos, 2)]);
    expect(card("Combo familiar").getByRole("button", { name: "Uno más" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Agregar una unidad" })).toBeDisabled();
  });

  it("con lugar todavía, los dos «+» siguen prendidos", async () => {
    const cinco = combo({ stockTotal: 5 });
    const carrito = await montarRestaurante([cinco], [linea(cinco, 2)]);
    expect(card("Combo familiar").getByRole("button", { name: "Uno más" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Agregar una unidad" }));
    expect(carrito.setCantidad).toHaveBeenCalledWith(20, 3);
  });

  it("el elaborado nunca apaga el «+»", async () => {
    await montarRestaurante([elaborado], [linea(elaborado, 30)]);
    expect(card("Sopa del día").getByRole("button", { name: "Uno más" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Agregar una unidad" })).toBeEnabled();
  });
});

describe("BUG-pos-venta-1: la nota escrita y sin confirmar no se pierde", () => {
  // La nota pasaba al carrito sólo con Enter o con el ✓. Quien escribía "sin
  // cebolla" y tocaba Cobrar directo mandaba la venta sin la nota: la pantalla
  // se desmontaba con lo escrito adentro, sin ningún aviso.
  const pollo = med({ id: 7, nombre: "1/4 Pollo", manejaLote: false });

  async function escribirNota(texto: string) {
    const carrito = await montarRestaurante([pollo], [linea(pollo, 1)]);
    fireEvent.click(screen.getByRole("button", { name: "Nota" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Nota de 1/4 Pollo" }), {
      target: { value: texto },
    });
    return carrito;
  }

  it("tocar Cobrar guarda lo escrito antes de pasar al cobro", async () => {
    const carrito = await escribirNota("sin cebolla ");
    fireEvent.click(screen.getByRole("button", { name: /Cobrar/ }));
    expect(carrito.setNota).toHaveBeenCalledWith(7, "sin cebolla");
    expect(onCobrar).toHaveBeenCalled();
    expect(vi.mocked(carrito.setNota).mock.invocationCallOrder[0]).toBeLessThan(
      onCobrar.mock.invocationCallOrder[0],
    );
  });

  it("salir del campo también la guarda", async () => {
    const carrito = await escribirNota("sin ají");
    fireEvent.blur(screen.getByRole("textbox", { name: "Nota de 1/4 Pollo" }));
    expect(carrito.setNota).toHaveBeenCalledWith(7, "sin ají");
  });

  it("cerrar la hoja del carrito (celular) también la guarda", async () => {
    const carrito = await escribirNota("bien cocido");
    fireEvent.click(screen.getByRole("button", { name: "Cerrar carrito" }));
    expect(carrito.setNota).toHaveBeenCalledWith(7, "bien cocido");
  });

  it("Enter la guarda y cierra el campo, como siempre", async () => {
    const carrito = await escribirNota("para llevar aparte");
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Nota de 1/4 Pollo" }), { key: "Enter" });
    expect(carrito.setNota).toHaveBeenCalledWith(7, "para llevar aparte");
    expect(screen.queryByRole("textbox", { name: "Nota de 1/4 Pollo" })).not.toBeInTheDocument();
  });

  it("una nota ya confirmada no se vuelve a mandar al cobrar", async () => {
    const carrito = await escribirNota("sin sal");
    fireEvent.click(screen.getByRole("button", { name: "Guardar la nota" }));
    vi.mocked(carrito.setNota).mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Cobrar/ }));
    expect(carrito.setNota).not.toHaveBeenCalled();
    expect(onCobrar).toHaveBeenCalled();
  });

  it("el campo no deja pasar del tope del servidor (2-dic: aceptaba 208 letras y rebotaba recién al cobrar)", async () => {
    await escribirNota("");
    expect((screen.getByRole("textbox", { name: "Nota de 1/4 Pollo" }) as HTMLInputElement).maxLength).toBe(200);
  });
});

describe("la nota larga de una línea (2-dic)", () => {
  it("en dos renglones, el ⚠ no se encoge y queda a la altura del primero", async () => {
    const pollo = med({ id: 7, nombre: "1/4 Pollo", manejaLote: false });
    await montarRestaurante([pollo], [linea(pollo, 1, "sin cebolla, extra ají, papas bien doradas y la salsa aparte")]);
    const nota = screen.getByRole("button", { name: "sin cebolla, extra ají, papas bien doradas y la salsa aparte" });
    expect(nota.className.split(" ")).toEqual(expect.arrayContaining(["items-start", "text-left"]));
    expect(nota.querySelector("svg")!.getAttribute("class")).toContain("shrink-0");
    // El texto, aparte del ícono: se parte en renglones sin aplastarlo.
    expect(nota.querySelector("span")).toHaveTextContent("sin cebolla, extra ají, papas bien doradas y la salsa aparte");
  });

  it("una palabra larga sin espacios se parte en cualquier lado: la línea no se estira de costado (3-dic)", async () => {
    const pollo = med({ id: 7, nombre: "1/4 Pollo", manejaLote: false });
    const larga = "sincebollaextraajipapasbiendoradaslasalsaaparteyelrefrescobienfrio";
    await montarRestaurante([pollo], [linea(pollo, 1, larga)]);
    const nota = screen.getByRole("button", { name: larga });
    // El botón nunca más ancho que la línea, y el texto con `overflow-wrap: anywhere`.
    expect(nota).toHaveClass("max-w-full");
    expect(nota.querySelector("span")).toHaveClass("min-w-0", "wrap-anywhere");
  });
});
