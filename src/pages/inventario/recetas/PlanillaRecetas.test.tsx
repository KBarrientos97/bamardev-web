import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { costoCantidad, costoRenglon } from "../../../lib/recetas/calculo";
import type {
  GrupoReceta,
  GuardarRecetaInput,
  InsumoReceta,
  LineaRecetaPlato,
  RecetaPlato,
} from "../../../lib/recetas/tipos";
import type { PlatoDePlanilla } from "./PlanillaRecetas";

/**
 * La «Planilla de recetas» (CONTRATO-planilla-recetas, 28-nov): elegir hasta 8
 * platos, la tabla con sus partes, el costo de cada plato al pie, agregar y
 * quitar filas, el «puro» de cada fila, lo que no deja guardar y «Guardar», que
 * manda sólo los platos que cambiaron, uno detrás de otro.
 */

// Un Modal ancho con una tabla entera adentro: con la máquina cargada, los 5 s de fábrica no alcanzan.
vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  recetas: { activas: true, elegirPresa: false, puroDoble: true },
  /** Las secciones que puede abrir: «insumos» es la que pide «Cargar un insumo nuevo». */
  secciones: ["insumos"] as string[],
}));

vi.mock("../../../store/AuthContext", () => ({
  useAuth: () => ({
    negocio: { tipoNegocio: "RESTAURANTE", recetas: sesion.recetas },
    puede: (s: string) => sesion.secciones.includes(s),
  }),
}));

vi.mock("../../../lib/recetas/api", () => ({
  apiRecetas: { receta: vi.fn(), insumos: vi.fn(), guardar: vi.fn() },
}));

import { apiRecetas } from "../../../lib/recetas/api";
import PlanillaRecetas from "./PlanillaRecetas";

// El rinde y lo que cuesta cada porción: los mismos números del test del editor.
const INSUMOS: InsumoReceta[] = [
  { id: 1, nombre: "Aceite", unidad: "Litro", porcionNombre: "porción", rindeCantidad: 20, rindePorciones: 500, configurado: true, seCuenta: false, partes: null, costoPorcion: 0.62 },
  { id: 2, nombre: "Arroz", unidad: "Kilogramo", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 12, configurado: true, seCuenta: false, partes: null, costoPorcion: 0.525 },
  { id: 3, nombre: "Papa", unidad: "Kilogramo", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 4, configurado: true, seCuenta: false, partes: null, costoPorcion: 0.8 },
  { id: 4, nombre: "Plátano", unidad: "Unidad", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 2, configurado: true, seCuenta: false, partes: null, costoPorcion: 1.25 },
  { id: 5, nombre: "Pollo para brasa", unidad: "Unidad", porcionNombre: "presa", rindeCantidad: 1, rindePorciones: 8, configurado: true, seCuenta: true, partes: "POLLO_8", costoPorcion: 4.6125 },
  { id: 6, nombre: "Yuca", unidad: "Kilogramo", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 6, configurado: true, seCuenta: false, partes: null, costoPorcion: null },
  { id: 7, nombre: "Comino", unidad: "Kilogramo", porcionNombre: null, rindeCantidad: null, rindePorciones: null, configurado: false, seCuenta: false, partes: null, costoPorcion: null },
];

function linea(insumoId: number, grupo: GrupoReceta, porciones: number, puro = false): LineaRecetaPlato {
  const i = INSUMOS.find((x) => x.id === insumoId)!;
  return {
    insumoId,
    nombre: i.nombre,
    grupo,
    porciones,
    puro,
    porcionNombre: i.porcionNombre,
    unidad: i.unidad,
    rindeCantidad: i.rindeCantidad,
    rindePorciones: i.rindePorciones,
    partes: i.partes,
    seCuenta: i.seCuenta,
    costoPorcion: i.costoPorcion,
    costo: costoRenglon(i.costoPorcion, porciones),
  };
}

function receta(platoId: number, nombre: string, precio: number, lineas: LineaRecetaPlato[], conReceta = true): RecetaPlato {
  return {
    platoId,
    nombre,
    precio,
    conReceta,
    lineas,
    costo: 0,
    costoMinimo: 0,
    costoMaximo: 0,
    alcanza: null,
    limite: null,
    sinCosto: [],
  };
}

/** El cuarto: aceite; arroz y papa (las dos pueden ir «puro») y plátano; dos presas. Cuesta Bs 12,43. */
const CUARTO = receta(12, "Brasa cuarto", 28, [
  linea(1, "FIJO", 1),
  linea(2, "GUARNICION", 1, true),
  linea(3, "GUARNICION", 1, true),
  linea(4, "GUARNICION", 1),
  linea(5, "PRESA", 2),
]);
/** El medio: el doble de todo, la papa sin «puro», sin plátano y cuatro presas. Cuesta Bs 22,34. */
const MEDIO = receta(13, "Brasa medio", 50, [
  linea(1, "FIJO", 2),
  linea(2, "GUARNICION", 2, true),
  linea(3, "GUARNICION", 2),
  linea(5, "PRESA", 4),
]);
/** Un plato que todavía no tiene receta. */
const ALITAS = receta(40, "Alitas", 30, [], false);
const RECETAS: Record<number, RecetaPlato> = { 12: CUARTO, 13: MEDIO, 40: ALITAS };

const PLATOS: PlatoDePlanilla[] = [
  { id: 12, nombre: "Brasa cuarto", conReceta: true },
  { id: 13, nombre: "Brasa medio", conReceta: true },
  { id: 14, nombre: "Brasa entero", conReceta: true },
  { id: 40, nombre: "Alitas", conReceta: false },
];

/** Lo que devuelve el PUT: la receta guardada, como la manda el backend. */
function guardada(platoId: number, input: GuardarRecetaInput): RecetaPlato {
  return {
    ...RECETAS[platoId],
    conReceta: input.conReceta,
    lineas: input.lineas.map((l) => linea(l.insumoId, l.grupo, l.porciones, l.puro)),
  };
}

/** Sin `costos.ver`: la receta llega sin plata. */
const sinPlata = (r: RecetaPlato): RecetaPlato => ({
  ...r,
  lineas: r.lineas.map((l) => ({ ...l, costoPorcion: null, costo: null })),
  costo: null,
  costoMinimo: null,
  costoMaximo: null,
});

function Ubicacion() {
  const l = useLocation();
  return <p>ahora en {l.pathname}</p>;
}

function montar(platos: PlatoDePlanilla[] = PLATOS) {
  const onClose = vi.fn();
  const onGuardadas = vi.fn();
  render(
    <MemoryRouter initialEntries={["/inventario/costos-platos"]}>
      <Routes>
        <Route
          path="/inventario/costos-platos"
          element={<PlanillaRecetas platos={platos} onClose={onClose} onGuardadas={onGuardadas} />}
        />
        <Route path="/inventario/insumos" element={<Ubicacion />} />
      </Routes>
    </MemoryRouter>,
  );
  return { onClose, onGuardadas };
}

const grupoDePlatos = () => screen.getByRole("group", { name: "Platos para la planilla" });
const chip = (nombre: string | RegExp) => within(grupoDePlatos()).getByRole("button", { name: nombre });

/** Elige los platos (en ese orden) y abre la planilla. */
async function abrir(nombres: (string | RegExp)[]) {
  for (const n of nombres) fireEvent.click(chip(n));
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Ver la planilla" }));
  });
  await screen.findByRole("table", { name: "Planilla de recetas" });
}

const tabla = () => screen.getByRole("table", { name: "Planilla de recetas" });
const celda = (insumo: string, plato: string, presas = false) =>
  screen.getByRole("textbox", { name: `${presas ? "Presas" : "Porciones"} de ${insumo} en ${plato}` });
const filaDe = (insumo: string) => screen.getByText(insumo, { selector: "tbody th p" }).closest("tr")!;
const parte = (titulo: string) => screen.getByText(titulo).closest("tbody")!;
const encabezados = () => Array.from(tabla().querySelectorAll("thead th")).map((th) => th.textContent);
const encabezadoDe = (plato: string) => screen.getByText(plato, { selector: "thead th span" }).closest("th")!;
const nombresDeFilas = () =>
  Array.from(tabla().querySelectorAll("tbody tr"))
    .map((tr) => tr.querySelector("th p")?.textContent)
    .filter(Boolean);
/** Las celdas de una fila del pie, plato por plato. */
const pie = (rotulo: string) =>
  Array.from(screen.getByText(rotulo, { selector: "tfoot th" }).closest("tr")!.querySelectorAll("td")).map(
    (td) => td.textContent,
  );
const PURO = (estado: "sí" | "no" | "en algunos") => `Se puede pedir «puro»: ${estado}`;
const SALIR = "Tenés cambios en las recetas que todavía no guardaste. Si salís ahora, se pierden.";
const GUARNICION = "Guarnición o ingredientes que se pueden quitar";

beforeEach(() => {
  vi.clearAllMocks();
  sesion.recetas = { activas: true, elegirPresa: false, puroDoble: true };
  sesion.secciones = ["insumos"];
  vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS);
  vi.mocked(apiRecetas.receta).mockImplementation(async (id: number) => {
    if (!RECETAS[id]) throw new Error(`Plato ${id} no encontrado`);
    return RECETAS[id];
  });
  vi.mocked(apiRecetas.guardar).mockImplementation(async (id, input) => guardada(id, input));
});

describe("Planilla de recetas · elegir los platos", () => {
  it("primero los que tienen receta, los otros con su marca; hasta 8 a la vez", () => {
    montar([
      { id: 40, nombre: "Alitas", conReceta: false },
      ...Array.from({ length: 9 }, (_, i) => ({ id: 100 + i, nombre: `Combo ${i + 1}`, conReceta: true })),
    ]);

    expect(screen.getByRole("dialog", { name: "Planilla de recetas" })).toBeInTheDocument();
    expect(screen.getByText("Varios platos juntos: los platos arriba y los insumos al costado.")).toBeInTheDocument();
    expect(screen.getByText(/^¿Qué platos querés ver juntos\?/)).toHaveTextContent(
      "¿Qué platos querés ver juntos? Elegí los tamaños o las variantes de un mismo plato (el chico, el mediano y el grande). Hasta 8 a la vez.",
    );
    expect(within(grupoDePlatos()).getAllByRole("button").map((b) => b.textContent)).toEqual([
      ...Array.from({ length: 9 }, (_, i) => `Combo ${i + 1}`),
      "Alitas sin receta",
    ]);
    expect(screen.getByRole("button", { name: "Ver la planilla" })).toBeDisabled();
    // Con 12 platos o menos no hay buscador.
    expect(screen.queryByRole("textbox", { name: "Buscar plato" })).not.toBeInTheDocument();

    for (let i = 1; i <= 8; i++) fireEvent.click(chip(`Combo ${i}`));
    expect(chip("Combo 1")).toHaveAttribute("aria-pressed", "true");
    expect(chip("Combo 9")).toBeDisabled();
    expect(chip("Alitas sin receta")).toBeDisabled();
    expect(screen.getByText("Ya elegiste 8, el máximo. Para sumar otro, sacá uno.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver la planilla" })).toBeEnabled();

    // Sacar uno vuelve a dejar elegir.
    fireEvent.click(chip("Combo 3"));
    expect(chip("Combo 3")).toHaveAttribute("aria-pressed", "false");
    expect(chip("Combo 9")).toBeEnabled();
    expect(screen.queryByText(/^Ya elegiste 8/)).not.toBeInTheDocument();
  });

  it("con más de 12 platos, «Buscar plato» filtra sin acentos ni mayúsculas, y no toma el foco solo", () => {
    montar([
      ...Array.from({ length: 12 }, (_, i) => ({ id: 100 + i, nombre: `Hamburguesa ${i + 1}`, conReceta: true })),
      { id: 99, nombre: "Sopa de maní", conReceta: false },
    ]);

    const buscar = screen.getByRole("textbox", { name: "Buscar plato" });
    expect(buscar).not.toHaveFocus();
    fireEvent.change(buscar, { target: { value: "MANI" } });
    expect(within(grupoDePlatos()).getAllByRole("button").map((b) => b.textContent)).toEqual(["Sopa de maní sin receta"]);
    fireEvent.change(buscar, { target: { value: "milanesa" } });
    expect(screen.getByText("Ningún plato se llama así.")).toBeInTheDocument();
  });

  it("«Ver la planilla» trae los insumos y cada receta; mientras llega, «Cargando…»; si falla, avisa y se queda", async () => {
    let fallar: (e: Error) => void = () => {};
    vi.mocked(apiRecetas.insumos).mockReturnValueOnce(
      new Promise<InsumoReceta[]>((_, reject) => {
        fallar = reject;
      }),
    );
    montar();
    fireEvent.click(chip("Brasa medio"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ver la planilla" }));
    });
    expect(screen.getByRole("button", { name: "Cargando…" })).toBeDisabled();
    await act(async () => {
      fallar(new Error("Sin conexión"));
    });

    expect(screen.getByText("No se pudo abrir la planilla: Sin conexión")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(chip("Brasa medio")).toHaveAttribute("aria-pressed", "true");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    });
    expect(await screen.findByRole("table", { name: "Planilla de recetas" })).toBeInTheDocument();
    expect(apiRecetas.receta).toHaveBeenLastCalledWith(13, undefined);
    expect(apiRecetas.insumos).toHaveBeenCalledTimes(2);
  });
});

describe("Planilla de recetas · la tabla", () => {
  it("los platos en el orden en que se eligieron; las tres partes y las filas que traen las recetas", async () => {
    montar();
    await abrir(["Brasa medio", "Brasa cuarto", /^Alitas/]);

    expect(encabezados()).toEqual(["Insumo", "Brasa medioCon receta", "Brasa cuartoCon receta", "AlitasSin receta"]);
    expect(screen.getByText("Escribí cuántas porciones lleva cada plato. Vacío = ese plato no lo lleva.")).toBeInTheDocument();
    expect(screen.getByText("Deslizá la planilla hacia el costado para ver los demás platos.")).toBeInTheDocument();
    // Las del primer plato en su orden; el plátano lo suma el segundo. Cada una, en su parte.
    expect(screen.getByText("Lo que lleva siempre")).toBeInTheDocument();
    expect(screen.getByText(GUARNICION)).toBeInTheDocument();
    expect(screen.getByText("Presas")).toBeInTheDocument();
    expect(nombresDeFilas()).toEqual(["Aceite", "Arroz", "Papa", "Plátano", "Pollo para brasa"]);
    expect(within(parte(GUARNICION)).getAllByText(/^(Arroz|Papa|Plátano)$/, { selector: "th p" })).toHaveLength(3);

    // Cada celda, lo que lleva ese plato; vacía si no lo lleva.
    expect(celda("Aceite", "Brasa medio")).toHaveValue("2");
    expect(celda("Aceite", "Brasa cuarto")).toHaveValue("1");
    expect(celda("Aceite", "Alitas")).toHaveValue("");
    expect(celda("Plátano", "Brasa medio")).toHaveValue("");
    expect(celda("Pollo para brasa", "Brasa medio", true)).toHaveValue("4");
    // Qué es la porción de cada insumo, y lo que cuesta eso en cada plato.
    expect(within(filaDe("Arroz")).getByText("1 kilo rinde 12 porciones")).toBeInTheDocument();
    expect(within(filaDe("Pollo para brasa")).getByText("1 unidad rinde 8 presas")).toBeInTheDocument();
    expect(within(filaDe("Aceite")).getByText("Bs 1,24")).toBeInTheDocument();
    expect(within(filaDe("Aceite")).getByText("Bs 0,62")).toBeInTheDocument();

    // El pie: lo que cuesta cada plato, su precio y lo que te queda.
    expect(pie("Costo del plato")).toEqual(["Bs 22,34", "Bs 12,43", "Bs 0,00"]);
    expect(pie("Precio de venta")).toEqual(["Bs 50,00", "Bs 28,00", "Bs 30,00"]);
    expect(pie("Te quedan")).toEqual(["Bs 27,66", "Bs 15,57", "Bs 30,00"]);

    // La ayuda del «puro», una sola vez; sin cambios, nada que guardar; ningún campo con el foco.
    expect(screen.getAllByText("«Pura papa»: va sólo la papa y descuenta doble porción.")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    expect(screen.getByText(/^Al guardar, los platos que cambiaste quedan «Con receta»: su costo sale de acá\.$/)).toBeInTheDocument();
    expect(document.activeElement?.tagName).not.toBe("INPUT");
  });

  it("en el teléfono los nombres de los platos quedan fijos arriba, el insumo a la izquierda y cada plato del ancho que queda (2-dic)", async () => {
    montar();
    await abrir(["Brasa medio", "Brasa cuarto"]);
    const tabla = screen.getByRole("table", { name: "Planilla de recetas" });
    // La caja scrollea para los dos lados con su propio alto (también en el teléfono): lo de arriba queda fijo.
    const caja = tabla.parentElement!;
    expect(caja).toHaveClass("overflow-auto", "max-sm:snap-x", "max-sm:snap-mandatory");
    expect(caja.className.split(" ").some((c) => c.startsWith("max-h-["))).toBe(true);
    const [esquina, ...platos] = Array.from(tabla.querySelectorAll("thead th"));
    expect(esquina).toHaveClass("sticky", "left-0", "top-0");
    expect(platos).toHaveLength(2);
    for (const p of platos) expect(p).toHaveClass("sticky", "top-0", "max-sm:snap-start", "max-sm:w-[calc(100cqw-10rem)]");
    // El insumo de cada fila, fijo a la izquierda.
    expect(filaDe("Aceite").querySelector("th")).toHaveClass("sticky", "left-0");
  });

  it("un insumo que dos platos llevan en partes distintas son dos filas; en el mismo plato, no se guarda", async () => {
    const medioConArrozFijo: RecetaPlato = {
      ...MEDIO,
      lineas: [linea(1, "FIJO", 2), linea(2, "FIJO", 2), linea(3, "GUARNICION", 2), linea(5, "PRESA", 4)],
    };
    vi.mocked(apiRecetas.receta).mockImplementation(async (id) => (id === 13 ? medioConArrozFijo : RECETAS[id]));
    montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);

    expect(nombresDeFilas()).toEqual(["Aceite", "Arroz", "Arroz", "Papa", "Plátano", "Pollo para brasa"]);
    const fijo = parte("Lo que lleva siempre");
    expect(within(fijo).getByRole("textbox", { name: "Porciones de Arroz en Brasa medio" })).toHaveValue("2");
    expect(within(fijo).getByRole("textbox", { name: "Porciones de Arroz en Brasa cuarto" })).toHaveValue("");
    const guarnicion = parte(GUARNICION);
    expect(within(guarnicion).getByRole("textbox", { name: "Porciones de Arroz en Brasa cuarto" })).toHaveValue("1");

    fireEvent.change(within(guarnicion).getByRole("textbox", { name: "Porciones de Arroz en Brasa medio" }), {
      target: { value: "1" },
    });
    const problemas = screen.getByRole("list", { name: "Lo que no deja guardar" });
    expect(within(problemas).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Brasa medio: Arroz está dos veces. Dejalo en una sola parte.",
    ]);
    expect(screen.getByRole("button", { name: "Guardar 1 receta" })).toBeDisabled();
  });

  it("sin un pollo entero entre los insumos ni presas en las recetas, no hay «Presas»", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS.filter((i) => i.id !== 5));
    montar();
    await abrir([/^Alitas/]);

    expect(screen.getByText("Lo que lleva siempre")).toBeInTheDocument();
    expect(screen.getByText(GUARNICION)).toBeInTheDocument();
    expect(screen.queryByText("Presas")).not.toBeInTheDocument();
    // Una sola columna: no hay nada que deslizar.
    expect(screen.queryByText(/^Deslizá la planilla/)).not.toBeInTheDocument();
  });

  it("con un pollo entero entre los insumos, «Presas» aparece y su «Agregar» ofrece sólo los pollos", async () => {
    montar();
    await abrir([/^Alitas/]);

    const presas = parte("Presas");
    fireEvent.click(within(presas).getByRole("button", { name: "Agregar un insumo" }));
    expect(within(presas).getByRole("button", { name: "+ Pollo para brasa" })).toBeInTheDocument();
    expect(within(presas).queryByRole("button", { name: "+ Arroz" })).not.toBeInTheDocument();
    fireEvent.click(within(presas).getByRole("button", { name: "+ Pollo para brasa" }));
    expect(celda("Pollo para brasa", "Alitas", true)).toHaveValue("");
    // En lo de siempre, el pollo no se ofrece: va en Presas.
    fireEvent.click(within(parte("Lo que lleva siempre")).getByRole("button", { name: "Agregar un insumo" }));
    expect(within(parte("Lo que lleva siempre")).queryByRole("button", { name: "+ Pollo para brasa" })).not.toBeInTheDocument();
  });

  it("si una receta ya trae presas, se ven aunque el pollo ya no esté entre los insumos", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS.filter((i) => i.id !== 5));
    montar();
    await abrir(["Brasa cuarto"]);

    expect(screen.getByText("Presas")).toBeInTheDocument();
    expect(celda("Pollo para brasa", "Brasa cuarto", true)).toHaveValue("2");
    expect(within(filaDe("Pollo para brasa")).getByText(/^Ya no está entre tus insumos listos para recetas/)).toBeInTheDocument();
  });
});

describe("Planilla de recetas · escribir, agregar y quitar", () => {
  it("escribir una celda cambia lo que cuesta eso y el costo del pie; lo que no vale se pinta de rojo", async () => {
    montar();
    await abrir(["Brasa cuarto"]);

    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "2" } });
    expect(within(filaDe("Aceite")).getByText("Bs 1,24")).toBeInTheDocument();
    // 12,43 + 0,62
    expect(pie("Costo del plato")).toEqual(["Bs 13,05"]);
    expect(pie("Te quedan")).toEqual(["Bs 14,95"]);
    expect(screen.getByRole("button", { name: "Guardar 1 receta" })).toBeEnabled();

    // Con coma también: media porción.
    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "0,5" } });
    expect(celda("Aceite", "Brasa cuarto")).toHaveValue("0.5");
    expect(within(filaDe("Aceite")).getByText("Bs 0,31")).toBeInTheDocument();
    expect(pie("Costo del plato")).toEqual(["Bs 12,12"]);

    // Un texto que no vale: la celda en rojo, sin cifra, el aviso y «Guardar» apagado.
    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "dos" } });
    expect(celda("Aceite", "Brasa cuarto")).toHaveAttribute("aria-invalid", "true");
    expect(celda("Aceite", "Brasa cuarto").closest("td")).toHaveClass("bg-danger-bg");
    expect(celda("Aceite", "Brasa cuarto").closest("td")).not.toHaveTextContent(/Bs/);
    expect(
      within(screen.getByRole("list", { name: "Lo que no deja guardar" })).getByText(
        "Brasa cuarto: las porciones de Aceite tienen que ser más de 0 y hasta 1000.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar 1 receta" })).toBeDisabled();

    // Si el plato cuesta más de lo que se cobra: «Perdés», en rojo.
    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "1" } });
    fireEvent.change(celda("Pollo para brasa", "Brasa cuarto", true), { target: { value: "8" } });
    // 0,62 + 0,53 + 0,80 + 1,25 + 36,90 = 40,10, y se cobra 28.
    expect(pie("Costo del plato")).toEqual(["Bs 40,10"]);
    expect(pie("Te quedan")).toEqual(["PerdésBs 12,10"]);
    expect(screen.getByText("Perdés").parentElement).toHaveClass("text-danger-text");
    expect(screen.queryByRole("list", { name: "Lo que no deja guardar" })).not.toBeInTheDocument();
  });

  it("«Agregar un insumo» suma una fila vacía en todos los platos; el tacho la saca de todos", async () => {
    montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);

    const fijo = () => parte("Lo que lleva siempre");
    fireEvent.click(within(fijo()).getByRole("button", { name: "Agregar un insumo" }));
    // No ofrece lo que ya es fila de esta parte ni el pollo (va en Presas); lo que no tiene rinde
    // entra en su unidad exacta (29-nov, CONTRATO-produccion-mermas §2.3: antes iba apagado).
    expect(within(fijo()).queryByRole("button", { name: "+ Aceite" })).not.toBeInTheDocument();
    expect(within(fijo()).queryByRole("button", { name: "+ Pollo para brasa" })).not.toBeInTheDocument();
    expect(within(fijo()).getByRole("button", { name: "+ Arroz" })).toBeInTheDocument();
    expect(within(fijo()).getByRole("button", { name: "+ Comino En gramos" })).toBeEnabled();
    // Puede abrir Insumos: se ofrece cargar uno nuevo.
    expect(within(fijo()).getByRole("button", { name: "Cargar un insumo nuevo" })).toBeInTheDocument();

    fireEvent.click(within(fijo()).getByRole("button", { name: "+ Yuca" }));
    expect(celda("Yuca", "Brasa cuarto")).toHaveValue("");
    expect(celda("Yuca", "Brasa medio")).toHaveValue("");
    // Una fila vacía no es un cambio.
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();

    // Sin costo todavía: «sin costo» en la celda y «Costo incompleto» en el pie.
    fireEvent.change(celda("Yuca", "Brasa cuarto"), { target: { value: "1" } });
    expect(within(filaDe("Yuca")).getByText("sin costo")).toHaveClass("text-warning-text");
    expect(pie("Costo del plato")).toEqual(["Bs 12,43Costo incompleto", "Bs 22,34"]);

    fireEvent.click(screen.getByRole("button", { name: "Quitar Plátano de todos los platos" }));
    expect(screen.queryByText("Plátano", { selector: "tbody th p" })).not.toBeInTheDocument();
    // 12,43 − 1,25
    expect(pie("Costo del plato")).toEqual(["Bs 11,18Costo incompleto", "Bs 22,34"]);
    expect(screen.getByRole("button", { name: "Guardar 1 receta" })).toBeEnabled();
  });

  it("el «puro» de la fila: sí, no o «en algunos»; tocarlo vale para todos los platos que la llevan", async () => {
    montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);

    expect(within(filaDe("Arroz")).getByRole("button", { name: PURO("sí") })).toHaveAttribute("aria-pressed", "true");
    expect(within(filaDe("Plátano")).getByRole("button", { name: PURO("no") })).toHaveAttribute("aria-pressed", "false");
    const papa = within(filaDe("Papa")).getByRole("button", { name: PURO("en algunos") });
    expect(papa).toHaveAttribute("aria-pressed", "mixed");
    // Sólo en lo que se puede quitar.
    expect(within(filaDe("Aceite")).queryByRole("button", { name: /puro/ })).not.toBeInTheDocument();

    fireEvent.click(papa);
    expect(within(filaDe("Papa")).getByRole("button", { name: PURO("sí") })).toHaveAttribute("aria-pressed", "true");
    // Una celda nueva toma el de la fila: el plátano, que no, entra en el medio sin «puro».
    fireEvent.change(celda("Plátano", "Brasa medio"), { target: { value: "1" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar 1 receta" }));
    });
    expect(apiRecetas.guardar).toHaveBeenCalledTimes(1);
    expect(apiRecetas.guardar).toHaveBeenCalledWith(13, {
      conReceta: true,
      lineas: [
        { insumoId: 1, porciones: 2, grupo: "FIJO", puro: false },
        { insumoId: 2, porciones: 2, grupo: "GUARNICION", puro: true },
        { insumoId: 3, porciones: 2, grupo: "GUARNICION", puro: true },
        { insumoId: 4, porciones: 1, grupo: "GUARNICION", puro: false },
        { insumoId: 5, porciones: 4, grupo: "PRESA", puro: false },
      ],
    });
  });

  it("«Cargar un insumo nuevo» con cambios sin guardar pregunta antes de ir a Insumos; sin permiso, no se ofrece", async () => {
    montar();
    await abrir(["Brasa cuarto"]);

    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "2" } });
    fireEvent.click(within(parte(GUARNICION)).getByRole("button", { name: "Agregar un insumo" }));
    fireEvent.click(screen.getByRole("button", { name: "Cargar un insumo nuevo" }));
    const dialogo = screen.getByRole("dialog", { name: "Salir sin guardar" });
    expect(within(dialogo).getByText(SALIR)).toBeInTheDocument();
    expect(screen.queryByText(/ahora en/)).not.toBeInTheDocument();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Salir sin guardar" }));
    expect(await screen.findByText("ahora en /inventario/insumos")).toBeInTheDocument();
  });

  it("sin permiso para abrir Insumos, «Cargar un insumo nuevo» no se ofrece", async () => {
    sesion.secciones = [];
    montar();
    await abrir(["Brasa cuarto"]);

    fireEvent.click(within(parte("Lo que lleva siempre")).getByRole("button", { name: "Agregar un insumo" }));
    expect(screen.getByRole("button", { name: "+ Yuca" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cargar un insumo nuevo" })).not.toBeInTheDocument();
  });
});

describe("Planilla de recetas · lo que no deja guardar", () => {
  it("un insumo que ya no está entre tus insumos queda marcado y no deja guardar hasta sacarlo", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS.filter((i) => i.id !== 4));
    montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);

    expect(
      within(filaDe("Plátano")).getByText("Ya no está entre tus insumos listos para recetas: sacalo para guardar."),
    ).toBeInTheDocument();
    const problemas = () => screen.getByRole("list", { name: "Lo que no deja guardar" });
    expect(within(problemas()).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Brasa cuarto: «Plátano» ya no está entre tus insumos listos para recetas: sacalo de la receta para guardar.",
    ]);
    fireEvent.change(celda("Aceite", "Brasa medio"), { target: { value: "3" } });
    expect(screen.getByRole("button", { name: "Guardar 1 receta" })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Quitar Plátano de todos los platos" }));
    expect(screen.queryByRole("list", { name: "Lo que no deja guardar" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar 2 recetas" })).toBeEnabled();
  });

  it("un plato con receta que se queda sin insumos no se guarda: se dice cómo sacarle la receta", async () => {
    montar();
    await abrir(["Brasa medio"]);

    for (const insumo of ["Aceite", "Arroz", "Papa", "Pollo para brasa"]) {
      fireEvent.click(screen.getByRole("button", { name: `Quitar ${insumo} de todos los platos` }));
    }
    expect(nombresDeFilas()).toEqual([]);
    expect(
      within(screen.getByRole("list", { name: "Lo que no deja guardar" })).getByText(
        "Brasa medio se quedó sin insumos. Para sacarle la receta, abrí el plato y tocá «Volver a Elaborado».",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar 1 receta" })).toBeDisabled();
  });
});

describe("Planilla de recetas · guardar", () => {
  it("manda sólo los platos que cambiaron, uno detrás de otro y con toda su receta", async () => {
    const { onGuardadas } = montar();
    await abrir(["Brasa cuarto", "Brasa medio", /^Alitas/]);

    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "2" } });
    // Alitas no tenía receta: el arroz entra con el «puro» de la fila (sí en los dos que lo llevan).
    fireEvent.change(celda("Arroz", "Alitas"), { target: { value: "1" } });

    const enEspera: (() => void)[] = [];
    vi.mocked(apiRecetas.guardar).mockImplementation(
      (id, input) => new Promise<RecetaPlato>((resolve) => enEspera.push(() => resolve(guardada(id, input)))),
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar 2 recetas" }));
    });
    // El segundo espera al primero.
    expect(apiRecetas.guardar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Guardando…" })).toBeDisabled();
    await act(async () => {
      enEspera[0]();
    });
    expect(apiRecetas.guardar).toHaveBeenCalledTimes(2);
    await act(async () => {
      enEspera[1]();
    });

    expect(vi.mocked(apiRecetas.guardar).mock.calls).toEqual([
      [
        12,
        {
          conReceta: true,
          lineas: [
            { insumoId: 1, porciones: 2, grupo: "FIJO", puro: false },
            { insumoId: 2, porciones: 1, grupo: "GUARNICION", puro: true },
            { insumoId: 3, porciones: 1, grupo: "GUARNICION", puro: true },
            { insumoId: 4, porciones: 1, grupo: "GUARNICION", puro: false },
            { insumoId: 5, porciones: 2, grupo: "PRESA", puro: false },
          ],
        },
      ],
      [40, { conReceta: true, lineas: [{ insumoId: 2, porciones: 1, grupo: "GUARNICION", puro: true }] }],
    ]);
    expect(onGuardadas).toHaveBeenCalledWith(["Brasa cuarto", "Alitas"]);
  });

  it("un doble toque en «Guardar» no manda dos veces", async () => {
    montar();
    await abrir(["Brasa cuarto"]);
    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "2" } });

    let soltar: () => void = () => {};
    vi.mocked(apiRecetas.guardar).mockImplementation(
      (id, input) =>
        new Promise<RecetaPlato>((resolve) => {
          soltar = () => resolve(guardada(id, input));
        }),
    );
    const boton = screen.getByRole("button", { name: "Guardar 1 receta" });
    await act(async () => {
      fireEvent.click(boton);
      fireEvent.click(boton);
    });
    await act(async () => {
      soltar();
    });
    expect(apiRecetas.guardar).toHaveBeenCalledTimes(1);
  });

  it("si uno falla, los demás quedan guardados, el que falló dice por qué y cerrar recarga igual", async () => {
    vi.mocked(apiRecetas.guardar).mockImplementation(async (id, input) => {
      if (id === 13) throw new Error("A «Comino» le falta completar para cuánto alcanza (en Insumos)");
      return guardada(id, input);
    });
    const { onClose, onGuardadas } = montar();
    await abrir(["Brasa cuarto", "Brasa medio", /^Alitas/]);
    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "2" } });
    fireEvent.change(celda("Aceite", "Brasa medio"), { target: { value: "3" } });
    fireEvent.change(celda("Arroz", "Alitas"), { target: { value: "1" } });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar 3 recetas" }));
    });
    // El tercero se intenta igual.
    expect(vi.mocked(apiRecetas.guardar).mock.calls.map(([id]) => id)).toEqual([12, 13, 40]);
    expect(onGuardadas).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Se guardaron 2 de 3. Revisá el que quedó marcado.");
    expect(encabezadoDe("Brasa medio")).toHaveTextContent("A «Comino» le falta completar para cuánto alcanza (en Insumos)");
    // Los guardados ya no cuentan como cambio (Alitas pasó a «Con receta»): queda uno.
    expect(encabezadoDe("Alitas")).toHaveTextContent("Con receta");
    expect(celda("Aceite", "Brasa medio")).toHaveValue("3");
    expect(screen.getByRole("button", { name: "Guardar 1 receta" })).toBeEnabled();

    // El que falló sigue sin guardar: cerrar pregunta, y el tablero se recarga igual.
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledWith(true);
  });

  it("después de una falla, volver a guardar manda sólo el que faltaba y avisa de todos", async () => {
    let falla = true;
    vi.mocked(apiRecetas.guardar).mockImplementation(async (id, input) => {
      if (id === 13 && falla) throw new Error("Sin conexión");
      return guardada(id, input);
    });
    const { onGuardadas } = montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);
    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "2" } });
    fireEvent.change(celda("Aceite", "Brasa medio"), { target: { value: "3" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar 2 recetas" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Se guardó 1 de 2. Revisá el que quedó marcado.");

    falla = false;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar 1 receta" }));
    });
    expect(vi.mocked(apiRecetas.guardar).mock.calls.map(([id]) => id)).toEqual([12, 13, 13]);
    expect(onGuardadas).toHaveBeenCalledWith(["Brasa cuarto", "Brasa medio"]);
  });

  it("sin `costos.ver` no hay cifras ni pie: la planilla sirve igual para cargar las porciones", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS.map((i) => ({ ...i, costoPorcion: null })));
    vi.mocked(apiRecetas.receta).mockImplementation(async (id) => sinPlata(RECETAS[id]));
    montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);

    expect(within(tabla()).queryByText(/Bs/)).not.toBeInTheDocument();
    expect(tabla().querySelector("tfoot")).toBeNull();
    expect(screen.queryByText(/sin costo|Costo incompleto|Costo del plato|Precio de venta|Te quedan|Perdés/)).not.toBeInTheDocument();
    // El rinde no es plata: se sigue viendo.
    expect(within(filaDe("Arroz")).getByText("1 kilo rinde 12 porciones")).toBeInTheDocument();

    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "2" } });
    expect(within(tabla()).queryByText(/Bs/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar 1 receta" })).toBeEnabled();
  });
});

describe("Planilla de recetas · salir", () => {
  it("sin cambios cierra directo; con cambios, la X, «Cancelar» y Escape piden «Salir sin guardar»", async () => {
    const { onClose } = montar();
    await abrir(["Brasa cuarto"]);

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledWith(false);
    onClose.mockClear();

    fireEvent.change(celda("Aceite", "Brasa cuarto"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
    const dialogo = screen.getByRole("dialog", { name: "Salir sin guardar" });
    expect(within(dialogo).getByText(SALIR)).toBeInTheDocument();
    // Seguir editando: no se pierde nada.
    fireEvent.click(within(dialogo).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Salir sin guardar" })).not.toBeInTheDocument();
    expect(celda("Aceite", "Brasa cuarto")).toHaveValue("2");

    // Escape pregunta; con la pregunta abierta, Escape la cierra a ella sola.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Salir sin guardar" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Salir sin guardar" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Planilla de recetas" })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledWith(false);
  });

  it("«Cambiar platos» vuelve a elegir; con cambios, primero pregunta y lo escrito se pierde", async () => {
    montar();
    await abrir(["Brasa cuarto"]);

    // Sin cambios, directo; lo elegido sigue elegido.
    fireEvent.click(screen.getByRole("button", { name: "Cambiar platos" }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(chip("Brasa cuarto")).toHaveAttribute("aria-pressed", "true");
    await abrir(["Brasa medio"]);
    expect(encabezados()).toEqual(["Insumo", "Brasa cuartoCon receta", "Brasa medioCon receta"]);

    fireEvent.change(celda("Aceite", "Brasa medio"), { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar platos" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(screen.queryByRole("table")).not.toBeInTheDocument();

    // Se vuelve a traer: lo escrito se perdió.
    await abrir([]);
    expect(celda("Aceite", "Brasa medio")).toHaveValue("2");
  });

  it("deslizar sobre la tabla no arrastra la hoja; desde la cabecera, sí", async () => {
    montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);
    const hoja = screen.getByRole("dialog", { name: "Planilla de recetas" });
    const campo = celda("Aceite", "Brasa medio");

    // De costado y para abajo, sobre la tabla: la hoja ni se entera.
    fireEvent.touchStart(campo, { touches: [{ clientX: 300, clientY: 300 }] });
    fireEvent.touchMove(campo, { touches: [{ clientX: 200, clientY: 304 }] });
    fireEvent.touchEnd(campo, { touches: [] });
    fireEvent.touchStart(campo, { touches: [{ clientX: 300, clientY: 300 }] });
    fireEvent.touchMove(campo, { touches: [{ clientX: 302, clientY: 380 }] });
    expect(hoja.style.transition).toBe("");
    fireEvent.touchEnd(campo, { touches: [] });

    // Desde el título, la hoja cede (y vuelve: es un formulario, no se cierra así).
    const titulo = within(hoja).getByRole("heading", { name: "Planilla de recetas" });
    fireEvent.touchStart(titulo, { touches: [{ clientX: 100, clientY: 100 }] });
    fireEvent.touchMove(titulo, { touches: [{ clientX: 100, clientY: 180 }] });
    expect(hoja.style.transition).toBe("none");
    fireEvent.touchEnd(titulo, { touches: [] });
    expect(screen.getByRole("dialog", { name: "Planilla de recetas" })).toBeInTheDocument();
  });
});

// ── Filas por cantidad (CONTRATO-produccion-mermas §2.3, 29-nov) ─────────────

/** Lo que cuesta la unidad base de cada insumo (el costo de su ficha): el kilo de arroz, el litro de aceite… */
const COSTO_BASE: Record<number, number> = { 1: 15.5, 2: 6.3, 3: 3.2, 4: 2.5, 5: 36.9 };
/** Los mismos insumos con el costo de su unidad base, como los manda el backend desde el 29-nov. */
const CON_BASE: InsumoReceta[] = INSUMOS.map((i) => ({ ...i, costoBase: COSTO_BASE[i.id] ?? null }));

/** Un renglón guardado por cantidad, en la unidad base del insumo. */
function porCantidad(insumoId: number, grupo: GrupoReceta, cantidad: number, puro = false): LineaRecetaPlato {
  const i = CON_BASE.find((x) => x.id === insumoId)!;
  return { ...linea(insumoId, grupo, 1, puro), porciones: null, cantidad, costoBase: i.costoBase, costo: costoCantidad(i.costoBase, cantidad) };
}

/** El medio, con el arroz pesado: 150 g (se puede pedir «puro»); lo demás, como siempre. */
const MEDIO_PESADO: RecetaPlato = {
  ...MEDIO,
  lineas: [linea(1, "FIJO", 2), porCantidad(2, "GUARNICION", 0.15, true), linea(3, "GUARNICION", 2), linea(5, "PRESA", 4)],
};

/** La fila de una celda (para el insumo que tiene dos filas, una por porciones y otra por cantidad). */
const filaDeCelda = (nombre: string) => screen.getByRole("textbox", { name: nombre }).closest("tr")!;
const opcionesDe = (select: HTMLElement) => Array.from((select as HTMLSelectElement).options).map((o) => o.textContent);

describe("Planilla de recetas · por cantidad", () => {
  it("lo que un plato lleva por cantidad va en su propia fila y en su unidad; a kilos no cambia nada, y se manda `cantidad`", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_BASE);
    vi.mocked(apiRecetas.receta).mockImplementation(async (id) => (id === 13 ? MEDIO_PESADO : RECETAS[id]));
    vi.mocked(apiRecetas.guardar).mockImplementation(async (id, input) => ({ ...RECETAS[id], conReceta: input.conReceta }));
    montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);

    // El arroz del cuarto va por porciones y el del medio por cantidad: dos filas del mismo insumo.
    expect(nombresDeFilas()).toEqual(["Aceite", "Arroz", "Papa", "Plátano", "Arroz", "Pollo para brasa"]);
    const pesada = () => filaDeCelda("Cuánto Arroz en Brasa medio");
    expect(within(pesada()).getByRole("textbox", { name: "Cuánto Arroz en Brasa medio" })).toHaveValue("150");
    expect(within(pesada()).getByRole("textbox", { name: "Cuánto Arroz en Brasa cuarto" })).toHaveValue("");
    const unidad = () => within(pesada()).getByRole("combobox", { name: "Unidad de Arroz" });
    expect(unidad()).toHaveValue("CHICA");
    expect(opcionesDe(unidad())).toEqual(["en porciones", "en gramos", "en kg"]);
    // 6,30 × 0,15 = 0,945: Bs 0,95.
    expect(within(pesada()).getByText("Bs 0,95")).toBeInTheDocument();
    // La del cuarto sigue en porciones.
    expect(within(filaDeCelda("Porciones de Arroz en Brasa cuarto")).getByRole("combobox", { name: "Unidad de Arroz" })).toHaveValue(
      "PORCION",
    );
    // Las presas, siempre en presas: sin selector.
    expect(within(filaDe("Pollo para brasa")).queryByRole("combobox")).not.toBeInTheDocument();
    // Aceite 1,24 + arroz 0,95 + papa 1,60 + cuatro presas 18,45.
    expect(pie("Costo del plato")).toEqual(["Bs 12,43", "Bs 22,24"]);
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();

    // A kilos: la misma cantidad, no es un cambio.
    fireEvent.change(unidad(), { target: { value: "BASE" } });
    expect(screen.getByRole("textbox", { name: "Cuánto Arroz en Brasa medio" })).toHaveValue("0.15");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeDisabled();
    // De vuelta a gramos, lo que estaba; otro número sí es un cambio.
    fireEvent.change(unidad(), { target: { value: "CHICA" } });
    expect(screen.getByRole("textbox", { name: "Cuánto Arroz en Brasa medio" })).toHaveValue("150");
    fireEvent.change(screen.getByRole("textbox", { name: "Cuánto Arroz en Brasa medio" }), { target: { value: "200" } });
    expect(pie("Costo del plato")).toEqual(["Bs 12,43", "Bs 22,55"]);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar 1 receta" }));
    });
    expect(apiRecetas.guardar).toHaveBeenCalledTimes(1);
    expect(apiRecetas.guardar).toHaveBeenCalledWith(13, {
      conReceta: true,
      lineas: [
        { insumoId: 1, porciones: 2, grupo: "FIJO", puro: false },
        { insumoId: 3, porciones: 2, grupo: "GUARNICION", puro: false },
        { insumoId: 2, cantidad: 0.2, grupo: "GUARNICION", puro: true },
        { insumoId: 5, porciones: 4, grupo: "PRESA", puro: false },
      ],
    });
  });

  it("cambiar la unidad de una fila convierte todas sus celdas: 1 y 2 porciones de aceite son 40 y 80 ml", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_BASE);
    vi.mocked(apiRecetas.guardar).mockImplementation(async (id, input) => ({ ...RECETAS[id], conReceta: input.conReceta }));
    montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);

    const aceite = () => within(filaDe("Aceite")).getByRole("combobox", { name: "Unidad de Aceite" });
    expect(aceite()).toHaveValue("PORCION");
    expect(opcionesDe(aceite())).toEqual(["en porciones", "en ml", "en litros"]);
    fireEvent.change(aceite(), { target: { value: "CHICA" } });
    expect(screen.getByRole("textbox", { name: "Cuánto Aceite en Brasa cuarto" })).toHaveValue("40");
    expect(screen.getByRole("textbox", { name: "Cuánto Aceite en Brasa medio" })).toHaveValue("80");
    // Lo que cuesta es lo mismo: 15,50 × 0,04 = 0,62.
    expect(within(filaDe("Aceite")).getByText("Bs 0,62")).toBeInTheDocument();
    expect(pie("Costo del plato")).toEqual(["Bs 12,43", "Bs 22,34"]);

    // Ahora se manda otra cosa (la cantidad): los dos platos cambiaron.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar 2 recetas" }));
    });
    expect(vi.mocked(apiRecetas.guardar).mock.calls.map(([id, input]) => [id, input.lineas[0]])).toEqual([
      [12, { insumoId: 1, cantidad: 0.04, grupo: "FIJO", puro: false }],
      [13, { insumoId: 1, cantidad: 0.08, grupo: "FIJO", puro: false }],
    ]);
  });

  it("un insumo sin rinde entra en gramos; medio gramo no vale y se dice qué vale", async () => {
    montar();
    await abrir(["Brasa cuarto"]);

    const fijo = () => parte("Lo que lleva siempre");
    fireEvent.click(within(fijo()).getByRole("button", { name: "Agregar un insumo" }));
    fireEvent.click(within(fijo()).getByRole("button", { name: "+ Comino En gramos" }));
    const comino = screen.getByRole("textbox", { name: "Cuánto Comino en Brasa cuarto" });
    expect(comino).toHaveValue("");
    const unidad = within(filaDe("Comino")).getByRole("combobox", { name: "Unidad de Comino" });
    expect(unidad).toHaveValue("CHICA");
    expect(opcionesDe(unidad)).toEqual(["en gramos", "en kg"]);
    // Por cantidad se usa aunque no tenga rinde: no se marca para sacar.
    expect(within(filaDe("Comino")).queryByText(/^Ya no está entre tus insumos/)).not.toBeInTheDocument();

    fireEvent.change(comino, { target: { value: "2,5" } });
    expect(comino).toHaveAttribute("aria-invalid", "true");
    expect(
      within(screen.getByRole("list", { name: "Lo que no deja guardar" })).getByText(
        "Brasa cuarto: la cantidad de Comino tiene que ser más de 0 y en gramos enteros.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar 1 receta" })).toBeDisabled();

    fireEvent.change(comino, { target: { value: "5" } });
    expect(screen.queryByRole("list", { name: "Lo que no deja guardar" })).not.toBeInTheDocument();
    // Sin compras todavía: «sin costo» y el pie incompleto.
    expect(within(filaDe("Comino")).getByText("sin costo")).toBeInTheDocument();
    expect(pie("Costo del plato")).toEqual(["Bs 12,43Costo incompleto"]);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar 1 receta" }));
    });
    expect(apiRecetas.guardar).toHaveBeenCalledWith(12, {
      conReceta: true,
      lineas: [
        { insumoId: 1, porciones: 1, grupo: "FIJO", puro: false },
        { insumoId: 7, cantidad: 0.005, grupo: "FIJO", puro: false },
        { insumoId: 2, porciones: 1, grupo: "GUARNICION", puro: true },
        { insumoId: 3, porciones: 1, grupo: "GUARNICION", puro: true },
        { insumoId: 4, porciones: 1, grupo: "GUARNICION", puro: false },
        { insumoId: 5, porciones: 2, grupo: "PRESA", puro: false },
      ],
    });
  });

  it("en «Presas» sólo entra lo que tiene rinde: un pollo sin completar sigue apagado", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([
      ...INSUMOS,
      { id: 9, nombre: "Pollo criollo", unidad: "Unidad", porcionNombre: "presa", rindeCantidad: null, rindePorciones: null, configurado: false, seCuenta: true, partes: null, costoPorcion: null },
    ]);
    montar();
    await abrir([/^Alitas/]);

    const presas = parte("Presas");
    fireEvent.click(within(presas).getByRole("button", { name: "Agregar un insumo" }));
    expect(within(presas).getByRole("button", { name: /Pollo criollo.*Falta completar/ })).toBeDisabled();
    expect(within(presas).getByRole("button", { name: "+ Pollo para brasa" })).toBeEnabled();
  });
});

describe("Planilla de recetas · sólo para llevar (CONTRATO-para-llevar §7.4)", () => {
  // El cuarto lleva además una bolsa (0,12 la porción) sólo para llevar; el medio, nada.
  const BOLSA: InsumoReceta = {
    id: 20, nombre: "Bolsa", unidad: "Unidad", porcionNombre: "unidad", rindeCantidad: 1, rindePorciones: 1,
    configurado: true, seCuenta: true, partes: null, costoPorcion: 0.12,
  };
  const CUARTO_LLEVAR: RecetaPlato = {
    ...CUARTO,
    lineas: [
      ...CUARTO.lineas,
      { ...linea(1, "LLEVAR", 2), insumoId: 20, nombre: "Bolsa", costoPorcion: 0.12, costo: 0.24, seCuenta: true },
    ],
  };

  beforeEach(() => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([...INSUMOS, BOLSA]);
    vi.mocked(apiRecetas.receta).mockImplementation(async (id: number) =>
      id === 12 ? CUARTO_LLEVAR : (RECETAS[id] ?? Promise.reject(new Error("no está"))),
    );
  });

  it("tiene su bloque al final; el total sigue siendo el de mesa y «Para llevar» va aparte", async () => {
    montar();
    await abrir(["Brasa cuarto", "Brasa medio"]);

    expect(screen.getByText("Sólo para llevar")).toBeInTheDocument();
    expect(nombresDeFilas().at(-1)).toBe("Bolsa");
    expect(within(parte("Sólo para llevar")).getByRole("button", { name: "Agregar un empaque" })).toBeInTheDocument();
    expect(celda("Bolsa", "Brasa cuarto")).toHaveValue("2");
    expect(celda("Bolsa", "Brasa medio")).toHaveValue("");
    // El costo del plato no suma la bolsa; la fila «Para llevar» sí, y vacía donde no hay.
    expect(pie("Costo del plato")).toEqual(["Bs 12,43", "Bs 22,34"]);
    expect(pie("Para llevar")).toEqual(["+ Bs 0,24", ""]);
  });

  it("sin ningún empaque cargado no aparece la fila «Para llevar»", async () => {
    vi.mocked(apiRecetas.receta).mockImplementation(async (id: number) => RECETAS[id]);
    montar();
    await abrir(["Brasa cuarto"]);
    expect(screen.getByText("Sólo para llevar")).toBeInTheDocument();
    expect(screen.queryByText("Para llevar", { selector: "tfoot th" })).not.toBeInTheDocument();
  });

  it("agregar un empaque y guardar manda el renglón con grupo LLEVAR", async () => {
    vi.mocked(apiRecetas.receta).mockImplementation(async (id: number) => RECETAS[id]);
    montar();
    await abrir(["Brasa cuarto"]);
    fireEvent.click(within(parte("Sólo para llevar")).getByRole("button", { name: "Agregar un empaque" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Bolsa" }));
    fireEvent.change(celda("Bolsa", "Brasa cuarto"), { target: { value: "1" } });
    expect(pie("Para llevar")).toEqual(["+ Bs 0,12"]);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar 1 receta" }));
    });
    const lineas = vi.mocked(apiRecetas.guardar).mock.calls[0][1].lineas;
    expect(lineas.at(-1)).toEqual({ insumoId: 20, porciones: 1, grupo: "LLEVAR", puro: false });
  });
});
