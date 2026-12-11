import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PedidoPlataforma, ReportePedidosPlataforma } from "../../../lib/pedidosPlataforma/tipos";
import { ContextoReporte, type DatosReporte } from "../contexto";
import PedidosPlataforma from "./PedidosPlataforma";

vi.setConfig({ testTimeout: 60_000 });

/**
 * Reportes › Yango / PedidosYa con el precio de la app (22-nov,
 * CONTRATO-plataformas-supervision-reportes §3 y §4): «Por producto» va al
 * precio de la app y cierra con «Descuentos», y el resumen impreso dice el
 * descuento y la nota de cada pedido debajo de su N°.
 */

const reporte = vi.hoisted(() => vi.fn());

vi.mock("../../../lib/api", async (original) => {
  const real = await original<typeof import("../../../lib/api")>();
  return { ...real, api: { ...real.api, reportePedidosPlataforma: (...a: unknown[]) => reporte(...a) } };
});

vi.mock("../../../store/AuthContext", () => ({
  useAuth: () => ({
    rubro: "RESTAURANTE",
    usuario: { id: 1, username: "admin", nombre: "Admin Demo", permisos: ["plataformas.ver"] },
    negocio: { alias: "demo", nombre: "Negocio Demo", features: ["pedidos_pedidosya"] },
  }),
}));

const DATOS: DatosReporte = {
  periodo: { preset: "mes", desde: "2026-11-01", hasta: "2026-11-22" },
  comparacion: { desde: "2026-10-01", hasta: "2026-10-22", contra: "", leyenda: "" },
  rango: { desde: "2026-11-01", hasta: "2026-11-22" },
  rangoAnterior: { desde: "2026-10-01", hasta: "2026-10-22" },
  sucursalNombre: "",
  registrarExportacion: () => {},
  veReporte: () => false,
};

const pedido = (id: number, extra: Partial<PedidoPlataforma>): PedidoPlataforma => ({
  id,
  clienteRequestId: `r-${id}`,
  plataforma: "PEDIDOS_YA",
  codigoExterno: `N${id}`,
  fecha: "2026-11-20T15:00:00.000Z",
  almacen: { id: 1, nombre: "Principal" },
  usuario: { id: 2, nombre: "Cajera Demo" },
  cajaId: 1,
  total: 0,
  sinStock: false,
  anuladoEn: null,
  motivoAnulacion: null,
  detalles: [],
  ...extra,
});

/** Dos vivos (A con descuento y nota, B sólo con descuento) y uno anulado con los dos. */
const CON_DESCUENTOS: ReportePedidosPlataforma = {
  plataforma: "PEDIDOS_YA",
  periodo: {
    indice: 0,
    desde: "2026-11-19T04:00:00.000Z",
    hasta: "2026-11-26T04:00:00.000Z",
    pagaEl: "2026-11-27",
    enCurso: true,
    etiqueta: "jue 19 al mié 25 de nov",
  },
  cantidad: 2,
  subtotal: 125,
  descuentos: 12,
  total: 113,
  anulados: { cantidad: 1, total: 37 },
  porDia: [{ fecha: "2026-11-20", cantidad: 2, total: 113 }],
  porProducto: [
    { productoId: 1, nombre: "Brasa económico", cantidad: 3, total: 60 },
    { productoId: 2, nombre: "Pique para compartir", cantidad: 1, total: 40 },
    { productoId: 3, nombre: "Gaseosa 1.5L", cantidad: 2, total: 25 },
  ],
  porSucursal: [{ almacenId: 1, nombre: "Principal", cantidad: 2, total: 113 }],
  pedidos: [
    pedido(31, {
      detalles: [
        { id: 1, lineaPadreId: null, productoId: 1, nombre: "Brasa económico", cantidad: 2, precio: 38, subtotal: 76 },
        { id: 2, lineaPadreId: 1, incluido: false, productoId: 9, nombre: "Salsa extra", cantidad: 1, precio: 4, subtotal: 4 },
        { id: 3, lineaPadreId: 1, incluido: true, productoId: 10, nombre: "Ají de la casa", cantidad: 1, precio: 0, subtotal: 0 },
      ],
      total: 73, subtotal: 80, descuento: 7, observaciones: "sin ají, extra servilletas y el cliente pide que lo dejen en portería" }),
    pedido(32, {
      fecha: "2026-11-20T18:00:00.000Z",
      detalles: [{ id: 4, productoId: 2, nombre: "Pique para compartir", cantidad: 1, precio: 45, subtotal: 45 }],
      total: 40, subtotal: 45, descuento: 5, observaciones: null }),
    pedido(33, {
      fecha: "2026-11-21T15:00:00.000Z",
      detalles: [{ id: 5, productoId: 3, nombre: "Gaseosa 1.5L", cantidad: 2, precio: 20, subtotal: 40 }],
      total: 37,
      subtotal: 40,
      descuento: 3,
      observaciones: "cargado dos veces",
      anuladoEn: "2026-11-20T16:00:00.000Z",
      motivoAnulacion: "Error al cargar",
    }),
  ],
};

function montar() {
  return render(
    <MemoryRouter>
      <ContextoReporte.Provider value={DATOS}>
        <PedidosPlataforma />
      </ContextoReporte.Provider>
    </MemoryRouter>,
  );
}

/** «Bs 60,00» → 60. */
const plata = (t: string | null | undefined) => Number((t ?? "").replace(/[^\d,]/g, "").replace(",", "."));

beforeEach(() => {
  reporte.mockReset();
  reporte.mockResolvedValue(CON_DESCUENTOS);
});
afterEach(cleanup);

describe("«Por producto» con descuentos de la app", () => {
  it("cierra con «Descuentos −Bs X» y productos − descuentos = el Total", async () => {
    montar();
    const titulo = await screen.findByText("Por producto");
    const bloque = titulo.closest("section")!;
    const lista = bloque.querySelector(".card")!;
    const filas = Array.from(lista.children) as HTMLElement[];
    expect(filas).toHaveLength(4);
    const ultima = filas.at(-1)!;
    expect(ultima).toHaveTextContent("Descuentos");
    expect(ultima).toHaveTextContent(/−Bs\s12,00/);
    expect(ultima).not.toHaveTextContent(/unidad/);

    const productos = filas.slice(0, 3).map((f) => plata(f.querySelector(".text-right p")?.textContent));
    expect(productos).toEqual([60, 40, 25]);
    // La tarjeta «Total» (la de arriba, no la tabla del papel) dice el neto.
    const kpi = Array.from(document.querySelectorAll(".card")).find((c) => c.querySelector("p span")?.textContent === "Total")!;
    const total = plata(kpi.querySelector("p + p")?.textContent);
    expect(total).toBe(113);
    expect(kpi).toHaveTextContent(/Descuentos: Bs\s12,00/);
    expect(productos.reduce((s, n) => s + n, 0) - 12).toBe(total);
  });

  it("sin descuentos (o un backend viejo que no los manda) la lista queda como siempre", async () => {
    const { descuentos: _d, subtotal: _s, ...viejo } = CON_DESCUENTOS;
    reporte.mockResolvedValue({ ...viejo, total: 125, pedidos: [] });
    montar();
    const bloque = (await screen.findByText("Por producto")).closest("section")!;
    expect(bloque.querySelector(".card")!.children).toHaveLength(3);
    expect(bloque).not.toHaveTextContent("Descuentos");
  });
});

describe("«Pedidos por día» en pantalla (Kevin, 8-dic: cada pedido, detallado)", () => {
  const bloque = async () => {
    montar();
    await screen.findByText("Por producto");
    return screen.getByText("Pedidos por día").closest("section")!;
  };

  it("agrupa por día, del más viejo al más nuevo, con los pedidos de cada día en orden", async () => {
    const b = await bloque();
    const titulos = Array.from(b.querySelectorAll("li, .card > div > div:first-child > p:first-child span")).length;
    expect(titulos).toBeGreaterThan(0);
    const dias = Array.from(b.querySelectorAll(".space-y-4 > div")) as HTMLElement[];
    expect(dias).toHaveLength(2);
    expect(dias[0]).toHaveTextContent(/vie 20\/11.*2 pedidos · Bs\s113,00/);
    // El 21 sólo tiene un anulado: se ve, pero no suma en el día.
    expect(dias[1]).toHaveTextContent(/sáb 21\/11.*0 pedidos · Bs\s0,00/);
    const ordenDia1 = Array.from(dias[0].querySelectorAll(".card > div")).map((d) => d.textContent ?? "");
    expect(ordenDia1[0]).toContain("N31");
    expect(ordenDia1[1]).toContain("N32");
  });

  it("muestra los productos con «2 × Bs 38,00» y el subtotal, el topping cobrado con «+ » y no el incluido", async () => {
    const b = await bloque();
    const a = within(b).getByText("N° N31").closest(".px-4") as HTMLElement;
    expect(a).toHaveTextContent("Brasa económico");
    expect(a).toHaveTextContent(/2 × Bs\s38,00/);
    expect(a).toHaveTextContent(/Bs\s76,00/);
    expect(a).toHaveTextContent("+ Salsa extra");
    expect(a).not.toHaveTextContent("Ají de la casa");
  });

  it("un pedido con descuento dice Subtotal, Descuento −Bs X y Total; uno sin descuento, sólo Total", async () => {
    const b = await bloque();
    const a = within(b).getByText("N° N31").closest(".px-4") as HTMLElement;
    expect(a).toHaveTextContent(/Subtotal\s*Bs\s80,00/);
    expect(a).toHaveTextContent(/Descuento\s*−Bs\s7,00/);
    expect(a).toHaveTextContent(/Total\s*Bs\s73,00/);
    expect(a).toHaveTextContent("Obs.: sin ají, extra servilletas");

    reporte.mockResolvedValue({
      ...CON_DESCUENTOS,
      pedidos: [pedido(40, { total: 45, detalles: [{ id: 9, productoId: 2, nombre: "Pique", cantidad: 1, precio: 45, subtotal: 45 }] })],
    });
    cleanup();
    const sin = await bloque();
    const t = within(sin).getByText("N° N40").closest(".px-4") as HTMLElement;
    expect(t).toHaveTextContent(/Total\s*Bs\s45,00/);
    expect(t).not.toHaveTextContent("Subtotal");
    expect(t).not.toHaveTextContent("Descuento");
  });

  it("el anulado va tachado, con «Anulado: motivo» sin tachar y sin botón Anular; el vivo tiene su botón", async () => {
    const b = await bloque();
    const c = within(b).getByText("N° N33").closest(".px-4") as HTMLElement;
    expect(within(c).getByText("Gaseosa 1.5L")).toHaveClass("line-through");
    expect(within(c).getByText("Obs.: cargado dos veces")).toHaveClass("line-through");
    expect(within(c).getByText("Anulado: Error al cargar")).not.toHaveClass("line-through");
    expect(within(c).queryByRole("button", { name: /Anular/ })).toBeNull();
  });

  it("tiene el botón «Descargar PDF» al lado de «Imprimir resumen»", async () => {
    await bloque();
    expect(screen.getByRole("button", { name: "Descargar PDF" })).toBeEnabled();
    expect(screen.getByRole("button", { name: /Imprimir resumen/ })).toBeInTheDocument();
  });
});

describe("el resumen impreso: pedido por pedido", () => {
  const papel = async () => {
    montar();
    await screen.findByText("Por producto");
    // El impreso va en un portal al body: no está dentro del container.
    return document.querySelector(".resumen-plataforma") as HTMLElement;
  };

  it("la tabla de pedidos lleva Productos, Subtotal, Descuento y Total, en orden cronológico", async () => {
    const p = await papel();
    const tabla = p.querySelector("table.pedidos")!;
    const cab = Array.from(tabla.querySelectorAll("thead th")).map((t) => t.textContent);
    expect(cab).toEqual(["Fecha", "N° de pedido", "Registró", "Productos", "Subtotal", "Descuento", "Total"]);
    const filas = Array.from(tabla.querySelectorAll("tbody tr"));
    expect(filas.map((f) => f.children[1].textContent)).toEqual([
      expect.stringContaining("N31"),
      expect.stringContaining("N32"),
      expect.stringContaining("N33"),
    ]);
    const a = filas[0];
    expect(a.children[3]).toHaveTextContent(/2 × Brasa económico · Bs\s38,00 c\/u/);
    expect(a.children[3]).toHaveTextContent(/\+ 1 × Salsa extra · Bs\s4,00 c\/u/);
    expect(a.children[3]).not.toHaveTextContent("Ají de la casa");
    expect(a.children[4]).toHaveTextContent(/Bs\s80,00/);
    expect(a.children[5]).toHaveTextContent(/Bs\s7,00/);
    expect(a.children[6]).toHaveTextContent(/Bs\s73,00/);
    // Obs. debajo del N°, como antes.
    expect(a.children[1].querySelector(".extra")).toHaveTextContent("Obs.: sin ají");
  });

  it("el pie «Total del período» suma sin los anulados", async () => {
    const p = await papel();
    const pie = p.querySelector("table.pedidos tfoot tr")!;
    expect(pie.children[0]).toHaveTextContent("Total del período");
    expect(pie.children[1]).toHaveTextContent(/Bs\s125,00/);
    expect(pie.children[2]).toHaveTextContent(/Bs\s12,00/);
    expect(pie.children[3]).toHaveTextContent(/Bs\s113,00/);
  });

  it("un pedido sin descuento lleva «—» en esa columna; el anulado va tachado y con su motivo", async () => {
    reporte.mockResolvedValue({
      ...CON_DESCUENTOS,
      pedidos: [pedido(40, { total: 45, detalles: [{ id: 9, productoId: 2, nombre: "Pique", cantidad: 1, precio: 45, subtotal: 45 }] }), CON_DESCUENTOS.pedidos[2]],
    });
    const p = await papel();
    const filas = Array.from(p.querySelectorAll("table.pedidos tbody tr"));
    expect(filas[0].children[5].textContent).toBe("—");
    const anulada = filas[1];
    expect(anulada.querySelector(".marca")).toHaveTextContent("Anulado: Error al cargar");
    expect(anulada.children[5].querySelector(".tachado")).not.toBeNull();
  });
});
