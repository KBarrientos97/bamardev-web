import { describe, expect, it } from "vitest";
import type { Producto } from "../../types";
import {
  agregarLinea,
  cantidadValida,
  costoAproximado,
  cuerpoDeComida,
  esDelMenu,
  faltaElegirTurno,
  nuevaClaveDeComida,
  sePuedeGuardar,
  textoDeLineas,
  turnoDeLaComida,
  type LineaCargada,
} from "./comidaPersonal";

/**
 * Las cuentas de «Comida del personal» (CONTRATO-comida-personal, 10-dic).
 * Pedido de Kevin: el personal saca «1 económico, 1 cuarto, una gaseosa» y no
 * va a armar cada vez aceite, papa, arroz: se elige del menú.
 */

const producto = (extra: Partial<Producto> = {}): Producto =>
  ({
    id: 1,
    nombre: "Broaster económico",
    descripcion: null,
    codBarra: null,
    tipoProducto: "SERVICIO",
    precio: 18,
    costo: 6,
    stockMinimo: 0,
    habilitado: true,
    icono: null,
    categoria: null,
    unidadMedida: null,
    stockTotal: 0,
    componentes: [],
    ...extra,
  }) as Producto;

const linea = (p: Producto, cantidad: number, extra: Partial<LineaCargada> = {}): LineaCargada => ({
  clave: `l${p.id}`,
  producto: p,
  cantidad,
  armadoTexto: null,
  ...extra,
});

describe("qué se puede cargar", () => {
  it("platos, bebidas y servicios sí; combos, deshabilitados, toppings y paquetes no", () => {
    expect(esDelMenu(producto())).toBe(true);
    expect(esDelMenu(producto({ tipoProducto: "ALMACENABLE" }))).toBe(true);
    expect(esDelMenu(producto({ tipoProducto: "COMPUESTO" }))).toBe(false);
    expect(esDelMenu(producto({ habilitado: false }))).toBe(false);
    expect(esDelMenu(producto({ soloAgregado: true }))).toBe(false);
    expect(esDelMenu(producto({ esPaquete: true }))).toBe(false);
    expect(esDelMenu(producto({ disponible: false }))).toBe(false);
  });
});

describe("lo que viaja", () => {
  it("el cuerpo manda lo cargado; «¿Para quién?» y la nota, recortados y sólo si traen algo", () => {
    const c = cuerpoDeComida({ clave: "k", para: "  Juan ", nota: "   ", lineas: [linea(producto(), 2)] });
    expect(c).toEqual({ clienteRequestId: "k", para: "Juan", lineas: [{ productoId: 1, cantidad: 2 }] });
  });

  it("la sucursal y el turno van sólo si se eligieron (con una caja abierta el servidor la toma solo)", () => {
    const sin = cuerpoDeComida({ clave: "k", para: "", nota: "", lineas: [linea(producto(), 1)] });
    expect("sucursalId" in sin).toBe(false);
    expect("cajaId" in sin).toBe(false);
    const con = cuerpoDeComida({ clave: "k", sucursalId: 3, cajaId: 9, para: "", nota: "", lineas: [linea(producto(), 1)] });
    expect(con.sucursalId).toBe(3);
    expect(con.cajaId).toBe(9);
  });

  it("el armado viaja si lo hay («sin arroz», la presa) y un armado vacío no se manda", () => {
    const c = cuerpoDeComida({
      clave: "k",
      para: "",
      nota: "",
      lineas: [linea(producto(), 1, { armado: { sin: [5], piezas: { pierna: 1 } } }), linea(producto({ id: 2 }), 1, { armado: {} })],
    });
    expect(c.lineas[0].armado).toEqual({ sin: [5], piezas: { pierna: 1 } });
    expect("armado" in c.lineas[1]).toBe(false);
  });

  it("la clave de cada intento tiene forma de uuid", () => {
    expect(nuevaClaveDeComida()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe("las líneas", () => {
  it("el mismo plato con el mismo armado suma cantidad; con otro armado es otro renglón", () => {
    const p = producto();
    let ls = agregarLinea([], { producto: p, armadoTexto: null }, "a");
    ls = agregarLinea(ls, { producto: p, armadoTexto: null }, "b");
    expect(ls).toHaveLength(1);
    expect(ls[0].cantidad).toBe(2);
    ls = agregarLinea(ls, { producto: p, armado: { sin: [5] }, armadoTexto: "sin arroz" }, "c");
    expect(ls).toHaveLength(2);
  });

  it("la cantidad no pasa de lo que acepta el servidor (999, 3 decimales)", () => {
    expect(cantidadValida(1)).toBe(1);
    expect(cantidadValida(0)).toBeNull();
    expect(cantidadValida(-1)).toBeNull();
    expect(cantidadValida(1000)).toBeNull();
    expect(cantidadValida(0.1 + 0.2)).toBe(0.3);
  });

  it("Guardar pide al menos un renglón y se apaga mientras se espera algo", () => {
    expect(sePuedeGuardar({ lineas: [] })).toBe(false);
    expect(sePuedeGuardar({ lineas: [linea(producto(), 1)] })).toBe(true);
    expect(sePuedeGuardar({ lineas: [linea(producto(), 1)], esperando: true })).toBe(false);
    expect(sePuedeGuardar({ lineas: [linea(producto(), 1000)] })).toBe(false);
  });

  it("se dicen en una línea, con su armado", () => {
    expect(
      textoDeLineas([
        { nombre: "Broaster económico", cantidad: 2, armadoTexto: "sin arroz" },
        { nombre: "Coca-Cola 2 L", cantidad: 1, armadoTexto: null },
      ]),
    ).toBe("2 × Broaster económico (sin arroz) · 1 × Coca-Cola 2 L");
  });
});

describe("el costo aproximado", () => {
  it("es el costo de la ficha por la cantidad", () => {
    expect(costoAproximado([linea(producto({ costo: 6 }), 2), linea(producto({ id: 2, costo: 4.5 }), 1)])).toBe(16.5);
  });

  it("sin costo cargado (o sin costos.ver) es null, no «Bs 0,00»", () => {
    // Un cero se leería como que la comida no cuesta nada.
    expect(costoAproximado([linea(producto({ costo: 0 }), 2)])).toBeNull();
    expect(costoAproximado([])).toBeNull();
  });
});

describe("el turno", () => {
  const caja = (id: number, cajero: string) => ({ id, cajero, abiertaEn: "2026-12-10T12:00:00.000Z" });

  it("con 2 o más cajas abiertas se pregunta; con una se dice a cuál; con ninguna queda sin turno", () => {
    expect(turnoDeLaComida([caja(1, "Ana"), caja(2, "Luis")]).tipo).toBe("elegir");
    expect(turnoDeLaComida([caja(1, "Ana")])).toMatchObject({ tipo: "una", texto: "Va al turno de Ana" });
    expect(turnoDeLaComida([])).toMatchObject({ tipo: "ninguna", texto: "No hay caja abierta: queda sin turno" });
  });

  it("con 2 o más cajas falta elegir hasta que se marca una de ellas (el servidor rebotaría «Elegí a qué turno va»)", () => {
    const dos = [caja(1, "Ana"), caja(2, "Luis")];
    expect(faltaElegirTurno(dos, null)).toBe(true);
    expect(faltaElegirTurno(dos, 99)).toBe(true);
    expect(faltaElegirTurno(dos, 2)).toBe(false);
    expect(faltaElegirTurno([caja(1, "Ana")], null)).toBe(false);
    expect(faltaElegirTurno([], null)).toBe(false);
  });
});
