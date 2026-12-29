import { describe, expect, it } from "vitest";
import { armarPdf } from "../../../lib/pdf/tablaPdf";
import {
  diaLargo,
  documentoCuentas,
  estadoDe,
  fmtVariacion,
  hayCostoRedondeado,
  montoDe,
  textoStock,
  tituloPorCostos,
} from "./cuentas.datos";
import { LA_TACADA } from "./cuentas.muestra";

describe("los textos", () => {
  it("cuánto subió o bajó un costo", () => {
    expect(fmtVariacion(10.8)).toBe("+10,8 %");
    expect(fmtVariacion(-12.5)).toBe("−12,5 %");
    expect(fmtVariacion(0)).toBe("");
    expect(tituloPorCostos(40.13)).toBe("Subieron los costos");
    expect(tituloPorCostos(-12)).toBe("Bajaron los costos");
  });

  it("el día, con su nombre", () => {
    expect(diaLargo("2026-12-16")).toBe("miércoles 16 de diciembre");
  });

  it("el stock se lee como una cuenta; sin compras, no las nombra", () => {
    const [pacena, huari] = LA_TACADA.reposicion.grupos[0].productos;
    expect(textoStock(pacena)).toBe("Había 36 · entraron 12 · salieron 38 · quedan 10");
    expect(textoStock(huari)).toBe("Había 6 · salieron 1 · quedan 5");
  });

  it("un gasto sin monto todavía", () => {
    expect(montoDe(LA_TACADA.viene[1])).toBe("sin monto");
  });

  it("avisa del redondeo sólo si algún costo tiene más decimales", () => {
    expect(hayCostoRedondeado(LA_TACADA)).toBe(true);
    const g = LA_TACADA.reposicion.grupos[0];
    const exacto = {
      ...LA_TACADA,
      reposicion: { ...LA_TACADA.reposicion, grupos: [{ ...g, productos: [g.productos[1]] }] },
    };
    expect(hayCostoRedondeado(exacto)).toBe(false);
  });
});

describe("estadoDe", () => {
  it("cuadra, sobra, falta o no se contó", () => {
    expect(estadoDe(LA_TACADA)).toMatchObject({ tono: "bien", titulo: "Cuadra" });
    expect(estadoDe({ ...LA_TACADA, diferencia: 14 })).toMatchObject({ tono: "sobra", titulo: "Sobran Bs 14,00" });
    expect(estadoDe({ ...LA_TACADA, diferencia: -30 })).toMatchObject({ tono: "falta", titulo: "Faltan Bs 30,00" });
    expect(estadoDe({ ...LA_TACADA, diferencia: null }).tono).toBe("sin");
  });

  it("con un día elegido a mano, recuerda revisar la plata de ese día", () => {
    const c = { ...LA_TACADA, desde: "2026-12-20", desdeElegido: true, plataInicial: 900, diferencia: 195 };
    expect(estadoDe(c).texto).toContain("Fijate también que el domingo 20 de diciembre ya hubiera Bs 900,00.");
  });

  it("si ya se sabe por qué, no adivina otra cosa", () => {
    expect(estadoDe({ ...LA_TACADA, diferencia: 14, sinAnotar: 14 }).texto).toBe("Hay más de lo que debería.");
  });
});

describe("el PDF", () => {
  const doc = documentoCuentas(LA_TACADA, { negocio: "Billar La Tacada" });

  it("dice lo mismo que la pantalla y termina con el total de reponer", () => {
    expect(doc.titulo).toBe("Cuentas claras");
    expect(doc.subtitulo).toBe("Desde el miércoles 16 de diciembre hasta el 25/12/2026");
    expect(doc.resumen).toBe("Hay Bs 1.447,00 · debería haber Bs 1.447,00 · Cuadra");
    expect(doc.total.celdas.map((c) => c.texto)).toEqual(["27", "", "Bs 427,67"]);
    const cervezas = doc.grupos.find((g) => g.titulo === "Cervezas")!;
    expect(cervezas.filas[0]).toMatchObject({
      nombre: "Paceña",
      detalle: "Había 36, entraron 12, salieron 38, quedan 10 · antes Bs 14,29 (+10,8 %)",
      celdas: [{ texto: "26" }, { texto: "Bs 15,8333" }, { texto: "Bs 411,67" }],
    });
    expect(doc.grupos.find((g) => g.aclaracion != null)).toMatchObject({
      titulo: "Para volver a tener lo mismo que el miércoles 16 de diciembre",
      aclaracion: "A los costos del inicio Bs 387,54 + lo que subieron Bs 40,13 = Bs 427,67",
    });
  });

  it("con la caja abierta dice lo que lleva el turno, debajo de la plata que hay", () => {
    expect(doc.grupos[0].nota).toBeUndefined();
    const abierta = documentoCuentas({ ...LA_TACADA, turno: { qr: 190, efectivo: -20 } }, {});
    expect(abierta.grupos[0].nota).toBe(
      "En el turno abierto: QR Bs 190,00 · efectivo -Bs 20,00. Entra cuando cierren la caja",
    );
  });

  it("los gastos por pagar van en su renglón; con más de tres, en su lista", () => {
    const paraQue = doc.grupos.find((g) => g.titulo === "Para qué es")!;
    expect(paraQue.filas[1].detalle).toBe("Sueldo del miércoles Bs 100,00 · Sueldo del lunes Bs 50,00");
    expect(doc.grupos.some((g) => g.titulo === "Por pagar")).toBe(false);
    const muchos = documentoCuentas({ ...LA_TACADA, porPagar: [...LA_TACADA.porPagar, ...LA_TACADA.porPagar] }, {});
    expect(muchos.grupos.find((g) => g.titulo === "Por pagar")!.filas[0].nombre).toBe("Sueldo del miércoles (27/12/2026)");
  });

  it("nada lleva el signo «−» ni flechas: la fuente del PDF no los tiene", () => {
    const baja = {
      ...LA_TACADA,
      reposicion: {
        ...LA_TACADA.reposicion,
        porCostos: -5,
        grupos: LA_TACADA.reposicion.grupos.map((g) => ({
          ...g,
          productos: g.productos.map((p) => ({ ...p, variacion: -3.2 })),
        })),
      },
      destino: { ...LA_TACADA.destino, libre: -10 },
    };
    expect(JSON.stringify(documentoCuentas(baja, {}))).not.toMatch(/[−→]/);
  });

  it("lo que no tiene costo cargado va en la tabla, no en una nota que se puede perder", () => {
    const c = {
      ...LA_TACADA,
      reposicion: { ...LA_TACADA.reposicion, sinCosto: [{ id: 9, nombre: "Hielo", falta: 3 }] },
    };
    const g = documentoCuentas(c, {}).grupos.at(-1)!;
    expect(g.titulo).toBe("Sin costo cargado (no suman)");
    expect(g.filas).toEqual([{ nombre: "Hielo", celdas: [{ texto: "3" }, { texto: "" }, { texto: "-" }] }]);
  });

  it("sin costos que cambien no hay suma que explicar", () => {
    const igual = { ...LA_TACADA, reposicion: { ...LA_TACADA.reposicion, porCostos: 0 } };
    expect(documentoCuentas(igual, {}).grupos.find((g) => g.aclaracion != null)!.aclaracion).toBe(
      "A lo que cuesta hoy cada producto",
    );
  });

  it("se arma de verdad", async () => {
    const blob = await armarPdf(doc);
    expect(blob.size).toBeGreaterThan(3000);
  });
});
