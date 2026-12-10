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

describe("plato por plato de punta a punta: el ejemplo de Kevin (4 cuartos)", () => {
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
        puroDoble
        inicial={l.armado ?? {}}
        cantidad={l.cantidad}
        enMesa={l.enMesa}
        notaInicial={l.nota}
        onClose={() => {}}
        onConfirmar={(armado, nota) => {
          act(() => {
            carrito.current.setNota(clave, nota ?? "");
            carrito.current.setArmado?.(clave, armado);
          });
        }}
        onConfirmarPlatos={(grupos, nota) => act(() => carrito.current.armarPorPlato?.(clave, grupos, nota))}
      />,
    );
  }
  const clic = (n: string | RegExp) => fireEvent.click(screen.getByRole("button", { name: n }));

  it("2 pierna, 1 ala sin arroz y 1 ala sin papa: una sola hoja, tres líneas, Bs 112 y tres detalles con su armado", () => {
    const { result } = renderHook(() => useCarrito("LOCAL", [cuarto]));
    for (let i = 0; i < 4; i++) act(() => result.current.agregar(cuarto));
    expect(result.current.lineas).toHaveLength(1);
    expect(result.current.total).toBe(112);

    // Antes eran tres vueltas por la hoja (y llevar la cuenta de cuál línea era cuál). Ahora, una.
    const v = abrirHoja(result, (l) => l.cantidad === 4);
    clic("Plato 1: Pierna (pierna y contra)");
    clic("Plato 2: Pierna (pierna y contra)");
    clic("Plato 3: Ala (pecho y ala)");
    clic("Plato 3: Arroz");
    clic("Plato 4: Ala (pecho y ala)");
    clic("Plato 4: Papa");
    clic("Guardar los 4 platos");
    v.unmount();

    expect(result.current.lineas).toHaveLength(3);
    expect(result.current.total).toBe(112);
    const detalles = result.current.aDetalles();
    expect(detalles.map((d) => [d.cantidad, d.armado])).toEqual(
      expect.arrayContaining([
        [2, { piezas: { pierna: 1, contra: 1 } }],
        [1, { piezas: { ala: 1, pecho: 1 }, sin: [7] }],
        [1, { piezas: { ala: 1, pecho: 1 }, sin: [8] }],
      ]),
    );
    expect(detalles.reduce((s, d) => s + d.cantidad * d.precio, 0)).toBe(112);
  });

  it("volver a abrir una línea de 2: trae su armado en los dos platos, y marcar uno la parte sin tocar el otro", () => {
    const { result } = renderHook(() => useCarrito("LOCAL", [cuarto]));
    for (let i = 0; i < 2; i++) act(() => result.current.agregar(cuarto));
    act(() => result.current.setArmado?.(12, { piezas: { pierna: 1, contra: 1 } }));
    const v = abrirHoja(result, (l) => l.cantidad === 2);
    expect(screen.getByRole("button", { name: "Plato 2: Pierna (pierna y contra)" })).toHaveAttribute("aria-pressed", "true");
    clic("Plato 2: Papa");
    clic("Guardar los 2 platos");
    v.unmount();
    expect(result.current.lineas.map((l) => [l.cantidad, l.armado])).toEqual([
      [1, { piezas: { pierna: 1, contra: 1 } }],
      [1, { piezas: { pierna: 1, contra: 1 }, sin: [8] }],
    ]);
  });

  it("dejar todo como estaba y guardar sólo cambia la nota: la línea no se parte", () => {
    const { result } = renderHook(() => useCarrito("LOCAL", [cuarto]));
    for (let i = 0; i < 3; i++) act(() => result.current.agregar(cuarto));
    const v = abrirHoja(result, (l) => l.cantidad === 3);
    fireEvent.change(screen.getByRole("textbox", { name: "Nota para la cocina" }), { target: { value: "sin sal" } });
    clic("Guardar los 3 platos");
    v.unmount();
    expect(result.current.lineas).toHaveLength(1);
    expect(result.current.lineas[0]).toMatchObject({ cantidad: 3, nota: "sin sal" });
  });
});
