import { describe, expect, it } from "vitest";
import type { BillarReporteApi, CreditosApi, ResumenApi, SugerenciaApi } from "../../api";
import { billarConsolidado, consejos, detalleFecha, fechaDeTendenciaExcel, filasResumen, numeroWhatsapp, esMensual, horasDeJornada, partesVenta, pedidosPorCobrar, serie, textoResumen, tramoFlojo, tramoHoras } from "./datos";

const billar = (p: Partial<BillarReporteApi> = {}): BillarReporteApi => ({
  desde: 0,
  hasta: 0,
  jornadas: 7,
  tiempoBs: 4601,
  consumosBs: 5892,
  horas: 230,
  ocupacion: 0.41,
  porMesa: [],
  porHora: [],
  fijos: { vendidos: 0, monto: 0, conExcedente: 0, excedenteBs: 0 },
  rapidas: { cantidad: 30, bs: 872 },
  productos: [],
  auditoria: [],
  ...p,
});

const todoVisible = () => true;

describe("la serie del gráfico", () => {
  it("cada día lleva su comparación por posición, y sin anterior queda sin comparación", () => {
    const s = serie(
      [
        { etiqueta: "1 oct", monto: 100, fecha: "2026-10-01" },
        { etiqueta: "2 oct", monto: 200, fecha: "2026-10-02" },
      ],
      [{ etiqueta: "1 sep", monto: 80, fecha: "2026-09-01" }],
    );
    expect(s.map((p) => p.anterior)).toEqual([80, null]);
    expect(s[0].detalle).toBe("Jue 1 oct");
  });

  it("un mes se nombra entero, y sin fecha (backend anterior) se reconoce por la etiqueta", () => {
    expect(detalleFecha({ etiqueta: "oct", monto: 0, fecha: "2026-10" })).toBe("octubre 2026");
    expect(esMensual([{ etiqueta: "oct", monto: 0 }, { etiqueta: "nov", monto: 0 }])).toBe(true);
    expect(esMensual([{ etiqueta: "12 oct", monto: 0 }])).toBe(false);
  });
});

describe("de dónde vinieron las ventas, según el rubro", () => {
  it("el billar separa el tiempo de mesa, los consumos y la venta rápida", () => {
    expect(partesVenta("BILLAR", { billar: billar() }).map((p) => p.etiqueta)).toEqual(["Tiempo de mesa", "Consumos en mesa", "Venta rápida"]);
  });

  it("con cuentas abiertas cobradas, van con la venta rápida: la tarjeta tiene tres cifras", () => {
    const partes = partesVenta("BILLAR", {
      billar: billar({ rapidas: { cantidad: 2, bs: 30.1 }, cuentas: { cantidad: 1, bs: 60.2 } }),
    });
    expect(partes.map((p) => p.etiqueta)).toEqual(["Tiempo de mesa", "Consumos en mesa", "Cuentas y venta rápida"]);
    expect(partes[2].valor).toBe(90.3);
  });

  it("el restaurante separa el salón del delivery y deja afuera lo que está en cero", () => {
    const partes = partesVenta("RESTAURANTE", {
      composicion: { salon: 500, billar: 0, delivery: 200, recoger: 0, mostrador: 100, servicios: 0, productos: 800 },
    });
    expect(partes.map((p) => p.etiqueta)).toEqual(["Salón", "Delivery", "Mostrador"]);
  });

  it("una peluquería separa servicios y productos", () => {
    const partes = partesVenta("PELUQUERIA", {
      composicion: { salon: 0, billar: 0, delivery: 0, recoger: 0, mostrador: 900, servicios: 700, productos: 200 },
    });
    expect(partes).toEqual([
      { etiqueta: "Servicios", valor: 700 },
      { etiqueta: "Productos", valor: 200 },
    ]);
  });

  it("en el resto dice cómo te pagaron, de mayor a menor", () => {
    const partes = partesVenta("FARMACIA", {
      metodos: [
        { nombre: "QR", monto: 300, porcentaje: 30 },
        { nombre: "Efectivo", monto: 700, porcentaje: 70 },
      ],
    });
    expect(partes.map((p) => p.etiqueta)).toEqual(["Efectivo", "QR"]);
  });
});

describe("el tramo más flojo del billar", () => {
  it("las horas de un billar que abre a la tarde van de la tarde a la madrugada", () => {
    expect(horasDeJornada([0, 1, 16, 17, 22, 23])).toEqual([16, 17, 22, 23, 0, 1]);
  });

  it("encuentra el día y las cuatro horas con menos ocupación", () => {
    const calor = [16, 17, 18, 19, 20, 21].flatMap((hora) => [
      { dia: 1, hora, ocupacion: hora < 20 ? 0.15 : 0.6 },
      { dia: 4, hora, ocupacion: 0.7 },
    ]);
    expect(tramoFlojo(calor)).toMatchObject({ dia: 1, desde: 16, hasta: 20 });
    expect(tramoHoras(16, 20)).toBe("de 4 a 8 p. m.");
  });

  it("un día sin ninguna celda es un día cerrado y no cuenta como flojo", () => {
    const calor = [16, 17, 18, 19].map((hora) => ({ dia: 4, hora, ocupacion: 0.5 }));
    expect(tramoFlojo(calor)?.dia).toBe(4);
  });
});

describe("para tener en cuenta", () => {
  const sugerencia = (vendidas: number): SugerenciaApi => ({
    dias: 30,
    cobertura: 14,
    resumen: { articulos: 1, unidades: 1, inversion: 0, agotados: 1 },
    items: [
      {
        productoId: 1,
        nombre: "Cerveza Huari 620 ml",
        categoria: null,
        unidad: null,
        stock: 0,
        vencido: 0,
        stockMinimo: 0,
        vendidas,
        porDia: 2,
        alcanzaDias: 0,
        encargos: 0,
        sugerido: 28,
        motivo: "AGOTADO",
        costo: 5,
        subtotal: 140,
      },
    ],
  });

  it("avisa del agotado que más se vende y lleva a stock crítico", () => {
    const c = consejos({ ve: todoVisible, ventasDelta: null, contra: "la semana anterior", sugerencia: sugerencia(85) });
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ id: "agotado", a: "stock-critico" });
    expect(c[0].partes.join("")).toContain("se vendieron 85 en");
  });

  it("lo vendido del agotado va sin ceros de más, y con la fracción que hay", () => {
    // Kevin, 25-oct: las cantidades sin ",00". Con un decimal fijo, 2,25 kg salía "2,3".
    const texto = (vendidas: number) => consejos({ ve: todoVisible, ventasDelta: null, contra: "x", sugerencia: sugerencia(vendidas) })[0].partes.join("");
    expect(texto(2.25)).toContain("se vendieron 2,25 en");
    expect(texto(3)).toContain("se vendieron 3 en");
  });

  it("no avisa de lo que quien mira no puede abrir", () => {
    const c = consejos({ ve: (id) => id !== "stock-critico", ventasDelta: null, contra: "x", sugerencia: sugerencia(85) });
    expect(c).toHaveLength(0);
  });

  it("una mesa que deja mucho menos por hora que las demás se nombra", () => {
    const porMesa = [1, 2, 3, 8].map((n) => ({ mesaId: n, horas: 10, pct: 0.25, bsPorHoraAbierta: n === 8 ? 10 : 20 }));
    const c = consejos({ rubro: "BILLAR", ve: todoVisible, ventasDelta: null, contra: "x", billar: billar({ porMesa }) });
    expect(c[0]).toMatchObject({ id: "mesa-floja", a: "mesas" });
  });

  it("el fiado vencido se dice con su parte de lo que te deben", () => {
    const creditos = { resumen: { totalPorCobrar: 561, totalVencido: 458 } } as CreditosApi;
    const c = consejos({ ve: todoVisible, ventasDelta: null, contra: "x", creditos });
    expect(c[0].partes.join("")).toContain("82 %");
  });

  it("como mucho tres, y una variación chica de las ventas no es un aviso", () => {
    expect(consejos({ ve: todoVisible, ventasDelta: 0.05, contra: "x" })).toHaveLength(0);
    const muchos = consejos({
      ve: todoVisible,
      ventasDelta: -0.3,
      contra: "x",
      sugerencia: sugerencia(85),
      creditos: { resumen: { totalPorCobrar: 100, totalVencido: 50 } } as CreditosApi,
      ventasSinCosto: 40,
    });
    expect(muchos).toHaveLength(3);
  });
});

describe("el texto del resumen para WhatsApp", () => {
  it("dice las ventas con su flecha, el desglose, la ganancia y lo del rubro", () => {
    const t = textoResumen({
      negocio: "Billar Doble Banda",
      sucursal: "Principal",
      cual: "de la semana",
      rango: "02/10 – 08/10/2026",
      rubro: "BILLAR",
      ventas: 11364.75,
      ventasDelta: 0.13,
      contra: "la semana anterior",
      partes: partesVenta("BILLAR", { billar: billar() }),
      ganancia: 4681.55,
      billar: billar({ porMesa: [{ mesaId: 7, horas: 36.6, pct: 0.16 }] }),
      metodos: [
        { nombre: "Efectivo", monto: 6467, porcentaje: 59 },
        { nombre: "QR", monto: 3802, porcentaje: 36 },
      ],
      porCobrar: 561,
    });
    expect(t).toContain("Billar Doble Banda · Principal");
    expect(t).toContain("▲ 13 % vs. la semana anterior");
    expect(t).toContain("• Tiempo de mesa:");
    expect(t).toContain("Ganancia real:");
    expect(t).toContain("Mesa más usada: Mesa 7");
    expect(t).toContain("Fiado por cobrar:");
  });

  it("una pérdida se dice como pérdida, sin un menos delante", () => {
    const t = textoResumen({ negocio: "N", sucursal: "", cual: "del mes", rango: "x", ventas: 100, ventasDelta: null, contra: "x", partes: [], ganancia: -50 });
    expect(t).toMatch(/Pérdida: Bs 50/);
    expect(t).not.toContain("vs.");
  });

  it("un celular de Bolivia sin código lleva el 591 adelante", () => {
    expect(numeroWhatsapp("+591 70490686")).toBe("59170490686");
    expect(numeroWhatsapp("70490686")).toBe("59170490686");
    expect(numeroWhatsapp("")).toBe("");
  });
});

describe("los pedidos por cobrar (C2)", () => {
  // Desde el 16-oct los pedidos sin cobrar no suman en las ventas del
  // período: van aparte, y en todas partes se aclara que no están incluidos.
  const resumen = (p: Partial<ResumenApi> = {}): ResumenApi => ({
    ventas: 1000,
    ventasDeltaPct: null,
    ventasPeriodoAnterior: 0,
    finanzas: { ingresosBrutos: 1000, descuentos: 0, ingresosNetos: 1000, costoVenta: 400, utilidadBruta: 600, margenPct: 60, deltaUtilidadPct: null },
    tickets: { valor: 10, deltaPct: null },
    ticketPromedio: { valor: 100, deltaPct: null },
    unidades: { valor: 20, deltaPct: null },
    tendencia: [],
    ...p,
  });

  it("sólo cuentan si hay alguno; sin el campo (backend anterior) no hay nada", () => {
    expect(pedidosPorCobrar(resumen())).toBeNull();
    expect(pedidosPorCobrar(resumen({ porCobrar: { cantidad: 0, total: 0 } }))).toBeNull();
    expect(pedidosPorCobrar(resumen({ porCobrar: { cantidad: 2, total: 85 } }))).toEqual({ cantidad: 2, total: 85 });
  });

  it("el Excel los pone al lado de las ventas, diciendo que no suman", () => {
    const filas = filasResumen(resumen({ porCobrar: { cantidad: 3, total: 120.5 } }), null);
    expect(filas).toContainEqual(["Pedidos por cobrar (no suman en Ventas)", 3]);
    expect(filas).toContainEqual(["Monto por cobrar de esos pedidos (Bs)", 120.5]);
    // Las ventas siguen siendo las del backend, sin sumarles nada.
    expect(filas).toContainEqual(["Ventas (Bs)", 1000]);
  });

  it("sin pedidos pendientes el Excel queda como siempre", () => {
    const filas = filasResumen(resumen(), null);
    expect(filas.map(([c]) => c).some((c) => /cobrar/i.test(c))).toBe(false);
  });

  it("el Excel de un billar lleva lo pagado de la caja al lado de los gastos; sin eso, las filas de siempre", () => {
    const base = { gastosOperativos: 250, gastosFinancieros: 0, impuestos: 0, utilidadNeta: 60 };
    const billar = filasResumen(resumen(), { ...base, cenasPersonal: 40, gastosCaja: 30 }).map(([c]) => c);
    expect(billar.slice(billar.indexOf("Gastos operativos (Bs)"))).toEqual([
      "Gastos operativos (Bs)",
      "Cenas del personal (Bs)",
      "Gastos pagados de la caja (Bs)",
      "Banco e impuestos (Bs)",
      "Ganancia real (Bs)",
    ]);
    // Los sueldos de la caja (Kevin, 13-dic) también, antes de «Banco e impuestos».
    const conSueldos = filasResumen(resumen(), { ...base, sueldosCaja: 80 }).map(([c]) => c);
    expect(conSueldos).toContain("Sueldos pagados de la caja (Bs)");
    expect(conSueldos.indexOf("Sueldos pagados de la caja (Bs)")).toBeLessThan(conSueldos.indexOf("Banco e impuestos (Bs)"));
    // Restaurante, farmacia, belleza: las cenas y los gastos de la caja en cero no agregan filas.
    const otros = filasResumen(resumen(), { ...base, cenasPersonal: 0, gastosCaja: 0 }).map(([c]) => c);
    expect(otros).toEqual(filasResumen(resumen(), base).map(([c]) => c));
    expect(otros).not.toContain("Cenas del personal (Bs)");
  });

  it("el texto de WhatsApp los nombra aparte del fiado", () => {
    const t = textoResumen({
      negocio: "N",
      sucursal: "",
      cual: "del mes",
      rango: "x",
      ventas: 100,
      ventasDelta: null,
      contra: "x",
      partes: [],
      porCobrar: 50,
      pedidosPorCobrar: { cantidad: 1, total: 40 },
    });
    expect(t).toContain("Fiado por cobrar: Bs 50");
    expect(t).toContain("1 pedido por cobrar: Bs 40 (no suma en Ventas)");
  });
});

describe("billar con «Todas las sucursales» (PLAN-SUCURSAL-TOTAL §9.6)", () => {
  const conComparativo = billar({
    // La principal sola: no es el total del negocio.
    tiempoBs: 1000,
    consumosBs: 500,
    horas: 40,
    ocupacion: 0.5,
    porMesa: [{ mesaId: 1, horas: 40, pct: 1 }],
    anterior: { ocupacion: 0.4, horas: 30, tiempoBs: 900, consumosBs: 400, rapidasBs: 0, sesiones: 5, porHora: [], porMesa: [] },
    porSucursal: {
      filas: [],
      total: {
        mesas: 10,
        sesiones: 90,
        horas: 100,
        horasDisponibles: 250,
        ocupacion: 0.4,
        tiempoBs: 3000,
        consumosBs: 1800,
        rapidas: { cantidad: 12, bs: 300 },
        cuentas: { cantidad: 2, bs: 50 },
      },
    },
  });

  it("sin comparativo (un local o una sucursal elegida) devuelve el reporte tal cual", () => {
    const b = billar();
    expect(billarConsolidado(b)).toBe(b);
    expect(billarConsolidado(null)).toBeNull();
    expect(billarConsolidado(undefined)).toBeNull();
  });

  it("con comparativo, las cifras de arriba son las del negocio entero y la ocupación es la ponderada", () => {
    const b = billarConsolidado(conComparativo)!;
    expect(b).toMatchObject({ tiempoBs: 3000, consumosBs: 1800, horas: 100, ocupacion: 0.4, sesiones: 90 });
    expect(b.rapidas).toEqual({ cantidad: 12, bs: 300 });
    expect(partesVenta("BILLAR", { billar: b }).map((p) => p.valor)).toEqual([3000, 1800, 350]);
  });

  it("lo que sólo es de la principal (mesa por mesa, calor, el período anterior) no se hace pasar por el total", () => {
    const b = billarConsolidado(conComparativo)!;
    expect(b.porMesa).toEqual([]);
    expect(b.calor).toBeUndefined();
    expect(b.anterior).toBeNull();
    // Sin mesas ni calor, no hay consejo de «mesa floja» ni de «tramo flojo» que lo contradiga.
    expect(consejos({ rubro: "BILLAR", ve: todoVisible, ventasDelta: null, contra: "x", billar: b }).map((c) => c.id)).not.toContain("mesa-floja");
  });
});

describe("fechaDeTendenciaExcel", () => {
  it("un día se escribe como fecha, un mes como mm/aaaa y sin fecha queda la etiqueta", () => {
    // Antes la columna mezclaba "2026-12-13", "2026-12" y "12 oct".
    expect(fechaDeTendenciaExcel({ etiqueta: "13 dic", monto: 1, fecha: "2026-12-13" })).toBe("13/12/2026");
    expect(fechaDeTendenciaExcel({ etiqueta: "dic", monto: 1, fecha: "2026-12" })).toBe("12/2026");
    expect(fechaDeTendenciaExcel({ etiqueta: "12 oct", monto: 1 })).toBe("12 oct");
  });
});
