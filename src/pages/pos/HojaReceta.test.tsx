import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Producto, RecetaPlatoPos } from "../../types";
import HojaReceta from "./HojaReceta";

/**
 * La hoja del plato con receta (CONTRATO-recetas-plato §4.2): la presa del
 * pollo y lo que el cliente quita de la guarnición. En un alta, tocar la presa
 * ya agrega el plato (dos toques por venta); al editar, sólo la marca, es
 * opcional aunque el local no la pregunte, y la hoja trae la nota de la línea
 * con sus atajos (CONTRATO-pos-rapido §5.4).
 */

const cuarto = { id: 12, nombre: "Broaster cuarto", precio: 28 } as Producto;
const receta: RecetaPlatoPos = {
  presas: 2,
  partes: "POLLO_8",
  guarnicion: [
    { insumoId: 7, nombre: "Arroz", puro: true },
    { insumoId: 8, nombre: "Papa", puro: true },
    { insumoId: 9, nombre: "Fideo", puro: true },
  ],
  alcanza: 0,
};

function montar(over: Partial<React.ComponentProps<typeof HojaReceta>> = {}) {
  const onConfirmar = vi.fn();
  const onClose = vi.fn();
  render(
    <HojaReceta
      producto={cuarto}
      receta={receta}
      elegirPresa
      puroDoble
      onConfirmar={onConfirmar}
      onClose={onClose}
      {...over}
    />,
  );
  return { onConfirmar, onClose, hoja: screen.getByRole("dialog", { name: "Broaster cuarto" }) };
}

const boton = (nombre: string | RegExp) => screen.getByRole("button", { name: nombre });
const estado = () => screen.getByTestId("estado-guarnicion");

describe("HojaReceta · un alta", () => {
  it("dice el precio y que tocar la presa la agrega; la guarnición va completa", () => {
    montar();
    expect(screen.getByText(/Bs\s28,00 · tocá la presa y se agrega/)).toBeInTheDocument();
    expect(estado()).toHaveTextContent("Va completa: arroz, papa y fideo.");
    expect(screen.getByText("Tocá una y se agrega al pedido")).toBeInTheDocument();
    expect(screen.getByText("Sólo si el cliente quita algo")).toBeInTheDocument();
    expect(screen.getByTestId("total-hoja")).toHaveTextContent(/Bs\s28,00/);
    // Sin botón de agregar: el segundo toque es la presa.
    expect(screen.queryByRole("button", { name: "Agregar al pedido" })).not.toBeInTheDocument();
  });

  it("tocar la presa agrega el plato y la hoja no pregunta nada más", () => {
    const { onConfirmar } = montar();
    fireEvent.click(boton("Ala (pecho y ala)"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { ala: 1, pecho: 1 } });
  });

  it("lo quitado se marca antes de tocar la presa y viaja con ella", () => {
    const { onConfirmar } = montar();
    fireEvent.click(boton("Fideo"));
    expect(boton("Fideo")).toHaveAttribute("aria-pressed", "false");
    expect(estado()).toHaveTextContent("Sin fideo");
    fireEvent.click(boton("Pierna (pierna y contra)"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { pierna: 1, contra: 1 }, sin: [9] });
  });

  it("«Pura papa»: las otras salen, la papa va doble; tocarla otra vez vuelve a completa", () => {
    montar();
    fireEvent.click(boton("Pura papa"));
    expect(estado()).toHaveTextContent("Pura papa");
    expect(boton("Papa × 2")).toHaveAttribute("aria-pressed", "true");
    expect(boton("Arroz")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(boton("Pura papa"));
    expect(estado()).toHaveTextContent("Va completa: arroz, papa y fideo.");
  });

  it("sin «puro» doble el botón no dice «× 2»; volver a poner una que podía ir puro saca el «puro»", () => {
    montar({ puroDoble: false });
    fireEvent.click(boton("Puro arroz"));
    expect(boton("Arroz")).toBeInTheDocument();
    fireEvent.click(boton("Papa"));
    expect(screen.getByRole("button", { name: "Puro arroz" })).toHaveAttribute("aria-pressed", "false");
    expect(estado()).toHaveTextContent("Sin fideo");
  });

  it("otra combinación: se arman las presas una por una y recién con las dos se agrega", () => {
    const { onConfirmar } = montar();
    fireEvent.click(boton("Otra combinación (ej. contra y ala)"));
    expect(screen.getByText("0 de 2 presas")).toBeInTheDocument();
    const agregar = boton("Agregar al pedido");
    expect(agregar).toBeDisabled();
    fireEvent.click(boton("Más contra"));
    fireEvent.click(boton("Más ala"));
    expect(screen.getByText("2 de 2 presas")).toBeInTheDocument();
    // Con las dos puestas no se suma una tercera.
    expect(boton("Más pierna")).toBeDisabled();
    expect(agregar).toBeEnabled();
    fireEvent.click(agregar);
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { ala: 1, contra: 1 } });
  });

  it("con una presa, las cuatro; nunca dice «Agotado» aunque no alcance", () => {
    const { onConfirmar } = montar({ receta: { ...receta, presas: 1 } });
    expect(screen.queryByText(/Agotad/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Otra combinación/)).not.toBeInTheDocument();
    for (const n of ["Ala", "Pecho", "Pierna", "Contra"]) expect(boton(n)).toBeEnabled();
    fireEvent.click(boton("Contra"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { contra: 1 } });
  });

  it("Cancelar cierra sin agregar nada", () => {
    const { onConfirmar, onClose } = montar();
    fireEvent.click(boton("Cancelar"));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirmar).not.toHaveBeenCalled();
  });

  it("los botones de la hoja tienen 48 px de alto como mínimo", () => {
    const { hoja } = montar();
    const botones = within(hoja)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-label") !== "Cerrar");
    for (const b of botones) expect(b.className).toMatch(/min-h-1[26]|h-12/);
  });

  it("en un alta no hay nota: la hoja sigue siendo dos toques, y lo que agrega no trae nota", () => {
    const { onConfirmar } = montar({ notasRapidas: ["Extra ají"], notaInicial: "sin cebolla" });
    expect(screen.queryByRole("region", { name: "Nota para la cocina" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Extra ají" })).not.toBeInTheDocument();
    fireEvent.click(boton("Ala (pecho y ala)"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { ala: 1, pecho: 1 } });
    expect(onConfirmar.mock.calls[0]).toHaveLength(1);
  });
});

describe("HojaReceta · editar una línea del carrito", () => {
  it("trae lo que tenía; tocar otra presa sólo la marca y se guarda con «Guardar cambios»", () => {
    const { onConfirmar } = montar({ inicial: { piezas: { pierna: 1, contra: 1 }, sin: [9] } });
    expect(screen.getByText(/Bs\s28,00 · marcá lo que cambió/)).toBeInTheDocument();
    expect(screen.getByText("Tocá otra para cambiarla, o la misma para quitarla")).toBeInTheDocument();
    expect(boton("Pierna (pierna y contra)")).toHaveAttribute("aria-pressed", "true");
    expect(boton("Fideo")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(boton("Ala (pecho y ala)"));
    expect(onConfirmar).not.toHaveBeenCalled();
    expect(boton("Ala (pecho y ala)")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(boton("Fideo"));
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { ala: 1, pecho: 1 } }, "");
  });

  it("una combinación que no es de las de siempre abre «Otra combinación» con lo suyo", () => {
    montar({ inicial: { piezas: { ala: 1, contra: 1 } } });
    expect(screen.getByText("2 de 2 presas")).toBeInTheDocument();
    expect(screen.getByLabelText("ala: 1")).toBeInTheDocument();
    expect(screen.getByLabelText("contra: 1")).toBeInTheDocument();
    expect(boton("Guardar cambios")).toBeEnabled();
  });

  it("con el ajuste de preguntarla APAGADO la presa está igual, y es opcional", () => {
    const { onConfirmar } = montar({ elegirPresa: false, inicial: {} });
    const presa = screen.getByRole("region", { name: "Presa" });
    expect(within(presa).getByText("Sólo si el cliente pidió una")).toBeInTheDocument();
    for (const o of ["Ala (pecho y ala)", "Pierna (pierna y contra)"]) expect(boton(o)).toHaveAttribute("aria-pressed", "false");
    // Sin presa marcada se guarda igual: el plato sale «de la que haya».
    expect(boton("Guardar cambios")).toBeEnabled();
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith(undefined, "");
  });

  it("con el ajuste apagado se marca la presa a pedido y viaja con lo demás", () => {
    const { onConfirmar } = montar({ elegirPresa: false, inicial: {} });
    fireEvent.click(boton("Pierna (pierna y contra)"));
    expect(onConfirmar).not.toHaveBeenCalled();
    expect(screen.getByText("Tocá otra para cambiarla, o la misma para quitarla")).toBeInTheDocument();
    fireEvent.click(boton("Fideo"));
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { pierna: 1, contra: 1 }, sin: [9] }, "");
  });

  it("tocar la presa marcada la quita, y se guarda sin presa", () => {
    const { onConfirmar } = montar({ inicial: { piezas: { pierna: 1, contra: 1 }, sin: [9] } });
    fireEvent.click(boton("Pierna (pierna y contra)"));
    expect(boton("Pierna (pierna y contra)")).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Sólo si el cliente pidió una")).toBeInTheDocument();
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith({ sin: [9] }, "");
  });

  it("con una presa también: la marcada otra vez se quita", () => {
    const { onConfirmar } = montar({ receta: { ...receta, presas: 1 }, elegirPresa: false, inicial: { piezas: { contra: 1 } } });
    expect(boton("Contra")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(boton("Contra"));
    expect(boton("Contra")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith(undefined, "");
  });

  it("«Otra combinación» a medias no guarda; con ninguna o con todas, sí", () => {
    const { onConfirmar } = montar({ inicial: {} });
    fireEvent.click(boton("Otra combinación (ej. contra y ala)"));
    // Recién abierta, sin ninguna: es lo mismo que no marcar presa.
    expect(boton("Guardar cambios")).toBeEnabled();
    fireEvent.click(boton("Más contra"));
    expect(screen.getByText("1 de 2 presas")).toBeInTheDocument();
    expect(boton("Guardar cambios")).toBeDisabled();
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).not.toHaveBeenCalled();
    fireEvent.click(boton("Más ala"));
    expect(boton("Guardar cambios")).toBeEnabled();
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { ala: 1, contra: 1 } }, "");
  });

  it("un plato sin presa (milanesa): sólo la guarnición; dejarla completa guarda el plato de siempre", () => {
    const { onConfirmar } = montar({ receta: { ...receta, presas: 0, partes: null }, inicial: { sin: [8] } });
    expect(screen.queryByRole("region", { name: "Presa" })).not.toBeInTheDocument();
    expect(screen.queryByText("Presa")).not.toBeInTheDocument();
    expect(estado()).toHaveTextContent("Sin papa");
    fireEvent.click(boton("Papa"));
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith(undefined, "");
  });

  it("un plato sin presa que marcar conserva la que ya tenía la línea", () => {
    // El medio pollo (4 presas) no ofrece la presa: lo que trajo la línea queda tal cual.
    const piezas = { ala: 1, pecho: 1, pierna: 1, contra: 1 };
    const { onConfirmar } = montar({ receta: { ...receta, presas: 4 }, inicial: { piezas } });
    expect(screen.queryByRole("region", { name: "Presa" })).not.toBeInTheDocument();
    fireEvent.click(boton("Arroz"));
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas, sin: [7] }, "");
  });
});

describe("HojaReceta · la nota para la cocina, al editar", () => {
  const ATAJOS = ["Extra ají", "Sin ají", "Sin sal"];
  const campo = () => screen.getByRole("textbox", { name: "Nota para la cocina" });

  it("trae lo que tenía la línea, sin tomar el foco, con el tope del backend", () => {
    montar({ inicial: {}, notaInicial: "sin cebolla", notasRapidas: ATAJOS });
    expect(screen.getByRole("region", { name: "Nota para la cocina" })).toBeInTheDocument();
    expect(campo()).toHaveValue("sin cebolla");
    expect(campo()).toHaveAttribute("placeholder", "Ej. sin cebolla");
    expect(campo()).toHaveAttribute("maxlength", "200");
    expect(campo()).not.toHaveFocus();
  });

  it("un atajo cambia el campo; tocarlo otra vez lo saca", () => {
    montar({ inicial: {}, notaInicial: "sin cebolla", notasRapidas: ATAJOS });
    fireEvent.click(boton("Extra ají"));
    expect(campo()).toHaveValue("sin cebolla, Extra ají");
    expect(boton("Extra ají")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(boton("Extra ají"));
    expect(campo()).toHaveValue("sin cebolla");
    expect(boton("Extra ají")).toHaveAttribute("aria-pressed", "false");
  });

  it("la nota vuelve en `onConfirmar`, recortada, junto con el armado", () => {
    const { onConfirmar } = montar({ elegirPresa: false, inicial: {}, notasRapidas: ATAJOS });
    fireEvent.click(boton("Pierna (pierna y contra)"));
    fireEvent.click(boton("Extra ají"));
    expect(campo()).toHaveValue("Extra ají");
    fireEvent.change(campo(), { target: { value: "  Extra ají, bien dorado  " } });
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { pierna: 1, contra: 1 } }, "Extra ají, bien dorado");
  });

  it("borrarla entera la devuelve vacía; Enter en el campo guarda", () => {
    const { onConfirmar } = montar({ inicial: { sin: [9] }, notaInicial: "Extra ají" });
    fireEvent.change(campo(), { target: { value: "" } });
    fireEvent.keyDown(campo(), { key: "Enter" });
    expect(onConfirmar).toHaveBeenCalledWith({ sin: [9] }, "");
  });

  it("sin notas rápidas, sólo el campo", () => {
    montar({ inicial: {}, notaInicial: "" });
    expect(screen.queryByRole("group", { name: "Notas rápidas" })).not.toBeInTheDocument();
    expect(campo()).toHaveValue("");
  });

  it("al editar, los botones de la hoja (también los atajos) miden 48 px como mínimo", () => {
    const { hoja } = montar({ inicial: {}, notasRapidas: ATAJOS });
    const botones = within(hoja)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-label") !== "Cerrar");
    expect(botones.map((b) => b.textContent)).toEqual(expect.arrayContaining(ATAJOS));
    for (const b of botones) expect(b.className).toMatch(/min-h-1[26]|h-12/);
  });
});

describe("HojaReceta · «¿Cuántos van así?» (pedido de Kevin, 8-dic)", () => {
  // El bug: 4 cuartos en una línea y lo marcado le caía a los 4.
  const filaCuantos = () => screen.queryByText("¿Cuántos van así?");

  it("la fila sólo aparece al editar una línea de más de una unidad", () => {
    const { hoja } = montar({ inicial: {}, cantidad: 4 });
    expect(within(hoja).getByText("¿Cuántos van así?")).toBeInTheDocument();
    expect(within(hoja).getByText("de 4")).toBeInTheDocument();
  });

  it("con una sola unidad, o en un alta, no hay fila y el botón sigue siendo el de siempre", () => {
    const { onConfirmar, hoja } = montar({ inicial: {}, cantidad: 1 });
    expect(within(hoja).queryByText("¿Cuántos van así?")).not.toBeInTheDocument();
    fireEvent.click(boton("Guardar cambios"));
    // Sin tercer argumento: la hoja de una unidad no cambia lo que manda.
    expect(onConfirmar).toHaveBeenCalledWith(undefined, "");
  });

  it("en un alta la cantidad no pesa", () => {
    montar({ cantidad: 4 });
    expect(filaCuantos()).not.toBeInTheDocument();
  });

  it("arranca en todos y el botón lo dice; con menos dice «K de N»", () => {
    const { onConfirmar } = montar({ inicial: {}, cantidad: 4 });
    expect(screen.getByLabelText("Van así: 4")).toBeInTheDocument();
    expect(boton("Guardar para los 4")).toBeEnabled();
    fireEvent.click(boton("Menos platos"));
    fireEvent.click(boton("Menos platos"));
    expect(screen.getByLabelText("Van así: 2")).toBeInTheDocument();
    fireEvent.click(boton("Pierna (pierna y contra)"));
    fireEvent.click(boton("Guardar para 2 de 4"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { pierna: 1, contra: 1 } }, "", 2);
  });

  it("con todos manda N, y el stepper no baja de 1 ni sube de N", () => {
    const { onConfirmar } = montar({ inicial: {}, cantidad: 2 });
    expect(boton("Más platos")).toBeDisabled();
    fireEvent.click(boton("Menos platos"));
    expect(boton("Menos platos")).toBeDisabled();
    expect(boton("Guardar para 1 de 2")).toBeInTheDocument();
    fireEvent.click(boton("Más platos"));
    fireEvent.click(boton("Guardar para los 2"));
    expect(onConfirmar).toHaveBeenCalledWith(undefined, "", 2);
  });

  it("«K de N» sin cambiar presa ni guarnición no guarda y dice qué falta", () => {
    // Antes guardaba y la nota le caía a los N (el carrito separa por armado,
    // no por nota) con el botón diciendo «para 2 de 4».
    const { onConfirmar } = montar({ inicial: {}, cantidad: 4 });
    fireEvent.click(boton("Menos platos"));
    fireEvent.click(boton("Menos platos"));
    expect(boton("Guardar para 2 de 4")).toBeDisabled();
    expect(screen.getByText(/Para separarlos, marcá una presa o una guarnición distinta/)).toBeInTheDocument();
    fireEvent.click(boton("Pierna (pierna y contra)"));
    expect(boton("Guardar para 2 de 4")).toBeEnabled();
    expect(screen.queryByText(/Para separarlos/)).not.toBeInTheDocument();
    fireEvent.click(boton("Guardar para 2 de 4"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { pierna: 1, contra: 1 } }, "", 2);
  });

  it("no toma el foco ni abre teclado, y sus botones miden 48 px", () => {
    const { hoja } = montar({ inicial: {}, cantidad: 3 });
    expect(hoja.contains(document.activeElement) && document.activeElement?.tagName === "INPUT").toBe(false);
    for (const n of ["Menos platos", "Más platos"]) expect(boton(n).className).toMatch(/h-12/);
  });
});
