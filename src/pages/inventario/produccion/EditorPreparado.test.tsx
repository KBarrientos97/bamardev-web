import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { InsumoReceta } from "../../../lib/recetas/tipos";
import type { LineaPreparado, Preparado } from "../../../lib/recetas/tiposProduccion";
import { avisaAlCerrar, historialDePrueba } from "../../../test/historial";

/**
 * La receta de un preparado (CONTRATO-produccion-mermas §3.5): lo que sale con
 * ella y lo que lleva, medido como en un plato; lo nuevo entra en su unidad
 * exacta y vacío; el costo de la receta, de cada unidad y de cada porción con
 * la cuenta del backend; y «Guardar» manda la receta entera.
 */

vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  permisos: ["insumos.gestionar", "costos.ver"] as string[],
  secciones: ["insumos"] as string[],
}));

vi.mock("../../../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, sucursalId: null, permisos: sesion.permisos },
    negocio: { id: 1, tipoNegocio: "RESTAURANTE", features: [] },
    puede: (s: string) => sesion.secciones.includes(s),
  }),
}));

vi.mock("../../../lib/recetas/api", () => ({
  apiRecetas: { insumos: vi.fn() },
}));

vi.mock("../../../lib/recetas/apiProduccion", () => ({
  apiProduccion: { guardarReceta: vi.fn() },
  nuevaClaveDeEnvio: () => "clave-de-prueba",
}));

import { apiRecetas } from "../../../lib/recetas/api";
import { apiProduccion } from "../../../lib/recetas/apiProduccion";
import EditorPreparado from "./EditorPreparado";

function insumo(id: number, nombre: string, unidad: string, extra: Partial<InsumoReceta> = {}): InsumoReceta {
  return {
    id,
    nombre,
    unidad,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    configurado: false,
    seCuenta: false,
    partes: null,
    costoPorcion: null,
    costoBase: null,
    ...extra,
  };
}

// Un pollo de Bs 26 que rinde 8 presas; sal a Bs 20 el kilo, sin rinde.
const POLLO = insumo(5, "Pollo", "Unidad", {
  porcionNombre: "presa",
  rindeCantidad: 1,
  rindePorciones: 8,
  configurado: true,
  seCuenta: true,
  partes: "POLLO_8",
  costoPorcion: 3.25,
  costoBase: 26,
});
const SAL = insumo(9, "Sal", "Kilogramo", { costoBase: 20 });
const ACEITE = insumo(1, "Aceite", "Litro", {
  porcionNombre: "porción",
  rindeCantidad: 20,
  rindePorciones: 500,
  configurado: true,
  costoPorcion: 0.64,
  costoBase: 16,
});
/** El que se edita: también viene en la lista de insumos (es un insumo que se prepara). */
const BROASTER_EN_LISTA = insumo(8, "Pollo broaster", "Unidad", { sePrepara: true, lleva: [5, 9] });
/** Otro preparado que ya lleva el pollo broaster: sumarlo sería un ciclo. */
const MILANESA = insumo(12, "Milanesa de pollo", "Unidad", { sePrepara: true, lleva: [8, 9] });
/** Otro preparado que no lo lleva: se puede sumar. */
const LLAJUA = insumo(30, "Llajua", "Litro", { sePrepara: true, lleva: [1] });
const INSUMOS = [POLLO, SAL, ACEITE, BROASTER_EN_LISTA, MILANESA, LLAJUA];

function linea(i: InsumoReceta, medida: Partial<LineaPreparado>): LineaPreparado {
  return {
    insumoId: i.id,
    nombre: i.nombre,
    unidad: i.unidad,
    sePrepara: i.sePrepara === true,
    porciones: null,
    cantidad: null,
    porcionNombre: i.porcionNombre,
    rindeCantidad: i.rindeCantidad,
    rindePorciones: i.rindePorciones,
    costoBase: i.costoBase ?? null,
    costo: null,
    ...medida,
  };
}

function preparado(extra: Partial<Preparado> = {}): Preparado {
  return {
    id: 8,
    nombre: "Pollo broaster",
    categoriaId: 1,
    unidad: "Unidad",
    stock: 0,
    porcionNombre: "presa",
    rindeCantidad: 1,
    rindePorciones: 8,
    porciones: 0,
    seCuenta: true,
    partes: "POLLO_8",
    rinde: null,
    costo: null,
    enPlatos: 0,
    sinCosto: [],
    lineas: [],
    ...extra,
  };
}

/** Para 30 pollos broaster: 30 pollos y 600 g de sal. */
const CON_RECETA = preparado({
  rinde: 30,
  costo: 26.4,
  lineas: [linea(POLLO, { cantidad: 30, costo: 780 }), linea(SAL, { cantidad: 0.6, costo: 12 })],
});

function Ubicacion() {
  const l = useLocation();
  return <p>ahora en {l.pathname}</p>;
}

beforeEach(() => {
  vi.clearAllMocks();
  sesion.permisos = ["insumos.gestionar", "costos.ver"];
  sesion.secciones = ["insumos"];
  vi.mocked(apiRecetas.insumos).mockResolvedValue(INSUMOS);
  vi.mocked(apiProduccion.guardarReceta).mockImplementation(async (id, input) =>
    preparado({ id, rinde: input.rinde, lineas: [] }),
  );
});

async function montar(p: Preparado = preparado()) {
  const onClose = vi.fn();
  const onGuardado = vi.fn();
  render(
    <MemoryRouter initialEntries={["/inventario/produccion"]}>
      <Routes>
        <Route path="/inventario/produccion" element={<EditorPreparado preparado={p} onClose={onClose} onGuardado={onGuardado} />} />
        <Route path="/inventario/insumos" element={<Ubicacion />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole("dialog", { name: `Receta · ${p.nombre}` });
  await act(async () => {});
  return { onClose, onGuardado };
}

const salen = () => screen.getByRole("textbox", { name: "Con esta receta salen" }) as HTMLInputElement;
const guardar = () => screen.getByRole("button", { name: "Guardar" });
const sumar = (nombre: RegExp) => {
  if (!screen.queryByRole("button", { name: nombre })) fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
  fireEvent.click(screen.getByRole("button", { name: nombre }));
};
const cuanto = (nombre: string) => screen.getByRole("textbox", { name: `Cuánto ${nombre}` }) as HTMLInputElement;

describe("la receta de un preparado", () => {
  it("sin receta todavía: lo que sale vacío, nada en «Lo que lleva», sin foco puesto", async () => {
    await montar();
    expect(screen.getByText("Lo que usás para prepararlo. El costo sale de lo que pagás por cada insumo.")).toBeInTheDocument();
    expect(salen().value).toBe("");
    expect(screen.getByText("unidades")).toBeInTheDocument();
    expect(
      screen.getByText("Poné la cantidad que te resulte cómoda: para 1 unidad, para la olla entera o para los 30 del día."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /^Cuánto / })).not.toBeInTheDocument();
    expect(document.activeElement?.tagName).not.toBe("INPUT");
  });

  it("pide lo que sale y al menos un insumo antes de guardar", async () => {
    await montar();
    fireEvent.click(guardar());
    expect(await screen.findByText("Poné cuánto sale con esta receta.")).toBeInTheDocument();
    fireEvent.change(salen(), { target: { value: "0" } });
    fireEvent.click(guardar());
    expect(
      await screen.findByText("Lo que sale con esta receta tiene que ser más de 0 y hasta 100.000, con 3 decimales como mucho."),
    ).toBeInTheDocument();
    fireEvent.change(salen(), { target: { value: "1" } });
    fireEvent.click(guardar());
    expect(await screen.findByText("Agregá al menos un insumo a la receta.")).toBeInTheDocument();
    expect(apiProduccion.guardarReceta).not.toHaveBeenCalled();
  });

  it("«Agregar un insumo» ofrece lo demás, no a sí mismo ni a un preparado que ya lo lleva", async () => {
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    expect(screen.getByRole("button", { name: "+ Pollo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Sal En gramos" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Aceite" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+ Llajua Preparado En ml" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pollo broaster/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Milanesa/ })).not.toBeInTheDocument();
  });

  it("lo que entra, en su unidad exacta y vacío: el pollo en unidades, la sal en gramos (aunque el pollo tenga presas)", async () => {
    await montar();
    sumar(/^\+ Pollo$/);
    expect(cuanto("Pollo").value).toBe("");
    expect(screen.getByRole("combobox", { name: "Unidad de Pollo" })).toHaveValue("BASE");
    sumar(/^\+ Sal/);
    expect(cuanto("Sal").value).toBe("");
    expect(screen.getByRole("combobox", { name: "Unidad de Sal" })).toHaveValue("CHICA");
    // Lo que ya está no se ofrece otra vez.
    expect(screen.queryByRole("button", { name: /^\+ Pollo$/ })).not.toBeInTheDocument();
  });

  it("para 1 unidad, 1 pollo y 20 g de sal: la receta, cada unidad y cada presa; «Guardar» manda la receta entera", async () => {
    const { onGuardado } = await montar();
    fireEvent.change(salen(), { target: { value: "1" } });
    sumar(/^\+ Pollo$/);
    fireEvent.change(cuanto("Pollo"), { target: { value: "1" } });
    sumar(/^\+ Sal/);
    fireEvent.change(cuanto("Sal"), { target: { value: "20" } });

    const sale = screen.getByRole("region", { name: "Cuánto te sale" });
    expect(sale).toHaveTextContent("La receta enteraBs 26,40");
    expect(sale).toHaveTextContent("Cada unidadBs 26,40");
    // 26,40 ÷ 8 presas.
    expect(sale).toHaveTextContent("Cada presaBs 3,30");
    expect(within(sale).queryByText(/Costo incompleto/)).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.guardarReceta).toHaveBeenCalledTimes(1);
    expect(apiProduccion.guardarReceta).toHaveBeenCalledWith(8, {
      rinde: 1,
      lineas: [
        { insumoId: 5, cantidad: 1 },
        { insumoId: 9, cantidad: 0.02 },
      ],
    });
    expect(onGuardado).toHaveBeenCalledWith(expect.objectContaining({ id: 8, rinde: 1 }));
  });

  it("un renglón por porciones viaja en porciones", async () => {
    await montar();
    fireEvent.change(salen(), { target: { value: "2" } });
    sumar(/^\+ Aceite$/);
    fireEvent.change(screen.getByRole("combobox", { name: "Unidad de Aceite" }), { target: { value: "PORCION" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Porciones de Aceite" }), { target: { value: "3" } });
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.guardarReceta).toHaveBeenCalledWith(8, { rinde: 2, lineas: [{ insumoId: 1, porciones: 3 }] });
  });

  it("una receta guardada se reabre como está: lo que sale, y lo de menos de un kilo en gramos", async () => {
    await montar(CON_RECETA);
    expect(salen().value).toBe("30");
    expect(cuanto("Pollo").value).toBe("30");
    expect(screen.getByRole("combobox", { name: "Unidad de Pollo" })).toHaveValue("BASE");
    expect(cuanto("Sal").value).toBe("600");
    expect(screen.getByRole("combobox", { name: "Unidad de Sal" })).toHaveValue("CHICA");
    // 30 × 26 + 0,6 × 20 = 792, ÷ 30.
    const sale = screen.getByRole("region", { name: "Cuánto te sale" });
    expect(sale).toHaveTextContent("La receta enteraBs 792,00");
    expect(sale).toHaveTextContent("Cada unidadBs 26,40");
  });

  it("cerrar sin cambios no pregunta; con cambios, «Salir sin guardar»", async () => {
    const { onClose } = await montar(CON_RECETA);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.change(salen(), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    const pregunta = screen.getByRole("dialog", { name: "Salir sin guardar" });
    fireEvent.click(within(pregunta).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("sin costo, un insumo «falta su primera compra»; otro preparado (no se compra), «le falta costo a su receta»", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([POLLO, { ...SAL, costoBase: null }, LLAJUA]);
    await montar();
    sumar(/^\+ Sal/);
    sumar(/^\+ Llajua/);
    const renglon = (nombre: string) => screen.getByText(nombre, { selector: "p" }).closest("li")!;
    expect(within(renglon("Sal")).getByText("Sin costo")).toBeInTheDocument();
    expect(within(renglon("Sal")).getByText("falta su primera compra")).toBeInTheDocument();
    expect(within(renglon("Llajua")).getByText("Sin costo")).toBeInTheDocument();
    expect(within(renglon("Llajua")).getByText("le falta costo a su receta")).toBeInTheDocument();
    expect(within(renglon("Llajua")).queryByText("falta su primera compra")).not.toBeInTheDocument();
  });

  it("sacar un renglón con el tacho", async () => {
    await montar(CON_RECETA);
    fireEvent.click(screen.getByRole("button", { name: "Sacar Sal de la receta" }));
    expect(screen.queryByRole("textbox", { name: "Cuánto Sal" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.guardarReceta).toHaveBeenCalledWith(8, { rinde: 30, lineas: [{ insumoId: 5, cantidad: 30 }] });
  });

  it("un insumo sin compras: «Costo incompleto»", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([POLLO, { ...SAL, costoBase: null }]);
    await montar(CON_RECETA);
    const sale = screen.getByRole("region", { name: "Cuánto te sale" });
    expect(within(sale).getByText("Costo incompleto: Sal todavía no tiene ninguna compra.")).toBeInTheDocument();
  });

  it("un preparado sin costo en la receta no «tiene ninguna compra»: sale de su receta (3-dic)", async () => {
    vi.mocked(apiRecetas.insumos).mockResolvedValue([POLLO, { ...SAL, costoBase: null }, BROASTER_EN_LISTA, LLAJUA]);
    await montar(
      preparado({
        id: 12,
        nombre: "Milanesa de pollo",
        rinde: 10,
        lineas: [linea(SAL, { cantidad: 0.2 }), linea(LLAJUA, { cantidad: 0.5 })],
      }),
    );
    const sale = screen.getByRole("region", { name: "Cuánto te sale" });
    expect(within(sale).getByText("Costo incompleto: Sal todavía no tiene ninguna compra.")).toBeInTheDocument();
    expect(
      within(sale).getByText(
        "Costo incompleto: Llajua todavía no tiene costo, porque sale de su receta: armala en Producción (y registrá la compra de lo que lleva).",
      ),
    ).toBeInTheDocument();
  });

  it("sin «costos.ver», ni la plata de cada renglón ni «Cuánto te sale»", async () => {
    sesion.permisos = ["insumos.gestionar"];
    await montar(CON_RECETA);
    expect(screen.queryByRole("region", { name: "Cuánto te sale" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Bs/)).not.toBeInTheDocument();
  });

  it("«Cargar un insumo nuevo» con cambios sin guardar pregunta antes de ir a Insumos", async () => {
    await montar(CON_RECETA);
    fireEvent.change(salen(), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    fireEvent.click(screen.getByRole("button", { name: "Cargar un insumo nuevo" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(await screen.findByText("ahora en /inventario/insumos")).toBeInTheDocument();
  });

  it("quien no puede abrir Insumos no ve «Cargar un insumo nuevo»", async () => {
    sesion.secciones = [];
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Agregar un insumo" }));
    expect(screen.queryByRole("button", { name: "Cargar un insumo nuevo" })).not.toBeInTheDocument();
  });

  it("lo que sale dice de qué es: «unidades de Pollo broaster»", async () => {
    await montar();
    expect(screen.getByText("unidades").parentElement).toHaveTextContent(/^unidades de Pollo broaster$/);
  });

  it("la receta en palabras, al escribir: lo que usa para lo que sale (con las presas entre paréntesis)", async () => {
    await montar();
    fireEvent.change(salen(), { target: { value: "1" } });
    sumar(/^\+ Pollo$/);
    fireEvent.change(cuanto("Pollo"), { target: { value: "1" } });
    sumar(/^\+ Sal/);
    fireEvent.change(cuanto("Sal"), { target: { value: "20" } });
    expect(screen.getByText("Para hacer 1 unidad de Pollo broaster usás 1 unidad de Pollo (8 presas) y 20 g de Sal.")).toBeInTheDocument();
    // Sin lo que sale no hay frase.
    fireEvent.change(salen(), { target: { value: "" } });
    expect(screen.queryByText(/^Para hacer/)).not.toBeInTheDocument();
  });

  it("si entra más de lo que sale avisa en ámbar con el número que va, y deja guardar igual", async () => {
    await montar();
    fireEvent.change(salen(), { target: { value: "1" } });
    sumar(/^\+ Pollo$/);
    fireEvent.change(cuanto("Pollo"), { target: { value: "8" } });
    const aviso = screen.getByText(
      "Ojo: de Pollo entran 64 presas y de Pollo broaster salen 8. Si es 1 unidad de Pollo por cada unidad de Pollo broaster, poné 1.",
    );
    expect(aviso).toHaveClass("text-warning-text");
    expect(screen.getByText("Para hacer 1 unidad de Pollo broaster usás 8 unidades de Pollo (64 presas).")).toBeInTheDocument();
    // 1 pollo por cada uno: el aviso se va.
    fireEvent.change(cuanto("Pollo"), { target: { value: "1" } });
    expect(screen.queryByText(/^Ojo: de Pollo/)).not.toBeInTheDocument();
    // Es un aviso, no un freno: con 8 también se guarda.
    fireEvent.change(cuanto("Pollo"), { target: { value: "8" } });
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.guardarReceta).toHaveBeenCalledWith(8, { rinde: 1, lineas: [{ insumoId: 5, cantidad: 8 }] });
  });

  it("el error de arriba se va apenas se corrige el dato", async () => {
    await montar();
    fireEvent.click(guardar());
    expect(await screen.findByText("Poné cuánto sale con esta receta.")).toBeInTheDocument();
    fireEvent.change(salen(), { target: { value: "1" } });
    expect(screen.queryByText("Poné cuánto sale con esta receta.")).not.toBeInTheDocument();
    // El que sigue aparece recién al volver a guardar.
    expect(screen.queryByText("Agregá al menos un insumo a la receta.")).not.toBeInTheDocument();
    fireEvent.click(guardar());
    expect(await screen.findByText("Agregá al menos un insumo a la receta.")).toBeInTheDocument();
  });

  it("si el backend no guarda, lo dice y se puede volver a intentar", async () => {
    vi.mocked(apiProduccion.guardarReceta).mockRejectedValueOnce(new Error("Una receta no puede llevarse a sí misma."));
    const { onGuardado } = await montar(CON_RECETA);
    fireEvent.change(salen(), { target: { value: "25" } });
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(screen.getByText("Una receta no puede llevarse a sí misma.")).toBeInTheDocument();
    expect(onGuardado).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(guardar());
    });
    expect(apiProduccion.guardarReceta).toHaveBeenCalledTimes(2);
    expect(onGuardado).toHaveBeenCalledTimes(1);
  });
});

// 3-dic: el atrás del navegador (el gesto del teléfono) se llevaba la receta con los cambios.
describe("la receta de un preparado · el atrás del navegador", () => {
  let h: ReturnType<typeof historialDePrueba>;
  beforeEach(() => {
    h = historialDePrueba(5);
  });
  afterEach(() => h.limpiar());

  it("con cambios se queda y pregunta; «Salir sin guardar» cierra la receta sin repetir el viaje", async () => {
    const { onClose } = await montar(CON_RECETA);
    fireEvent.change(salen(), { target: { value: "25" } });
    h.viajar(4);
    expect(h.go).toHaveBeenCalledWith(1);
    h.viajar(5);
    expect(h.router).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(h.go).toHaveBeenCalledTimes(1);
  });

  it("sin cambios el atrás hace lo de siempre, y cerrar la pestaña avisa sólo con cambios", async () => {
    const { onClose } = await montar(CON_RECETA);
    expect(avisaAlCerrar()).toBe(false);
    h.viajar(4);
    expect(h.router).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.change(salen(), { target: { value: "25" } });
    expect(avisaAlCerrar()).toBe(true);
  });
});
