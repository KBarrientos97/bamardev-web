import { beforeEach, describe, expect, it } from "vitest";
import { motivoNoModificable } from "../../pages/pos/cambioDeVenta";
import { ctxDe } from "../../test/sesiones";
import type { Producto, ResumenCaja, Venta } from "../../types";
import { ApiError, NEGOCIO_KEY, USER_KEY } from "../api";
import { construirMenu, aplanar } from "../menu";
import { puedeVer, rutaInicial, type ContextoPermisos, type Seccion } from "../permisos";
import { RUBROS } from "../rubro";
import {
  agregarExtra,
  agregarProducto,
  agregarTamano,
  CARRITO_VACIO,
  detallesDeVenta,
  requierePedido,
  revisar,
  totalDe,
} from "./carrito";
import { tarjetaExtra } from "./catalogo";
import { claveDe, claveResuelta, operacionEntrega, operacionPago } from "./claves";
import { enCurso } from "./enCurso";
import { filasDePedidosEnElCajon, juntarPorForma } from "./linea";
import {
  anticipoMinimo,
  cambiosDelPedido,
  borradorDe,
  difiereDeLoEnviado,
  lineasEditables,
  problemaDelAnticipo,
  sinRespuesta,
} from "./reglas";
import type { PedidoEncargo } from "./tipos";

/** Lo crítico de la pastelería: la plata, los permisos, el aislamiento por rubro y no duplicar. */

const producto = (p: Partial<Producto> & Pick<Producto, "id" | "nombre">): Producto =>
  ({
    tipoProducto: "SERVICIO",
    precio: 0,
    stockTotal: 0,
    habilitado: true,
    categoria: null,
    componentes: [],
    ...p,
  }) as Producto;

const torta = producto({
  id: 41,
  nombre: "Torta Oreo",
  tamanos: {
    tablaId: 3,
    nombre: "Vainilla",
    soloPorPedido: true,
    precioDesde: 95,
    opciones: [
      { id: 11, etiqueta: "10 personas", personas: 10, precio: 95, orden: 0 },
      { id: 14, etiqueta: "30 personas", personas: 30, precio: 230, orden: 1 },
    ],
  },
});
const alfajor = producto({ id: 50, nombre: "Alfajor", tipoProducto: "ALMACENABLE", precio: 8, stockTotal: 3 });
const extra = producto({ id: 55, nombre: "Extra personalizado", precioLibre: true });

describe("el carrito de la pastelería", () => {
  it("separa por tamaño y cada extra va aparte, aunque diga y cueste lo mismo", () => {
    let c = agregarTamano(CARRITO_VACIO, torta, torta.tamanos!.opciones[1], 1, true);
    c = agregarTamano(c, torta, torta.tamanos!.opciones[0], 2, true);
    c = agregarExtra(c, extra, "Figura en fondant", 45);
    c = agregarExtra(c, extra, "Figura en fondant", 45);
    expect(c.lineas).toHaveLength(4);
    expect(totalDe(c)).toBe(510);
    expect(requierePedido(c)).toBe(true);
    expect(detallesDeVenta(c)).toEqual([
      { productoId: 41, cantidad: 1, precio: 230, consumo: "LLEVAR", tamanoId: 14 },
      { productoId: 41, cantidad: 2, precio: 95, consumo: "LLEVAR", tamanoId: 11 },
      { productoId: 55, cantidad: 1, precio: 45, consumo: "LLEVAR", nota: "Figura en fondant" },
      { productoId: 55, cantidad: 1, precio: 45, consumo: "LLEVAR", nota: "Figura en fondant" },
    ]);
  });

  it("lo de vitrina no pasa el stock y la torta sin función de pedidos se cobra directo", () => {
    const c = agregarProducto(CARRITO_VACIO, alfajor, 10);
    expect(c.lineas[0].cantidad).toBe(3);
    expect(requierePedido(agregarTamano(CARRITO_VACIO, torta, torta.tamanos!.opciones[0], 1, false))).toBe(false);
  });

  it("al día con el catálogo: precio nuevo, tamaño borrado fuera y el extra como se escribió", () => {
    let c = agregarTamano(CARRITO_VACIO, torta, torta.tamanos!.opciones[0], 1, true);
    c = agregarTamano(c, torta, torta.tamanos!.opciones[1], 1, true);
    c = agregarExtra(c, extra, "Velas", 12);
    const nueva = { ...torta, tamanos: { ...torta.tamanos!, opciones: [{ ...torta.tamanos!.opciones[0], precio: 100 }] } };
    const r = revisar(c, [nueva, extra], true);
    expect(r.carrito.lineas.map((l) => l.precio)).toEqual([100, 12]);
    expect(r.quitadas).toEqual(["Torta Oreo"]);
    expect(r.cambiadas).toEqual(["Torta Oreo"]);
    // Sin cambios devuelve el mismo carrito (no estrena claves).
    expect(revisar(r.carrito, [nueva, extra], true).carrito).toBe(r.carrito);
  });

  it("el extra apagado en los ajustes no se ofrece ni se vuelve a crear", () => {
    const quien = { puedeCobrar: true, puedeCrear: true };
    expect(tarjetaExtra([], quien).tipo).toBe("CREAR");
    expect(tarjetaExtra([], { ...quien, apagado: true }).tipo).toBe("OCULTA");
    expect(tarjetaExtra([{ ...extra, habilitado: false }], quien).tipo).toBe("OCULTA");
    expect(tarjetaExtra([extra], { puedeCobrar: false, puedeCrear: false }).tipo).toBe("OCULTA");
  });
});

describe("no cobrar ni guardar dos veces", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    localStorage.setItem(USER_KEY, JSON.stringify({ id: 1 }));
    localStorage.setItem(NEGOCIO_KEY, JSON.stringify({ id: 36 }));
    enCurso.reabrir();
    enCurso.entrar("36:1@1");
    enCurso.vaciar();
  });

  it("la clave del cobro se repite mientras no cambie el carrito, también después de un F5", () => {
    enCurso.cambiarCarrito((c) => agregarProducto(c, alfajor));
    const clave = enCurso.claveDelCobro();
    expect(enCurso.claveDelCobro()).toBe(clave);
    enCurso.reabrir();
    enCurso.entrar("36:1@1");
    expect(enCurso.claveDelCobro()).toBe(clave);
    enCurso.cambiarCarrito((c) => agregarProducto(c, alfajor));
    expect(enCurso.claveDelCobro()).not.toBe(clave);
  });

  it("la clave del pedido no cambia aunque cambien los datos; vaciar o guardar estrena otra", () => {
    enCurso.cambiarCarrito((c) => agregarProducto(c, alfajor));
    const clave = enCurso.claveDelPedido();
    enCurso.cambiarBorrador({ fecha: "2026-12-05" });
    enCurso.cambiarCarrito((c) => agregarProducto(c, alfajor));
    expect(enCurso.claveDelPedido()).toBe(clave);
    enCurso.registrado();
    expect(enCurso.leer().carrito.lineas).toEqual([]);
    expect(enCurso.claveDelPedido()).not.toBe(clave);
  });

  it("otra persona u otro local arranca con el carrito vacío", () => {
    enCurso.cambiarCarrito((c) => agregarProducto(c, alfajor));
    enCurso.entrar("36:2@1");
    expect(enCurso.leer().carrito.lineas).toEqual([]);
  });

  it("la clave de un pago o de una entrega vive hasta que el servidor confirma", () => {
    const pago = claveDe(operacionPago(7));
    expect(claveDe(operacionPago(7))).toBe(pago);
    expect(claveDe(operacionEntrega(7))).not.toBe(pago);
    claveResuelta(operacionPago(7));
    expect(claveDe(operacionPago(7))).not.toBe(pago);
  });

  it("una respuesta perdida no se toma como rechazo", () => {
    expect(sinRespuesta(new ApiError("sin red", 0))).toBe(true);
    expect(sinRespuesta(new ApiError("gateway", 504))).toBe(true);
    expect(sinRespuesta(new ApiError("ocupado", 503, { codigo: "REPORTES_OCUPADO" }))).toBe(false);
    expect(sinRespuesta(new ApiError("no", 409, { codigo: "PEDIDO_CAMBIO" }))).toBe(false);
  });
});

describe("la plata", () => {
  it("el anticipo mínimo redondea hacia arriba al centavo y no pasa el total", () => {
    expect(anticipoMinimo(95.01, 50)).toBe(47.51);
    expect(anticipoMinimo(185, 50)).toBe(92.5);
    expect(anticipoMinimo(185, 0)).toBe(0);
    // El 50 % es sólo el sugerido: desde Bs 1 se acepta (3-dic).
    expect(problemaDelAnticipo(20, 185, 50)).toBeNull();
    expect(problemaDelAnticipo(0.99, 185, 50)).toBe("MENOR_AL_MINIMO");
    expect(problemaDelAnticipo(184, 185, 100)).toBe("MENOR_AL_MINIMO");
    expect(problemaDelAnticipo(185.01, 185, 50)).toBe("MAYOR_AL_TOTAL");
    expect(problemaDelAnticipo(92.5, 185, 50)).toBeNull();
  });

  it("las filas del cajón de la pastelería suman el efectivo esperado (contrato §12)", () => {
    const pedidos: NonNullable<ResumenCaja["pedidosEncargo"]> = {
      ajusteEfectivo: 92.5,
      otrasVentasEfectivo: 40,
      saldoCobradoEfectivo: 135,
      anticiposRecibidos: { cantidad: 2, total: 142.5, efectivo: 92.5 },
      anticiposEnVentas: { total: 135, efectivo: 135 },
      entregados: { cantidad: 1, total: 270, anticipado: 135 },
      sinEntregar: { cantidad: 2, total: 247.5 },
      devoluciones: { cantidad: 0, total: 0 },
    };
    // Del servidor: apertura + efectivo de las ventas (40 + 270) + ajuste (92,5 − 135).
    const esperado = 100 + (40 + 270) + (92.5 - 135);
    const filas = filasDePedidosEnElCajon(pedidos);
    expect(100 + filas.reduce((s, f) => s + f.valor, 0)).toBe(esperado);
    expect(filasDePedidosEnElCajon({ ...pedidos, saldoCobradoEfectivo: 0 })).toHaveLength(2);
  });

  it("los pagos de una entrega se juntan por forma", () => {
    expect(
      juntarPorForma([
        { formaPagoId: 1, formaPago: "Efectivo", monto: 92.5, recibido: 92.5, entregado: 0 },
        { formaPagoId: 1, formaPago: "Efectivo", monto: 92.5, recibido: 100, entregado: 7.5 },
      ]),
    ).toEqual([{ formaPagoId: 1, formaPago: "Efectivo", monto: 185, recibido: 192.5, entregado: 7.5 }]);
  });

  it("una venta con tamaños, extras o de un pedido no se ofrece para modificar", () => {
    const base = { estado: "APROBADO", tipoPedido: "LOCAL", cajaId: 4, detalles: [] } as unknown as Venta;
    expect(motivoNoModificable(base, 4)).toBeNull();
    const conLinea = (d: object) => ({ ...base, detalles: [d] }) as unknown as Venta;
    expect(motivoNoModificable(conLinea({ tamanoNombre: "10 personas" }), 4)).toMatch(/tamaño o precio libre/);
    expect(motivoNoModificable(conLinea({ precioLibre: true }), 4)).toMatch(/tamaño o precio libre/);
    expect(motivoNoModificable({ ...base, pedidoEncargoId: 3 }, 4)).toMatch(/pedido/);
  });

  it("editar manda sólo lo que cambió y conserva las líneas pactadas", () => {
    const pedido = {
      version: 2,
      clienteNombre: "Carla",
      clienteTelefono: "71234567",
      fechaEntrega: "2026-12-05",
      horaEntrega: "16:00",
      tipoEntrega: "RECOGE",
      direccion: null,
      dedicatoria: null,
      tema: null,
      detalles: [
        { id: 21, productoId: 41, producto: "Torta Oreo", cantidad: 1, precio: 160, subtotal: 160, tamanoId: 12, tamanoNombre: "20 personas", precioLibre: false, nota: null },
      ],
    } as unknown as PedidoEncargo;
    const lineas = lineasEditables(pedido);
    expect(cambiosDelPedido(pedido, borradorDe(pedido), lineas, "2026-12-03")).toBeNull();
    expect(cambiosDelPedido(pedido, { ...borradorDe(pedido), hora: "17:30" }, lineas, "2026-12-03")).toEqual({
      version: 2,
      horaEntrega: "17:30",
    });
    expect(cambiosDelPedido(pedido, borradorDe(pedido), [{ ...lineas[0], cantidad: 2 }], "2026-12-03")).toEqual({
      version: 2,
      detalles: [{ lineaId: 21, productoId: 41, cantidad: 2, tamanoId: 12 }],
      totalEsperado: 320,
    });
  });
});

describe("permisos y aislamiento por rubro", () => {
  const FEATURES = ["pos", "caja", "catalogo", "inventario", "venta_por_tamanos", "precio_libre", "pedidos_encargo"];
  const PASTELERIA: Seccion[] = ["pedidos_encargo", "ajustes_pedidos", "precios_tamano"];
  const ctx = (rubro: string, permisos: string[], features = FEATURES): ContextoPermisos => ({ rubro, features, permisos });
  const todos = ["ventas.vender", "catalogo.editar", "pedidos_encargo.ver", "pedidos_encargo.configurar"];

  it("las pantallas de la pastelería no existen en ningún otro rubro, ni con las funciones prendidas", () => {
    for (const rubro of RUBROS.filter((r) => r !== "PASTELERIA")) {
      for (const s of PASTELERIA) expect(puedeVer(ctx(rubro, todos), s), `${rubro} ${s}`).toBe(false);
    }
    for (const s of PASTELERIA) expect(puedeVer(ctx("PASTELERIA", todos), s), s).toBe(true);
  });

  it("sin la función no aparecen, aunque la lista de funciones venga vacía", () => {
    for (const s of PASTELERIA) expect(puedeVer(ctx("PASTELERIA", todos, []), s), s).toBe(false);
  });

  it("al cajero, sin configurar ni editar el catálogo, no se le ofrecen los ajustes", () => {
    const cajero = ctx("PASTELERIA", ["ventas.vender", "pedidos_encargo.ver", "pedidos_encargo.tomar"]);
    expect(puedeVer(cajero, "pedidos_encargo")).toBe(true);
    expect(puedeVer(cajero, "ajustes_pedidos")).toBe(false);
    expect(puedeVer(cajero, "precios_tamano")).toBe(false);
  });

  it("abre en vender para quien usa el punto de venta; los demás rubros, donde siempre", () => {
    const duenia = (rubro: string) => ctx(rubro, [...todos, "dashboard.ver"]);
    expect(rutaInicial(duenia("PASTELERIA"))).toBe("/pos");
    expect(rutaInicial(duenia("RESTAURANTE"))).toBe("/inventario");
    expect(rutaInicial(ctx("PASTELERIA", ["dashboard.ver"]))).toBe("/inventario");
  });

  it("una pastelería no tiene mesas, insumos ni billar; los menús de los demás no ganan «Pedidos»", () => {
    const features = [...FEATURES, "salon", "insumos", "billar"];
    const admin = (rubro: string) => ctxDe("ADMIN", rubro, features, { extra: todos });
    for (const s of ["mesas", "salon", "insumos", "billar", "mesas_billar"] as Seccion[]) {
      expect(puedeVer(admin("PASTELERIA"), s), s).toBe(false);
    }
    const rutas = (rubro: string) =>
      aplanar(construirMenu((s) => puedeVer(admin(rubro), s), rubro).flatMap((b) => b.nodos)).map((n) => n.item.a);
    expect(rutas("PASTELERIA")).toContain("/pedidos-encargo");
    expect(rutas("RESTAURANTE").filter((a) => /pedidos-encargo|precios-por-tamano|configuracion\/pedidos/.test(a))).toEqual([]);
  });
});

describe("el reintento que devuelve un pedido guardado antes", () => {
  const guardado = {
    clienteNombre: "Carla",
    clienteTelefono: null,
    fechaEntrega: "2026-12-03",
    horaEntrega: "16:00",
    tipoEntrega: "RECOGE",
    direccion: null,
    dedicatoria: null,
    tema: "Abejitas",
    total: 230,
    anticipado: 115,
    detalles: [{ productoId: 41, cantidad: 1, tamanoId: 14, nota: null }],
  } as unknown as PedidoEncargo;
  const enviado = { ...borradorDe(guardado) };
  const lineas = [{ productoId: 41, cantidad: 1, tamanoId: 14 }];

  it("avisa si cambió algo después, aunque cueste lo mismo", () => {
    expect(difiereDeLoEnviado(guardado, enviado, 230, 115, lineas)).toBe(false);
    expect(difiereDeLoEnviado(guardado, { ...enviado, tema: "Flores" }, 230, 115, lineas)).toBe(true);
    // Otro sabor al mismo precio.
    expect(difiereDeLoEnviado(guardado, enviado, 230, 115, [{ ...lineas[0], productoId: 42 }])).toBe(true);
  });
});
