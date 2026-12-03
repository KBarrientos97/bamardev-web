import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DiaDelNegocio, ListaDiaADia, ListaMetas } from "../../lib/diaADia/tipos";
import type { ParaReponer, RenglonReponer } from "../../lib/reponer/tipos";
import type { Almacen, Dashboard as DatosDashboard } from "../../types";

/**
 * El tablero del restaurante (CONTRATO-dia-a-dia-tablero-movil-2dic §5.3):
 * arriba de lo de siempre, «Hoy» y «Últimos 7 días» (con «Día a día») y «Para
 * reponer» (con las recetas prendidas). Sin eso, o en otro rubro, el tablero
 * queda como estaba y no se pide nada nuevo.
 */

vi.setConfig({ testTimeout: 30_000 });

const sesion = vi.hoisted(() => ({
  rubro: "RESTAURANTE" as string,
  secciones: ["dia_a_dia", "produccion", "movimientos"] as string[],
  recetas: true,
  // Con `multi_almacen` el restaurante muestra el selector de sucursal (con 2+).
  features: [] as string[],
}));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    usuario: { id: 1, sucursalId: null, sucursal: null, permisos: [] },
    negocio: {
      id: 1,
      tipoNegocio: sesion.rubro,
      features: sesion.features,
      recetas: { activas: sesion.recetas, elegirPresa: false, puroDoble: true, produccion: true },
    },
    rubro: sesion.rubro,
    puede: (s: string) => sesion.secciones.includes(s),
  }),
}));

vi.mock("../../lib/api", () => ({
  api: { getDashboard: vi.fn(), getSucursales: vi.fn() },
}));

vi.mock("../../lib/diaADia/api", () => ({
  apiDiaADia: { dias: vi.fn(), detalle: vi.fn() },
  apiMetas: { listar: vi.fn() },
}));

vi.mock("../../lib/reponer/api", () => ({
  apiReponer: { listar: vi.fn() },
}));

import { api } from "../../lib/api";
import { apiDiaADia, apiMetas } from "../../lib/diaADia/api";
import { apiReponer } from "../../lib/reponer/api";
import Dashboard from "./Dashboard";

const HOY = "2026-12-02";
const PRINCIPAL: Almacen = { id: 1, nombre: "Principal", grupo: null, activo: true, tipo: "SUCURSAL", esPrincipal: true, direccion: null, telefono: null };

const DATOS: DatosDashboard = {
  articulos: 12,
  almacenes: 1,
  controlaStock: true,
  totalInventario: 1500,
  bajoStock: 0,
  stockCritico: [],
  movimientos: [],
};

const dia = (fecha: string, ventas: number, salio: number): DiaDelNegocio => ({
  fecha,
  ventas,
  cantidadVentas: ventas > 0 ? 10 : 0,
  compras: salio,
  gastos: 0,
  salio,
  queda: ventas - salio,
});

const SEMANA: ListaDiaADia = {
  hoy: HOY,
  dias: [
    dia("2026-11-26", 1000, 400),
    dia("2026-11-27", 900, 1200),
    dia("2026-11-28", 1500, 300),
    dia("2026-11-29", 0, 0),
    dia("2026-11-30", 800, 100),
    dia("2026-12-01", 0, 0),
    { fecha: HOY, ventas: 1840, cantidadVentas: 46, compras: 800, gastos: 320, salio: 1120, queda: 720 },
  ],
  totales: { ventas: 6040, cantidadVentas: 96, compras: 2800, gastos: 320, salio: 3120, queda: 2920 },
  promedio: { dias: 7, ventas: 862.86, salio: 445.71, queda: 417.14 },
};

const METAS: ListaMetas = { hoy: HOY, ritmo: null, necesitaPorDia: 113, metas: [] };

function renglon(id: number, nombre: string, extra: Partial<RenglonReponer> = {}): RenglonReponer {
  return {
    id,
    nombre,
    unidad: "Unidad",
    stock: 0,
    minimo: 0,
    consumoDiario: null,
    diasQueAlcanza: null,
    motivo: "SIN_STOCK",
    porcionNombre: null,
    porciones: null,
    ...extra,
  };
}

const REPONER: ParaReponer = {
  activo: true,
  insumos: [
    renglon(564, "Pollo", { stock: 0.625, minimo: 5, consumoDiario: 18.5, diasQueAlcanza: 0, motivo: "BAJO_MINIMO", porcionNombre: "presa", porciones: 5 }),
    renglon(565, "Arroz", { unidad: "Kilogramo", stock: 3, consumoDiario: 4, diasQueAlcanza: 0.7, motivo: "SE_ACABA" }),
  ],
  preparados: [renglon(583, "Pollo a la brasa", { consumoDiario: 9.2, diasQueAlcanza: 0, porcionNombre: "presa", porciones: 0, tieneReceta: true })],
  platos: [{ id: 12, nombre: "Brasa entero", limite: "Pollo a la brasa" }],
  total: 4,
};

beforeEach(() => {
  vi.clearAllMocks();
  sesion.rubro = "RESTAURANTE";
  sesion.secciones = ["dia_a_dia", "produccion", "movimientos"];
  sesion.recetas = true;
  sesion.features = [];
  vi.mocked(api.getDashboard).mockResolvedValue(DATOS);
  vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL]);
  vi.mocked(apiDiaADia.dias).mockResolvedValue(SEMANA);
  vi.mocked(apiMetas.listar).mockResolvedValue(METAS);
  vi.mocked(apiReponer.listar).mockResolvedValue(REPONER);
});

function Ubicacion() {
  const l = useLocation();
  return <p>ahora en {`${l.pathname}${l.search}`}</p>;
}

async function montar() {
  const r = render(
    <MemoryRouter initialEntries={["/inventario"]}>
      <Routes>
        <Route path="/inventario" element={<Dashboard />} />
        <Route path="/dia-a-dia" element={<Ubicacion />} />
      </Routes>
    </MemoryRouter>,
  );
  // «Tablero» en el restaurante con lo nuevo; «Dashboard», el de siempre.
  await screen.findByRole("heading", { level: 1 });
  await act(async () => {});
  return r;
}

const titulo = () => screen.getByRole("heading", { level: 1 }).closest("header")!;

const region = (nombre: string) => screen.getByRole("region", { name: nombre });
const filas = () => within(region("Para reponer")).getAllByRole("listitem");

describe("el tablero del restaurante", () => {
  it("arriba «Hoy», «Para reponer» y «Últimos 7 días»; lo de siempre sigue debajo", async () => {
    await montar();
    // El encabezado del restaurante dice lo que hay arriba.
    expect(titulo()).toHaveTextContent(/^TableroCómo va el día y qué hay que reponer$/);
    const hoy = region("Hoy");
    expect(within(hoy).getByRole("group", { name: "Entró" })).toHaveTextContent("Bs 1.84046 ventas");
    expect(within(hoy).getByRole("group", { name: "Salió" })).toHaveTextContent("Bs 1.120Bs 800 en compras y Bs 320 en gastos");
    expect(within(hoy).getByRole("group", { name: "Te queda" })).toHaveTextContent("Bs 72039 % de lo que entró");
    expect(within(hoy).getByRole("link", { name: "Ver el día a día" })).toHaveAttribute("href", "/dia-a-dia");
    expect(within(hoy).getByText("Para tus metas: Bs 113 por día")).toBeInTheDocument();
    expect(within(region("Últimos 7 días")).getByRole("button", { name: "mié 2 dic: entró Bs 1.840, salió Bs 1.120" })).toBeInTheDocument();

    // En ese orden, y arriba de lo de siempre.
    const orden = ["Hoy", "Para reponer", "Últimos 7 días"].map(region);
    const kpi = screen.getByText("Valor inventario");
    expect(orden[0].compareDocumentPosition(orden[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(orden[1].compareDocumentPosition(orden[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(orden[2].compareDocumentPosition(kpi) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Stock crítico")).toBeInTheDocument();
    expect(screen.getByText("Movimientos recientes")).toBeInTheDocument();
    expect(apiDiaADia.dias).toHaveBeenCalledWith({ sucursalId: null });
    expect(apiReponer.listar).toHaveBeenCalledWith(null);
  });

  it("«Para reponer»: por urgencia, lo que queda, el porqué y qué hacer", async () => {
    await montar();
    expect(filas().map((f) => f.textContent)).toEqual([
      "Pollo a la brasaSin stockPreparar",
      "No alcanza para: Brasa entero (falta Pollo a la brasa)",
      "ArrozQuedan 3 kilos · No llega a mañanaComprar",
      "PolloQuedan 0,6 unidades (5 presas) · Mínimo 5 unidadesComprar",
    ]);
    const lista = region("Para reponer");
    expect(within(lista).getByRole("link", { name: "Preparar Pollo a la brasa" })).toHaveAttribute("href", "/inventario/produccion");
    expect(within(lista).getByRole("link", { name: "Comprar Arroz" })).toHaveAttribute("href", "/inventario/movimientos?nuevo=entrada");
    // Con seis o menos no hay «Ver todos».
    expect(within(lista).queryByRole("button", { name: /Ver todos/ })).not.toBeInTheDocument();
  });

  it("en el teléfono cada aviso es una fila: nombre y motivo a la izquierda, el botón compacto al lado", async () => {
    await montar();
    const arroz = filas()[2];
    // Sin `flex-wrap`: el botón ya no baja a su propio renglón.
    expect(arroz).toHaveClass("flex", "items-center");
    expect(arroz).not.toHaveClass("flex-wrap");
    const [nombre, motivo] = Array.from(arroz.querySelectorAll("p"));
    expect(nombre).toHaveTextContent(/^Arroz$/);
    expect(motivo).toHaveTextContent(/^Quedan 3 kilos · No llega a mañana$/);
    // El texto se parte en renglones antes que cortarse; el botón no se achica.
    expect(nombre.parentElement).toHaveClass("min-w-0", "flex-1");
    expect(motivo).toHaveClass("break-words");
    const comprar = within(arroz).getByRole("link", { name: "Comprar Arroz" });
    expect(comprar).toHaveClass("shrink-0", "min-h-11", "px-3", "text-[13px]", "sm:px-4", "sm:text-sm");
  });

  it("sin permiso para preparar o comprar, el renglón avisa igual pero sin el botón", async () => {
    sesion.secciones = ["dia_a_dia"];
    await montar();
    expect(filas()[0]).toHaveTextContent("Pollo a la brasaSin stock");
    expect(within(region("Para reponer")).queryByRole("link")).not.toBeInTheDocument();
  });

  it("hasta 6 renglones y «Ver todos (N)»", async () => {
    vi.mocked(apiReponer.listar).mockResolvedValue({
      activo: true,
      insumos: Array.from({ length: 8 }, (_, i) => renglon(i + 1, `Insumo ${i + 1}`)),
      preparados: [],
      platos: [],
      total: 8,
    });
    await montar();
    expect(filas()).toHaveLength(6);
    fireEvent.click(within(region("Para reponer")).getByRole("button", { name: "Ver todos (8)" }));
    expect(filas()).toHaveLength(8);
    expect(within(region("Para reponer")).getByRole("button", { name: "Ver menos" })).toBeInTheDocument();
  });

  it("sin nada para reponer: «Todo alcanza por ahora.»", async () => {
    vi.mocked(apiReponer.listar).mockResolvedValue({ activo: true, insumos: [], preparados: [], platos: [], total: 0 });
    await montar();
    expect(within(region("Para reponer")).getByText("Todo alcanza por ahora.")).toBeInTheDocument();
  });

  it("sin metas con fecha no se habla de lo que hay que guardar", async () => {
    vi.mocked(apiMetas.listar).mockResolvedValue({ ...METAS, necesitaPorDia: 0 });
    await montar();
    expect(within(region("Hoy")).queryByText(/Para tus metas/)).not.toBeInTheDocument();
  });

  it("tocar un día de «Últimos 7 días» abre «Día a día» en ese día", async () => {
    await montar();
    fireEvent.click(within(region("Últimos 7 días")).getByRole("button", { name: /^sáb 28 nov:/ }));
    expect(await screen.findByText("ahora en /dia-a-dia?dia=2026-11-28")).toBeInTheDocument();
  });

  it("abierto de un día para el otro: al volver a la pestaña, «Hoy» y los 7 días se vuelven a pedir (3-dic)", async () => {
    await montar();
    expect(apiDiaADia.dias).toHaveBeenCalledTimes(1);
    const manana = "2026-12-03";
    vi.mocked(apiDiaADia.dias).mockResolvedValue({
      ...SEMANA,
      hoy: manana,
      dias: [...SEMANA.dias.slice(1), { fecha: manana, ventas: 300, cantidadVentas: 5, compras: 100, gastos: 0, salio: 100, queda: 200 }],
    });
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(apiDiaADia.dias).toHaveBeenCalledTimes(2);
    expect(apiMetas.listar).toHaveBeenCalledTimes(2);
    expect(await within(region("Hoy")).findByText("Bs 300")).toBeInTheDocument();
  });

  it("sin «Día a día» (sin costos o sin gastos) no hay «Hoy» ni «Últimos 7 días», y no se piden", async () => {
    sesion.secciones = ["produccion", "movimientos"];
    await montar();
    expect(screen.queryByRole("region", { name: "Hoy" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Últimos 7 días" })).not.toBeInTheDocument();
    expect(apiDiaADia.dias).not.toHaveBeenCalled();
    expect(apiMetas.listar).not.toHaveBeenCalled();
    expect(region("Para reponer")).toBeInTheDocument();
    // Con «Para reponer» arriba, también es el «Tablero», y el subtítulo dice sólo eso.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Tablero");
    expect(titulo()).toHaveTextContent(/^TableroQué hay que reponer$/);
  });

  it("con las recetas apagadas no hay «Para reponer» y no se pide", async () => {
    sesion.recetas = false;
    await montar();
    expect(screen.queryByRole("region", { name: "Para reponer" })).not.toBeInTheDocument();
    expect(apiReponer.listar).not.toHaveBeenCalled();
    expect(region("Hoy")).toBeInTheDocument();
    // Sólo «Hoy» arriba: el subtítulo no promete lo que no está.
    expect(titulo()).toHaveTextContent(/^TableroCómo va el día$/);
  });

  it("con el reloj del equipo en otro día, «Hoy» y los días salen del hoy del backend", async () => {
    // Para el equipo ya es el 3; para el negocio, todavía el 2.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 3, 1, 30, 0));
    try {
      await montar();
      expect(apiDiaADia.dias).toHaveBeenCalledWith({ sucursalId: null });
      expect(within(region("Hoy")).getByRole("group", { name: "Entró" })).toHaveTextContent("Bs 1.84046 ventas");
      // El hoy del backend va a «Día a día» sin día; el anterior, con su día.
      fireEvent.click(within(region("Últimos 7 días")).getByRole("button", { name: /^mié 2 dic:/ }));
      expect(await screen.findByText("ahora en /dia-a-dia")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("con varias sucursales, los chips del tablero del restaurante miden 44 px", async () => {
    sesion.features = ["multi_almacen"];
    vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL, { ...PRINCIPAL, id: 2, nombre: "Norte", esPrincipal: false }]);
    await montar();
    const todas = await screen.findByRole("button", { name: "Todas las sucursales" });
    expect(todas).toHaveClass("min-h-11");
    expect(screen.getByRole("button", { name: "Norte" })).toHaveClass("min-h-11");
  });

  it("si el backend dice que las recetas están apagadas (sesión vieja), no se dibuja", async () => {
    vi.mocked(apiReponer.listar).mockResolvedValue({ activo: false, insumos: [], preparados: [], platos: [], total: 0 });
    await montar();
    expect(screen.queryByRole("region", { name: "Para reponer" })).not.toBeInTheDocument();
  });
});

describe("el tablero de los demás rubros", () => {
  it("queda exactamente como estaba: nada nuevo arriba y nada nuevo pedido", async () => {
    // Con todo prendido (permisos y recetas), en un minimarket.
    sesion.rubro = "MINIMARKET";
    const { container, unmount } = await montar();
    const conTodo = container.innerHTML;
    unmount();
    expect(apiDiaADia.dias).not.toHaveBeenCalled();
    expect(apiMetas.listar).not.toHaveBeenCalled();
    expect(apiReponer.listar).not.toHaveBeenCalled();
    expect(conTodo).not.toContain("Para reponer");
    expect(conTodo).not.toContain("Últimos 7 días");
    expect(conTodo).toContain(">Dashboard</h1>");
    expect(conTodo).toContain("Vista general del sistema de inventario");
    expect(conTodo).not.toContain("Tablero");

    // Sin nada prendido, el mismo HTML.
    sesion.secciones = [];
    sesion.recetas = false;
    const sinNada = await montar();
    expect(sinNada.container.innerHTML).toBe(conTodo);
    sinNada.unmount();

    // Y el restaurante sin «Día a día» ni recetas, también el mismo.
    sesion.rubro = "RESTAURANTE";
    const restaurante = await montar();
    expect(restaurante.container.innerHTML).toBe(conTodo);
  });

  it("con varias sucursales, sus chips siguen con el alto de siempre", async () => {
    sesion.rubro = "MINIMARKET";
    sesion.features = ["multi_almacen"];
    vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL, { ...PRINCIPAL, id: 2, nombre: "Norte", esPrincipal: false }]);
    await montar();
    expect(await screen.findByRole("button", { name: "Todas las sucursales" })).not.toHaveClass("min-h-11");
  });
});

describe("«Movimientos recientes» (2-dic)", () => {
  it("un movimiento sin comprobante (o con uno vacío) se nombra «#id», como en Movimientos", async () => {
    sesion.rubro = "MINIMARKET";
    const mov = (id: number, comprobante: string | null) => ({
      id,
      comprobante,
      tipo: "ENTRADA" as const,
      estado: "APROBADO" as const,
      fecha: "2026-12-02T10:00:00.000Z",
      almacen: "Principal",
      items: 2,
      monto: 100,
    });
    vi.mocked(api.getDashboard).mockResolvedValue({ ...DATOS, movimientos: [mov(12, null), mov(13, ""), mov(14, "FAC-1")] });
    await montar();
    expect(screen.getByText("#12")).toBeInTheDocument();
    expect(screen.getByText("#13")).toBeInTheDocument();
    expect(screen.getByText("FAC-1")).toBeInTheDocument();
  });
});
