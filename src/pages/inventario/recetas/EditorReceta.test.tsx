import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { costoRenglon } from "../../../lib/recetas/calculo";
import type { GrupoReceta, InsumoReceta, LineaRecetaPlato, RecetaPlato } from "../../../lib/recetas/tipos";

/**
 * El editor de la receta del plato (CONTRATO-recetas-plato §3.4): lo que lleva
 * siempre, lo que se puede quitar y las presas; el costo en vivo con las
 * cuentas del backend; y «Guardar» manda la receta entera. Desde el 28-nov
 * (CONTRATO-receta-clara): la guía, qué es una porción y cuánto es en el plato,
 * las presas sólo con un pollo cargado, el resumen y «Cargar un insumo nuevo».
 */

// Un Modal ancho con todo adentro: con la máquina cargada, los 5 s de fábrica no alcanzan.
vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  recetas: { activas: true, elegirPresa: true, puroDoble: true },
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

vi.mock("../../../lib/api", () => ({
  api: { getProductos: vi.fn(async () => []) },
}));

// La ruta de «Registrar compra» es de Movimientos (lo arma la otra mitad de la tanda).
vi.mock("../Movimientos", () => ({ RUTA_REGISTRAR_COMPRA: "/inventario/movimientos?nuevo=entrada" }));

import { apiRecetas } from "../../../lib/recetas/api";
import EditorReceta from "./EditorReceta";

// El rinde de cada uno: 20 L de aceite son 500 porciones (40 ml), 1 kg de arroz
// 12 (≈ 83 g), 1 kg de papa 4 (250 g), un plátano 2 porciones, un pollo 8 presas.
const INSUMOS: InsumoReceta[] = [
  { id: 1, nombre: "Aceite", unidad: "Litro", porcionNombre: "porción", rindeCantidad: 20, rindePorciones: 500, configurado: true, seCuenta: false, partes: null, costoPorcion: 0.62 },
  { id: 2, nombre: "Arroz", unidad: "Kilogramo", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 12, configurado: true, seCuenta: false, partes: null, costoPorcion: 0.525 },
  { id: 3, nombre: "Papa", unidad: "Kilogramo", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 4, configurado: true, seCuenta: false, partes: null, costoPorcion: 0.8 },
  { id: 4, nombre: "Plátano", unidad: "Unidad", porcionNombre: "porción", rindeCantidad: 1, rindePorciones: 2, configurado: true, seCuenta: false, partes: null, costoPorcion: 1.25 },
  { id: 5, nombre: "Pollo para broaster", unidad: "Unidad", porcionNombre: "presa", rindeCantidad: 1, rindePorciones: 8, configurado: true, seCuenta: true, partes: "POLLO_8", costoPorcion: 4.6125 },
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

/** Broaster cuarto: aceite; arroz, papa (las dos pueden ir «puro») y plátano; dos presas. */
const RECETA: RecetaPlato = {
  platoId: 12,
  nombre: "Broaster cuarto",
  precio: 28,
  conReceta: true,
  lineas: [
    linea(1, "FIJO", 1),
    linea(2, "GUARNICION", 1, true),
    linea(3, "GUARNICION", 1, true),
    linea(4, "GUARNICION", 1),
    linea(5, "PRESA", 2),
  ],
  costo: 12.43,
  costoMinimo: 11.18,
  costoMaximo: 12.7,
  alcanza: 120,
  limite: "Pollo para broaster",
  sinCosto: [],
};

const VACIA: RecetaPlato = {
  ...RECETA,
  platoId: 40,
  nombre: "Alitas",
  precio: 30,
  conReceta: false,
  lineas: [],
  costo: 0,
  costoMinimo: 0,
  costoMaximo: 0,
  alcanza: null,
  limite: null,
};

function Ubicacion() {
  const l = useLocation();
  return <p>ahora en {`${l.pathname}${l.search}`}</p>;
}

async function montar(receta: RecetaPlato, extra: { platos?: { id: number; nombre: string }[] } = {}) {
  vi.mocked(apiRecetas.receta).mockImplementation(async (id: number) => (id === receta.platoId ? receta : RECETA));
  const onClose = vi.fn();
  const onGuardada = vi.fn();
  render(
    <MemoryRouter initialEntries={["/inventario/productos"]}>
      <Routes>
        <Route
          path="/inventario/productos"
          element={
            <EditorReceta platoId={receta.platoId} onClose={onClose} onGuardada={onGuardada} platos={extra.platos} />
          }
        />
        <Route path="/inventario/movimientos" element={<Ubicacion />} />
        <Route path="/inventario/insumos" element={<Ubicacion />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Lo que lleva siempre" });
  await act(async () => {});
  return { onClose, onGuardada };
}

const fila = (nombre: string) => screen.getByText(nombre, { selector: "p" }).closest("li")!;
const cuanto = () => screen.getByRole("region", { name: "Cuánto te deja" });
const resumen = () => screen.getByRole("table", { name: "Resumen del plato" });
const PURO = (si: boolean) => `Se puede pedir «puro» (sólo eso, sin lo demás): ${si ? "sí" : "no"}`;
const SALIR = "Tenés cambios en la receta que todavía no guardaste. Si salís ahora, se pierden.";

beforeEach(() => {
  vi.clearAllMocks();
  sesion.recetas = { activas: true, elegirPresa: true, puroDoble: true };
  sesion.secciones = ["insumos"];
  vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS);
  vi.mocked(apiRecetas.guardar).mockImplementation(async (platoId, input) => ({
    ...RECETA,
    platoId,
    conReceta: input.conReceta,
  }));
});

describe("EditorReceta", () => {
  it("arma la receta guardada en sus tres partes y dice cuánto deja", async () => {
    await montar(RECETA);

    // Cada renglón: qué es una porción, cuánto es en el plato, lo que suma y lo
    // que cuesta cada porción (debajo de lo que suma).
    expect(within(fila("Aceite")).getByText("20 litros rinden 500 porciones")).toBeInTheDocument();
    expect(within(fila("Aceite")).getByText("1 porción = 40 ml")).toBeInTheDocument();
    expect(within(fila("Aceite")).getByText("Bs 0,62")).toBeInTheDocument();
    expect(within(fila("Aceite")).getByText("Bs 0,62 cada porción")).toBeInTheDocument();
    expect(within(fila("Aceite")).getByText("En este plato")).toBeInTheDocument();
    expect(within(fila("Arroz")).getByText("1 kilo rinde 12 porciones")).toBeInTheDocument();
    expect(within(fila("Arroz")).getByText("1 porción ≈ 83 g")).toBeInTheDocument();
    expect(within(fila("Papa")).getByText("1 porción = 250 g")).toBeInTheDocument();
    expect(within(fila("Plátano")).getByText("1 unidad rinde 2 porciones")).toBeInTheDocument();
    expect(within(fila("Plátano")).getByText("1 porción = 0,5 unidades")).toBeInTheDocument();
    // Lo que se puede quitar: cada una con su «puro».
    expect(within(fila("Arroz")).getByRole("button", { name: PURO(true) })).toHaveAttribute("aria-pressed", "true");
    expect(within(fila("Plátano")).getByRole("button", { name: PURO(false) })).toHaveAttribute("aria-pressed", "false");
    // Las presas, con su equivalente y lo que pasa al vender (el ajuste de elegir la presa está prendido).
    expect(screen.getByText("2 presas de Pollo para broaster")).toBeInTheDocument();
    expect(screen.getByText("1 unidad rinde 8 presas")).toBeInTheDocument();
    expect(screen.getByText("2 presas = 0,25 unidades")).toBeInTheDocument();
    expect(screen.getByText(/^Al vender: «Ala» es pecho y ala; «Pierna» es pierna y contra/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2" })).toHaveAttribute("aria-pressed", "true");
    // Cada parte dice cuántos insumos lleva y lo que suma: 0,53 + 0,80 + 1,25 en lo que se puede quitar.
    expect(screen.getByText("1 insumo · Bs 0,62")).toBeInTheDocument();
    expect(screen.getByText("3 insumos · Bs 2,58")).toBeInTheDocument();
    expect(screen.getByText("1 insumo · Bs 9,23")).toBeInTheDocument();

    const tarjeta = cuanto();
    expect(within(tarjeta).getByText("Bs 28,00")).toBeInTheDocument();
    expect(within(tarjeta).getByText("Costo del plato").nextSibling).toHaveTextContent("Bs 12,43");
    expect(within(tarjeta).getByText("Ganás por plato").nextSibling).toHaveTextContent("Bs 15,57");
    expect(within(tarjeta).getByText("De cada Bs 100 que cobrás, Bs 44 son costo y Bs 56 te quedan.")).toBeInTheDocument();
    expect(within(tarjeta).getByText(/te cuesta entre Bs 11,18 y Bs 12,70/)).toBeInTheDocument();
    expect(screen.getByText("Alcanza para 120 platos")).toBeInTheDocument();
    expect(screen.getByText("Lo primero que se acaba: Pollo para broaster.")).toBeInTheDocument();
    // Ya es «Con receta»: se puede volver atrás.
    expect(screen.getByRole("button", { name: "Volver a Elaborado" })).toBeInTheDocument();
  });

  it("el costo cambia en vivo, con las cuentas del backend", async () => {
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Más Aceite" }));
    expect(within(fila("Aceite")).getByText("2 porciones = 80 ml")).toBeInTheDocument();
    expect(within(fila("Aceite")).getByText("Bs 0,62 cada porción")).toBeInTheDocument();
    expect(within(fila("Aceite")).getByText("Bs 1,24")).toBeInTheDocument();
    expect(screen.getByText("1 insumo · Bs 1,24")).toBeInTheDocument();
    // 12,43 + 0,62
    expect(within(cuanto()).getByText("Costo del plato").nextSibling).toHaveTextContent("Bs 13,05");
    // El stock no se sabe acá: se recalcula al guardar.
    expect(screen.getByText("Para cuántos platos alcanza se ve al guardar.")).toBeInTheDocument();

    // Sacar la papa: el rango ya no la cuenta.
    fireEvent.click(screen.getByRole("button", { name: "Sacar Papa de la receta" }));
    expect(screen.queryByText("Papa", { selector: "p" })).not.toBeInTheDocument();
    expect(within(cuanto()).getByText("Costo del plato").nextSibling).toHaveTextContent("Bs 12,25");
  });

  it("para sumar se ofrecen los insumos listos; el que no tiene rinde, apagado", async () => {
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    // Ni lo que ya está en la receta ni el pollo (va en Presas).
    expect(screen.queryByRole("button", { name: "+ Arroz" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Pollo para broaster" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Comino.*Falta completar/ })).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "+ Yuca" }));
    expect(within(fila("Yuca")).getByText("1 porción ≈ 167 g")).toBeInTheDocument();
    expect(within(fila("Yuca")).getByText("Sin costo")).toBeInTheDocument();
    expect(within(fila("Yuca")).getByText("falta su primera compra")).toBeInTheDocument();
    expect(
      within(cuanto()).getByText(/^Costo incompleto: Yuca todavía no tiene ninguna compra, así que no entra en la cuenta/),
    ).toBeInTheDocument();
  });

  it("«Guardar» manda la receta entera, en orden, con el «puro» de cada guarnición", async () => {
    const { onGuardada } = await montar(RECETA);

    fireEvent.click(within(fila("Plátano")).getByRole("button", { name: PURO(false) }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });

    expect(apiRecetas.guardar).toHaveBeenCalledWith(12, {
      conReceta: true,
      lineas: [
        { insumoId: 1, porciones: 1, grupo: "FIJO", puro: false },
        { insumoId: 2, porciones: 1, grupo: "GUARNICION", puro: true },
        { insumoId: 3, porciones: 1, grupo: "GUARNICION", puro: true },
        { insumoId: 4, porciones: 1, grupo: "GUARNICION", puro: true },
        { insumoId: 5, porciones: 2, grupo: "PRESA", puro: false },
      ],
    });
    expect(onGuardada).toHaveBeenCalledWith(expect.objectContaining({ platoId: 12, conReceta: true }));
  });

  it("un plato sin receta avisa que pasa a «Con receta», y vacía no se guarda", async () => {
    await montar(VACIA);

    expect(screen.getByText(/^Al guardar, este plato pasa a «Con receta»/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Volver a Elaborado" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(screen.getByText("Agregá al menos un insumo a la receta.")).toBeInTheDocument();
    expect(apiRecetas.guardar).not.toHaveBeenCalled();
  });

  it("las presas: de qué pollo y cuántas, y lo que pasa al vender", async () => {
    await montar(VACIA);

    fireEvent.click(screen.getByRole("button", { name: "+ Pollo para broaster" }));
    expect(screen.getByText("Elegí cuántas presas lleva.")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(screen.getByText("Elegí cuántas presas lleva el plato.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "4" }));
    expect(screen.getByText("4 presas de Pollo para broaster")).toBeInTheDocument();
    expect(screen.getByText(/^Una de cada una: ala, pecho, pierna y contra/)).toBeInTheDocument();
    // 4 × 4,6125 = 18,45
    expect(within(cuanto()).getByText("Costo del plato").nextSibling).toHaveTextContent("Bs 18,45");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(apiRecetas.guardar).toHaveBeenCalledWith(40, {
      conReceta: true,
      lineas: [{ insumoId: 5, porciones: 4, grupo: "PRESA", puro: false }],
    });
  });

  it("sin el ajuste de elegir la presa, el de 1 o 2 sale de la que haya", async () => {
    sesion.recetas = { activas: true, elegirPresa: false, puroDoble: true };
    await montar(RECETA);
    expect(screen.getByText("No se pregunta al vender: sale de la presa que haya.")).toBeInTheDocument();
  });

  it("sin `costos.ver` no hay plata: ni «Cuánto te deja» ni costos en los renglones", async () => {
    const sinPlata: RecetaPlato = {
      ...RECETA,
      lineas: RECETA.lineas.map((l) => ({ ...l, costoPorcion: null, costo: null })),
      costo: null,
      costoMinimo: null,
      costoMaximo: null,
    };
    vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS.map((i) => ({ ...i, costoPorcion: null })));
    await montar(sinPlata);

    expect(screen.queryByRole("region", { name: "Cuánto te deja" })).not.toBeInTheDocument();
    // El rinde no es plata: qué es la porción y cuánto es se siguen viendo.
    expect(within(fila("Aceite")).getByText("20 litros rinden 500 porciones")).toBeInTheDocument();
    expect(within(fila("Aceite")).getByText("1 porción = 40 ml")).toBeInTheDocument();
    expect(within(fila("Aceite")).queryByText(/Bs/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sin costo|costo incompleto|falta su primera compra/i)).not.toBeInTheDocument();
    // Los encabezados dicen cuántos insumos, sin lo que suman.
    expect(screen.getByText("3 insumos")).toBeInTheDocument();
    // El resumen queda como ficha de la receta: sin la columna de costo ni el pie.
    expect(within(resumen()).getAllByRole("row").map((f) => f.textContent)).toEqual([
      "InsumoEn este plato",
      "Aceite1 porción",
      "Arroz1 porción",
      "Papa1 porción",
      "Plátano1 porción",
      "Pollo para broaster2 presas",
    ]);
    expect(within(resumen()).queryByText(/Bs/)).not.toBeInTheDocument();
    // Lo del stock no es plata: se sigue viendo.
    expect(screen.getByText("Alcanza para 120 platos")).toBeInTheDocument();
  });

  it("«Volver a Elaborado» pide confirmación y guarda sin la receta", async () => {
    const { onGuardada } = await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Volver a Elaborado" }));
    const dialogo = screen.getByRole("dialog", { name: "Volver a Elaborado" });
    await act(async () => {
      fireEvent.click(within(dialogo).getByRole("button", { name: "Volver a Elaborado" }));
    });
    expect(apiRecetas.guardar).toHaveBeenCalledWith(12, expect.objectContaining({ conReceta: false }));
    expect(vi.mocked(apiRecetas.guardar).mock.calls[0][1].lineas).toHaveLength(5);
    expect(onGuardada).toHaveBeenCalledWith(expect.objectContaining({ conReceta: false }));
  });

  it("copiar la receta de otro plato reemplaza los renglones", async () => {
    await montar(VACIA, { platos: [{ id: 12, nombre: "Broaster cuarto" }, { id: 40, nombre: "Alitas" }] });

    // El plato que se edita no se ofrece.
    expect(screen.queryByRole("button", { name: "Alitas" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Broaster cuarto" }));
    });
    expect(apiRecetas.receta).toHaveBeenLastCalledWith(12, undefined);
    expect(screen.getByText("Copiaste la receta de Broaster cuarto: revisala y guardá.")).toBeInTheDocument();
    expect(fila("Aceite")).toBeInTheDocument();
    expect(screen.getByText("2 presas de Pollo para broaster")).toBeInTheDocument();
  });

  it("«Registrar la compra» lleva a Movimientos; con cambios sin guardar, primero pregunta", async () => {
    const conYuca: RecetaPlato = { ...RECETA, lineas: [...RECETA.lineas, linea(6, "FIJO", 1)], sinCosto: ["Yuca"] };
    await montar(conYuca);

    fireEvent.click(screen.getByRole("button", { name: "Más Aceite" }));
    fireEvent.click(within(cuanto()).getByRole("button", { name: "Registrar la compra" }));
    const dialogo = screen.getByRole("dialog", { name: "Salir sin guardar" });
    expect(within(dialogo).getByText(SALIR)).toBeInTheDocument();
    expect(screen.queryByText(/ahora en/)).not.toBeInTheDocument();

    fireEvent.click(within(dialogo).getByRole("button", { name: "Salir sin guardar" }));
    expect(await screen.findByText("ahora en /inventario/movimientos?nuevo=entrada")).toBeInTheDocument();
  });

  it("un insumo dado de baja queda marcado y no deja guardar hasta sacarlo", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS.filter((i) => i.id !== 4));
    await montar(RECETA);

    expect(within(fila("Plátano")).getByText(/Ya no está entre tus insumos listos para recetas/)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(screen.getByText(/^«Plátano» ya no está entre tus insumos/)).toBeInTheDocument();
    expect(apiRecetas.guardar).not.toHaveBeenCalled();
  });

  // ── La receta clara (CONTRATO-receta-clara, 28-nov) ───────────────────────

  it("la guía «Cómo se arma una receta» va abierta con la receta vacía", async () => {
    await montar(VACIA);

    expect(screen.getByRole("button", { name: "Cómo se arma una receta" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/^La porción es la medida de tu cocina/)).toBeInTheDocument();
    expect(screen.getByText(/^Cada tamaño es un plato con su receta/)).toBeInTheDocument();
    // Lo que se puede quitar, vacío, con sus palabras para cualquier cocina.
    expect(screen.getByRole("heading", { name: "Guarnición o ingredientes que se pueden quitar" })).toBeInTheDocument();
    expect(screen.getByText("Sale completo · el cajero marca sólo lo que el cliente no quiere")).toBeInTheDocument();
    expect(screen.getByText("Este plato todavía no tiene nada que el cliente pueda quitar.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agregar lo que se puede quitar" })).toBeInTheDocument();
    expect(screen.queryByText(/^«Pura papa»/)).not.toBeInTheDocument();
    // Sin renglones no hay resumen.
    expect(screen.queryByRole("table", { name: "Resumen del plato" })).not.toBeInTheDocument();
  });

  it("la guía nombra la «Planilla de recetas» sólo a quien puede abrir «Costos de platos» (es texto, no un enlace)", async () => {
    await montar(VACIA);
    const paso3 = () => screen.getByText(/^Cada tamaño es un plato con su receta/);
    expect(paso3()).not.toHaveTextContent(/Planilla de recetas/);
    cleanup();

    sesion.secciones = ["insumos", "costos_platos"];
    await montar(VACIA);
    expect(paso3()).toHaveTextContent(
      /cambiá las cantidades\. O cargá todos los tamaños juntos en «Planilla de recetas», dentro de Costos de platos\.$/,
    );
    expect(within(paso3()).queryByRole("link")).not.toBeInTheDocument();
  });

  it("con renglones la guía va plegada en una línea y se abre al tocar", async () => {
    await montar(RECETA);

    const guia = screen.getByRole("button", { name: "Cómo se arma una receta" });
    expect(guia).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText(/^La porción es la medida de tu cocina/)).not.toBeInTheDocument();
    fireEvent.click(guia);
    expect(guia).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/^La porción es la medida de tu cocina/)).toBeInTheDocument();
  });

  it("el «puro»: en cada renglón, y la ayuda una sola vez debajo de la lista según el ajuste", async () => {
    await montar(RECETA);
    expect(screen.getAllByRole("button", { name: /^Se puede pedir «puro» \(sólo eso, sin lo demás\)/ })).toHaveLength(3);
    expect(screen.getAllByText("«Pura papa»: va sólo la papa y descuenta doble porción.")).toHaveLength(1);
  });

  it("con el ajuste de «puro» en la misma porción, la ayuda lo dice", async () => {
    sesion.recetas = { activas: true, elegirPresa: true, puroDoble: false };
    await montar(RECETA);
    expect(screen.getByText("«Pura papa»: va sólo la papa y descuenta la misma porción.")).toBeInTheDocument();
  });

  it("sin un pollo entre los insumos no hay presas: sólo una línea de cómo tenerlas", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS.filter((i) => i.id !== 5));
    await montar(VACIA);

    expect(screen.queryByRole("heading", { name: "Presas" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Elegí de qué pollo/)).not.toBeInTheDocument();
    expect(screen.getByText(/^¿Vendés pollo por presas\? Cargá el pollo en Insumos como «pollo entero»/)).toBeInTheDocument();
  });

  it("con un pollo entero entre los insumos, las presas aparecen", async () => {
    await montar(VACIA);

    expect(screen.getByRole("heading", { name: "Presas" })).toBeInTheDocument();
    expect(screen.getByText("¿Lleva presas? Elegí de qué pollo:")).toBeInTheDocument();
    expect(screen.queryByText(/^¿Vendés pollo por presas/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "+ Pollo para broaster" }));
    fireEvent.click(screen.getByRole("button", { name: "4" }));
    expect(screen.getByText("4 presas = 0,5 unidades")).toBeInTheDocument();
  });

  it("si la receta ya trae presas, se ven aunque el pollo ya no esté entre los insumos", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS.filter((i) => i.id !== 5));
    await montar(RECETA);

    expect(screen.getByRole("heading", { name: "Presas" })).toBeInTheDocument();
    expect(screen.getByText("2 presas de Pollo para broaster")).toBeInTheDocument();
    expect(screen.queryByText(/^¿Vendés pollo por presas/)).not.toBeInTheDocument();
  });

  it("un backend de antes, sin el rinde: el renglón no dice qué es la porción ni cuánto es, y lo demás sigue", async () => {
    const sinRinde = <T extends object>(x: T): T => ({ ...x, rindeCantidad: undefined, rindePorciones: undefined });
    vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS.map(sinRinde));
    await montar({ ...RECETA, lineas: RECETA.lineas.map((l) => ({ ...sinRinde(l), unidad: undefined })) });

    expect(within(fila("Aceite")).queryByText(/rinde|=|≈/)).not.toBeInTheDocument();
    expect(screen.queryByText(/presas = /)).not.toBeInTheDocument();
    expect(within(fila("Aceite")).getByText("Bs 0,62 cada porción")).toBeInTheDocument();
    expect(within(resumen()).getAllByRole("row")).toHaveLength(9);
  });

  it("medias porciones con los botones: de 1 a 0,5 (y ahí se apaga); de menos de 1, a 1", async () => {
    await montar(RECETA);
    const menos = screen.getByRole("button", { name: "Menos Aceite" });
    const mas = screen.getByRole("button", { name: "Más Aceite" });
    const campo = screen.getByRole("textbox", { name: "Porciones de Aceite" });

    expect(campo).toHaveValue("1");
    fireEvent.click(menos);
    expect(campo).toHaveValue("0.5");
    expect(menos).toBeDisabled();
    expect(within(fila("Aceite")).getByText("0,5 porciones = 20 ml")).toBeInTheDocument();
    fireEvent.click(mas);
    expect(campo).toHaveValue("1");
    fireEvent.click(mas);
    expect(campo).toHaveValue("2");
    // Escribir el número sigue valiendo; desde 1,5 los botones van de a 1.
    fireEvent.change(campo, { target: { value: "1,5" } });
    expect(campo).toHaveValue("1.5");
    fireEvent.click(menos);
    expect(campo).toHaveValue("0.5");
    fireEvent.change(campo, { target: { value: "0,25" } });
    expect(menos).toBeDisabled();
    fireEvent.click(mas);
    expect(campo).toHaveValue("1");
  });

  it("el resumen del plato: la planilla en el orden de la pantalla, con las cifras de «Cuánto te deja»", async () => {
    await montar(RECETA);

    expect(within(resumen()).getAllByRole("row").map((f) => f.textContent)).toEqual([
      "InsumoEn este platoCosto",
      "Aceite1 porciónBs 0,62",
      "Arroz1 porciónBs 0,53",
      "Papa1 porciónBs 0,80",
      "Plátano1 porciónBs 1,25",
      "Pollo para broaster2 presasBs 9,23",
      "Costo del platoBs 12,43",
      "Precio de ventaBs 28,00",
      "Te quedanBs 15,57",
    ]);
    expect(within(cuanto()).getByText("Ganás por plato").nextSibling).toHaveTextContent("Bs 15,57");
  });

  it("en el resumen, un insumo sin costo dice «Sin costo»; si el plato cuesta más de lo que se cobra, «Perdés» en rojo", async () => {
    await montar({ ...RECETA, precio: 10, lineas: [...RECETA.lineas, linea(6, "FIJO", 1)], sinCosto: ["Yuca"] });

    // La yuca va con lo fijo: en el orden de la pantalla, después del aceite.
    expect(within(resumen()).getAllByRole("row")[2]).toHaveTextContent("Yuca1 porciónSin costo");
    const perdes = within(resumen()).getByRole("rowheader", { name: "Perdés" }).closest("tr")!;
    expect(perdes).toHaveTextContent("PerdésBs 2,43");
    expect(perdes).toHaveClass("text-danger-text");
    expect(within(resumen()).queryByText("Te quedan")).not.toBeInTheDocument();
    expect(within(cuanto()).getByText("Perdés por plato").nextSibling).toHaveTextContent("Bs 2,43");
  });

  it("«Cargar un insumo nuevo», sin cambios, lleva a Insumos", async () => {
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Agregar lo que se puede quitar" }));
    fireEvent.click(screen.getByRole("button", { name: "Cargar un insumo nuevo" }));
    expect(await screen.findByText("ahora en /inventario/insumos")).toBeInTheDocument();
  });

  it("«Cargar un insumo nuevo» con cambios sin guardar pregunta con el mismo «Salir sin guardar»", async () => {
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Más Aceite" }));
    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    fireEvent.click(screen.getByRole("button", { name: "Cargar un insumo nuevo" }));
    const dialogo = screen.getByRole("dialog", { name: "Salir sin guardar" });
    expect(within(dialogo).getByText(SALIR)).toBeInTheDocument();
    expect(screen.queryByText(/ahora en/)).not.toBeInTheDocument();

    fireEvent.click(within(dialogo).getByRole("button", { name: "Salir sin guardar" }));
    expect(await screen.findByText("ahora en /inventario/insumos")).toBeInTheDocument();
  });

  it("sin permiso para abrir Insumos, «Cargar un insumo nuevo» no se ofrece", async () => {
    sesion.secciones = [];
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    expect(screen.getByRole("button", { name: "+ Yuca" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cargar un insumo nuevo" })).not.toBeInTheDocument();
  });
});
