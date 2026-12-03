import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, useLocation, useNavigationType } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DetalleDelDia, DiaDelNegocio, ListaDiaADia, ListaMetas, MetaAhorro } from "../../lib/diaADia/tipos";
import { avisaAlCerrar, historialDePrueba } from "../../test/historial";
import type { Almacen, CategoriaGasto } from "../../types";

/**
 * Finanzas › «Día a día» (CONTRATO-dia-a-dia-tablero-movil-2dic §5.2): las tres
 * cifras del día, el día sin nada, el navegador de días, en qué se fue la plata
 * (con «Anotar un gasto»), el gráfico y la tabla por día, y las metas en sus
 * cuatro estados con su alta, su aporte, su edición y su baja.
 */

vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  secciones: ["dia_a_dia", "gastos", "movimientos"] as string[],
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, sucursalId: null, sucursal: null, permisos: ["gastos.gestionar", "costos.ver"] },
    negocio: { id: 1, tipoNegocio: "RESTAURANTE", features: [] },
    rubro: "RESTAURANTE",
    puede: (s: string) => sesion.secciones.includes(s),
  }),
}));

vi.mock("../../lib/api", () => ({
  api: { getSucursales: vi.fn(), getCategoriasGasto: vi.fn(), crearGasto: vi.fn() },
}));

vi.mock("../../lib/diaADia/api", () => ({
  apiDiaADia: { dias: vi.fn(), detalle: vi.fn() },
  apiMetas: {
    listar: vi.fn(),
    crear: vi.fn(),
    editar: vi.fn(),
    eliminar: vi.fn(),
    aportar: vi.fn(),
    quitarAporte: vi.fn(),
  },
}));

vi.mock("../../lib/recetas/apiProduccion", () => ({
  apiProduccion: {},
  nuevaClaveDeEnvio: () => "clave-de-prueba",
}));

import { api } from "../../lib/api";
import { apiDiaADia, apiMetas } from "../../lib/diaADia/api";
import DiaADia from "./DiaADia";

const HOY = "2026-12-02";
const PRINCIPAL: Almacen = { id: 1, nombre: "Principal", grupo: null, activo: true, tipo: "SUCURSAL", esPrincipal: true, direccion: null, telefono: null };

const DETALLE_HOY: DetalleDelDia = {
  fecha: HOY,
  ventas: 1840,
  cantidadVentas: 46,
  compras: 800,
  gastos: 320,
  salio: 1120,
  queda: 720,
  porCategoria: [
    { codigo: "COMPRAS", nombre: "Compras de mercadería", total: 800, cantidad: 3 },
    { codigo: "GAS", nombre: "Gas", total: 200, cantidad: 1 },
    // Una categoría de gasto que el dueño llamó «Compras»: el mismo código.
    { codigo: "COMPRAS", nombre: "Compras", total: 120, cantidad: 1 },
  ],
  movimientos: [
    { tipo: "COMPRA", id: 91, concepto: "Compra de Pollo y 2 más", categoria: "COMPRAS", categoriaNombre: "Compras de mercadería", monto: 500, usuario: "Admin Demo" },
    { tipo: "COMPRA", id: 92, concepto: "Compra de Arroz", categoria: "COMPRAS", categoriaNombre: "Compras de mercadería", monto: 200, usuario: "Cajera" },
    { tipo: "GASTO", id: 12, concepto: "Garrafa de gas", categoria: "GAS", categoriaNombre: "Gas", monto: 200, usuario: "Admin Demo" },
    { tipo: "GASTO", id: 13, concepto: "Bolsas de papel", categoria: "COMPRAS", categoriaNombre: "Compras", monto: 120, usuario: "Admin Demo" },
    { tipo: "COMPRA", id: 93, concepto: "Compra de Aceite", categoria: "COMPRAS", categoriaNombre: "Compras de mercadería", monto: 100, usuario: null },
  ],
};

const vacio = (fecha: string): DetalleDelDia => ({
  fecha,
  ventas: 0,
  cantidadVentas: 0,
  compras: 0,
  gastos: 0,
  salio: 0,
  queda: 0,
  porCategoria: [],
  movimientos: [],
});

function dia(fecha: string, ventas: number, salio: number): DiaDelNegocio {
  return { fecha, ventas, cantidadVentas: ventas > 0 ? 10 : 0, compras: salio, gastos: 0, salio, queda: Math.round((ventas - salio) * 100) / 100 };
}

const SEMANA: ListaDiaADia = {
  hoy: HOY,
  dias: [
    dia("2026-11-26", 1000, 400),
    dia("2026-11-27", 900, 1200),
    dia("2026-11-28", 1500, 300),
    dia("2026-11-29", 0, 0),
    dia("2026-11-30", 800, 100),
    dia("2026-12-01", 0, 0),
    { ...dia(HOY, 1840, 1120), cantidadVentas: 46, compras: 800, gastos: 320 },
  ],
  totales: { ventas: 6040, cantidadVentas: 96, compras: 2800, gastos: 320, salio: 3120, queda: 2920 },
  promedio: { dias: 7, ventas: 862.86, salio: 445.71, queda: 310.5 },
};

function meta(id: number, extra: Partial<MetaAhorro>): MetaAhorro {
  return {
    id,
    nombre: "Meta",
    monto: 1000,
    guardado: 0,
    falta: 1000,
    avancePct: 0,
    fechaLimite: null,
    diasQueFaltan: null,
    porDia: null,
    vencida: false,
    cumplida: false,
    llegaEl: null,
    nota: null,
    aportes: [],
    ...extra,
  };
}

const COCINA = meta(1, {
  nombre: "Cocina nueva",
  monto: 8000,
  guardado: 2300,
  falta: 5700,
  avancePct: 28.75,
  fechaLimite: "2027-03-31",
  diasQueFaltan: 120,
  porDia: 48,
  llegaEl: "2026-12-21",
  aportes: [{ id: 5, monto: 300, fecha: "2026-12-01", nota: "del sábado", usuario: "Admin Demo" }],
});
const MOTO = meta(2, { nombre: "Moto para delivery", monto: 5000, guardado: 1000, falta: 4000, avancePct: 20, llegaEl: "2026-12-21" });
const FREIDORA = meta(3, {
  nombre: "Freidora",
  monto: 3000,
  guardado: 500,
  falta: 2500,
  avancePct: 16.67,
  fechaLimite: "2026-11-30",
  diasQueFaltan: 0,
  vencida: true,
});
const CAMPANA = meta(4, { nombre: "Campana", monto: 1200, guardado: 1200, falta: 0, avancePct: 100, cumplida: true });

const METAS: ListaMetas = {
  hoy: HOY,
  ritmo: { dias: 30, desde: "2026-11-02", hasta: "2026-12-01", queda: 310.5, confiable: true },
  necesitaPorDia: 48,
  metas: [COCINA, FREIDORA, MOTO, CAMPANA],
};

const GAS: CategoriaGasto = { codigo: "GAS", nombre: "Gas", tipoCosto: "VARIABLE" } as CategoriaGasto;

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 2, 10, 0, 0));
  sesion.secciones = ["dia_a_dia", "gastos", "movimientos"];
  vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL]);
  vi.mocked(api.getCategoriasGasto).mockResolvedValue([GAS]);
  vi.mocked(api.crearGasto).mockResolvedValue({} as never);
  vi.mocked(apiDiaADia.dias).mockResolvedValue(SEMANA);
  vi.mocked(apiDiaADia.detalle).mockImplementation(async (f = {}) => (f.fecha ? vacio(f.fecha) : DETALLE_HOY));
  vi.mocked(apiMetas.listar).mockResolvedValue(METAS);
  vi.mocked(apiMetas.crear).mockResolvedValue(meta(9, { nombre: "Horno" }));
  vi.mocked(apiMetas.editar).mockResolvedValue({ ...FREIDORA, nombre: "Freidora grande" });
  vi.mocked(apiMetas.eliminar).mockResolvedValue({ mensaje: "Meta eliminada" });
  vi.mocked(apiMetas.aportar).mockResolvedValue({ ...COCINA, guardado: 2600 });
  vi.mocked(apiMetas.quitarAporte).mockResolvedValue({ ...COCINA, guardado: 2000, aportes: [] });
});

afterEach(() => {
  vi.useRealTimers();
});

async function montar(ruta = "/dia-a-dia") {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <DiaADia />
    </MemoryRouter>,
  );
  await screen.findByRole("heading", { name: "Día a día", level: 1 });
  await act(async () => {});
}

const elDia = () => screen.getByRole("region", { name: "El día" });
const cifra = (nombre: string) => within(elDia()).getByRole("group", { name: nombre });
const enQueSeFue = () => screen.getByRole("region", { name: "En qué se fue la plata" });
const porDia = () => screen.getByRole("region", { name: "Por día" });
const metas = () => screen.getByRole("region", { name: "Metas de ahorro" });
const tarjeta = (nombre: string) => within(metas()).getByRole("heading", { name: nombre, level: 3 }).closest("li")!;

describe("Día a día · el día", () => {
  it("título, subtítulo y las tres cifras de hoy", async () => {
    await montar();
    expect(screen.getByText("Lo que entró, lo que salió y cuánto podés guardar")).toBeInTheDocument();
    expect(apiDiaADia.detalle).toHaveBeenCalledWith({ fecha: null, sucursalId: null });
    expect(cifra("Entró")).toHaveTextContent("EntróBs 1.84046 ventas");
    expect(cifra("Salió")).toHaveTextContent("SalióBs 1.1203 compras y 2 gastos");
    expect(cifra("Te queda")).toHaveTextContent("Te quedaBs 72039 % de lo que entró");
    // Con un solo local, no hay selector de sucursal.
    expect(screen.queryByRole("button", { name: "Todas las sucursales" })).not.toBeInTheDocument();
  });

  it("un día sin nada: «Este día no anotaste compras ni gastos.» y te queda Bs 0", async () => {
    vi.mocked(apiDiaADia.detalle).mockResolvedValue(vacio(HOY));
    await montar();
    expect(within(enQueSeFue()).getByText("Este día no anotaste compras ni gastos.")).toBeInTheDocument();
    expect(cifra("Entró")).toHaveTextContent("Bs 0Sin ventas");
    expect(cifra("Salió")).toHaveTextContent("Sin compras ni gastos");
    expect(cifra("Te queda")).toHaveTextContent(/^Te quedaBs 0$/);
  });

  it("lo que salió de más va en rojo", async () => {
    vi.mocked(apiDiaADia.detalle).mockResolvedValue({ ...vacio(HOY), ventas: 100, cantidadVentas: 2, gastos: 220, salio: 220, queda: -120 });
    await montar();
    const queda = cifra("Te queda");
    expect(queda).toHaveTextContent("−Bs 120Salió más de lo que entró");
    expect(within(queda).getByText("−Bs 120")).toHaveClass("text-danger-text");
  });

  it("el navegador: la flecha de adelante se apaga en hoy; para atrás pide ese día; «Hoy» vuelve", async () => {
    await montar();
    const nav = elDia();
    expect(within(nav).getByText("mié 2 dic")).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Día siguiente" })).toBeDisabled();
    expect(within(nav).getByRole("button", { name: "Hoy" })).toHaveAttribute("aria-pressed", "true");

    await act(async () => {
      fireEvent.click(within(nav).getByRole("button", { name: "Día anterior" }));
    });
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: "2026-12-01", sucursalId: null });
    expect(within(nav).getByText("mar 1 dic")).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Día siguiente" })).toBeEnabled();
    expect(within(nav).getByRole("button", { name: "Hoy" })).toHaveAttribute("aria-pressed", "false");
    expect(within(enQueSeFue()).getByText("Este día no anotaste compras ni gastos.")).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(within(nav).getByRole("button", { name: "Día anterior" }));
    });
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: "2026-11-30", sucursalId: null });

    await act(async () => {
      fireEvent.click(within(nav).getByRole("button", { name: "Día siguiente" }));
    });
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: "2026-12-01", sucursalId: null });

    await act(async () => {
      fireEvent.click(within(nav).getByRole("button", { name: "Hoy" }));
    });
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: null, sucursalId: null });
    expect(cifra("Entró")).toHaveTextContent("Bs 1.840");
  });

  it("llega con un día en la dirección (desde el tablero)", async () => {
    await montar("/dia-a-dia?dia=2026-11-28");
    expect(apiDiaADia.detalle).toHaveBeenCalledWith({ fecha: "2026-11-28", sucursalId: null });
    expect(within(elDia()).getByText("sáb 28 nov")).toBeInTheDocument();
  });

  it("si no carga, lo dice y deja reintentar", async () => {
    vi.mocked(apiDiaADia.detalle).mockRejectedValueOnce(new Error("Sin conexión"));
    await montar();
    expect(within(elDia()).getByText("Sin conexión")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(elDia()).getByRole("button", { name: "Reintentar" }));
    });
    expect(cifra("Entró")).toHaveTextContent("Bs 1.840");
  });
});

describe("Día a día · en qué se fue la plata", () => {
  it("un renglón por categoría con su total y cantidad; al tocarlo, sus movimientos", async () => {
    await montar();
    const lista = enQueSeFue();
    const compras = within(lista).getByRole("button", { name: /Compras de mercadería/ });
    expect(compras).toHaveTextContent("Compras de mercadería3 comprasBs 800");
    expect(within(lista).getByRole("button", { name: /^Gas/ })).toHaveTextContent("Gas1 gastoBs 200");
    // La categoría de gasto con el mismo código que las compras, aparte.
    const otra = within(lista).getByRole("button", { name: /^Compras1 gasto/ });
    expect(otra).toHaveTextContent("Compras1 gastoBs 120");

    expect(compras).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(compras);
    expect(compras).toHaveAttribute("aria-expanded", "true");
    const movs = within(lista).getByRole("list", { name: "Lo de Compras de mercadería" });
    expect(within(movs).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Compra de Pollo y 2 másAdmin DemoBs 500",
      "Compra de ArrozCajeraBs 200",
      "Compra de AceiteBs 100",
    ]);

    fireEvent.click(otra);
    const deGasto = within(lista).getByRole("list", { name: "Lo de Compras" });
    expect(deGasto).toHaveTextContent("Bolsas de papelAdmin DemoBs 120");
    // Se abre de a uno.
    expect(within(lista).queryByRole("list", { name: "Lo de Compras de mercadería" })).not.toBeInTheDocument();
  });

  it("«Registrar una compra» lleva a Movimientos con la fecha del día mirado (la del negocio)", async () => {
    await montar();
    expect(within(enQueSeFue()).getByRole("link", { name: "Registrar una compra" })).toHaveAttribute(
      "href",
      "/inventario/movimientos?nuevo=entrada&fecha=2026-12-02",
    );
    // Desde un día pasado, la compra arranca en ese día (como «Anotar un gasto»).
    await act(async () => {
      fireEvent.click(within(elDia()).getByRole("button", { name: "Día anterior" }));
    });
    expect(within(enQueSeFue()).getByRole("link", { name: "Registrar una compra" })).toHaveAttribute(
      "href",
      "/inventario/movimientos?nuevo=entrada&fecha=2026-12-01",
    );
  });

  it("sin permiso para mover inventario no hay «Registrar una compra»", async () => {
    sesion.secciones = ["dia_a_dia", "gastos"];
    await montar();
    expect(within(enQueSeFue()).queryByRole("link", { name: "Registrar una compra" })).not.toBeInTheDocument();
  });

  it("«Anotar un gasto» abre el formulario de siempre con la fecha del día mirado; al guardar, refresca", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(within(elDia()).getByRole("button", { name: "Día anterior" }));
    });
    fireEvent.click(within(enQueSeFue()).getByRole("button", { name: "Anotar un gasto" }));
    const form = screen.getByRole("dialog", { name: "Nuevo gasto" });
    expect(within(form).getByLabelText("Fecha del gasto")).toHaveValue("2026-12-01");
    // Con el dedo no toma el foco solo; acá (sin dedo) es el de siempre, y empieza vacío.
    expect(within(form).getByRole("textbox", { name: "Concepto" })).toHaveValue("");

    fireEvent.change(within(form).getByRole("textbox", { name: "Concepto" }), { target: { value: "Garrafa" } });
    const categoria = within(form).getByRole("combobox", { name: "Categoría" });
    await within(categoria).findByRole("option", { name: /Gas/ });
    fireEvent.change(categoria, { target: { value: "GAS" } });
    fireEvent.change(within(form).getByRole("textbox", { name: "Monto (Bs)" }), { target: { value: "120" } });
    const pedidos = vi.mocked(apiDiaADia.detalle).mock.calls.length;
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(api.crearGasto).toHaveBeenCalledWith(
      expect.objectContaining({ concepto: "Garrafa", categoria: "GAS", monto: 120, fecha: "2026-12-01" }),
    );
    expect(screen.queryByRole("dialog", { name: "Nuevo gasto" })).not.toBeInTheDocument();
    expect(screen.getByText("Gasto cargado")).toBeInTheDocument();
    expect(vi.mocked(apiDiaADia.detalle).mock.calls.length).toBe(pedidos + 1);
  });
});

describe("Día a día · por día", () => {
  it("de fábrica «7 días»: el gráfico con su leyenda, el promedio y la tabla corta", async () => {
    await montar();
    const seccion = porDia();
    // Sin fechas: los últimos 7 con el hoy del backend (no el del equipo).
    expect(apiDiaADia.dias).toHaveBeenCalledWith({ sucursalId: null });
    expect(within(seccion).getByRole("button", { name: "7 días" })).toHaveAttribute("aria-pressed", "true");
    expect(within(within(seccion).getByRole("list", { name: "Leyenda" })).getAllByRole("listitem").map((l) => l.textContent)).toEqual([
      "Entró",
      "Salió",
    ]);
    // Cada día dice sus dos montos; el que se mira, marcado.
    const hoy = within(seccion).getByRole("button", { name: "mié 2 dic: entró Bs 1.840, salió Bs 1.120" });
    expect(hoy).toHaveAttribute("aria-pressed", "true");
    // En bolivianos enteros, hacia abajo (310,50 → 310), como el resto de la pantalla.
    expect(within(seccion).getByText("En promedio te quedan Bs 310 por día")).toBeInTheDocument();

    const tabla = within(seccion).getByRole("table");
    const filas = within(tabla).getAllByRole("row").slice(1);
    expect(filas).toHaveLength(7);
    expect(filas[0]).toHaveTextContent("mié 2 dicBs 1.840Bs 1.120Bs 720");
    expect(filas[5]).toHaveTextContent("vie 27 novBs 900Bs 1.200−Bs 300");
  });

  it("al pasar el mouse sobre un día se lee su plata exacta", async () => {
    await montar();
    const seccion = porDia();
    fireEvent.pointerEnter(within(seccion).getByRole("button", { name: /^sáb 28 nov:/ }));
    const lectura = seccion.querySelector("[data-lectura]")!;
    expect(lectura).toHaveTextContent("sáb 28 novBs 1.500 entróBs 300 salió");
  });

  it("tocar un día del gráfico (o de la tabla) lo pone en «El día»", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(within(porDia()).getByRole("button", { name: /^sáb 28 nov:/ }));
    });
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: "2026-11-28", sucursalId: null });
    expect(within(elDia()).getByText("sáb 28 nov")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(within(porDia()).getByRole("table")).getByRole("button", { name: "vie 27 nov" }));
    });
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: "2026-11-27", sucursalId: null });
  });

  it("«30 días» y «Este mes» piden sus días", async () => {
    await montar();
    await act(async () => {
      fireEvent.click(within(porDia()).getByRole("button", { name: "30 días" }));
    });
    expect(apiDiaADia.dias).toHaveBeenLastCalledWith({ desde: "2026-11-03", hasta: HOY, sucursalId: null });
    await act(async () => {
      fireEvent.click(within(porDia()).getByRole("button", { name: "Este mes" }));
    });
    expect(apiDiaADia.dias).toHaveBeenLastCalledWith({ desde: "2026-12-01", hasta: HOY, sucursalId: null });
  });

  it("los chips del período miden 44 px, lo que pide un dedo", async () => {
    await montar();
    for (const nombre of ["7 días", "30 días", "Este mes"]) {
      expect(within(porDia()).getByRole("button", { name: nombre })).toHaveClass("min-h-11");
    }
  });

  it("la tabla entra entera a 360 px: letra y aire chicos en el teléfono, fecha corta y montos que se parten antes que cortarse", async () => {
    vi.mocked(apiDiaADia.dias).mockResolvedValue({
      ...SEMANA,
      dias: [...SEMANA.dias.slice(0, 6), { ...dia(HOY, 98765, 111110), cantidadVentas: 99 }],
    });
    await montar();
    const tabla = within(porDia()).getByRole("table");
    expect(tabla).toHaveClass("w-full", "max-sm:text-[12px]");
    const titulos = within(tabla).getAllByRole("columnheader");
    expect(titulos.map((t) => t.textContent)).toEqual(["Fecha", "Entró", "Salió", "Quedó"]);
    for (const t of titulos) expect(t).toHaveClass("max-sm:text-[10px]", "max-sm:tracking-normal");
    expect(titulos[0]).toHaveClass("max-sm:pr-1");
    expect(titulos[1]).toHaveClass("max-sm:px-1");
    expect(titulos[3]).toHaveClass("max-sm:pl-1");

    const fila = within(tabla).getAllByRole("row")[1];
    // «mié 2» en el teléfono: el mes se esconde ahí, pero el botón se sigue llamando con el mes.
    const fecha = within(fila).getByRole("button", { name: "mié 2 dic" });
    expect(fecha).toHaveTextContent("mié 2 dic");
    expect(within(fecha).getByText("dic")).toHaveClass("max-sm:hidden");

    // Montos largos: números tabulares y, si no entran, «Bs» y el número en dos líneas (espacio común, que parte).
    const montos = within(fila).getAllByRole("cell");
    expect(montos.map((c) => c.textContent)).toEqual(["Bs 98.765", "Bs 111.110", "−Bs 12.345"]);
    for (const c of montos) {
      expect(c).toHaveClass("tabular-nums", "max-sm:whitespace-normal");
      expect(c.textContent).toMatch(/Bs \d/);
    }
    expect(montos[0]).toHaveClass("max-sm:px-1");
    expect(montos[2]).toHaveClass("max-sm:pl-1", "text-danger-text");
  });
});

describe("Día a día · el día va en la dirección (2-dic)", () => {
  /** Dónde quedó la dirección y cómo se llegó («REPLACE»: sin sumar al historial). */
  function Ubicacion() {
    const l = useLocation();
    const tipo = useNavigationType();
    return (
      <p data-testid="ubicacion" data-tipo={tipo}>
        {`${l.pathname}${l.search}`}
      </p>
    );
  }

  /** Con un enlace como el del menú, para cambiar la dirección desde afuera. */
  async function montarConMenu(ruta: string) {
    render(
      <MemoryRouter initialEntries={[ruta]}>
        <Link to="/dia-a-dia">Menú: Día a día</Link>
        <DiaADia />
        <Ubicacion />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Día a día", level: 1 });
    await act(async () => {});
  }

  const ubicacion = () => screen.getByTestId("ubicacion");

  it("navegar los días cambia `?dia=` sin llenar el historial; hoy va sin parámetro", async () => {
    await montarConMenu("/dia-a-dia");
    expect(ubicacion()).toHaveTextContent(/^\/dia-a-dia$/);
    await act(async () => {
      fireEvent.click(within(elDia()).getByRole("button", { name: "Día anterior" }));
    });
    expect(ubicacion()).toHaveTextContent(/^\/dia-a-dia\?dia=2026-12-01$/);
    expect(ubicacion()).toHaveAttribute("data-tipo", "REPLACE");
    await act(async () => {
      fireEvent.click(within(elDia()).getByRole("button", { name: "Día anterior" }));
    });
    expect(ubicacion()).toHaveTextContent(/^\/dia-a-dia\?dia=2026-11-30$/);
    await act(async () => {
      fireEvent.click(within(elDia()).getByRole("button", { name: "Hoy" }));
    });
    expect(ubicacion()).toHaveTextContent(/^\/dia-a-dia$/);
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: null, sucursalId: null });
  });

  it("tocar un día de la tabla también lo pone en la dirección", async () => {
    await montarConMenu("/dia-a-dia");
    await act(async () => {
      fireEvent.click(within(within(porDia()).getByRole("table")).getByRole("button", { name: "vie 27 nov" }));
    });
    expect(ubicacion()).toHaveTextContent(/^\/dia-a-dia\?dia=2026-11-27$/);
  });

  it("si la dirección cambia desde afuera (el menú), la pantalla la sigue", async () => {
    await montarConMenu("/dia-a-dia?dia=2026-11-29");
    expect(within(elDia()).getByText("dom 29 nov")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("link", { name: "Menú: Día a día" }));
    });
    expect(ubicacion()).toHaveTextContent(/^\/dia-a-dia$/);
    expect(within(elDia()).getByText("mié 2 dic")).toBeInTheDocument();
    expect(within(elDia()).getByRole("button", { name: "Hoy" })).toHaveAttribute("aria-pressed", "true");
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: null, sucursalId: null });
  });

  it("hoy (o un día futuro) en la dirección se saca", async () => {
    await montarConMenu("/dia-a-dia?dia=2026-12-02");
    await waitFor(() => expect(ubicacion()).toHaveTextContent(/^\/dia-a-dia$/));
    expect(within(elDia()).getByRole("button", { name: "Hoy" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Día a día · el día del negocio, no el del equipo (2-dic)", () => {
  it("con el reloj del equipo ya en el día siguiente, todo se arma con el hoy del backend", async () => {
    // El equipo en otra zona: para él ya es el 3; para el negocio, todavía el 2.
    vi.setSystemTime(new Date(2026, 11, 3, 1, 30, 0));
    await montar();
    // Lo primero va sin fechas: el backend da los últimos 7 con SU hoy.
    expect(vi.mocked(apiDiaADia.dias).mock.calls[0]).toEqual([{ sucursalId: null }]);
    expect(within(elDia()).getByText("mié 2 dic")).toBeInTheDocument();
    expect(within(elDia()).getByRole("button", { name: "Día siguiente" })).toBeDisabled();

    await act(async () => {
      fireEvent.click(within(porDia()).getByRole("button", { name: "30 días" }));
    });
    expect(apiDiaADia.dias).toHaveBeenLastCalledWith({ desde: "2026-11-03", hasta: HOY, sucursalId: null });
    await act(async () => {
      fireEvent.click(within(porDia()).getByRole("button", { name: "Este mes" }));
    });
    expect(apiDiaADia.dias).toHaveBeenLastCalledWith({ desde: "2026-12-01", hasta: HOY, sucursalId: null });

    // «¿Qué día?» de «Guardé plata», también el del negocio.
    fireEvent.click(within(tarjeta("Cocina nueva")).getByRole("button", { name: "Guardé plata" }));
    const qeDia = within(screen.getByRole("dialog", { name: "Guardé plata" })).getByLabelText("¿Qué día?");
    expect(qeDia).toHaveValue(HOY);
    expect(qeDia).toHaveAttribute("max", HOY);
  });

  it("el 30 a la noche con la PC en UTC: «Este mes» pide del 1 al 30, no un rango al revés", async () => {
    // Para el equipo ya es 1-dic; para el negocio (La Paz), el 30-nov.
    vi.setSystemTime(new Date(2026, 11, 1, 1, 0, 0));
    const AL_30 = "2026-11-30";
    vi.mocked(apiDiaADia.dias).mockResolvedValue({ ...SEMANA, hoy: AL_30, dias: SEMANA.dias.slice(0, 5) });
    vi.mocked(apiMetas.listar).mockResolvedValue({ ...METAS, hoy: AL_30 });
    vi.mocked(apiDiaADia.detalle).mockImplementation(async (f = {}) => vacio(f.fecha ?? AL_30));
    await montar();
    expect(within(elDia()).getByText("lun 30 nov")).toBeInTheDocument();
    expect(within(elDia()).getByRole("button", { name: "Día siguiente" })).toBeDisabled();
    await act(async () => {
      fireEvent.click(within(porDia()).getByRole("button", { name: "Este mes" }));
    });
    expect(apiDiaADia.dias).toHaveBeenLastCalledWith({ desde: "2026-11-01", hasta: AL_30, sucursalId: null });
  });

  it("un chip tocado antes de la primera respuesta le pregunta primero hoy al backend", async () => {
    vi.setSystemTime(new Date(2026, 11, 3, 1, 30, 0));
    // Ni los días ni las metas contestaron todavía.
    vi.mocked(apiDiaADia.dias).mockImplementationOnce(() => new Promise<ListaDiaADia>(() => {}));
    vi.mocked(apiMetas.listar).mockImplementationOnce(() => new Promise<ListaMetas>(() => {}));
    render(
      <MemoryRouter initialEntries={["/dia-a-dia"]}>
        <DiaADia />
      </MemoryRouter>,
    );
    await screen.findByRole("heading", { name: "Día a día", level: 1 });
    // Sin saber hoy, «El día» no tiene flechas (el reloj del equipo podría ser otro día).
    expect(within(elDia()).queryByRole("button", { name: "Día anterior" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(porDia()).getByRole("button", { name: "30 días" }));
    });
    await waitFor(() => expect(apiDiaADia.dias).toHaveBeenCalledWith({ desde: "2026-11-03", hasta: HOY, sucursalId: null }));
    expect(apiDiaADia.dias).not.toHaveBeenCalledWith(expect.objectContaining({ hasta: "2026-12-03" }));
  });
});

describe("Día a día · metas de ahorro", () => {
  it("el resumen y cada meta en sus cuatro estados", async () => {
    await montar();
    expect(
      within(metas()).getByText(
        "Para tus metas tenés que guardar Bs 48 por día. En los últimos 30 días te quedaron Bs 310 por día en promedio: te alcanza.",
      ),
    ).toBeInTheDocument();

    const cocina = tarjeta("Cocina nueva");
    // «Guardé plata» es la acción con texto (de lado a lado en el teléfono); «Editar» y «Eliminar», de sólo ícono.
    expect(within(cocina).getByRole("button", { name: "Guardé plata" })).toHaveClass("w-full");
    expect(within(cocina).getByRole("button", { name: "Editar la meta Cocina nueva" })).not.toHaveTextContent(/\S/);
    expect(within(cocina).getByRole("button", { name: "Eliminar la meta Cocina nueva" })).not.toHaveTextContent(/\S/);
    expect(cocina).toHaveTextContent("Bs 2.300 de Bs 8.000");
    expect(within(cocina).getByRole("progressbar", { name: "Lo guardado para Cocina nueva" })).toHaveAttribute("aria-valuenow", "29");
    expect(cocina).toHaveTextContent("Te faltan Bs 5.700");
    expect(within(cocina).getByText("Para llegar el 31 mar: Bs 48 por día (quedan 120 días)")).toBeInTheDocument();

    expect(within(tarjeta("Moto para delivery")).getByText("Sin fecha. Guardando todo lo que te queda llegarías el 21 dic.")).toBeInTheDocument();

    const vencida = within(tarjeta("Freidora")).getByText("Se pasó la fecha (30 nov). Te faltan Bs 2.500.");
    expect(vencida).toHaveClass("text-warning-text");

    const cumplida = within(tarjeta("Campana")).getByText("Meta cumplida");
    expect(cumplida).toHaveClass("text-primary-700");
    expect(tarjeta("Campana")).not.toHaveTextContent("Te faltan");
  });

  it("sin metas: lo explica", async () => {
    vi.mocked(apiMetas.listar).mockResolvedValue({ ...METAS, necesitaPorDia: 0, metas: [] });
    await montar();
    expect(
      within(metas()).getByText("Todavía no tenés metas. Poné para qué querés guardar y el sistema te dice cuánto por día."),
    ).toBeInTheDocument();
  });

  it("«Nueva meta»: todo vacío; al guardar manda lo escrito y vuelve a traer la lista", async () => {
    await montar();
    fireEvent.click(within(metas()).getByRole("button", { name: "Nueva meta" }));
    const form = screen.getByRole("dialog", { name: "Nueva meta" });
    const nombre = within(form).getByRole("textbox", { name: "¿Para qué es?" });
    const monto = within(form).getByRole("textbox", { name: "¿Cuánto necesitás?" });
    expect(nombre).toHaveValue("");
    expect(nombre).toHaveAttribute("placeholder", "Ej.: Cocina nueva");
    expect(monto).toHaveValue("");
    expect(within(form).getByLabelText("¿Para cuándo? (opcional)")).toHaveValue("");
    expect(within(form).getByRole("textbox", { name: "Nota (opcional)" })).toHaveValue("");

    // Sin cuánto, no se guarda.
    fireEvent.change(nombre, { target: { value: "Horno" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(within(form).getByText("Poné cuánto necesitás: tiene que ser más que 0.")).toBeInTheDocument();
    expect(apiMetas.crear).not.toHaveBeenCalled();

    fireEvent.change(monto, { target: { value: "4000" } });
    expect(monto).toHaveValue("4.000");
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(apiMetas.crear).toHaveBeenCalledWith({ nombre: "Horno", monto: 4000, fechaLimite: null, nota: null });
    expect(screen.queryByRole("dialog", { name: "Nueva meta" })).not.toBeInTheDocument();
    expect(apiMetas.listar).toHaveBeenCalledTimes(2);
  });

  it("«Guardé plata»: lo que quedó hoy, la libreta, un solo envío con su clave", async () => {
    let terminar: (m: MetaAhorro) => void = () => {};
    vi.mocked(apiMetas.aportar).mockImplementationOnce(() => new Promise((r) => (terminar = r)));
    await montar();
    fireEvent.click(within(tarjeta("Cocina nueva")).getByRole("button", { name: "Guardé plata" }));
    const form = screen.getByRole("dialog", { name: "Guardé plata" });
    expect(within(form).getByText("Hoy te quedaron Bs 720")).toBeInTheDocument();
    expect(within(form).getByText("Es una libreta: no mueve la caja.")).toBeInTheDocument();
    const cuanto = within(form).getByRole("textbox", { name: "¿Cuánto guardaste?" });
    expect(cuanto).toHaveValue("");
    expect(within(form).getByLabelText("¿Qué día?")).toHaveValue(HOY);

    fireEvent.change(cuanto, { target: { value: "300" } });
    const guardar = within(form).getByRole("button", { name: "Guardar" });
    await act(async () => {
      fireEvent.click(guardar);
      fireEvent.click(guardar);
    });
    expect(apiMetas.aportar).toHaveBeenCalledTimes(1);
    expect(apiMetas.aportar).toHaveBeenCalledWith(1, { monto: 300, fecha: HOY, nota: null, clienteRequestId: "clave-de-prueba" });
    await act(async () => {
      terminar({ ...COCINA, guardado: 2600 });
    });
    expect(screen.queryByRole("dialog", { name: "Guardé plata" })).not.toBeInTheDocument();
    expect(screen.getByText("Anotado: Bs 300 para «Cocina nueva».")).toBeInTheDocument();
    expect(apiMetas.listar).toHaveBeenCalledTimes(2);
  });

  it("«Editar» una vencida manda sólo lo que cambió (su fecha pasada no viaja)", async () => {
    await montar();
    fireEvent.click(within(tarjeta("Freidora")).getByRole("button", { name: "Editar la meta Freidora" }));
    const form = screen.getByRole("dialog", { name: "Editar meta" });
    expect(within(form).getByRole("textbox", { name: "¿Cuánto necesitás?" })).toHaveValue("3.000,00");
    fireEvent.change(within(form).getByRole("textbox", { name: "¿Para qué es?" }), { target: { value: "Freidora grande" } });
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(apiMetas.editar).toHaveBeenCalledWith(3, { nombre: "Freidora grande" });
  });

  it("«Eliminar» pregunta con el nombre, la da de baja y vuelve a traer la lista", async () => {
    await montar();
    fireEvent.click(within(tarjeta("Cocina nueva")).getByRole("button", { name: "Eliminar la meta Cocina nueva" }));
    const pregunta = screen.getByRole("dialog", { name: "Eliminar la meta" });
    expect(
      within(pregunta).getByText('¿Eliminar la meta "Cocina nueva"? Se borra también lo que anotaste como guardado.'),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(pregunta).getByRole("button", { name: "Eliminar" }));
    });
    expect(apiMetas.eliminar).toHaveBeenCalledWith(1);
    await waitFor(() => expect(apiMetas.listar).toHaveBeenCalledTimes(2));
  });

  it("«Lo que guardaste»: plegado; fecha, monto, nota y «Quitar»", async () => {
    await montar();
    const cocina = tarjeta("Cocina nueva");
    const plegado = within(cocina).getByRole("button", { name: "Lo que guardaste" });
    expect(plegado).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(plegado);
    const lista = within(cocina).getByRole("list", { name: "Lo que guardaste para Cocina nueva" });
    expect(lista).toHaveTextContent("1 dicBs 300del sábadoQuitar");
    fireEvent.click(within(lista).getByRole("button", { name: "Quitar Bs 300 del 1 dic" }));
    const pregunta = screen.getByRole("dialog", { name: "Quitar lo guardado" });
    await act(async () => {
      fireEvent.click(within(pregunta).getByRole("button", { name: "Quitar" }));
    });
    expect(apiMetas.quitarAporte).toHaveBeenCalledWith(1, 5);
  });
});

describe("Día a día · abierto de un día para el otro (3-dic)", () => {
  const MANANA = "2026-12-03";
  const DIAS_NUEVOS: ListaDiaADia = { ...SEMANA, hoy: MANANA, dias: [...SEMANA.dias.slice(1), dia(MANANA, 300, 100)] };

  it("al volver a la pestaña se piden los días; con el hoy nuevo, la pantalla sigue a hoy y vuelve a pedir el detalle y las metas", async () => {
    await montar();
    expect(within(elDia()).getByText("mié 2 dic")).toBeInTheDocument();
    const detalles = vi.mocked(apiDiaADia.detalle).mock.calls.length;
    // Pasó la medianoche del negocio con la pestaña escondida.
    vi.setSystemTime(new Date(2026, 11, 3, 0, 0, 45));
    vi.mocked(apiDiaADia.dias).mockResolvedValue(DIAS_NUEVOS);
    vi.mocked(apiMetas.listar).mockResolvedValue({ ...METAS, hoy: MANANA });
    vi.mocked(apiDiaADia.detalle).mockImplementation(async (f = {}) =>
      f.fecha ? vacio(f.fecha) : { ...vacio(MANANA), ventas: 300, cantidadVentas: 5, compras: 100, salio: 100, queda: 200 },
    );
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(apiDiaADia.dias).toHaveBeenLastCalledWith({ sucursalId: null });
    await waitFor(() => expect(within(elDia()).getByText("jue 3 dic")).toBeInTheDocument());
    expect(within(elDia()).getByRole("button", { name: "Hoy" })).toHaveAttribute("aria-pressed", "true");
    expect(within(elDia()).getByRole("button", { name: "Día siguiente" })).toBeDisabled();
    await waitFor(() => expect(cifra("Entró")).toHaveTextContent("Bs 300"));
    expect(vi.mocked(apiDiaADia.detalle).mock.calls.length).toBe(detalles + 1);
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: null, sucursalId: null });
    expect(apiMetas.listar).toHaveBeenCalledTimes(2);
  });

  it("mirando un día pasado, el hoy nuevo no lo cambia", async () => {
    await montar("/dia-a-dia?dia=2026-11-28");
    vi.setSystemTime(new Date(2026, 11, 3, 0, 0, 45));
    vi.mocked(apiDiaADia.dias).mockResolvedValue(DIAS_NUEVOS);
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => expect(apiDiaADia.dias).toHaveBeenLastCalledWith({ sucursalId: null }));
    await waitFor(() => expect(within(elDia()).getByText("sáb 28 nov")).toBeInTheDocument());
    expect(within(elDia()).getByRole("button", { name: "Día siguiente" })).toBeEnabled();
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: "2026-11-28", sucursalId: null });
  });

  it("tocar «Hoy» vuelve a pedir aunque ya se esté en hoy", async () => {
    await montar();
    const dias = vi.mocked(apiDiaADia.dias).mock.calls.length;
    const detalles = vi.mocked(apiDiaADia.detalle).mock.calls.length;
    await act(async () => {
      fireEvent.click(within(elDia()).getByRole("button", { name: "Hoy" }));
    });
    expect(vi.mocked(apiDiaADia.dias).mock.calls.length).toBe(dias + 1);
    expect(vi.mocked(apiDiaADia.detalle).mock.calls.length).toBe(detalles + 1);
    expect(apiDiaADia.detalle).toHaveBeenLastCalledWith({ fecha: null, sucursalId: null });
  });
});

describe("Día a día · salir sin guardar en las metas y en el gasto (3-dic)", () => {
  const sigue = () => screen.queryByRole("dialog", { name: "Salir sin guardar" });

  it("«Nueva meta» vacía cierra directo; con algo escrito pregunta, y Escape cierra sólo la pregunta", async () => {
    await montar();
    fireEvent.click(within(metas()).getByRole("button", { name: "Nueva meta" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Nueva meta" })).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Nueva meta" })).not.toBeInTheDocument();
    expect(sigue()).not.toBeInTheDocument();

    fireEvent.click(within(metas()).getByRole("button", { name: "Nueva meta" }));
    const form = screen.getByRole("dialog", { name: "Nueva meta" });
    fireEvent.change(within(form).getByRole("textbox", { name: "¿Para qué es?" }), { target: { value: "Horno" } });
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(within(sigue()!).getByText("Tenés una meta a medio cargar. Si salís ahora, se pierde lo que escribiste.")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(sigue()).not.toBeInTheDocument();
    expect(within(form).getByRole("textbox", { name: "¿Para qué es?" })).toHaveValue("Horno");

    fireEvent.click(within(form).getAllByRole("button", { name: "Cerrar" })[0]);
    fireEvent.click(within(sigue()!).getByRole("button", { name: "Salir sin guardar" }));
    expect(screen.queryByRole("dialog", { name: "Nueva meta" })).not.toBeInTheDocument();
    expect(apiMetas.crear).not.toHaveBeenCalled();
  });

  it("«Editar meta» sin tocar cierra directo; con un cambio pregunta", async () => {
    await montar();
    fireEvent.click(within(tarjeta("Freidora")).getByRole("button", { name: "Editar la meta Freidora" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Editar meta" })).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Editar meta" })).not.toBeInTheDocument();

    fireEvent.click(within(tarjeta("Freidora")).getByRole("button", { name: "Editar la meta Freidora" }));
    const form = screen.getByRole("dialog", { name: "Editar meta" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Nota (opcional)" }), { target: { value: "La grande" } });
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(within(sigue()!).getByText("Tenés cambios en la meta que todavía no guardaste. Si salís ahora, se pierden.")).toBeInTheDocument();
  });

  it("«Guardé plata» sin tocar cierra directo; con lo escrito pregunta", async () => {
    await montar();
    fireEvent.click(within(tarjeta("Cocina nueva")).getByRole("button", { name: "Guardé plata" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Guardé plata" })).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Guardé plata" })).not.toBeInTheDocument();

    fireEvent.click(within(tarjeta("Cocina nueva")).getByRole("button", { name: "Guardé plata" }));
    const form = screen.getByRole("dialog", { name: "Guardé plata" });
    fireEvent.change(within(form).getByRole("textbox", { name: "¿Cuánto guardaste?" }), { target: { value: "300" } });
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(within(sigue()!).getByText("Todavía no anotaste lo que guardaste. Si salís ahora, se pierde lo que escribiste.")).toBeInTheDocument();
    fireEvent.click(within(sigue()!).getByRole("button", { name: "Salir sin guardar" }));
    expect(screen.queryByRole("dialog", { name: "Guardé plata" })).not.toBeInTheDocument();
    expect(apiMetas.aportar).not.toHaveBeenCalled();
  });

  it("«Anotar un gasto» vacío cierra directo; con algo escrito pregunta", async () => {
    await montar();
    fireEvent.click(within(enQueSeFue()).getByRole("button", { name: "Anotar un gasto" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Nuevo gasto" })).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Nuevo gasto" })).not.toBeInTheDocument();

    fireEvent.click(within(enQueSeFue()).getByRole("button", { name: "Anotar un gasto" }));
    const form = screen.getByRole("dialog", { name: "Nuevo gasto" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Concepto" }), { target: { value: "Garrafa" } });
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(within(sigue()!).getByText("Tenés un gasto a medio cargar. Si salís ahora, se pierde lo que escribiste.")).toBeInTheDocument();
  });

  describe("el atrás del navegador", () => {
    let h: ReturnType<typeof historialDePrueba>;
    beforeEach(() => {
      h = historialDePrueba(5);
    });
    afterEach(() => h.limpiar());

    it("con una meta a medio cargar se queda y pregunta; sin nada escrito hace lo de siempre", async () => {
      await montar();
      fireEvent.click(within(metas()).getByRole("button", { name: "Nueva meta" }));
      h.viajar(4);
      expect(h.router).toHaveBeenCalledTimes(1);
      expect(h.go).not.toHaveBeenCalled();

      const form = screen.getByRole("dialog", { name: "Nueva meta" });
      fireEvent.change(within(form).getByRole("textbox", { name: "¿Para qué es?" }), { target: { value: "Horno" } });
      h.viajar(4);
      expect(h.go).toHaveBeenCalledWith(1);
      h.viajar(5);
      expect(h.router).toHaveBeenCalledTimes(1);
      fireEvent.click(within(sigue()!).getByRole("button", { name: "Salir sin guardar" }));
      expect(screen.queryByRole("dialog", { name: "Nueva meta" })).not.toBeInTheDocument();
      expect(avisaAlCerrar()).toBe(false);
    });
  });
});
