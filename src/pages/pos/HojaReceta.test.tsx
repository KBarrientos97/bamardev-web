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

  it("al editar la presa se ofrece siempre (también con «Al tocar un plato» en «entra directo»), y es opcional", () => {
    const { onConfirmar } = montar({ inicial: {} });
    const presa = screen.getByRole("region", { name: "Presa" });
    expect(within(presa).getByText("Sólo si el cliente pidió una")).toBeInTheDocument();
    for (const o of ["Ala (pecho y ala)", "Pierna (pierna y contra)"]) expect(boton(o)).toHaveAttribute("aria-pressed", "false");
    // Sin presa marcada se guarda igual: el plato sale «de la que haya».
    expect(boton("Guardar cambios")).toBeEnabled();
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith(undefined, "");
  });

  it("sin que el local la pregunte se marca la presa a pedido y viaja con lo demás", () => {
    const { onConfirmar } = montar({ inicial: {} });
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
    const { onConfirmar } = montar({ receta: { ...receta, presas: 1 }, inicial: { piezas: { contra: 1 } } });
    expect(boton("Contra")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(boton("Contra"));
    expect(boton("Contra")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith(undefined, "");
  });

  it("un alta de un plato sin presa (la hoja de «presa y guarnición»): sólo la guarnición y «Agregar al pedido»", () => {
    const { onConfirmar } = montar({ receta: { ...receta, presas: 0, partes: null } });
    expect(screen.queryByRole("region", { name: "Presa" })).not.toBeInTheDocument();
    fireEvent.click(boton("Fideo"));
    fireEvent.click(boton("Agregar al pedido"));
    expect(onConfirmar).toHaveBeenCalledWith({ sin: [9] });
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
    // (Con el reparto parejo de siempre ya no viaja: ver «armadoDeMarcas» con cocciones.)
    const piezas = { ala: 2, pierna: 2 };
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
    const { onConfirmar } = montar({ inicial: {}, notasRapidas: ATAJOS });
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

describe("HojaReceta · plato por plato (pedido de Kevin, 9-dic)", () => {
  // El bug: 4 cuartos en una línea y lo marcado le caía a los 4. «¿Cuántos van
  // así?» obligaba a abrir la hoja una vez por combinación; ahora hay un renglón
  // por plato y se marca todo en una sola hoja.
  const platos = (over: Partial<React.ComponentProps<typeof HojaReceta>> = {}) => {
    const onConfirmarPlatos = vi.fn();
    const m = montar({ inicial: {}, cantidad: 4, enMesa: 4, onConfirmarPlatos, ...over });
    return { ...m, onConfirmarPlatos };
  };
  const grupo = (n: number) => screen.getByRole("group", { name: `Plato ${n}` });

  it("«¿Cuántos van así?» ya no existe: un renglón por plato, con el nombre y el subtítulo del contrato", () => {
    const { hoja } = platos();
    expect(within(hoja).queryByText("¿Cuántos van así?")).not.toBeInTheDocument();
    expect(screen.getByText(/Bs\s28,00 c\/u · marcá cada plato/)).toBeInTheDocument();
    expect(screen.getByText("Tocá la presa de cada plato y, de la guarnición, lo que NO lleva.")).toBeInTheDocument();
    for (const i of [1, 2, 3, 4]) expect(grupo(i)).toBeInTheDocument();
    expect(screen.getByTestId("total-hoja")).toHaveTextContent(/Bs\s112/);
    expect(boton("Guardar los 4 platos")).toBeEnabled();
  });

  it("con una sola unidad la hoja es la de siempre; en un alta la cantidad no pesa", () => {
    montar({ inicial: {}, cantidad: 1, onConfirmarPlatos: vi.fn() });
    expect(screen.queryByRole("group", { name: "Plato 1" })).not.toBeInTheDocument();
    expect(boton("Guardar cambios")).toBeInTheDocument();
  });

  it("«Todos» sólo desde 3 platos", () => {
    platos({ cantidad: 2, enMesa: 2 });
    expect(screen.queryByRole("group", { name: "Todos" })).not.toBeInTheDocument();
  });

  it("el ejemplo de Kevin: 2 pierna, 1 sin arroz, 1 sin papa, sin contar y en una sola hoja", () => {
    const { onConfirmarPlatos } = platos();
    fireEvent.click(boton("Plato 1: Pierna (pierna y contra)"));
    fireEvent.click(boton("Plato 2: Pierna (pierna y contra)"));
    fireEvent.click(boton("Plato 3: Arroz"));
    fireEvent.click(boton("Plato 4: Papa"));
    expect(boton("Plato 3: Arroz")).toHaveAttribute("aria-pressed", "false");
    expect(within(grupo(3)).getByText("Sin arroz")).toBeInTheDocument();
    expect(within(grupo(1)).getByText("Pierna y contra")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Nota para la cocina" }), { target: { value: " extra ají " } });
    fireEvent.click(boton("Guardar los 4 platos"));
    expect(onConfirmarPlatos).toHaveBeenCalledWith(
      [
        { armado: { piezas: { pierna: 1, contra: 1 } }, cantidad: 2, enMesa: 2 },
        { armado: { sin: [7] }, cantidad: 1, enMesa: 1 },
        { armado: { sin: [8] }, cantidad: 1, enMesa: 1 },
      ],
      "extra ají",
    );
  });

  it("la presa marcada se quita tocándola otra vez, y cada plato lleva la suya", () => {
    platos({ cantidad: 2, enMesa: 2 });
    fireEvent.click(boton("Plato 1: Ala (pecho y ala)"));
    expect(boton("Plato 1: Ala (pecho y ala)")).toHaveAttribute("aria-pressed", "true");
    expect(boton("Plato 2: Ala (pecho y ala)")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(boton("Plato 1: Ala (pecho y ala)"));
    expect(boton("Plato 1: Ala (pecho y ala)")).toHaveAttribute("aria-pressed", "false");
  });

  it("«Todos» marca lo mismo en todos de un toque («los 6 sin fideo») y otro toque lo deshace", () => {
    const { onConfirmarPlatos } = platos({ cantidad: 6, enMesa: 6 });
    fireEvent.click(boton("Todos: Fideo"));
    expect(boton("Todos: Fideo")).toHaveAttribute("aria-pressed", "false");
    for (const i of [1, 6]) expect(boton(`Plato ${i}: Fideo`)).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(boton("Todos: Pierna (pierna y contra)"));
    expect(boton("Todos: Pierna (pierna y contra)")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(boton("Guardar los 6 platos"));
    expect(onConfirmarPlatos).toHaveBeenCalledWith([{ armado: { piezas: { pierna: 1, contra: 1 }, sin: [9] }, cantidad: 6, enMesa: 6 }], "");
    fireEvent.click(boton("Todos: Fideo"));
    expect(boton("Plato 3: Fideo")).toHaveAttribute("aria-pressed", "true");
  });

  it("la etiqueta Mesa/Llevar sólo aparece en una línea mixta, y los primeros de mesa conservan su lugar", () => {
    const { onConfirmarPlatos } = platos({ cantidad: 3, enMesa: 1 });
    expect(within(grupo(1)).getByText("Mesa")).toBeInTheDocument();
    expect(within(grupo(2)).getByText("Llevar")).toBeInTheDocument();
    fireEvent.click(boton("Plato 3: Fideo"));
    fireEvent.click(boton("Guardar los 3 platos"));
    expect(onConfirmarPlatos).toHaveBeenCalledWith(
      [
        { armado: undefined, cantidad: 2, enMesa: 1 },
        { armado: { sin: [9] }, cantidad: 1, enMesa: 0 },
      ],
      "",
    );
  });

  it("una línea toda mesa o toda llevar no lleva etiqueta", () => {
    platos({ cantidad: 3, enMesa: 3 });
    expect(screen.queryByText("Mesa")).not.toBeInTheDocument();
    expect(screen.queryByText("Llevar")).not.toBeInTheDocument();
  });

  it("«Más» abre el detalle del plato en la misma hoja: «Otra combinación» y «Listo» lo pasa al plato", () => {
    const { onConfirmarPlatos } = platos({ cantidad: 2, enMesa: 2 });
    expect(screen.getAllByRole("button", { name: /^Más opciones del plato/ })).toHaveLength(2);
    fireEvent.click(boton("Más opciones del plato 2"));
    expect(screen.getByRole("dialog", { name: "Broaster cuarto · Plato 2" })).toBeInTheDocument();
    // Una sola hoja: la lista de platos no está debajo.
    expect(screen.queryByRole("group", { name: "Plato 1" })).not.toBeInTheDocument();
    fireEvent.click(boton("Otra combinación (ej. contra y ala)"));
    fireEvent.click(boton("Más contra"));
    expect(boton("Listo")).toBeDisabled();
    fireEvent.click(boton("Más ala"));
    fireEvent.click(boton("Listo"));
    expect(within(grupo(2)).getByText("Ala y contra")).toBeInTheDocument();
    fireEvent.click(boton("Guardar los 2 platos"));
    expect(onConfirmarPlatos).toHaveBeenCalledWith(
      [
        { armado: undefined, cantidad: 1, enMesa: 1 },
        { armado: { piezas: { ala: 1, contra: 1 } }, cantidad: 1, enMesa: 1 },
      ],
      "",
    );
  });

  it("«Volver» descarta lo del detalle, y un plato con una combinación de las de «Otra» lo abre con ella", () => {
    platos({ cantidad: 2, enMesa: 2, inicial: { piezas: { ala: 1, contra: 1 } } });
    fireEvent.click(boton("Más opciones del plato 1"));
    expect(screen.getByText("2 de 2 presas")).toBeInTheDocument();
    fireEvent.click(boton("Más ala"));
    fireEvent.click(boton("Volver"));
    expect(within(grupo(1)).getByText("Ala y contra")).toBeInTheDocument();
  });

  it("«Más» sólo aparece si hay algo que los botones del renglón no dan", () => {
    // Con 1 presa y una sola guarnición que puede ir «puro»: nada que ofrecer.
    platos({ receta: { ...receta, presas: 1, guarnicion: [receta.guarnicion[0]] }, cantidad: 2, enMesa: 2 });
    expect(screen.queryByRole("button", { name: /^Más opciones/ })).not.toBeInTheDocument();
  });

  it("con 1 presa son las cuatro; el plato sin presa sólo lleva la guarnición y su ayuda lo dice", () => {
    platos({ receta: { ...receta, presas: 1 }, cantidad: 2, enMesa: 2 });
    for (const n of ["Ala", "Pecho", "Pierna", "Contra"]) expect(boton(`Plato 1: ${n}`)).toBeInTheDocument();
  });

  it("sin presa: la ayuda es la de la guarnición y no hay botones de presa", () => {
    platos({ receta: { ...receta, presas: 0, partes: null }, cantidad: 2, enMesa: 2 });
    expect(screen.getByText("Tocá en cada plato lo que NO lleva de la guarnición.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Plato 1: Ala/ })).not.toBeInTheDocument();
  });

  it("sin guarnición: la ayuda es la de la presa", () => {
    platos({ receta: { ...receta, guarnicion: [] }, cantidad: 2, enMesa: 2 });
    expect(screen.getByText("Tocá la presa de cada plato.")).toBeInTheDocument();
  });

  it("«puro» doble: «Papa × 2» en el plato que va «pura papa»", () => {
    platos({ cantidad: 2, enMesa: 2, inicial: { puro: 8 } });
    expect(within(grupo(1)).getByText("Papa × 2")).toBeInTheDocument();
    expect(within(grupo(1)).getByText("Pura papa")).toBeInTheDocument();
  });

  it("los botones miden 44 px como mínimo, la nota no toma el foco y la hoja es más ancha", () => {
    const { hoja } = platos({ cantidad: 3, enMesa: 3 });
    for (const b of within(grupo(1)).getAllByRole("button")) expect(b.className).toMatch(/min-h-11|h-11/);
    expect(screen.getByRole("textbox", { name: "Nota para la cocina" })).not.toHaveFocus();
    expect(hoja.className).toMatch(/max-w-3xl/);
  });

  it("Cancelar cierra sin guardar", () => {
    const { onClose, onConfirmarPlatos } = platos();
    fireEvent.click(boton("Cancelar"));
    expect(onClose).toHaveBeenCalled();
    expect(onConfirmarPlatos).not.toHaveBeenCalled();
  });
});

describe("HojaReceta · cocción por presa (pedido de Kevin, 10-dic)", () => {
  // «Una pierna broaster y la contra brasa»: el cajero toca el cuarto, abre la
  // cocción, marca la presa y pasa la contra a la otra cocción.
  const conBrasa: RecetaPlatoPos = {
    ...receta,
    coccion: { insumoId: 10, nombre: "Pollo Broaster" },
    otrasCocciones: [{ insumoId: 20, nombre: "Pollo Brasa" }],
  };
  const medio: RecetaPlatoPos = { ...conBrasa, presas: 4 };
  const franja = () => screen.getByTestId("estado-coccion");

  it("un cuarto en alta: «Combinar con Pollo Brasa», la presa sólo se marca, y «Agregar al pedido» lleva la cocción", () => {
    const { onConfirmar } = montar({ receta: conBrasa });
    expect(screen.getByText("Sólo si el cliente pide otra")).toBeInTheDocument();
    fireEvent.click(boton("Combinar con Pollo Brasa (ej. la contra)"));
    expect(franja()).toHaveTextContent("Elegí la presa y después cuál va de Pollo Brasa.");
    // Con la cocción abierta tocar la presa ya no agrega: todavía falta decir cuál va a la brasa.
    fireEvent.click(boton("Pierna (pierna y contra)"));
    expect(onConfirmar).not.toHaveBeenCalled();
    expect(franja()).toHaveTextContent("Va todo Pollo Broaster.");
    fireEvent.click(boton("Más contra de Pollo Brasa"));
    expect(franja()).toHaveTextContent("Pollo Brasa: contra. Lo demás, Pollo Broaster.");
    // Una sola contra en el plato: no hay segunda para la brasa.
    expect(boton("Más contra de Pollo Brasa")).toBeDisabled();
    fireEvent.click(boton("Agregar al pedido"));
    expect(onConfirmar).toHaveBeenCalledWith({
      piezas: { pierna: 1, contra: 1 },
      cocciones: [{ insumoId: 20, piezas: { contra: 1 } }],
    });
  });

  it("con la cocción cerrada, tocar la presa sigue agregando de una", () => {
    const { onConfirmar } = montar({ receta: conBrasa });
    expect(boton("Combinar con Pollo Brasa (ej. la contra)")).toBeInTheDocument();
    fireEvent.click(boton("Pierna (pierna y contra)"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { pierna: 1, contra: 1 } });
  });

  it("un negocio con un solo pollo no ve la sección", () => {
    montar();
    expect(screen.queryByRole("region", { name: "Cocción" })).not.toBeInTheDocument();
  });

  it("el medio: se abre la cocción, + pierna y + contra, y viaja el reparto parejo con la cocción", () => {
    const { onConfirmar } = montar({ receta: medio });
    expect(screen.queryByRole("region", { name: "Presa" })).not.toBeInTheDocument();
    fireEvent.click(boton("Combinar con Pollo Brasa (ej. la contra)"));
    expect(franja()).toHaveTextContent("Va todo Pollo Broaster.");
    fireEvent.click(boton("Más pierna de Pollo Brasa"));
    fireEvent.click(boton("Más contra de Pollo Brasa"));
    expect(franja()).toHaveTextContent("Pollo Brasa: pierna y contra. Lo demás, Pollo Broaster.");
    fireEvent.click(boton("Agregar al pedido"));
    expect(onConfirmar).toHaveBeenCalledWith({
      piezas: { ala: 1, pecho: 1, pierna: 1, contra: 1 },
      cocciones: [{ insumoId: 20, piezas: { pierna: 1, contra: 1 } }],
    });
  });

  it("el medio con todas las presas a la brasa no dice «Lo demás»", () => {
    montar({ receta: medio });
    fireEvent.click(boton("Combinar con Pollo Brasa (ej. la contra)"));
    for (const k of ["ala", "pecho", "pierna", "contra"]) fireEvent.click(boton(`Más ${k} de Pollo Brasa`));
    expect(franja()).toHaveTextContent(/^Pollo Brasa: pecho, ala, pierna y contra\.$/);
  });

  it("el medio sin tocar la cocción sale como siempre: sin presas ni cocciones", () => {
    const { onConfirmar } = montar({ receta: medio });
    fireEvent.click(boton("Agregar al pedido"));
    expect(onConfirmar).toHaveBeenCalledWith(undefined);
  });

  it("editar una línea con cocción la abre abierta, y el botón de la cocción no está", () => {
    const { onConfirmar } = montar({
      receta: conBrasa,
      inicial: { piezas: { pierna: 1, contra: 1 }, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] },
    });
    expect(franja()).toHaveTextContent("Pollo Brasa: contra. Lo demás, Pollo Broaster.");
    expect(screen.queryByRole("button", { name: /^Combinar con/ })).not.toBeInTheDocument();
    fireEvent.click(boton("Menos contra de Pollo Brasa"));
    expect(franja()).toHaveTextContent("Va todo Pollo Broaster.");
    fireEvent.click(boton("Guardar cambios"));
    expect(onConfirmar).toHaveBeenCalledWith({ piezas: { pierna: 1, contra: 1 } }, "");
  });

  it("cambiar la presa suelta la cocción que ya no entra", () => {
    montar({
      receta: conBrasa,
      inicial: { piezas: { pierna: 1, contra: 1 }, cocciones: [{ insumoId: 20, piezas: { contra: 1 } }] },
    });
    fireEvent.click(boton("Ala (pecho y ala)"));
    expect(franja()).toHaveTextContent("Va todo Pollo Broaster.");
  });

  it("los botones de la cocción miden 48 px como mínimo", () => {
    const { hoja } = montar({ receta: conBrasa, inicial: { piezas: { pierna: 1, contra: 1 } } });
    fireEvent.click(boton("Combinar con Pollo Brasa (ej. la contra)"));
    const botones = within(hoja)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-label") !== "Cerrar");
    for (const b of botones) expect(b.className).toMatch(/min-h-1[26]|h-12/);
  });

  it("plato por plato: el «Más» del medio abre su cocción y el renglón dice el resultado", () => {
    const onConfirmarPlatos = vi.fn();
    montar({ receta: medio, inicial: {}, cantidad: 2, enMesa: 2, onConfirmarPlatos });
    fireEvent.click(boton("Más opciones del plato 1"));
    fireEvent.click(boton("Combinar con Pollo Brasa (ej. la contra)"));
    fireEvent.click(boton("Más pierna de Pollo Brasa"));
    fireEvent.click(boton("Listo"));
    expect(within(screen.getByRole("group", { name: "Plato 1" })).getByText("Pollo Brasa: pierna")).toBeInTheDocument();
    fireEvent.click(boton("Guardar los 2 platos"));
    expect(onConfirmarPlatos).toHaveBeenCalledWith(
      [
        {
          armado: { piezas: { ala: 1, pecho: 1, pierna: 1, contra: 1 }, cocciones: [{ insumoId: 20, piezas: { pierna: 1 } }] },
          cantidad: 1,
          enMesa: 1,
        },
        { armado: undefined, cantidad: 1, enMesa: 1 },
      ],
      "",
    );
  });
});
