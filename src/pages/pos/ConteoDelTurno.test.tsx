import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ItemConteoCaja } from "../../types";
import ConteoDelTurno from "./ConteoDelTurno";

/** El conteo del turno en el cierre: que lo que corrigió el dueño se vea y no parezca un descuadre. */

const NOTA = /«Quedan» es lo del local/;
const montar = (i: Partial<ItemConteoCaja>) =>
  render(
    <ConteoDelTurno
      conteo={{
        nombre: "Vasos",
        items: [{ categoriaId: 1, nombre: "D", alAbrir: 19, repuesto: 0, vendido: 3, quedan: 16, ...i }],
      }}
    />,
  );

describe("ConteoDelTurno", () => {
  it("sin correcciones, la fila de siempre", () => {
    montar({});
    expect(screen.getByText("Al abrir 19 · Vendidos 3")).toBeInTheDocument();
    expect(screen.queryByText(NOTA)).not.toBeInTheDocument();
  });

  it("lo que bajó el dueño sale con su signo, y la cuenta cierra sin la nota", () => {
    montar({ corregido: -4, quedan: 12 });
    expect(screen.getByText("Al abrir 19 · Vendidos 3 · Corregidos −4")).toBeInTheDocument();
    expect(screen.queryByText(NOTA)).not.toBeInTheDocument();
  });

  it("si subió, con +", () => {
    montar({ repuesto: 10, corregido: 2, quedan: 28 });
    expect(screen.getByText("Al abrir 19 · Vendidos 3 · Repuestos +10 · Corregidos +2")).toBeInTheDocument();
  });

  it("si con la corrección igual no cierra (vendió otra caja), la nota sigue", () => {
    montar({ corregido: -4, quedan: 10 });
    expect(screen.getByText(NOTA)).toBeInTheDocument();
  });
});
