import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import NotasRapidas from "./NotasRapidas";

/**
 * Las pastillas de las notas rápidas (CONTRATO-pos-rapido §5.3): cada una prende
 * o apaga su frase en la nota; sin frases no se dibuja nada.
 */

const NOTAS = ["Extra ají", "Sin ají", "Sin sal"];

function montar(props: Partial<React.ComponentProps<typeof NotasRapidas>> = {}) {
  const onCambiar = vi.fn();
  const r = render(<NotasRapidas notas={NOTAS} nota="" onCambiar={onCambiar} {...props} />);
  return { onCambiar, ...r };
}

const pastilla = (frase: string) => screen.getByRole("button", { name: frase });

describe("NotasRapidas", () => {
  it("sin frases no dibuja nada, ni un contenedor vacío", () => {
    const { container } = montar({ notas: [] });
    expect(container).toBeEmptyDOMElement();
  });

  it("una pastilla por frase, en su orden, dentro del grupo «Notas rápidas»", () => {
    montar();
    const grupo = screen.getByRole("group", { name: "Notas rápidas" });
    expect(Array.from(grupo.querySelectorAll("button"), (b) => b.textContent)).toEqual(NOTAS);
    for (const frase of NOTAS) expect(pastilla(frase)).toHaveAttribute("type", "button");
  });

  it("tocar una la suma al final de lo escrito; puesta, se dibuja llena", () => {
    const { onCambiar } = montar({ nota: "sin cebolla, extra aji" });
    expect(pastilla("Extra ají")).toHaveAttribute("aria-pressed", "true");
    expect(pastilla("Extra ají").className).toContain("bg-primary-boton");
    expect(pastilla("Sin sal")).toHaveAttribute("aria-pressed", "false");
    expect(pastilla("Sin sal").className).not.toContain("bg-primary-boton");
    fireEvent.click(pastilla("Sin sal"));
    expect(onCambiar).toHaveBeenLastCalledWith("sin cebolla, extra aji, Sin sal");
  });

  it("tocar la que está puesta la saca y deja lo demás", () => {
    const { onCambiar } = montar({ nota: "sin cebolla, extra aji" });
    fireEvent.click(pastilla("Extra ají"));
    expect(onCambiar).toHaveBeenLastCalledWith("sin cebolla");
  });

  it("la que ya no entra en la nota se apaga; la puesta se puede sacar igual", () => {
    // 199 letras: «, Extra ají» la pasaría de 200.
    const { onCambiar } = montar({ nota: `${"x".repeat(190)}, Sin sal` });
    expect(pastilla("Extra ají")).toBeDisabled();
    fireEvent.click(pastilla("Extra ají"));
    expect(onCambiar).not.toHaveBeenCalled();
    expect(pastilla("Sin sal")).toBeEnabled();
    fireEvent.click(pastilla("Sin sal"));
    expect(onCambiar).toHaveBeenCalledWith("x".repeat(190));
  });

  it("36 px de alto en la línea del pedido y 48 en la hoja", () => {
    const { rerender } = montar();
    expect(pastilla("Sin ají").className).toContain("min-h-9");
    rerender(<NotasRapidas notas={NOTAS} nota="" onCambiar={() => {}} tamano="hoja" />);
    expect(pastilla("Sin ají").className).toContain("min-h-12");
  });
});
