import { describe, expect, it } from "vitest";
import type { ReporteCierreProductos } from "../../types";
import {
  COLUMNAS_TICKET,
  consolidarProductos,
  lineaDelTurno,
  lineasTicketCierre,
  montoTicket,
  textoTicketCierre,
} from "./ticketCierre";

/**
 * El ticket de cierre de 58 mm (PLAN-ELGANADERO-16NOV §4.2): el papel sale
 * con el formato exacto del plan, a 32 columnas.
 */

// Las horas con el constructor local: la prueba no depende de la zona del equipo.
const ABRIO = new Date(2026, 10, 16, 11, 44);
const CERRO = new Date(2026, 10, 16, 19, 30);

const item = (nombre: string, cantidad: number, total: number, productoId?: number) => ({
  nombre,
  cantidad,
  precio: total / cantidad,
  total,
  ...(productoId != null ? { productoId } : {}),
});

/** Lo del plan: «Chubi ×20» está repartido en dos categorías. */
const VENDIDO: ReporteCierreProductos = {
  unidades: 26,
  total: 265,
  lineas: 3,
  categorias: [
    { nombre: "XL", unidades: 3, total: 105, items: [item("Dulce de leche XL", 3, 105, 2)] },
    { nombre: "Toppings", unidades: 12, total: 60, items: [item("Chubi", 12, 60, 1)] },
    { nombre: "M", unidades: 3, total: 60, items: [item("Dulce de leche M", 3, 60, 3)] },
    { nombre: "Toppings 2", unidades: 8, total: 40, items: [item("Chubi", 8, 40, 1)] },
  ],
  porMedio: [
    { medio: "EFECTIVO", nombre: "Efectivo", ventas: 4, unidades: 20, total: 210, categorias: [] },
    { medio: "QR", nombre: "QR", ventas: 1, unidades: 6, total: 55, categorias: [] },
  ],
  plataformas: [
    {
      plataforma: "YANGO",
      pedidos: 2,
      unidades: 3,
      total: 75,
      categorias: [{ nombre: "L", unidades: 3, total: 75, items: [item("Nutella L", 3, 75, 4)] }],
    },
    {
      plataforma: "PEDIDOS_YA",
      pedidos: 1,
      unidades: 1,
      total: 35,
      categorias: [{ nombre: "XL", unidades: 1, total: 35, items: [item("Leche condensada XL", 1, 35, 5)] }],
    },
  ],
};

const DATOS = {
  negocio: "El Ganadero",
  sede: "Plazuela Fatima",
  abrio: ABRIO,
  cerro: CERRO,
  cajero: "darwin",
  esperado: 210,
  contado: 210,
  diferencia: 0,
};

const DEL_PLAN = [
  "EL GANADERO",
  "Plazuela Fatima",
  "Cierre 16/11 11:44-19:30",
  "Cajero: darwin",
  "--------------------------------",
  "20 Chubi                  100.00",
  " 3 Dulce de leche XL      105.00",
  " 3 Dulce de leche M        60.00",
  "--------------------------------",
  "Vendido 26 u              265.00",
  "  Efectivo                210.00",
  "  QR                       55.00",
  "--------------------------------",
  "YANGO 2 ped",
  " 3 Nutella L               75.00",
  "PEDIDOSYA 1 ped",
  " 1 Leche condensada XL     35.00",
  "--------------------------------",
  "Efectivo esperado         210.00",
  "Contado                   210.00",
  "Diferencia                  0.00",
];

describe("ticket de cierre: el formato del plan", () => {
  it("sale exacto, con Chubi sumado entre categorías y ordenado por cantidad", () => {
    expect(lineasTicketCierre(VENDIDO, DATOS)).toEqual(DEL_PLAN);
    expect(textoTicketCierre(VENDIDO, DATOS)).toBe(DEL_PLAN.join("\n"));
  });

  it("ningún renglón pasa de 32 columnas, aunque el nombre sea larguísimo", () => {
    const largo = {
      ...VENDIDO,
      categorias: [
        {
          nombre: "X",
          unidades: 1,
          total: 1234.5,
          items: [item("Dulce de leche con muchísimos toppings y salsa extra XL", 1, 1234.5, 9)],
        },
      ],
    };
    const lineas = lineasTicketCierre(largo, {
      ...DATOS,
      negocio: "Pollos y parrilladas Don Omar de la Plazuela",
      sede: "x".repeat(60),
    });
    for (const l of lineas) expect(l.length).toBeLessThanOrEqual(COLUMNAS_TICKET);
    // El monto nunca se recorta: lo que se pierde es el nombre.
    expect(lineas.find((l) => l.includes("Dulce de leche con"))).toMatch(/ 1234\.50$/);
  });

  it("la cabecera no se corta: el cajero largo sigue en el renglón de abajo, sin perder letras", () => {
    const lineas = lineasTicketCierre(VENDIDO, { ...DATOS, cajero: "Administrador del local de pruebas" });
    const desde = lineas.indexOf("Cajero: Administrador del local");
    expect(desde).toBeGreaterThan(-1);
    expect(lineas[desde + 1]).toBe("de pruebas");
    // Una palabra más larga que el papel se parte en el borde y sigue entera.
    const sede = "x".repeat(40);
    const conSede = lineasTicketCierre(VENDIDO, { ...DATOS, sede });
    expect(conSede.slice(1, 3).join("")).toBe(sede);
  });

  it("sin los campos nuevos (un backend anterior) salen los productos y el total", () => {
    const { porMedio: _m, plataformas: _p, ...viejo } = VENDIDO;
    const lineas = lineasTicketCierre(viejo, DATOS);
    expect(lineas).toContain("Vendido 26 u              265.00");
    expect(lineas.join("\n")).not.toMatch(/Efectivo {2,}210|YANGO|QR/);
    expect(lineas.filter((l) => l.startsWith("-"))).toHaveLength(3);
  });

  it("antes de cerrar sólo lleva «Efectivo esperado» y el turno dice «Turno … desde»", () => {
    const lineas = lineasTicketCierre(VENDIDO, { ...DATOS, cerro: null, contado: null, diferencia: null });
    expect(lineas).toContain("Turno 16/11 desde 11:44");
    expect(lineas.at(-1)).toBe("Efectivo esperado         210.00");
    expect(lineas.join("\n")).not.toMatch(/Contado|Diferencia/);
  });

  it("sin sucursal (un solo local) y sin plataformas no deja renglones vacíos ni rayas de más", () => {
    const { plataformas: _p, ...sinApps } = VENDIDO;
    const lineas = lineasTicketCierre(sinApps, { ...DATOS, sede: null });
    expect(lineas[1]).toBe("Cierre 16/11 11:44-19:30");
    expect(lineas.filter((l) => l.startsWith("-"))).toHaveLength(3);
    expect(lineas.some((l) => l === "")).toBe(false);
  });

  it("la diferencia se calcula contra el esperado si no viene, y lleva su signo", () => {
    const l = lineasTicketCierre(VENDIDO, { ...DATOS, contado: 205, diferencia: undefined });
    expect(l.at(-1)).toBe("Diferencia                 -5.00");
    const s = lineasTicketCierre(VENDIDO, { ...DATOS, contado: 212.5, diferencia: undefined });
    expect(s.at(-1)).toBe("Diferencia                  2.50");
  });

  it("un turno que cruzó la medianoche lleva las dos fechas", () => {
    expect(lineaDelTurno(new Date(2026, 10, 16, 18, 0), new Date(2026, 10, 17, 1, 5))).toBe(
      "Cierre 16/11 18:00-17/11 01:05",
    );
  });

  it("con descuentos de la app (22-nov): «Descuentos -X» al final del bloque de esa app, nada en la otra", () => {
    const conDescuento: ReporteCierreProductos = {
      ...VENDIDO,
      plataformas: [
        { ...VENDIDO.plataformas![0], descuentos: 7 },
        { ...VENDIDO.plataformas![1], descuentos: 0 },
      ],
    };
    const lineas = lineasTicketCierre(conDescuento, DATOS);
    const desde = lineas.indexOf("YANGO 2 ped");
    expect(lineas.slice(desde, desde + 5)).toEqual([
      "YANGO 2 ped",
      " 3 Nutella L               75.00",
      "Descuentos                 -7.00",
      "PEDIDOSYA 1 ped",
      " 1 Leche condensada XL     35.00",
    ]);
    expect(lineas.filter((l) => l.startsWith("Descuentos"))).toHaveLength(1);
    for (const l of lineas) expect(l.length).toBeLessThanOrEqual(COLUMNAS_TICKET);
  });

  it("sin descuentos (0, ausentes o basura de un backend viejo) el ticket sale igual, letra por letra", () => {
    for (const d of [0, undefined, Number.NaN, -3]) {
      const v: ReporteCierreProductos = {
        ...VENDIDO,
        plataformas: VENDIDO.plataformas!.map((p) => ({ ...p, descuentos: d })),
      };
      expect(lineasTicketCierre(v, DATOS)).toEqual(DEL_PLAN);
    }
  });

  it("sin ventas dice que no hubo y no se rompe", () => {
    const vacio: ReporteCierreProductos = { categorias: [], unidades: 0, total: 0, lineas: 0 };
    const lineas = lineasTicketCierre(vacio, DATOS);
    expect(lineas).toContain("Sin ventas en el turno");
    expect(lineas).toContain(`Vendido 0 u${" ".repeat(17)}0.00`);
  });
});

describe("consolidarProductos", () => {
  it("suma el mismo artículo entre categorías y no mezcla dos con el mismo nombre", () => {
    const r = consolidarProductos([
      { nombre: "A", unidades: 2, total: 10, items: [item("Oreo", 2, 10, 7)] },
      { nombre: "B", unidades: 3, total: 15, items: [item("Oreo", 3, 15, 7), item("Oreo", 1, 6, 8)] },
    ]);
    expect(r).toEqual([
      { nombre: "Oreo", cantidad: 5, total: 25 },
      { nombre: "Oreo", cantidad: 1, total: 6 },
    ]);
  });

  it("los borrados (sin id real) se juntan por nombre; las cantidades por peso conservan sus decimales", () => {
    const r = consolidarProductos([
      { nombre: "A", unidades: 1, total: 4, items: [item("Viejo", 0.5, 4, 0), item("Viejo", 0.25, 2, 0)] },
    ]);
    expect(r).toEqual([{ nombre: "Viejo", cantidad: 0.75, total: 6 }]);
  });

  it("con igual cantidad, el de más plata primero; el tiempo de mesa no es un producto", () => {
    const r = consolidarProductos([
      {
        nombre: "A",
        unidades: 5,
        total: 30,
        items: [item("Barato", 2, 10, 1), item("Caro", 2, 20, 2), { ...item("Tiempo de mesa", 1, 50, 3), tiempoMesa: true }],
      },
    ]);
    expect(r.map((p) => p.nombre)).toEqual(["Caro", "Barato"]);
  });
});

describe("montoTicket", () => {
  it("punto y dos decimales, sin -0", () => {
    expect(montoTicket(100)).toBe("100.00");
    expect(montoTicket(-0.001)).toBe("0.00");
    expect(montoTicket(-5)).toBe("-5.00");
  });
});

describe("los pedidos de la app, uno por uno, en el ticket (Kevin, 8-dic)", () => {
  const pedido = (id: number, codigo: string | null, h: number, m: number, cant: number, descuento: number) => ({
    id,
    codigoExterno: codigo,
    fecha: new Date(2026, 11, 5, h, m).toISOString(),
    usuario: null,
    observaciones: null,
    subtotal: cant * 32,
    descuento,
    total: cant * 32 - descuento,
    lineas: [{ productoId: 7, nombre: "Brasa cuarto", cantidad: cant, precio: 32, subtotal: cant * 32, agregado: false }],
  });
  const conDetalle = (detalle: ReturnType<typeof pedido>[], descuentos: number): ReporteCierreProductos => ({
    ...VENDIDO,
    plataformas: [
      {
        plataforma: "PEDIDOS_YA",
        pedidos: detalle.length,
        unidades: 6,
        total: 192,
        descuentos,
        categorias: [{ nombre: "Pollos", unidades: 6, total: 192, items: [item("Brasa cuarto", 6, 192, 7)] }],
        detalle,
      },
    ],
  });

  it("cada pedido con su descuento y su total, y «Paga PedidosYa» con dos o más", () => {
    const lineas = lineasTicketCierre(conDetalle([pedido(41, "2351234567", 19, 12, 2, 20), pedido(42, "2351239999", 19, 40, 4, 35)], 55), DATOS);
    const desde = lineas.indexOf("PEDIDOSYA 2 ped");
    expect(lineas.slice(desde, desde + 9)).toEqual([
      "PEDIDOSYA 2 ped",
      "N° 2351234567 19:12",
      // La cantidad toma el ancho de la más larga del papel (el «12» de Chubi), como los demás renglones.
      "  2 Brasa cuarto           64.00",
      " Descuento                -20.00",
      " Total pedido              44.00",
      "N° 2351239999 19:40",
      "  4 Brasa cuarto          128.00",
      " Descuento                -35.00",
      " Total pedido              93.00",
    ]);
    expect(lineas[desde + 9]).toBe("Paga PedidosYa            137.00");
    expect(lineas.filter((l) => l.startsWith("Descuentos"))).toHaveLength(0);
    for (const l of lineas) expect(l.length).toBeLessThanOrEqual(COLUMNAS_TICKET);
  });

  it("un pedido sin código ni descuento: «Pedido #id», sin renglón «Descuento» y sin «Paga»", () => {
    const lineas = lineasTicketCierre(conDetalle([pedido(42, null, 9, 5, 4, 0)], 0), DATOS);
    const desde = lineas.indexOf("PEDIDOSYA 1 ped");
    expect(lineas[desde + 1]).toBe("Pedido #42 09:05");
    expect(lineas.slice(desde, desde + 4).some((l) => l.includes("Descuento"))).toBe(false);
    expect(lineas.some((l) => l.startsWith("Paga"))).toBe(false);
  });

  it("el N° largo que no entra se recorta a 32 columnas", () => {
    const lineas = lineasTicketCierre(conDetalle([pedido(42, "9".repeat(40), 9, 5, 4, 0)], 0), DATOS);
    for (const l of lineas) expect(l.length).toBeLessThanOrEqual(COLUMNAS_TICKET);
  });
});
