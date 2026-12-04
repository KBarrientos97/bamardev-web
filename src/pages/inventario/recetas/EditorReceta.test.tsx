import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { costoCantidad, costoRenglon } from "../../../lib/recetas/calculo";
import type { GrupoReceta, InsumoReceta, LineaRecetaPlato, RecetaPlato } from "../../../lib/recetas/tipos";
import { historialDePrueba } from "../../../test/historial";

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
        <Route path="/inventario/produccion" element={<Ubicacion />} />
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

  it("para sumar se ofrecen los insumos que no están; el que no tiene rinde entra en su unidad exacta", async () => {
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    // Ni lo que ya está en la receta ni el pollo (va en Presas).
    expect(screen.queryByRole("button", { name: "+ Arroz" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Pollo para broaster" })).not.toBeInTheDocument();
    // Desde el 29-nov (CONTRATO-produccion-mermas §2.3) ya no va apagado: entra en gramos.
    expect(screen.getByRole("button", { name: "+ Comino En gramos" })).toBeEnabled();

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

  it("sin el ajuste de preguntar la presa, el de 1 o 2 sale de la que haya y se marca desde el pedido si la piden", async () => {
    sesion.recetas = { activas: true, elegirPresa: false, puroDoble: true };
    await montar(RECETA);
    expect(
      screen.getByText("No se pregunta al vender: sale de la presa que haya. Si el cliente pide una, el cajero la marca desde el pedido."),
    ).toBeInTheDocument();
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

  it("Cancelar, la X o Escape con cambios sin guardar preguntan; sin cambios cierran directo", async () => {
    const { onClose } = await montar(RECETA);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Más Aceite" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByText(SALIR)).toBeInTheDocument();
    // Escape cierra la pregunta, no el editor con la receta.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Salir sin guardar" })).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);

    // La X también pregunta; «Salir sin guardar» cierra.
    fireEvent.click(within(screen.getByRole("dialog", { name: /^Receta · / })).getAllByRole("button", { name: "Cerrar" })[0]);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledTimes(2);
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

// ── Porciones o gramos (CONTRATO-produccion-mermas §2.3, 29-nov) ─────────────

/** Lo que cuesta la unidad base de cada insumo (el costo de su ficha): el kilo de arroz, el litro de aceite… */
const COSTO_BASE: Record<number, number> = { 1: 15.5, 2: 6.3, 3: 3.2, 4: 2.5, 5: 36.9, 7: 80 };
/** Los mismos insumos con el costo de su unidad base, como los manda el backend desde el 29-nov. */
const CON_BASE: InsumoReceta[] = INSUMOS.map((i) => ({ ...i, costoBase: COSTO_BASE[i.id] ?? null }));

/** Un renglón guardado por cantidad, en la unidad base del insumo. */
function porCantidad(insumoId: number, grupo: GrupoReceta, cantidad: number, puro = false): LineaRecetaPlato {
  const i = CON_BASE.find((x) => x.id === insumoId)!;
  return {
    ...linea(insumoId, grupo, 1, puro),
    porciones: null,
    cantidad,
    costoBase: i.costoBase,
    costo: costoCantidad(i.costoBase, cantidad),
  };
}

/** El cuarto pesado: 5 g de comino (sin rinde), 150 g de arroz y 1,2 kg de papa; lo demás, por porciones. */
const POR_CANTIDAD: RecetaPlato = {
  ...RECETA,
  lineas: [
    linea(1, "FIJO", 1),
    porCantidad(7, "FIJO", 0.005),
    porCantidad(2, "GUARNICION", 0.15, true),
    porCantidad(3, "GUARNICION", 1.2, true),
    linea(4, "GUARNICION", 1),
    linea(5, "PRESA", 2),
  ],
  // 0,62 + 0,40 + 0,95 + 3,84 + 1,25 + 9,23
  costo: 16.29,
};

const unidadDe = (nombre: string) => within(fila(nombre)).getByRole("combobox", { name: `Unidad de ${nombre}` });
const opciones = (select: HTMLElement) => Array.from((select as HTMLSelectElement).options).map((o) => o.textContent);

describe("EditorReceta · porciones o gramos", () => {
  it("cambiar la unidad convierte lo escrito, no lo borra: 3 porciones de arroz son 250 g, y se guarda la cantidad", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_BASE);
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Más Arroz" }));
    fireEvent.click(screen.getByRole("button", { name: "Más Arroz" }));
    expect(screen.getByRole("textbox", { name: "Porciones de Arroz" })).toHaveValue("3");
    // La porción del insumo y sus unidades exactas.
    expect(opciones(unidadDe("Arroz"))).toEqual(["porciones", "gramos", "kg"]);
    expect(opciones(unidadDe("Plátano"))).toEqual(["porciones", "unidades"]);
    expect(opciones(unidadDe("Aceite"))).toEqual(["porciones", "ml", "litros"]);
    // Las presas no cambian: siempre en presas.
    expect(screen.queryByRole("combobox", { name: "Unidad de Pollo para broaster" })).not.toBeInTheDocument();

    fireEvent.change(unidadDe("Arroz"), { target: { value: "CHICA" } });
    expect(screen.getByRole("textbox", { name: "Cuánto Arroz" })).toHaveValue("250");
    expect(within(fila("Arroz")).getByText("250 g = 3 porciones")).toBeInTheDocument();
    // Qué es la porción se sigue diciendo: el rinde no cambió.
    expect(within(fila("Arroz")).getByText("1 kilo rinde 12 porciones")).toBeInTheDocument();
    // A la derecha, lo que suma (6,30 × 0,25) y lo que cuesta el kilo.
    expect(within(fila("Arroz")).getByText("Bs 1,58")).toBeInTheDocument();
    expect(within(fila("Arroz")).getByText("Bs 6,30 el kilo")).toBeInTheDocument();

    fireEvent.change(unidadDe("Arroz"), { target: { value: "BASE" } });
    expect(screen.getByRole("textbox", { name: "Cuánto Arroz" })).toHaveValue("0.25");
    expect(within(fila("Arroz")).getByText("0,25 kg = 3 porciones")).toBeInTheDocument();

    fireEvent.change(unidadDe("Arroz"), { target: { value: "PORCION" } });
    expect(screen.getByRole("textbox", { name: "Porciones de Arroz" })).toHaveValue("3");
    expect(within(fila("Arroz")).getByText("3 porciones = 250 g")).toBeInTheDocument();
    expect(within(fila("Arroz")).getByText("Bs 0,53 cada porción")).toBeInTheDocument();

    // En gramos se guarda la cantidad en la unidad base; lo demás, como siempre.
    fireEvent.change(unidadDe("Arroz"), { target: { value: "CHICA" } });
    expect(screen.getByRole("textbox", { name: "Cuánto Arroz" })).toHaveValue("250");
    expect(within(resumen()).getAllByRole("row")[2]).toHaveTextContent("Arroz250 g (3 porciones)Bs 1,58");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(apiRecetas.guardar).toHaveBeenCalledWith(12, {
      conReceta: true,
      lineas: [
        { insumoId: 1, porciones: 1, grupo: "FIJO", puro: false },
        { insumoId: 2, cantidad: 0.25, grupo: "GUARNICION", puro: true },
        { insumoId: 3, porciones: 1, grupo: "GUARNICION", puro: true },
        { insumoId: 4, porciones: 1, grupo: "GUARNICION", puro: false },
        { insumoId: 5, porciones: 2, grupo: "PRESA", puro: false },
      ],
    });
  });

  it("al volver a porciones sin tocar el número vuelve lo escrito (1 porción → 83 g → 1 porción); si se tocó, se convierte", async () => {
    await montar(RECETA);

    fireEvent.change(unidadDe("Arroz"), { target: { value: "CHICA" } });
    expect(screen.getByRole("textbox", { name: "Cuánto Arroz" })).toHaveValue("83");
    // 83 g son 0,996 porciones: se dice con «≈».
    expect(within(fila("Arroz")).getByText("83 g ≈ 1 porción")).toBeInTheDocument();
    fireEvent.change(unidadDe("Arroz"), { target: { value: "PORCION" } });
    expect(screen.getByRole("textbox", { name: "Porciones de Arroz" })).toHaveValue("1");
    // Volver a como estaba no es un cambio.
    expect(screen.getByText("Alcanza para 120 platos")).toBeInTheDocument();

    fireEvent.change(unidadDe("Arroz"), { target: { value: "CHICA" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Cuánto Arroz" }), { target: { value: "100" } });
    fireEvent.change(unidadDe("Arroz"), { target: { value: "PORCION" } });
    expect(screen.getByRole("textbox", { name: "Porciones de Arroz" })).toHaveValue("1.2");
  });

  it("un insumo sin rinde entra en gramos, vacío, y cuesta lo que cuesta su kilo", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_BASE);
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Comino En gramos" }));
    const campo = within(fila("Comino")).getByRole("textbox", { name: "Cuánto Comino" });
    // Vacío de entrada, y sin tomar el foco solo.
    expect(campo).toHaveValue("");
    expect(campo).not.toHaveFocus();
    expect(unidadDe("Comino")).toHaveValue("CHICA");
    expect(opciones(unidadDe("Comino"))).toEqual(["gramos", "kg"]);
    expect(within(fila("Comino")).getByText("Poné cuántos gramos")).toBeInTheDocument();
    // Sin rinde no hay qué es una porción ni equivalencia.
    expect(within(fila("Comino")).queryByText(/rinde|=|≈|Falta completar/)).not.toBeInTheDocument();
    expect(within(fila("Comino")).getByText("Bs 80,00 el kilo")).toBeInTheDocument();

    // Vacío no se guarda.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(screen.getByText("Revisá la cantidad de «Comino»: tiene que ser más de 0 y en gramos enteros.")).toBeInTheDocument();
    expect(apiRecetas.guardar).not.toHaveBeenCalled();

    fireEvent.change(campo, { target: { value: "5" } });
    expect(within(fila("Comino")).getByText("Bs 0,40")).toBeInTheDocument();
    expect(within(fila("Comino")).queryByText("Poné cuántos gramos")).not.toBeInTheDocument();
    // Los botones van de a 10 gramos; por debajo de 10, «menos» se apaga.
    fireEvent.click(within(fila("Comino")).getByRole("button", { name: "Más Comino" }));
    expect(campo).toHaveValue("15");
    fireEvent.click(within(fila("Comino")).getByRole("button", { name: "Menos Comino" }));
    expect(campo).toHaveValue("5");
    expect(within(fila("Comino")).getByRole("button", { name: "Menos Comino" })).toBeDisabled();
    // Lo de siempre suma 0,62 + 0,40; el plato, 12,43 + 0,40.
    expect(screen.getByText("2 insumos · Bs 1,02")).toBeInTheDocument();
    expect(within(cuanto()).getByText("Costo del plato").nextSibling).toHaveTextContent("Bs 12,83");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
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

  it("medio gramo no vale: se dice qué vale y no se guarda", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_BASE);
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Comino En gramos" }));
    fireEvent.change(within(fila("Comino")).getByRole("textbox", { name: "Cuánto Comino" }), { target: { value: "2,5" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(screen.getByText("Revisá la cantidad de «Comino»: tiene que ser más de 0 y en gramos enteros.")).toBeInTheDocument();
    expect(apiRecetas.guardar).not.toHaveBeenCalled();
  });

  it("una receta guardada por cantidad se reabre en gramos (o en kilos) y el resumen dice la equivalencia", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_BASE);
    await montar(POR_CANTIDAD);

    expect(within(fila("Arroz")).getByRole("textbox", { name: "Cuánto Arroz" })).toHaveValue("150");
    expect(unidadDe("Arroz")).toHaveValue("CHICA");
    expect(within(fila("Arroz")).getByText("150 g = 1,8 porciones")).toBeInTheDocument();
    expect(within(fila("Arroz")).getByText("Bs 0,95")).toBeInTheDocument();
    expect(within(fila("Arroz")).getByText("Bs 6,30 el kilo")).toBeInTheDocument();
    // Desde 1 kg, en kilos.
    expect(within(fila("Papa")).getByRole("textbox", { name: "Cuánto Papa" })).toHaveValue("1.2");
    expect(unidadDe("Papa")).toHaveValue("BASE");
    expect(within(fila("Papa")).getByText("1,2 kg = 4,8 porciones")).toBeInTheDocument();
    expect(within(fila("Comino")).getByRole("textbox", { name: "Cuánto Comino" })).toHaveValue("5");
    // Sin cambios: lo que dijo el backend.
    expect(screen.getByText("Alcanza para 120 platos")).toBeInTheDocument();
    expect(within(cuanto()).getByText("Costo del plato").nextSibling).toHaveTextContent("Bs 16,29");

    expect(within(resumen()).getAllByRole("row").map((f) => f.textContent)).toEqual([
      "InsumoEn este platoCosto",
      "Aceite1 porciónBs 0,62",
      "Comino5 gBs 0,40",
      "Arroz150 g (1,8 porciones)Bs 0,95",
      "Papa1,2 kg (4,8 porciones)Bs 3,84",
      "Plátano1 porciónBs 1,25",
      "Pollo para broaster2 presasBs 9,23",
      "Costo del platoBs 16,29",
      "Precio de ventaBs 28,00",
      "Te quedanBs 11,71",
    ]);

    // De gramos a kilos se manda lo mismo: no es un cambio.
    fireEvent.change(unidadDe("Arroz"), { target: { value: "BASE" } });
    expect(screen.getByRole("textbox", { name: "Cuánto Arroz" })).toHaveValue("0.15");
    expect(screen.getByText("Alcanza para 120 platos")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(apiRecetas.guardar).toHaveBeenCalledWith(12, {
      conReceta: true,
      lineas: [
        { insumoId: 1, porciones: 1, grupo: "FIJO", puro: false },
        { insumoId: 7, cantidad: 0.005, grupo: "FIJO", puro: false },
        { insumoId: 2, cantidad: 0.15, grupo: "GUARNICION", puro: true },
        { insumoId: 3, cantidad: 1.2, grupo: "GUARNICION", puro: true },
        { insumoId: 4, porciones: 1, grupo: "GUARNICION", puro: false },
        { insumoId: 5, porciones: 2, grupo: "PRESA", puro: false },
      ],
    });
  });

  it("sin `costos.ver`, un renglón por cantidad tampoco muestra plata", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_BASE.map((i) => ({ ...i, costoPorcion: null, costoBase: null })));
    await montar({
      ...POR_CANTIDAD,
      lineas: POR_CANTIDAD.lineas.map((l) => ({ ...l, costoPorcion: null, costoBase: null, costo: null })),
      costo: null,
      costoMinimo: null,
      costoMaximo: null,
    });

    // El rinde no es plata: la equivalencia se sigue viendo.
    expect(within(fila("Arroz")).getByText("150 g = 1,8 porciones")).toBeInTheDocument();
    expect(within(fila("Arroz")).queryByText(/Bs/)).not.toBeInTheDocument();
    expect(screen.queryByText(/sin costo|falta su primera compra/i)).not.toBeInTheDocument();
    expect(within(resumen()).getAllByRole("row")[3]).toHaveTextContent(/^Arroz150 g \(1,8 porciones\)$/);
    expect(within(resumen()).queryByText(/Bs/)).not.toBeInTheDocument();
  });

  it("«Volver a Elaborado» guarda los renglones por cantidad con su cantidad", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_BASE);
    await montar(POR_CANTIDAD);

    fireEvent.click(screen.getByRole("button", { name: "Volver a Elaborado" }));
    await act(async () => {
      fireEvent.click(within(screen.getByRole("dialog", { name: "Volver a Elaborado" })).getByRole("button", { name: "Volver a Elaborado" }));
    });
    const lineas = vi.mocked(apiRecetas.guardar).mock.calls[0][1].lineas;
    expect(lineas).toHaveLength(6);
    expect(lineas[1]).toEqual({ insumoId: 7, cantidad: 0.005, grupo: "FIJO", puro: false });
  });

  it("la guía suma un punto: «¿Porciones o gramos?»", async () => {
    await montar(VACIA);

    expect(screen.getByText("¿Porciones o gramos?")).toBeInTheDocument();
    expect(
      screen.getByText(
        /^Si en tu cocina se sirve «a ojo», dejalo en porciones: vos dijiste para cuánto alcanza cada insumo y el sistema hace la cuenta\. Si pesás, o es algo que no va por plato \(sal, aceite\), cambiá la unidad del renglón a gramos o mililitros\.$/,
      ),
    ).toBeInTheDocument();
  });
});

// ── Preparados en la receta de un plato (CONTRATO-produccion-mermas §3.5 y §3.6) ──

describe("EditorReceta · con preparados", () => {
  /**
   * Con «Preparaciones y producción» prendido, `GET /recetas-plato/insumos`
   * trae los preparados marcados (`sePrepara`) y lo que lleva cada uno en su
   * receta (`lleva`, un nivel).
   */
  const LLAJUA: InsumoReceta = {
    id: 30,
    nombre: "Llajua",
    unidad: "Litro",
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    configurado: false,
    seCuenta: false,
    partes: null,
    costoPorcion: null,
    costoBase: 18,
    sePrepara: true,
    lleva: [1, 6],
  };
  /** Un pollo que la cocina deja listo: sus presas van en «Presas»; su receta lleva el pollo crudo y aceite. */
  const BROASTER: InsumoReceta = {
    id: 31,
    nombre: "Pollo broaster",
    unidad: "Unidad",
    porcionNombre: "presa",
    rindeCantidad: 1,
    rindePorciones: 8,
    configurado: true,
    seCuenta: true,
    partes: "POLLO_8",
    costoPorcion: 3.3,
    costoBase: 26.4,
    sePrepara: true,
    lleva: [5, 1],
  };
  const CON_PREPARADOS: InsumoReceta[] = [...INSUMOS, LLAJUA, BROASTER];

  /** Un renglón de un preparado en la receta, como lo devuelve el backend. */
  function deUnPreparado(i: InsumoReceta, grupo: GrupoReceta, medida: { porciones: number | null; cantidad?: number | null }): LineaRecetaPlato {
    return {
      insumoId: i.id,
      nombre: i.nombre,
      grupo,
      ...medida,
      puro: false,
      porcionNombre: i.porcionNombre,
      unidad: i.unidad,
      rindeCantidad: i.rindeCantidad,
      rindePorciones: i.rindePorciones,
      partes: i.partes,
      seCuenta: i.seCuenta,
      costoPorcion: i.costoPorcion,
      costo: null,
    };
  }

  it("«Agregar un insumo» marca los preparados con la pastilla «Preparado»", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_PREPARADOS);
    await montar(RECETA);

    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    // Sin rinde, además dice en qué entra.
    expect(screen.getByRole("button", { name: "+ Llajua Preparado En ml" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "+ Yuca" })).toBeInTheDocument();
  });

  it("un insumo que el plato lleva suelto y también dentro de un preparado del plato: se avisa, en ámbar, y se guarda igual", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_PREPARADOS);
    await montar({
      ...RECETA,
      lineas: [...RECETA.lineas, deUnPreparado(LLAJUA, "FIJO", { porciones: null, cantidad: 0.05 })],
    });

    expect(within(fila("Aceite")).getByRole("note")).toHaveTextContent(
      "Aceite ya va en la receta de Llajua. Si lo dejás también acá, se descuenta dos veces.",
    );
    // Los demás renglones (y el preparado mismo) no dicen nada.
    expect(within(fila("Arroz")).queryByRole("note")).not.toBeInTheDocument();
    expect(within(fila("Llajua")).queryByRole("note")).not.toBeInTheDocument();

    // No frena: se guarda la receta entera.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    expect(apiRecetas.guardar).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiRecetas.guardar).mock.calls[0][1].lineas).toContainEqual({
      insumoId: 30,
      cantidad: 0.05,
      grupo: "FIJO",
      puro: false,
    });

    // Sacar el preparado saca el aviso.
    fireEvent.click(screen.getByRole("button", { name: "Sacar Llajua de la receta" }));
    expect(within(fila("Aceite")).queryByRole("note")).not.toBeInTheDocument();
  });

  it("también con las presas: el pollo crudo en «Presas» y un preparado que ya lo lleva", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue(CON_PREPARADOS);
    // Lo fijo lleva el pollo broaster preparado (que ya usa el pollo crudo); las presas, el pollo crudo.
    await montar({
      ...RECETA,
      lineas: [deUnPreparado(BROASTER, "FIJO", { porciones: null, cantidad: 0.25 }), linea(5, "PRESA", 2)],
    });

    const presas = screen.getByRole("heading", { name: "Presas" }).closest("section")!;
    expect(within(presas).getByRole("note")).toHaveTextContent(
      "Pollo para broaster ya va en la receta de Pollo broaster. Si lo dejás también acá, se descuenta dos veces.",
    );
  });

  it("un preparado sin costo no «falta su primera compra» (no se compra): le falta costo a su receta", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([...INSUMOS, { ...LLAJUA, costoBase: null }, BROASTER]);
    await montar({
      ...RECETA,
      lineas: [...RECETA.lineas, linea(6, "GUARNICION", 1), deUnPreparado(LLAJUA, "FIJO", { porciones: null, cantidad: 0.05 })],
    });
    expect(within(fila("Llajua")).getByText("Sin costo")).toBeInTheDocument();
    expect(within(fila("Llajua")).getByText("le falta costo a su receta")).toBeInTheDocument();
    expect(within(fila("Llajua")).queryByText("falta su primera compra")).not.toBeInTheDocument();
    // Un insumo común sin compras, como siempre.
    expect(within(fila("Yuca")).getByText("Sin costo")).toBeInTheDocument();
    expect(within(fila("Yuca")).getByText("falta su primera compra")).toBeInTheDocument();
  });

  it("sin «Preparaciones y producción» no viaja `lleva`: no hay aviso", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([...INSUMOS, { ...LLAJUA, sePrepara: undefined, lleva: undefined }]);
    await montar({
      ...RECETA,
      lineas: [...RECETA.lineas, deUnPreparado(LLAJUA, "FIJO", { porciones: null, cantidad: 0.05 })],
    });
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });

  it("«Costo incompleto» por un preparado no manda a comprarlo: a Producción; un insumo, como siempre (3-dic)", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([...INSUMOS, { ...LLAJUA, costoBase: null }, BROASTER]);
    await montar({
      ...RECETA,
      lineas: [...RECETA.lineas, linea(6, "GUARNICION", 1), deUnPreparado(LLAJUA, "FIJO", { porciones: null, cantidad: 0.05 })],
      sinCosto: ["Yuca", "Llajua"],
    });
    const region = cuanto();
    expect(
      within(region).getByText(
        "Costo incompleto: Yuca todavía no tiene ninguna compra, así que no entra en la cuenta. Registrá su entrada en Movimientos y el costo se completa solo.",
      ),
    ).toBeInTheDocument();
    expect(
      within(region).getByText(
        "Costo incompleto: Llajua todavía no tiene costo, porque sale de su receta: armala en Producción (y registrá la compra de lo que lleva).",
      ),
    ).toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "Registrar la compra" })).toBeInTheDocument();
    fireEvent.click(within(region).getByRole("button", { name: "Ir a Producción" }));
    expect(await screen.findByText("ahora en /inventario/produccion")).toBeInTheDocument();
  });

  it("si sólo le falta costo a un preparado, no se ofrece «Registrar la compra»", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([...INSUMOS, { ...LLAJUA, costoBase: null }, BROASTER]);
    await montar({
      ...RECETA,
      lineas: [...RECETA.lineas, deUnPreparado(LLAJUA, "FIJO", { porciones: null, cantidad: 0.05 })],
      sinCosto: ["Llajua"],
    });
    expect(within(cuanto()).queryByRole("button", { name: "Registrar la compra" })).not.toBeInTheDocument();
    expect(within(cuanto()).getByRole("button", { name: "Ir a Producción" })).toBeInTheDocument();
  });
});

// 3-dic: el atrás del navegador (el gesto del teléfono) se llevaba la receta con los cambios.
describe("EditorReceta · el atrás del navegador", () => {
  let h: ReturnType<typeof historialDePrueba>;
  beforeEach(() => {
    h = historialDePrueba(5);
  });
  afterEach(() => h.limpiar());

  it("con cambios se queda y pregunta; «Salir sin guardar» cierra el editor sin repetir el viaje", async () => {
    const { onClose } = await montar(RECETA);
    fireEvent.click(screen.getByRole("button", { name: "Más Aceite" }));
    h.viajar(4);
    expect(h.go).toHaveBeenCalledWith(1);
    h.viajar(5);
    expect(h.router).not.toHaveBeenCalled();
    expect(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByText(SALIR)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(h.go).toHaveBeenCalledTimes(1);
  });

  it("sin cambios el atrás hace lo de siempre", async () => {
    const { onClose } = await montar(RECETA);
    h.viajar(4);
    expect(h.router).toHaveBeenCalledTimes(1);
    expect(h.go).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("«Sólo para llevar» (CONTRATO-para-llevar §7.3)", () => {
  // Bandeja y bolsa: empaques que se cuentan por unidad (1 porción = 1 unidad).
  const EMPAQUES: InsumoReceta[] = [
    { id: 20, nombre: "Bandeja", unidad: "Unidad", porcionNombre: "unidad", rindeCantidad: 1, rindePorciones: 1, configurado: true, seCuenta: true, partes: null, costoPorcion: 0.45 },
    { id: 21, nombre: "Bolsa", unidad: "Unidad", porcionNombre: "unidad", rindeCantidad: 1, rindePorciones: 1, configurado: true, seCuenta: true, partes: null, costoPorcion: 0.12 },
  ];
  const conEmpaques = (): RecetaPlato => ({
    ...RECETA,
    lineas: [
      ...RECETA.lineas,
      { ...linea(1, "LLEVAR", 1), insumoId: 20, nombre: "Bandeja", costoPorcion: 0.45, costo: 0.45, seCuenta: true },
      { ...linea(1, "LLEVAR", 1), insumoId: 21, nombre: "Bolsa", costoPorcion: 0.12, costo: 0.12, seCuenta: true },
    ],
    costoLlevar: 0.57,
  });

  beforeEach(() => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([...INSUMOS, ...EMPAQUES]);
  });

  it("la sección va después de las presas y antes de «Copiar», con su ayuda", async () => {
    await montar(RECETA);
    const titulos = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titulos.indexOf("Sólo para llevar")).toBeGreaterThan(titulos.indexOf("Presas"));
    expect(titulos.indexOf("Sólo para llevar")).toBeLessThan(titulos.indexOf("Copiar la receta de otro plato"));
    expect(screen.getByText(/^Bandejas, bolsas, cubiertos o sachets. Se descuentan sólo cuando el plato sale para llevar/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Agregar un empaque" })).toBeInTheDocument();
  });

  it("una receta sin empaques se ve y cuesta igual que siempre: sin cifra «Para llevar»", async () => {
    await montar(RECETA);
    expect(within(cuanto()).queryByText("Para llevar")).not.toBeInTheDocument();
    expect(within(cuanto()).getByText("Costo del plato").nextSibling).toHaveTextContent("Bs 12,43");
    expect(within(resumen()).queryByText("Para llevar")).not.toBeInTheDocument();
  });

  it("con empaques: el costo del plato sigue siendo el de mesa y «Para llevar» suma aparte, con lo que ganás", async () => {
    await montar(conEmpaques());
    const tarjeta = cuanto();
    expect(within(tarjeta).getByText("Costo del plato").nextSibling).toHaveTextContent("Bs 12,43");
    expect(within(tarjeta).getByText("Para llevar").nextSibling).toHaveTextContent("+ Bs 0,57");
    // precio 28 − costo 12,43 − empaques 0,57
    expect(within(tarjeta).getByText("Ganás Bs 15,00")).toBeInTheDocument();
    expect(screen.getByText("2 insumos · Bs 0,57")).toBeInTheDocument();
    // Y el resumen los lista con su grupo.
    expect(within(resumen()).getAllByText("Sólo para llevar")).toHaveLength(2);
    expect(within(resumen()).getByText("+ Bs 0,57")).toBeInTheDocument();
  });

  it("«Agregar un empaque» suma un renglón LLEVAR, actualiza «Para llevar» y se guarda con su grupo", async () => {
    await montar(RECETA);
    fireEvent.click(screen.getByRole("button", { name: "Agregar un empaque" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Bandeja" }));
    expect(within(fila("Bandeja")).getByText("Bs 0,45")).toBeInTheDocument();
    // El costo del plato no cambia; el de llevar sí.
    expect(within(cuanto()).getByText("Costo del plato").nextSibling).toHaveTextContent("Bs 12,43");
    expect(within(cuanto()).getByText("Para llevar").nextSibling).toHaveTextContent("+ Bs 0,45");

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    });
    const lineas = vi.mocked(apiRecetas.guardar).mock.calls[0][1].lineas;
    expect(lineas.at(-1)).toEqual({ insumoId: 20, porciones: 1, grupo: "LLEVAR", puro: false });
    expect(lineas).toHaveLength(6);
  });

  it("el pollo de las presas no se ofrece como empaque", async () => {
    await montar(RECETA);
    fireEvent.click(screen.getByRole("button", { name: "Agregar un empaque" }));
    expect(screen.getByRole("button", { name: "+ Bolsa" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "+ Pollo para broaster" })).not.toBeInTheDocument();
  });

  it("si lo que se pierde es más que lo que se gana, dice «Perdés»", async () => {
    const cara = conEmpaques();
    cara.precio = 12.5;
    await montar(cara);
    // 12,50 − 12,43 − 0,57 = −0,50
    expect(within(cuanto()).getByText("Perdés Bs 0,50")).toBeInTheDocument();
  });
});
