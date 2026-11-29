import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { UnidadMedidaRenglon } from "../../../lib/recetas/medida";
import { Medida, SelectorUnidad, type Medible } from "./Medida";

/**
 * `Medida` (CONTRATO-produccion-mermas §2.3, 29-nov): número + unidad + menos /
 * más, controlado por quien lo usa. Lo usan la receta de un plato, la de un
 * preparado y la merma: acá, sus nombres para el lector de pantalla, la
 * conversión al cambiar de unidad y los botones.
 */

const ARROZ: Medible = { nombre: "Arroz", unidad: "Kilogramo", rindeCantidad: 1, rindePorciones: 12, porcionNombre: "plato" };
const SAL: Medible = { nombre: "Sal", unidad: "Kilogramo" };
const HUEVO: Medible = { nombre: "Huevo", unidad: "Unidad" };

/** Quien lo usa guarda lo escrito y la unidad; `cambios` anota cada aviso. */
function Probar({
  insumo,
  inicial,
  unidadInicial,
  cambios = vi.fn(),
  ...resto
}: {
  insumo: Medible;
  inicial: string;
  unidadInicial: UnidadMedidaRenglon;
  cambios?: (valor: string, unidad: UnidadMedidaRenglon) => void;
  etiqueta?: string;
  invalido?: boolean;
  unidades?: UnidadMedidaRenglon[];
}) {
  const [valor, setValor] = useState(inicial);
  const [unidad, setUnidad] = useState(unidadInicial);
  return (
    <Medida
      insumo={insumo}
      valor={valor}
      unidad={unidad}
      onChange={(v, u) => {
        cambios(v, u);
        setValor(v);
        setUnidad(u);
      }}
      {...resto}
    />
  );
}

const opciones = () => Array.from((screen.getByRole("combobox") as HTMLSelectElement).options).map((o) => o.textContent);

describe("Medida", () => {
  it("se llama «Cuánto {insumo}» y «Unidad de {insumo}»; arranca como se la dan, sin tomar el foco", () => {
    render(<Probar insumo={SAL} inicial="" unidadInicial="CHICA" />);
    const numero = screen.getByRole("textbox", { name: "Cuánto Sal" });
    expect(numero).toHaveValue("");
    expect(numero).not.toHaveFocus();
    // Es el campo numérico de la app: texto con teclado decimal.
    expect(numero).toHaveAttribute("inputmode", "decimal");
    expect(screen.getByRole("combobox", { name: "Unidad de Sal" })).toHaveValue("CHICA");
    expect(opciones()).toEqual(["gramos", "kg"]);
    expect(screen.getByRole("button", { name: "Menos Sal" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Más Sal" })).toBeEnabled();
  });

  it("cambiar la unidad avisa lo escrito ya convertido (3 platos ↔ 250 g); al volver, lo que estaba", () => {
    const cambios = vi.fn();
    render(<Probar insumo={ARROZ} inicial="3" unidadInicial="PORCION" cambios={cambios} />);
    expect(opciones()).toEqual(["platos", "gramos", "kg"]);

    fireEvent.change(screen.getByRole("combobox", { name: "Unidad de Arroz" }), { target: { value: "CHICA" } });
    expect(cambios).toHaveBeenLastCalledWith("250", "CHICA");
    expect(screen.getByRole("textbox", { name: "Cuánto Arroz" })).toHaveValue("250");
    fireEvent.change(screen.getByRole("combobox", { name: "Unidad de Arroz" }), { target: { value: "BASE" } });
    expect(cambios).toHaveBeenLastCalledWith("0.25", "BASE");
    fireEvent.change(screen.getByRole("combobox", { name: "Unidad de Arroz" }), { target: { value: "PORCION" } });
    expect(cambios).toHaveBeenLastCalledWith("3", "PORCION");
  });

  it("escribir avisa en la misma unidad, con la coma pasada a punto; los botones, de a un paso", () => {
    const cambios = vi.fn();
    render(<Probar insumo={SAL} inicial="5" unidadInicial="CHICA" cambios={cambios} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Cuánto Sal" }), { target: { value: "12,5" } });
    expect(cambios).toHaveBeenLastCalledWith("12.5", "CHICA");
    fireEvent.click(screen.getByRole("button", { name: "Más Sal" }));
    expect(cambios).toHaveBeenLastCalledWith("22.5", "CHICA");
    fireEvent.click(screen.getByRole("button", { name: "Menos Sal" }));
    expect(cambios).toHaveBeenLastCalledWith("12.5", "CHICA");
  });

  it("con una sola unidad posible no hay selector: va su nombre", () => {
    render(<Probar insumo={HUEVO} inicial="2" unidadInicial="BASE" />);
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.getByText("unidades")).toBeInTheDocument();
  });

  it("se le puede dar otro nombre al número, marcarlo y achicar las unidades", () => {
    render(
      <Probar insumo={ARROZ} inicial="1" unidadInicial="PORCION" etiqueta="Porciones de Arroz" invalido unidades={["PORCION", "BASE"]} />,
    );
    expect(screen.getByRole("textbox", { name: "Porciones de Arroz" })).toHaveAttribute("aria-invalid", "true");
    expect(opciones()).toEqual(["platos", "kg"]);
  });

  it("el selector suelto, con un prefijo («en gramos»), sólo avisa la unidad nueva", () => {
    const onCambiar = vi.fn();
    render(<SelectorUnidad insumo={ARROZ} unidad="PORCION" prefijo="en " onCambiar={onCambiar} />);
    expect(opciones()).toEqual(["en platos", "en gramos", "en kg"]);
    fireEvent.change(screen.getByRole("combobox", { name: "Unidad de Arroz" }), { target: { value: "CHICA" } });
    expect(onCambiar).toHaveBeenCalledWith("CHICA");
  });
});
