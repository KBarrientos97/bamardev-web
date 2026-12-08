import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { Producto, RecetaPlatoPos } from "../../types";
import HojaReceta from "./HojaReceta";
import { claveDeLinea, useCarrito, type LineaCarrito } from "./useCarrito";

function producto(over: Partial<Producto> = {}): Producto {
  return {
    id: 1,
    nombre: "Plato",
    descripcion: null,
    codBarra: null,
    tipoProducto: "SERVICIO",
    precio: 10,
    costo: 6,
    stockMinimo: 0,
    habilitado: true,
    icono: null,
    categoria: null,
    unidadMedida: null,
    stockTotal: 0,
    componentes: [],
    principioActivo: null,
    concentracion: null,
    formaFarmaceutica: null,
    laboratorio: null,
    registroSanitario: null,
    condicionVenta: "LIBRE",
    ...over,
  } as Producto;
}

describe("«¿Cuántos van así?» de punta a punta: el ejemplo de Kevin (4 cuartos)", () => {
  beforeEach(() => sessionStorage.clear());
  const receta: RecetaPlatoPos = {
    presas: 2,
    partes: "POLLO_8",
    guarnicion: [
      { insumoId: 7, nombre: "Arroz", puro: true },
      { insumoId: 8, nombre: "Papa", puro: true },
    ],
    alcanza: 0,
  };
  const cuarto = producto({ id: 12, nombre: "Brasa cuarto", precio: 28, tipoProducto: "SERVICIO", stockTotal: 0, conReceta: true, receta });

  /** Abre la hoja de la línea (como `PantallaVenta`) y deja el carrito escuchando su «Guardar». */
  function abrirHoja(carrito: { current: ReturnType<typeof useCarrito> }, buscar: (l: LineaCarrito) => boolean) {
    const l = carrito.current.lineas.find(buscar)!;
    const clave = claveDeLinea(l);
    return render(
      <HojaReceta
        producto={cuarto}
        receta={receta}
        elegirPresa
        puroDoble
        inicial={l.armado ?? {}}
        cantidad={l.cantidad}
        notaInicial={l.nota}
        onClose={() => {}}
        onConfirmar={(armado, nota, cuantos) => {
          act(() => {
            if (cuantos !== undefined) carrito.current.armarParte?.(clave, cuantos, armado, nota);
            else {
              carrito.current.setNota(clave, nota ?? "");
              carrito.current.setArmado?.(clave, armado);
            }
          });
        }}
      />,
    );
  }
  const clic = (n: string | RegExp) => fireEvent.click(screen.getByRole("button", { name: n }));

  it("2 pierna, 1 ala sin arroz y 1 ala sin papa: tres líneas, Bs 112 y tres detalles con su armado", () => {
    const { result } = renderHook(() => useCarrito("LOCAL", [cuarto]));
    for (let i = 0; i < 4; i++) act(() => result.current.agregar(cuarto));
    expect(result.current.lineas).toHaveLength(1);
    expect(result.current.total).toBe(112);

    // 1) «Pierna» para 2 de 4.
    let v = abrirHoja(result, (l) => l.cantidad === 4);
    expect(screen.getByText("¿Cuántos van así?")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar para los 4" })).toBeInTheDocument();
    clic("Pierna (pierna y contra)");
    clic("Menos platos");
    clic("Menos platos");
    clic("Guardar para 2 de 4");
    v.unmount();
    expect(result.current.lineas.map((l) => [l.cantidad, l.armado ?? null])).toEqual([
      [2, null],
      [2, { piezas: { pierna: 1, contra: 1 } }],
    ]);

    // 2) La de ×2 sin armado: «Ala» sin arroz para 1 de 2.
    v = abrirHoja(result, (l) => !l.armado);
    clic("Ala (pecho y ala)");
    clic("Arroz");
    clic("Menos platos");
    clic("Guardar para 1 de 2");
    v.unmount();
    expect(result.current.lineas.map((l) => [l.cantidad, l.armado ?? null])).toEqual([
      [1, null],
      [1, { piezas: { ala: 1, pecho: 1 }, sin: [7] }],
      [2, { piezas: { pierna: 1, contra: 1 } }],
    ]);

    // 3) La que quedó sin armado es de a 1: «Ala» sin papa, «Guardar cambios».
    v = abrirHoja(result, (l) => !l.armado);
    expect(screen.queryByText("¿Cuántos van así?")).not.toBeInTheDocument();
    clic("Ala (pecho y ala)");
    clic("Papa");
    clic("Guardar cambios");
    v.unmount();

    expect(result.current.lineas).toHaveLength(3);
    expect(result.current.total).toBe(112);
    const detalles = result.current.aDetalles();
    expect(detalles).toHaveLength(3);
    expect(detalles.map((d) => [d.cantidad, d.armado])).toEqual(
      expect.arrayContaining([
        [2, { piezas: { pierna: 1, contra: 1 } }],
        [1, { piezas: { ala: 1, pecho: 1 }, sin: [7] }],
        [1, { piezas: { ala: 1, pecho: 1 }, sin: [8] }],
      ]),
    );
    expect(detalles.reduce((s, d) => s + d.cantidad * d.precio, 0)).toBe(112);
  });
});
