import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hoyIso } from "../../../lib/nutricion/calculo";
import type { CatalogoSeguimiento, MovimientoVial, Tratamiento, VialesActual } from "../../../lib/nutricion/seguimiento/tipos";

vi.mock("../../../lib/nutricion/seguimiento/api", () => ({
  apiSeguimiento: { anotarViales: vi.fn(), corregirViales: vi.fn(), borrarViales: vi.fn() },
  hojaDesactualizada: () => false,
}));

import { apiSeguimiento } from "../../../lib/nutricion/seguimiento/api";
import { ChipViales, DialogoViales, RenglonVialesSemana, TusViales } from "./Viales";

const api = vi.mocked(apiSeguimiento);

const HOY = hoyIso();

const ACTUAL: VialesActual = {
  producto: "Tirzepatida",
  cerrados: 3,
  vialMg: 15,
  vialMl: 0.5,
  abierto: { vialMg: 15, vialMl: 0.5, quedaMg: 12.5, quedaMl: 0.417, quedaUi: 41.7 },
  totalMg: 57.5,
  dosisMg: 2.5,
  alcanzaDosis: 23,
  faltanteMg: 0,
  sinCalcular: 0,
  comprados: 4,
};

const COMPRA: MovimientoVial = {
  id: 9,
  tipo: "COMPRA",
  fecha: "2026-12-17",
  producto: "Tirzepatida",
  vialMg: 15,
  vialMl: 0.5,
  cantidad: 4,
  abiertoMg: null,
  nota: null,
  registradoPor: "Ana",
  creadoEn: "2026-12-17T10:00:00Z",
  actualizadoEn: "2026-12-17T10:00:00Z",
};

function tratamiento(parcial: Partial<Tratamiento> = {}): Tratamiento {
  return {
    id: 1,
    nombre: "Tirzepatida",
    unidadDosis: "UI",
    presentacion: { mg: 15, ml: 0.5, mgPorMl: 30, mgPorUi: 0.3 },
    viales: { actual: ACTUAL, otros: [], movimientos: [COMPRA] },
    resumen: { dosisActual: { dosis: 8, unidadDosis: "UI", dosisMg: 2.4, dosisUi: 8, dosisMl: 0.08 } },
    ...parcial,
  } as unknown as Tratamiento;
}

const CATALOGO = {
  uiPorMl: 100,
  tratamientos: [
    { nombre: "Tirzepatida", pasosMg: [], presentaciones: [{ mg: 15, ml: 0.5 }] },
    { nombre: "Glow", pasosMg: [], presentaciones: [{ mg: 70, ml: 2.5 }] },
  ],
} as unknown as CatalogoSeguimiento;

function abrir(props: { t?: Tratamiento; abrirEn?: "compra" } = {}) {
  const onCambio = vi.fn();
  const onCerrar = vi.fn();
  render(<DialogoViales t={props.t ?? tratamiento()} catalogo={CATALOGO} pacienteNombre="Ana Paz" abrirEn={props.abrirEn} onCerrar={onCerrar} onCambio={onCambio} />);
  return { dialogo: screen.getByRole("dialog", { name: "Viales" }), onCambio, onCerrar };
}

const toca = (d: HTMLElement, nombre: string | RegExp) => fireEvent.click(within(d).getByRole("button", { name: nombre }));

beforeEach(() => {
  api.anotarViales.mockReset();
  api.corregirViales.mockReset();
  api.borrarViales.mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("Viales: el estado", () => {
  it("dice lo que le queda y para cuántas dosis le alcanza", () => {
    const { dialogo } = abrir();
    expect(dialogo).toHaveTextContent(/Le quedan\s*3 viales cerrados\s*y\s*12,5 mg\s*en el abierto/);
    expect(dialogo).toHaveTextContent(/23 dosis/);
    expect(dialogo).toHaveTextContent(/Compró 4 viales en total/);
  });

  it("el historial dice qué se anotó y quién", () => {
    const { dialogo } = abrir();
    expect(dialogo).toHaveTextContent(/Compró 4 viales de 15 mg en 0,5 ml/);
    expect(dialogo).toHaveTextContent("cargó Ana");
  });

  it("sin viales cargados sólo están los dos botones y la bajada", () => {
    const { dialogo } = abrir({ t: tratamiento({ viales: { actual: null, otros: [], movimientos: [] } }) });
    expect(dialogo).toHaveTextContent("Anotá los viales que compró y se van descontando con cada dosis.");
    expect(within(dialogo).getByRole("button", { name: "Compró viales" })).toBeInTheDocument();
    expect(within(dialogo).getByRole("button", { name: "Corregir lo que queda" })).toBeInTheDocument();
  });
});

describe("Viales: Compró viales", () => {
  it("arranca con ningún número marcado y el producto y el vial en texto", () => {
    const { dialogo } = abrir();
    toca(dialogo, "Compró viales");
    for (const n of ["1", "2", "3", "4", "Otro"]) {
      expect(within(dialogo).getByRole("button", { name: n })).toHaveAttribute("aria-pressed", "false");
    }
    expect(dialogo).toHaveTextContent(/Viales de\s*Tirzepatida\s*·\s*15 mg en 0,5 ml/);
    expect(within(dialogo).getByRole("button", { name: "Cambiar" })).toBeInTheDocument();
  });

  it("no guarda sin elegir cuántos compró", () => {
    const { dialogo } = abrir();
    toca(dialogo, "Compró viales");
    toca(dialogo, "Guardar");
    expect(dialogo).toHaveTextContent("Elegí cuántos viales compró.");
    expect(api.anotarViales).not.toHaveBeenCalled();
  });

  it("manda la compra con lo del tratamiento, avisa y vuelve al estado", async () => {
    const nuevo = tratamiento();
    api.anotarViales.mockResolvedValue(nuevo);
    const { dialogo, onCambio } = abrir();
    toca(dialogo, "Compró viales");
    toca(dialogo, "4");
    toca(dialogo, "Guardar");
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    // Sin producto ni vial: el servidor usa los actuales del tratamiento.
    expect(api.anotarViales).toHaveBeenCalledWith(1, { tipo: "COMPRA", fecha: HOY, cantidad: 4, nota: null });
    expect(onCambio).toHaveBeenCalledWith(nuevo, "Se anotaron 4 viales.");
    expect(await within(dialogo).findByText("Se anotaron 4 viales.")).toBeInTheDocument();
    expect(within(dialogo).getByRole("button", { name: "Corregir lo que queda" })).toBeInTheDocument();
  });

  it("«Otro» deja escribir un número", async () => {
    api.anotarViales.mockResolvedValue(tratamiento());
    const { dialogo } = abrir();
    toca(dialogo, "Compró viales");
    toca(dialogo, "Otro");
    fireEvent.change(within(dialogo).getByLabelText("¿Cuántos compró?: otra cantidad"), { target: { value: "6" } });
    toca(dialogo, "Guardar");
    await waitFor(() => expect(api.anotarViales).toHaveBeenCalled());
    expect(api.anotarViales).toHaveBeenCalledWith(1, expect.objectContaining({ cantidad: 6 }));
  });

  it("sin vial en el tratamiento pide los mg del vial", () => {
    const { dialogo } = abrir({ t: tratamiento({ nombre: "Glow", presentacion: null, viales: { actual: null, otros: [], movimientos: [] } }) });
    toca(dialogo, "Compró viales");
    toca(dialogo, "2");
    toca(dialogo, "Guardar");
    expect(dialogo).toHaveTextContent("Poné de cuántos mg es cada vial.");
    expect(api.anotarViales).not.toHaveBeenCalled();
  });

  it("abierto desde la hoja «Semana», al guardar se cierra solo", async () => {
    api.anotarViales.mockResolvedValue(tratamiento());
    const { dialogo, onCerrar, onCambio } = abrir({ abrirEn: "compra" });
    toca(dialogo, "3");
    toca(dialogo, "Guardar");
    await waitFor(() => expect(onCerrar).toHaveBeenCalled());
    expect(onCambio).toHaveBeenCalled();
  });
});

describe("Viales: Corregir lo que queda", () => {
  it("«No hay ninguno abierto» deja el abierto en 0 y se manda el conteo", async () => {
    api.anotarViales.mockResolvedValue(tratamiento());
    const { dialogo, onCambio } = abrir();
    toca(dialogo, "Corregir lo que queda");
    // El conteo es una foto del momento en que se anota (el servidor pone después lo que se anota después).
    expect(dialogo).toHaveTextContent("Contá lo que tiene ahora. Las semanas y compras que anotes después se cuentan desde acá.");
    toca(dialogo, "2");
    toca(dialogo, "No hay ninguno abierto");
    expect(within(dialogo).getByRole("button", { name: "No hay ninguno abierto" })).toHaveAttribute("aria-pressed", "true");
    toca(dialogo, "Guardar");
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    expect(api.anotarViales).toHaveBeenCalledWith(1, { tipo: "CONTEO", fecha: HOY, cantidad: 2, abiertoMg: 0, nota: null });
    expect(onCambio).toHaveBeenCalledWith(expect.anything(), "Lo que le queda quedó corregido.");
  });

  it("lo del abierto arranca sin elegir y es obligatorio", () => {
    const { dialogo } = abrir();
    toca(dialogo, "Corregir lo que queda");
    for (const forma of ["En UI", "En mg", "Por las dosis que sacó", "No hay ninguno abierto"]) {
      expect(within(dialogo).getByRole("button", { name: forma })).toHaveAttribute("aria-pressed", "false");
    }
    expect(within(dialogo).queryByLabelText("Miligramos que quedan en el vial abierto")).toBeNull();
    toca(dialogo, "1");
    toca(dialogo, "Guardar");
    expect(dialogo).toHaveTextContent("o tocá «No hay ninguno abierto»");
    expect(dialogo).toHaveTextContent("Hay un dato para revisar.");
    expect(api.anotarViales).not.toHaveBeenCalled();
    // Corregido, el aviso de arriba se va sin tener que volver a tocar «Guardar».
    toca(dialogo, "No hay ninguno abierto");
    expect(dialogo).not.toHaveTextContent("Hay un dato para revisar.");
  });

  it("en mg, debajo dice las UI", () => {
    const { dialogo } = abrir();
    toca(dialogo, "Corregir lo que queda");
    toca(dialogo, "En mg");
    fireEvent.change(within(dialogo).getByLabelText("Miligramos que quedan en el vial abierto"), { target: { value: "7,5" } });
    expect(dialogo).toHaveTextContent("= 25 UI");
  });

  it("en UI se manda en mg", async () => {
    api.anotarViales.mockResolvedValue(tratamiento());
    const { dialogo, onCambio } = abrir();
    toca(dialogo, "Corregir lo que queda");
    toca(dialogo, "1");
    toca(dialogo, "En UI");
    fireEvent.change(within(dialogo).getByLabelText("UI que quedan en el vial abierto"), { target: { value: "25" } });
    expect(dialogo).toHaveTextContent("= 7,5 mg");
    toca(dialogo, "Guardar");
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    expect(api.anotarViales).toHaveBeenCalledWith(1, { tipo: "CONTEO", fecha: HOY, cantidad: 1, abiertoMg: 7.5, nota: null });
  });

  it("por las dosis que sacó: «8 UI (la de ahora)» escribe la dosis y se manda lo que queda en mg", async () => {
    api.anotarViales.mockResolvedValue(tratamiento());
    const { dialogo, onCambio } = abrir();
    toca(dialogo, "Corregir lo que queda");
    toca(dialogo, "1");
    toca(dialogo, "Por las dosis que sacó");
    expect(within(dialogo).getByLabelText("De cuánto es cada dosis")).toHaveValue("");
    fireEvent.change(within(dialogo).getByLabelText("Dosis que ya sacó de ese vial"), { target: { value: "3" } });
    // El nombre lleva el espacio duro de «8 UI»: el rol no lo normaliza.
    toca(dialogo, /^8\sUI \(la de ahora\)$/);
    expect(within(dialogo).getByLabelText("De cuánto es cada dosis")).toHaveValue("8");
    expect(dialogo).toHaveTextContent("Quedan 26 UI (7,8 mg).");
    toca(dialogo, "Guardar");
    await waitFor(() => expect(onCambio).toHaveBeenCalled());
    expect(api.anotarViales).toHaveBeenCalledWith(1, { tipo: "CONTEO", fecha: HOY, cantidad: 1, abiertoMg: 7.8, nota: null });
  });

  it("sacar más de lo que trae el vial no se guarda", () => {
    const { dialogo } = abrir();
    toca(dialogo, "Corregir lo que queda");
    toca(dialogo, "1");
    toca(dialogo, "Por las dosis que sacó");
    fireEvent.change(within(dialogo).getByLabelText("Dosis que ya sacó de ese vial"), { target: { value: "7" } });
    fireEvent.change(within(dialogo).getByLabelText("De cuánto es cada dosis"), { target: { value: "8" } });
    expect(dialogo).toHaveTextContent("Son 56 UI y el vial trae 50 UI.");
    toca(dialogo, "Guardar");
    expect(api.anotarViales).not.toHaveBeenCalled();
  });
});

describe("Viales: editar y borrar", () => {
  it("«Editar» abre el formulario con lo guardado y manda la corrección sin el tipo", async () => {
    api.corregirViales.mockResolvedValue(tratamiento());
    const { dialogo } = abrir();
    toca(dialogo, "Editar");
    expect(within(dialogo).getByRole("button", { name: "4" })).toHaveAttribute("aria-pressed", "true");
    toca(dialogo, "2");
    toca(dialogo, "Guardar");
    await waitFor(() => expect(api.corregirViales).toHaveBeenCalled());
    const [id, cuerpo] = api.corregirViales.mock.calls[0];
    expect(id).toBe(9);
    expect(cuerpo).not.toHaveProperty("tipo");
    expect(cuerpo).toMatchObject({ cantidad: 2, productoNombre: "Tirzepatida", vialMg: 15, vialMl: 0.5 });
  });

  it("borrar pregunta antes y dice que se vuelve a calcular", async () => {
    api.borrarViales.mockResolvedValue(tratamiento());
    const { dialogo, onCambio } = abrir();
    toca(dialogo, "Borrar");
    expect(dialogo).toHaveTextContent("¿Borrar esta compra? Lo que le queda se vuelve a calcular.");
    expect(api.borrarViales).not.toHaveBeenCalled();
    toca(dialogo, "Borrar");
    await waitFor(() => expect(api.borrarViales).toHaveBeenCalledWith(9));
    await waitFor(() => expect(onCambio).toHaveBeenCalledWith(expect.anything(), "Se borró la compra."));
  });

  it("«Cancelar» de la pregunta no borra nada", () => {
    const { dialogo } = abrir();
    toca(dialogo, "Borrar");
    toca(dialogo, "Cancelar");
    expect(api.borrarViales).not.toHaveBeenCalled();
    expect(within(dialogo).getByRole("button", { name: "Compró viales" })).toBeInTheDocument();
  });
});

describe("ChipViales", () => {
  it("quien sólo mira ve texto; quien edita, un botón que abre «Viales»", () => {
    const { rerender } = render(<ChipViales actual={ACTUAL} />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText(/Viales: Le quedan/)).toBeInTheDocument();
    const abrirViales = vi.fn();
    rerender(<ChipViales actual={ACTUAL} onAbrir={abrirViales} />);
    fireEvent.click(screen.getByRole("button", { name: /Viales: Le quedan/ }));
    expect(abrirViales).toHaveBeenCalled();
  });

  it("con la última dosis lo dice", () => {
    render(<ChipViales actual={{ ...ACTUAL, alcanzaDosis: 1 }} />);
    expect(screen.getByText(/Última dosis/)).toBeInTheDocument();
  });
});

describe("TusViales (lo que ve el paciente)", () => {
  it("dice lo que le queda y para cuántas dosis le alcanza, sin historial", () => {
    render(<TusViales actual={ACTUAL} />);
    const t = screen.getByRole("region", { name: "Tus viales" });
    expect(t).toHaveTextContent(/Te quedan\s*3 viales cerrados\s*y\s*12,5 mg\s*en el que estás usando/);
    expect(t).toHaveTextContent(/Te alcanza para unas\s*23 dosis\s*más/);
    expect(t).not.toHaveTextContent("Compró");
  });

  it("con la última dosis pide avisar en el consultorio", () => {
    render(<TusViales actual={{ ...ACTUAL, alcanzaDosis: 1 }} />);
    expect(screen.getByRole("region", { name: "Tus viales" })).toHaveTextContent("Te queda la última dosis: avisá en el consultorio.");
  });
});

describe("RenglonVialesSemana", () => {
  it("«+ Compró viales» sólo sale para quien edita", () => {
    const lineas = [{ tono: "normal" as const, texto: "Le quedan 3 viales." }];
    const { rerender } = render(<RenglonVialesSemana lineas={lineas} />);
    expect(screen.queryByRole("button", { name: /Compró viales/ })).toBeNull();
    const comprar = vi.fn();
    rerender(<RenglonVialesSemana lineas={lineas} onComprar={comprar} />);
    fireEvent.click(screen.getByRole("button", { name: /Compró viales/ }));
    expect(comprar).toHaveBeenCalled();
  });
});
