import { describe, expect, it } from "vitest";
import {
  FORMA_BASE,
  compraGuardada,
  compraInicial,
  compraSinCambios,
  costoQueQueda,
  cuentaDeCompraEnEdicion,
  elegirForma,
  esDeFicha,
  formasDeLinea,
  renglonDeCompra,
  textoDelBulto,
  textosDeCompra,
  type CompraEnEdicion,
} from "./compra";
import type { DetalleMovimiento } from "../types";

const QUINTAL = { nombre: "Quintal", contenido: 46 };

function compra(extra: Partial<CompraEnEdicion> = {}): CompraEnEdicion {
  return { cantidad: "1", forma: FORMA_BASE, trae: "", costo: "9", total: "", precio: "unitario", ...extra };
}

function guardada(extra: Partial<DetalleMovimiento> = {}): DetalleMovimiento {
  return { id: 1, productoId: 1, producto: "Arroz", cantidad: 1, costo: 276, descripcion: null, ...extra };
}

describe("las opciones de «Viene en»", () => {
  it("según la unidad del artículo", () => {
    expect(formasDeLinea("Unidad").map((f) => f.etiqueta)).toEqual(["Unidad", "Paquete", "Caja", "Jaba"]);
    expect(formasDeLinea("Kilogramo").map((f) => f.etiqueta)).toEqual(["Kilogramo", "Quintal", "Arroba", "Bolsa"]);
    expect(formasDeLinea("Litro").map((f) => f.etiqueta)).toEqual(["Litro", "Bidón"]);
  });

  it("el quintal y la arroba ya saben cuánto traen; la bolsa y el paquete no", () => {
    const kilos = formasDeLinea("Kilogramo");
    expect(kilos.find((f) => f.valor === "Quintal")?.contenido).toBe(46);
    expect(kilos.find((f) => f.valor === "Arroba")?.contenido).toBe(11.5);
    expect(kilos.find((f) => f.valor === "Bolsa")?.contenido).toBeNull();
    expect(formasDeLinea("Unidad").find((f) => f.valor === "Paquete")?.contenido).toBeNull();
  });

  it("la de la ficha va primero, con lo que trae según la ficha y sin repetirse", () => {
    const formas = formasDeLinea("Kilogramo", { nombre: "Quintal", contenido: 115 });
    expect(formas.map((f) => f.etiqueta)).toEqual(["Quintal", "Kilogramo", "Arroba", "Bolsa"]);
    expect(formas[0].contenido).toBe(115);
    expect(esDeFicha("Quintal", { nombre: "Quintal", contenido: 115 })).toBe(true);
    expect(esDeFicha("Arroba", { nombre: "Quintal", contenido: 115 })).toBe(false);
  });

  it("una ficha por kilo o por unidad es la unidad misma: no suma opción", () => {
    expect(formasDeLinea("Unidad", { nombre: "Unidad", contenido: 1 }).map((f) => f.etiqueta)).toEqual([
      "Unidad",
      "Paquete",
      "Caja",
      "Jaba",
    ]);
    expect(esDeFicha("Unidad", { nombre: "Unidad", contenido: 1 })).toBe(false);
  });

  it("el bulto de una línea guardada se puede volver a elegir", () => {
    expect(formasDeLinea("Litro", undefined, "Turril").map((f) => f.etiqueta)).toContain("Turril");
  });
});

describe("la cuenta", () => {
  it("un paquete de 6 a Bs 80: entran 6 y cada una sale 13,33, pero la plata son 80", () => {
    const c = compra({ forma: "Paquete", trae: "6", total: "80", precio: "total" });
    expect(cuentaDeCompraEnEdicion(c)).toEqual({ entra: 6, total: 80, unitario: 13.33 });
    expect(renglonDeCompra(c, "Soda")).toEqual({
      cantidad: 6,
      costo: 13.33,
      totalPagado: 80,
      presentacion: "Paquete",
      cantidadPresentacion: 1,
    });
  });

  it("por costo viaja lo de siempre", () => {
    const c = compra({ cantidad: "4", costo: "9" });
    expect(cuentaDeCompraEnEdicion(c)).toEqual({ entra: 4, total: 36, unitario: 9 });
    expect(renglonDeCompra(c, "Soda")).toEqual({ cantidad: 4, costo: 9 });
  });

  it("por total, sin bulto: sale el costo de cada una", () => {
    const c = compra({ cantidad: "6", total: "80", precio: "total" });
    expect(renglonDeCompra(c, "Soda")).toEqual({ cantidad: 6, costo: 13.33, totalPagado: 80 });
  });

  it("dice qué falta", () => {
    expect(renglonDeCompra(compra({ cantidad: "" }), "Soda")).toBe('La cantidad de "Soda" tiene que ser mayor a cero.');
    expect(renglonDeCompra(compra({ forma: "Paquete", total: "80", precio: "total" }), "Soda")).toBe(
      'Escribí cuánto trae cada paquete de "Soda".',
    );
    expect(renglonDeCompra(compra({ forma: "Paquete", trae: "6", precio: "total" }), "Soda")).toBe(
      'Escribí cuánto pagaste por "Soda".',
    );
    expect(renglonDeCompra(compra({ costo: "-1" }), "Soda")).toBe('El costo de "Soda" tiene que ser un número válido.');
  });
});

describe("al elegir el artículo y al cambiar «Viene en»", () => {
  it("con ficha arranca en su bulto y con el total vacío", () => {
    expect(compraInicial("1", 6, QUINTAL)).toMatchObject({ forma: "Quintal", trae: "46", total: "", precio: "total" });
    expect(compraInicial("1", 9)).toMatchObject({ forma: FORMA_BASE, costo: "9", precio: "unitario" });
  });

  it("el último costo se precarga a centavos: un 13,333333 se ve 13.33 (3-dic)", () => {
    expect(compraInicial("1", 13.333333).costo).toBe("13.33");
    expect(compraInicial("1", 6.304348).costo).toBe("6.3");
    // Con los costos de hoy, igual que siempre.
    expect(compraInicial("1", 6.3).costo).toBe("6.3");
    expect(compraInicial("1", 0).costo).toBe("0");
    // Y viaja lo que se ve: el servidor lo guarda a centavos igual.
    expect(renglonDeCompra(compraInicial("6", 13.333333), "Soda")).toEqual({ cantidad: 6, costo: 13.33 });
  });

  it("el último costo no se vuelve el total de un paquete", () => {
    const paquete = formasDeLinea("Unidad").find((f) => f.valor === "Paquete")!;
    expect(elegirForma(compra({ costo: "13" }), paquete)).toMatchObject({ forma: "Paquete", total: "", precio: "total" });
  });

  it("un total ya escrito se queda", () => {
    const quintal = formasDeLinea("Kilogramo").find((f) => f.valor === "Quintal")!;
    const cambio = elegirForma(compra({ total: "276", precio: "total" }), quintal);
    expect(cambio).toMatchObject({ forma: "Quintal", trae: "46", total: "276" });
  });

  it("de vuelta a la unidad con un total escrito, el total se queda", () => {
    const unidad = formasDeLinea("Unidad")[0];
    const cambio = elegirForma(compra({ forma: "Paquete", trae: "6", total: "80", precio: "total" }), unidad);
    expect(cambio).toMatchObject({ forma: FORMA_BASE, trae: "", total: "80", precio: "total" });
  });

  it("de vuelta a la unidad sin haber escrito un total, vuelve a mandar el costo", () => {
    const [unidad, paquete] = formasDeLinea("Unidad");
    const inicial = compra({ costo: "13" });
    const enPaquete = { ...inicial, ...elegirForma(inicial, paquete) };
    const vuelta = { ...enPaquete, ...elegirForma(enPaquete, unidad) };
    expect(renglonDeCompra(vuelta, "Soda")).toEqual({ cantidad: 1, costo: 13 });
  });
});

describe("editar una línea guardada", () => {
  it("la de un bulto vuelve como se cargó", () => {
    const c = compraGuardada(
      guardada({ cantidad: 92, costo: 6.3, presentacion: "Quintal", cantidadPresentacion: 2, totalPagado: 580 }),
      QUINTAL,
    );
    expect(c).toMatchObject({ cantidad: "2", forma: "Quintal", trae: "46", total: "580", precio: "total" });
  });

  it("el «1 × 276» de un insumo con ficha se muestra por total, para pasarlo a quintal", () => {
    const c = compraGuardada(guardada(), QUINTAL);
    expect(c).toMatchObject({ cantidad: "1", forma: FORMA_BASE, total: "276", precio: "total" });
    const quintal = formasDeLinea("Kilogramo", QUINTAL)[0];
    const arreglada = { ...c, ...elegirForma(c, quintal, QUINTAL) };
    expect(renglonDeCompra(arreglada, "Arroz")).toEqual({
      cantidad: 46,
      costo: 6,
      totalPagado: 276,
      presentacion: "Quintal",
      cantidadPresentacion: 1,
    });
  });

  it("la de un producto sigue por costo", () => {
    expect(compraGuardada(guardada({ cantidad: 3, costo: 9 }))).toMatchObject({ costo: "9", precio: "unitario" });
  });

  it("un costo con seis decimales se ve a centavos; el total de un insumo con ficha sale del costo completo (3-dic)", () => {
    expect(compraGuardada(guardada({ cantidad: 6, costo: 13.333333 }))).toMatchObject({ costo: "13.33", precio: "unitario" });
    // 46 × 6,304348 = 290,000008 → Bs 290 (con el 6,30 del campo daría 289,80).
    expect(compraGuardada(guardada({ cantidad: 46, costo: 6.304348 }), QUINTAL)).toMatchObject({
      costo: "6.3",
      total: "290",
      precio: "total",
    });
  });
});

describe("lo que se ve de cada una sigue a centavos (3-dic)", () => {
  it("un quintal por Bs 290: cada kilo Bs 6,30; una caja de 1000 por Bs 35: cada una Bs 0,04", () => {
    expect(cuentaDeCompraEnEdicion(compra({ forma: "Quintal", trae: "46", total: "290", precio: "total" }))).toEqual({
      entra: 46,
      total: 290,
      unitario: 6.3,
    });
    expect(cuentaDeCompraEnEdicion(compra({ forma: "Caja", trae: "1000", total: "35", precio: "total" }))).toEqual({
      entra: 1000,
      total: 35,
      unitario: 0.04,
    });
  });

  it("una jaba de 400 platos por Bs 180: cada uno Bs 0,45; media jaba («0,5») son 200 unidades", () => {
    expect(cuentaDeCompraEnEdicion(compra({ forma: "Jaba", trae: "400", total: "180", precio: "total" }))).toEqual({
      entra: 400,
      total: 180,
      unitario: 0.45,
    });
    const media = cuentaDeCompraEnEdicion(compra({ cantidad: "0,5", forma: "Jaba", trae: "400", costo: "0.45" }));
    expect(media.entra).toBe(200);
  });

  it("la caja de 250 sachets por Bs 55: cada uno Bs 0,22", () => {
    expect(cuentaDeCompraEnEdicion(compra({ forma: "Caja", trae: "250", total: "55", precio: "total" }))).toEqual({
      entra: 250,
      total: 55,
      unitario: 0.22,
    });
  });
});

describe("el costo con que queda una línea por costo (4-dic, espejo del servidor)", () => {
  const ficha = 6.304348;
  const total = (c: Partial<CompraEnEdicion>, cantidad = "46") =>
    cuentaDeCompraEnEdicion(compra({ cantidad, ...c })).total;

  it("lo tecleado a centavos igual a lo que se tenía a la vista queda con el costo completo", () => {
    for (const costo of ["6.3", "6,3", "6.30", "6.304"]) {
      expect(costoQueQueda(costo, [ficha])).toBe(ficha);
      expect(total({ costo, vistos: [ficha] })).toBe(290);
    }
  });

  it("otro costo vale a centavos", () => {
    expect(total({ costo: "6.5", vistos: [ficha] })).toBe(299);
    expect(total({ costo: "0,125", vistos: [] }, "100")).toBe(13);
    expect(costoQueQueda("0.125", [])).toBe(0.13);
  });

  it("13,333333 y «13.33» × 6 = Bs 80; 7,50 × 3 = Bs 22,50 de siempre", () => {
    expect(total({ costo: "13.33", vistos: [13.333333] }, "6")).toBe(80);
    expect(total({ costo: "7.5", vistos: [7.5] }, "3")).toBe(22.5);
  });

  it("vacío es 0; lo que no es un número o es negativo, nada", () => {
    expect(costoQueQueda("", [ficha])).toBe(0);
    expect(costoQueQueda("abc", [ficha])).toBeNull();
    expect(costoQueQueda("-1", [ficha])).toBeNull();
    expect(total({ costo: "abc" })).toBeNull();
  });

  it("se mira primero el costo de la línea y después el de la ficha, como el servidor", () => {
    expect(costoQueQueda("6.3", [6.301, 6.304348])).toBe(6.301);
    expect(costoQueQueda("6.3", [6.304348, 6.301])).toBe(6.304348);
  });

  it("la línea nueva ve el costo de la ficha; la guardada, el suyo y el de la ficha", () => {
    expect(compraInicial("1", ficha).vistos).toEqual([ficha]);
    expect(compraGuardada(guardada({ costo: 7 })).vistos).toEqual([7]);
    expect(compraGuardada(guardada({ costo: 7 }), undefined, ficha).vistos).toEqual([7, ficha]);
    // al editar: línea 7 y ficha 6,304348 con «6.3» cuenta con 6,304348
    const c = { ...compraGuardada(guardada({ cantidad: 46, costo: 7 }), undefined, ficha), costo: "6.3" };
    expect(cuentaDeCompraEnEdicion(c).total).toBe(290);
  });

  it("renglonDeCompra manda el costo a centavos", () => {
    expect(renglonDeCompra(compra({ cantidad: "46", costo: "6.3", vistos: [ficha] }), "Arroz")).toEqual({
      cantidad: 46,
      costo: 6.3,
    });
    expect(renglonDeCompra(compra({ costo: "abc" }), "Arroz")).toBe('El costo de "Arroz" tiene que ser un número válido.');
  });
});

describe("la compra de una línea editada, sin cambios", () => {
  const abierta = compraGuardada(
    guardada({ cantidad: 92, costo: 6.304348, presentacion: "Quintal", cantidadPresentacion: 2, totalPagado: 580 }),
  );

  it("igual a como se abrió: sin cambios", () => {
    expect(compraSinCambios(abierta, { ...abierta })).toBe(true);
  });

  it("cambia la cantidad, lo que trae, el bulto o el total: con cambios", () => {
    expect(compraSinCambios(abierta, { ...abierta, cantidad: "3" })).toBe(false);
    expect(compraSinCambios(abierta, { ...abierta, trae: "50" })).toBe(false);
    expect(compraSinCambios(abierta, { ...abierta, forma: "Arroba" })).toBe(false);
    expect(compraSinCambios(abierta, { ...abierta, total: "600" })).toBe(false);
  });

  it("teclear en el costo lo mismo que ya mostraba la cuenta no cambia nada", () => {
    const visto = textosDeCompra(abierta);
    expect(compraSinCambios(abierta, { ...abierta, costo: visto.costo, precio: "unitario" })).toBe(true);
    // en base, con el costo y el total que ya se veían, sí es lo mismo
    const base = compraGuardada(guardada({ cantidad: 6, costo: 13.333333 }));
    const v = textosDeCompra(base);
    expect(compraSinCambios(base, { ...base, costo: v.costo, precio: "unitario" })).toBe(true);
  });
});

describe("«2 quintales»: el bulto como lo dice la app", () => {
  it("singular con 1 y plural si no, en minúscula", () => {
    expect(textoDelBulto(1, "Quintal")).toBe("1 quintal");
    expect(textoDelBulto(2, "Quintal")).toBe("2 quintales");
    expect(textoDelBulto(3, "Paquete")).toBe("3 paquetes");
    expect(textoDelBulto(2, "Caja")).toBe("2 cajas");
    expect(textoDelBulto(2, "Bidón")).toBe("2 bidones");
    expect(textoDelBulto(0.5, "Quintal")).toBe("0,5 quintales");
  });
});
