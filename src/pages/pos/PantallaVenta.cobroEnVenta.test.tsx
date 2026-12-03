import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Producto } from "../../types";

/**
 * El carrito con el cobro incrustado (Configuración › Punto de venta, 16-nov),
 * sin el POS alrededor: lo que lo apaga o lo frena, y lo que pasa antes de
 * confirmar. El cobro de punta a punta está en `PosCobroEnVenta.test.tsx`.
 */

const sesion = vi.hoisted(() => ({ rubro: "RESTAURANTE" }));

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    negocio: { alias: "prueba", tipoNegocio: sesion.rubro, features: ["pago_qr_mixto"] },
    usuario: { username: "cajero", permisos: [] },
    rubro: sesion.rubro,
    incluye: (f: string) => f === "pago_qr_mixto",
    puede: () => true,
  }),
}));

vi.mock("../../lib/api", () => ({
  api: {
    productosPausados: vi.fn(async () => ({ sucursal: { id: 3, nombre: "Centro" }, pausados: [] })),
    // El QR del banco (`useCobroQrBanco`): sin respuesta, el QR fijo de siempre.
    cobroQrDisponible: vi.fn(),
    crearCobroQr: vi.fn(),
    estadoCobroQr: vi.fn(),
    verificarCobroQr: vi.fn(),
    anularCobroQr: vi.fn(),
  },
}));
vi.mock("../../components/QrCobro", () => ({ QrParaCobrar: () => <p>el QR</p> }));
vi.mock("../farmacia/CatalogoVenta", () => ({ default: () => <p>catálogo de la farmacia</p> }));

import { api } from "../../lib/api";
import PantallaVenta, { type CobroEnLaVenta, type ModoModificacion } from "./PantallaVenta";
import type { Carrito } from "./useCarrito";

const POLLO = {
  id: 1,
  nombre: "Pollo entero",
  precio: 35,
  tipoProducto: "ALMACENABLE",
  stockTotal: 10,
  stockMinimo: 1,
  habilitado: true,
  componentes: [],
  categoria: null,
} as unknown as Producto;

function carritoConPollo(): Carrito {
  return {
    lineas: [{ producto: POLLO, cantidad: 1, enMesa: 1, nota: "" }],
    unidades: 1,
    subtotal: 35,
    total: 35,
    agregar: vi.fn(),
    setCantidad: vi.fn(),
    setAgregados: vi.fn(),
    setNota: vi.fn(),
    setEnMesa: vi.fn(),
    setConsumo: vi.fn(),
    setConsumoTodo: vi.fn(),
    quitar: vi.fn(),
    vaciar: vi.fn(),
    aDetalles: vi.fn(() => []),
  };
}

const FORMAS = [
  { id: 10, nombre: "Efectivo" },
  { id: 11, nombre: "QR" },
];

let carrito: Carrito;
let cobro: CobroEnLaVenta;
const onCobrar = vi.fn();

async function montar(extra: Partial<Parameters<typeof PantallaVenta>[0]> = {}) {
  carrito = carritoConPollo();
  render(
    <MemoryRouter>
      <PantallaVenta
        productos={[POLLO]}
        categorias={[]}
        carrito={carrito}
        onCobrar={onCobrar}
        sucursalId={3}
        cobro={cobro}
        {...extra}
      />
    </MemoryRouter>,
  );
  await act(async () => {});
}

const carritoEnPantalla = () => screen.getByRole("complementary");
const confirmar = () => within(carritoEnPantalla()).queryByRole("button", { name: /Confirmar cobro/ });

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  localStorage.clear();
  sesion.rubro = "RESTAURANTE";
  cobro = {
    total: 35,
    formasPago: FORMAS,
    onConfirmar: vi.fn(),
    onCredito: vi.fn(),
    enviando: false,
    error: "",
  };
});

describe("el cobro en el carrito", () => {
  it("en lugar de «Cobrar»: el medio de pago, el efectivo, Confirmar y el fiado", async () => {
    await montar();
    const panel = carritoEnPantalla();
    expect(within(panel).queryByRole("button", { name: /^Cobrar / })).not.toBeInTheDocument();
    for (const m of ["Efectivo", "QR", "Mixto"]) expect(within(panel).getByRole("button", { name: m })).toBeInTheDocument();
    expect(within(panel).getByLabelText("Efectivo recibido")).toBeInTheDocument();
    expect(confirmar()).toHaveTextContent("Confirmar cobro · Bs 35,00");
    expect(within(panel).getByRole("button", { name: "Vender a crédito (fiado)" })).toBeInTheDocument();
    // Sin la cabecera «← Cobrar» ni el cartel del total: el total ya está en el carrito.
    expect(screen.queryByRole("heading", { name: "Cobrar" })).not.toBeInTheDocument();
    expect(screen.queryByText("Total a cobrar")).not.toBeInTheDocument();
  });

  it("confirmar manda los pagos al cobro del POS", async () => {
    await montar();
    fireEvent.change(within(carritoEnPantalla()).getByLabelText("Efectivo recibido"), { target: { value: "40" } });
    fireEvent.click(confirmar()!);
    expect(cobro.onConfirmar).toHaveBeenCalledWith([{ formaPagoId: 10, monto: 35, recibido: 40 }]);
  });

  it("una nota escrita y sin confirmar se guarda ANTES, y el cobro sale en el dibujo siguiente", async () => {
    await montar();
    const panel = carritoEnPantalla();
    fireEvent.click(within(panel).getByRole("button", { name: "Nota" }));
    fireEvent.change(within(panel).getByLabelText("Nota de Pollo entero"), { target: { value: "sin ají" } });
    fireEvent.change(within(panel).getByLabelText("Efectivo recibido"), { target: { value: "35" } });
    await act(async () => {
      fireEvent.click(confirmar()!);
    });
    expect(carrito.setNota).toHaveBeenCalledWith(1, "sin ají");
    expect(cobro.onConfirmar).toHaveBeenCalledTimes(1);
    expect(vi.mocked(carrito.setNota).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(cobro.onConfirmar).mock.invocationCallOrder[0],
    );
  });

  it("y lo mismo antes de ir al fiado", async () => {
    await montar();
    const panel = carritoEnPantalla();
    fireEvent.click(within(panel).getByRole("button", { name: "Nota" }));
    fireEvent.change(within(panel).getByLabelText("Nota de Pollo entero"), { target: { value: "sin sal" } });
    fireEvent.click(within(panel).getByRole("button", { name: "Vender a crédito (fiado)" }));
    expect(carrito.setNota).toHaveBeenCalledWith(1, "sin sal");
    expect(cobro.onCredito).toHaveBeenCalledTimes(1);
  });

  it("sin el fiado (no hay permiso o no se puede fiar), no se ofrece", async () => {
    cobro = { ...cobro, onCredito: undefined };
    await montar();
    expect(within(carritoEnPantalla()).queryByRole("button", { name: /fiado/ })).not.toBeInTheDocument();
  });

  it("mientras se registra: «Registrando…» y apagado; el error del servidor, en el carrito", async () => {
    cobro = { ...cobro, enviando: true, error: "No se pudo registrar la venta" };
    await montar();
    const boton = within(carritoEnPantalla()).getByRole("button", { name: "Registrando…" });
    expect(boton).toBeDisabled();
    expect(within(carritoEnPantalla()).getByText("No se pudo registrar la venta")).toBeInTheDocument();
  });

  it("mientras se registra, el catálogo y el carrito quedan quietos: nada entra ni sale", async () => {
    cobro = { ...cobro, enviando: true };
    const onElegir = vi.fn();
    await montar({ plataformas: { disponibles: ["YANGO"], onElegir } });
    // `hidden`: lo que está `inert` puede no contar como accesible para la consulta.
    const oculto = { hidden: true } as const;
    const catalogo = screen.getByPlaceholderText("Buscar producto o código").closest("[aria-busy]")!;
    expect(catalogo).toHaveAttribute("inert");
    expect(catalogo).toHaveAttribute("aria-busy", "true");
    // Un producto tocado justo ahora no entra (se perdería al vaciarse tras el cobro).
    fireEvent.click(screen.getByRole("heading", { name: "Pollo entero", ...oculto }));
    expect(carrito.agregar).not.toHaveBeenCalled();
    // Ni las líneas ni la cabecera del carrito cambian.
    const panel = carritoEnPantalla();
    expect(within(panel).getByRole("list", oculto)).toHaveAttribute("inert");
    fireEvent.click(within(panel).getByRole("button", { name: "Agregar una unidad", ...oculto }));
    fireEvent.click(within(panel).getByRole("button", { name: "Quitar una unidad", ...oculto }));
    expect(carrito.setCantidad).not.toHaveBeenCalled();
    fireEvent.click(within(panel).getByRole("button", { name: "Vaciar la venta", ...oculto }));
    const dialogo = screen.queryByRole("dialog", { name: "¿Vaciar la venta?" });
    if (dialogo) fireEvent.click(within(dialogo).getByRole("button", { name: "Vaciar" }));
    expect(carrito.vaciar).not.toHaveBeenCalled();
    // Ni se carga un pedido de una app de delivery.
    fireEvent.click(within(panel).getByText("🛵").closest("button")!);
    expect(onElegir).not.toHaveBeenCalled();
  });

  it("sin registrar nada, todo responde (y lo de siempre no lleva `inert`)", async () => {
    await montar();
    expect(document.querySelector("[inert]")).toBeNull();
    expect(document.querySelector("[aria-busy]")).toBeNull();
    fireEvent.click(screen.getByRole("heading", { name: "Pollo entero" }));
    expect(carrito.agregar).toHaveBeenCalledWith(POLLO);
  });

  it("lo que frenaba «Cobrar» frena Confirmar y se dice (un paquete sin cliente)", async () => {
    await montar({ bloqueoCobro: "Elegí a nombre de quién queda el paquete (arriba) para cobrar." });
    expect(confirmar()).toBeDisabled();
    expect(within(carritoEnPantalla()).getByText(/Elegí a nombre de quién queda el paquete/)).toBeInTheDocument();
  });

  it("y la cotización de una promoción en vuelo", async () => {
    await montar({ descuentos: { total: 30, nodo: null, bloqueado: true } });
    expect(confirmar()).toBeDisabled();
  });

  it("los pedidos de las apps de delivery quedan después del cobro, como alternativa", async () => {
    await montar({ plataformas: { disponibles: ["YANGO"], onElegir: vi.fn() } });
    const panel = carritoEnPantalla();
    // El 🛵 es de adorno (aria-hidden): se busca el botón que lo lleva.
    const plataforma = within(panel).getByText("🛵").closest("button")!;
    const fiado = within(panel).getByRole("button", { name: "Vender a crédito (fiado)" });
    expect(fiado.compareDocumentPosition(plataforma) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("con el carrito vacío, el vacío de siempre y sin cobro", async () => {
    carrito = carritoConPollo();
    render(
      <MemoryRouter>
        <PantallaVenta
          productos={[POLLO]}
          categorias={[]}
          carrito={{ ...carrito, lineas: [], unidades: 0, subtotal: 0, total: 0 }}
          onCobrar={onCobrar}
          cobro={cobro}
        />
      </MemoryRouter>,
    );
    await act(async () => {});
    expect(within(carritoEnPantalla()).getByText("Carrito vacío")).toBeInTheDocument();
    expect(confirmar()).not.toBeInTheDocument();
  });
});

/**
 * 17-nov: en una ventana baja (1366×768) el cobro se aprieta para que la lista
 * del carrito no quede en renglón y medio; en una alta (1920×1080), igual que siempre.
 */
describe("el cobro en el carrito en una ventana baja", () => {
  function ventana(alto: number) {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: /max-height:\s*(\d+)px/.test(q) ? alto <= Number(/max-height:\s*(\d+)px/.exec(q)![1]) : false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
  }
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("baja: «Total · N unidades», el rótulo dentro del campo y el fiado en la fila de las apps", async () => {
    ventana(768);
    await montar({ plataformas: { disponibles: ["YANGO", "PEDIDOS_YA"], onElegir: vi.fn() } });
    const panel = carritoEnPantalla();
    expect(within(panel).getByText("Total").closest("div")).toHaveTextContent(/^Total · 1 unidadBs\s35,00$/);
    expect(within(panel).queryByText("1 unidad")).not.toBeInTheDocument();
    // El campo sigue nombrado para el lector de pantalla, sin el rótulo arriba.
    const campo = within(panel).getByLabelText("Efectivo recibido");
    expect(campo).toHaveAttribute("placeholder", "Efectivo recibido");
    // «Fiado» corto, con el nombre entero, en la misma fila que Yango y PedidosYa.
    const fiado = within(panel).getByRole("button", { name: "Vender a crédito (fiado)" });
    expect(fiado).toHaveTextContent(/^Fiado$/);
    expect(fiado).toHaveAttribute("title", "Vender a crédito (fiado)");
    const yango = within(panel).getByRole("button", { name: /Yango/ });
    expect(yango.parentElement).toBe(fiado.parentElement);
    expect(within(panel).getByRole("button", { name: /PedidosYa/ }).parentElement).toBe(fiado.parentElement);
    // El fiado sigue llevando al fiado; los montos, Confirmar y los medios, como siempre.
    fireEvent.click(fiado);
    expect(cobro.onCredito).toHaveBeenCalled();
    expect(confirmar()).toHaveTextContent("Confirmar cobro · Bs 35,00");
    for (const m of ["Efectivo", "QR", "Mixto"]) expect(within(panel).getByRole("button", { name: m })).toBeInTheDocument();
  });

  it("alta: como siempre", async () => {
    ventana(1080);
    await montar({ plataformas: { disponibles: ["YANGO"], onElegir: vi.fn() } });
    const panel = carritoEnPantalla();
    expect(within(panel).getByText("1 unidad")).toBeInTheDocument();
    expect(within(panel).getByText("Efectivo recibido")).toBeInTheDocument();
    const fiado = within(panel).getByRole("button", { name: "Vender a crédito (fiado)" });
    expect(fiado).toHaveTextContent("Vender a crédito (fiado)");
    expect(within(panel).getByRole("button", { name: /Yango/ }).parentElement).not.toBe(fiado.parentElement);
  });
});

describe("dónde el carrito sigue con «Cobrar» aunque llegue el cobro", () => {
  it("modificando una venta ya cobrada: su pie de siempre", async () => {
    const modificacion: ModoModificacion = {
      titulo: "Cambio de V-000012",
      resumen: null,
      etiqueta: "Cobrar Bs 4,00 de diferencia",
      vacio: "Sin nada",
    };
    await montar({ modificacion });
    expect(confirmar()).not.toBeInTheDocument();
    fireEvent.click(within(carritoEnPantalla()).getByRole("button", { name: "Cobrar Bs 4,00 de diferencia" }));
    expect(onCobrar).toHaveBeenCalled();
  });

  it("en la farmacia", async () => {
    sesion.rubro = "FARMACIA";
    await montar();
    expect(confirmar()).not.toBeInTheDocument();
    expect(within(carritoEnPantalla()).getByRole("button", { name: "Cobrar Bs 35,00" })).toBeInTheDocument();
  });

  it("en pantalla ancha, la hoja que quedó abierta no dibuja un segundo cobro: va sólo en la columna", async () => {
    // Hasta el 2-dic la hoja nunca llevaba el cobro; desde ese día lo lleva
    // debajo de 1024 px (ver «el cobro adentro de la hoja del carrito»). Ancho,
    // el cobro es de la columna y la hoja (escondida) sigue con «Cobrar».
    await montar();
    // La píldora flotante (la del celular) abre la hoja: ahí el carrito es el de siempre, con «Cobrar».
    fireEvent.click(document.querySelector<HTMLButtonElement>("button.fixed")!);
    const botonesCobrar = screen.getAllByRole("button", { name: "Cobrar Bs 35,00" });
    expect(botonesCobrar).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /Confirmar cobro/ })).toHaveLength(1);
  });
});

/**
 * 2-dic: debajo de 1024 px el carrito es la hoja que abre la píldora, y el
 * dueño que elegía «En la misma pantalla» seguía cobrando aparte. Ahora la
 * hoja lleva las líneas y debajo el MISMO cobro incrustado de la columna
 * (como el carrito de la app); la columna, escondida en el celular, no
 * dibuja otro.
 */
describe("menos de 1024 px: el cobro adentro de la hoja del carrito", () => {
  /**
   * Un teléfono de 390 px que se maneja con el dedo; `alto`, el de la ventana
   * (baja: 860 o menos). Entiende «desde» (`min-width`) y su contrario exacto
   * (`not all and (min-width: …)`, el carrito como hoja).
   */
  function celular({ alto = 900 }: { alto?: number } = {}) {
    vi.stubGlobal("matchMedia", (q: string) => {
      const desde = /min-width:\s*(\d+)px/.exec(q);
      const altoHasta = /max-height:\s*(\d+)px/.exec(q);
      const alcanza = desde ? 390 >= Number(desde[1]) : false;
      return {
        matches:
          q === "(pointer: coarse)" ||
          (desde ? (q.startsWith("not all and ") ? !alcanza : alcanza) : false) ||
          (altoHasta ? alto <= Number(altoHasta[1]) : false),
        addEventListener: () => {},
        removeEventListener: () => {},
      };
    });
  }
  /** La hoja del carrito: la que abre la píldora flotante (su «✕» es el que no está en la columna). */
  function hoja(): HTMLElement {
    const cerrar = screen
      .getAllByRole("button", { name: "Cerrar carrito", hidden: true })
      .find((b) => !carritoEnPantalla().contains(b))!;
    return cerrar.closest(".rounded-t-2xl") as HTMLElement;
  }
  function abrirHoja(): HTMLElement {
    fireEvent.click(document.querySelector<HTMLButtonElement>("button.fixed")!);
    return hoja();
  }
  const confirmarEn = (el: HTMLElement) => within(el).getByRole("button", { name: /Confirmar cobro/ });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete (window as { visualViewport?: unknown }).visualViewport;
    // Lo del QR del banco, como estaba (sin respuesta: el QR fijo).
    for (const f of [api.cobroQrDisponible, api.crearCobroQr, api.estadoCobroQr, api.anularCobroQr]) vi.mocked(f).mockReset();
  });

  it("las líneas y debajo el mismo cobro: el medio de pago, el efectivo, Confirmar y el fiado; ni «Cobrar» ni otro cobro en la columna", async () => {
    celular();
    await montar();
    // Con la hoja cerrada el cobro ya está montado (como el de la columna), pero no se ve ni se puede tocar.
    expect(screen.getByRole("button", { name: /Confirmar cobro/, hidden: true })).not.toBeVisible();
    expect(screen.queryByRole("button", { name: /Confirmar cobro/ })).not.toBeInTheDocument();
    const enLaHoja = abrirHoja();
    for (const m of ["Efectivo", "QR", "Mixto"]) expect(within(enLaHoja).getByRole("button", { name: m })).toBeInTheDocument();
    const enOrden = [
      within(enLaHoja).getByText("Pollo entero"),
      within(enLaHoja).getByText("Total"),
      within(enLaHoja).getByRole("button", { name: "Efectivo" }),
      within(enLaHoja).getByLabelText("Efectivo recibido"),
      confirmarEn(enLaHoja),
      within(enLaHoja).getByRole("button", { name: "Vender a crédito (fiado)" }),
    ];
    for (let i = 1; i < enOrden.length; i++) {
      expect(enOrden[i - 1].compareDocumentPosition(enOrden[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(confirmarEn(enLaHoja)).toHaveTextContent("Confirmar cobro · Bs 35,00");
    expect(within(enLaHoja).queryByRole("button", { name: /^Cobrar / })).not.toBeInTheDocument();
    // Uno solo en toda la pantalla.
    expect(screen.getAllByRole("button", { name: /Confirmar cobro/ })).toHaveLength(1);
    expect(within(carritoEnPantalla()).queryByLabelText("Efectivo recibido")).not.toBeInTheDocument();
    // Sin la cabecera «← Cobrar» ni el cartel del total, como en la columna.
    expect(screen.queryByRole("heading", { name: "Cobrar" })).not.toBeInTheDocument();
    expect(screen.queryByText("Total a cobrar")).not.toBeInTheDocument();
  });

  it("con el dedo, al abrir la hoja ningún campo toma el foco", async () => {
    celular();
    await montar();
    abrirHoja();
    expect(document.activeElement).toBe(document.body);
  });

  it("la píldora del carrito queda por encima de la barrita de inicio del iPhone (2-dic)", async () => {
    celular();
    await montar();
    const pildora = document.querySelector<HTMLButtonElement>("button.fixed")!;
    expect(pildora.className).toContain("bottom-[calc(1rem+env(safe-area-inset-bottom))]");
    expect(pildora.className.split(" ")).not.toContain("bottom-4");
  });

  it("confirmar manda los pagos al cobro del POS, con la nota escrita y sin guardar guardada antes", async () => {
    celular();
    await montar();
    const enLaHoja = abrirHoja();
    fireEvent.click(within(enLaHoja).getByRole("button", { name: "Nota" }));
    fireEvent.change(within(enLaHoja).getByLabelText("Nota de Pollo entero"), { target: { value: "sin ají" } });
    fireEvent.change(within(enLaHoja).getByLabelText("Efectivo recibido"), { target: { value: "40" } });
    await act(async () => {
      fireEvent.click(confirmarEn(enLaHoja));
    });
    expect(carrito.setNota).toHaveBeenCalledWith(1, "sin ají");
    expect(cobro.onConfirmar).toHaveBeenCalledTimes(1);
    expect(cobro.onConfirmar).toHaveBeenCalledWith([{ formaPagoId: 10, monto: 35, recibido: 40 }]);
    expect(vi.mocked(carrito.setNota).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(cobro.onConfirmar).mock.invocationCallOrder[0],
    );
  });

  it("mientras registra: «Registrando…», las líneas quietas, y tocar afuera no cierra la hoja", async () => {
    celular();
    cobro = { ...cobro, enviando: true };
    await montar();
    const enLaHoja = abrirHoja();
    // `hidden`: lo que está `inert` puede no contar como accesible para la consulta.
    const oculto = { hidden: true } as const;
    expect(within(enLaHoja).getByRole("button", { name: "Registrando…" })).toBeDisabled();
    expect(within(enLaHoja).getByRole("list", oculto)).toHaveAttribute("inert");
    fireEvent.click(within(enLaHoja).getByRole("button", { name: "Agregar una unidad", ...oculto }));
    fireEvent.click(within(enLaHoja).getByRole("button", { name: "Quitar una unidad", ...oculto }));
    expect(carrito.setCantidad).not.toHaveBeenCalled();
    // El velo de atrás: lo que se está cobrando queda a la vista hasta el recibo.
    fireEvent.click(enLaHoja.previousElementSibling!);
    expect(within(hoja()).getByRole("button", { name: "Registrando…" })).toBeInTheDocument();
  });

  it("sin registrar nada, tocar afuera la cierra: se esconde sin desmontarse (sin lugar, sin foco ni toques, fuera del lector de pantalla)", async () => {
    celular();
    await montar();
    const enLaHoja = abrirHoja();
    const efectivo = within(enLaHoja).getByLabelText("Efectivo recibido");
    efectivo.focus();
    fireEvent.click(enLaHoja.previousElementSibling!);
    const marco = enLaHoja.parentElement!;
    expect(marco).toHaveAttribute("hidden");
    expect(marco).toHaveAttribute("inert");
    // La misma hoja, montada: no se ve, el campo soltó el foco (baja el teclado) y no se la encuentra por su rol.
    expect(hoja()).toBe(enLaHoja);
    expect(efectivo).not.toBeVisible();
    expect(document.activeElement).not.toBe(efectivo);
    expect(screen.queryByRole("button", { name: /Confirmar cobro/ })).not.toBeInTheDocument();
    // La píldora la vuelve a mostrar, la misma.
    expect(abrirHoja()).toBe(enLaHoja);
    expect(marco).not.toHaveAttribute("hidden");
    expect(marco).not.toHaveAttribute("inert");
  });

  it("cerrar la hoja no corta la espera del QR del banco: no lo anula ni pide otro, y cuando el banco avisa la venta sale igual", async () => {
    vi.useFakeTimers();
    try {
      const VENCE = "2099-01-01T00:00:00Z";
      vi.mocked(api.cobroQrDisponible).mockResolvedValue({ automatico: true });
      vi.mocked(api.crearCobroQr).mockResolvedValue({ id: 7, monto: 35, venceEn: VENCE, imagenQr: "data:image/png;base64,AAAA" });
      vi.mocked(api.estadoCobroQr).mockResolvedValue({ id: 7, estado: "PENDIENTE", monto: 35, venceEn: VENCE, pagadoEn: null });
      vi.mocked(api.anularCobroQr).mockResolvedValue({ id: 7, estado: "ANULADO", monto: 35, venceEn: VENCE, pagadoEn: null });
      const avanzar = (ms: number) =>
        act(async () => {
          await vi.advanceTimersByTimeAsync(ms);
        });
      celular();
      await montar();
      await avanzar(0);
      let enLaHoja = abrirHoja();
      await avanzar(0);
      fireEvent.click(within(enLaHoja).getByRole("button", { name: "QR" }));
      await avanzar(800);
      expect(api.crearCobroQr).toHaveBeenCalledTimes(1);

      // Se cierra la hoja mientras el cliente paga, pasa un rato y se vuelve a abrir: el mismo QR.
      fireEvent.click(enLaHoja.previousElementSibling!);
      await avanzar(3100);
      enLaHoja = abrirHoja();
      expect(api.anularCobroQr).not.toHaveBeenCalled();
      expect(api.crearCobroQr).toHaveBeenCalledTimes(1);

      // Se cierra otra vez y el banco avisa con la hoja cerrada: la venta sale sola, con su pagoQrId.
      fireEvent.click(enLaHoja.previousElementSibling!);
      vi.mocked(api.estadoCobroQr).mockResolvedValue({ id: 7, estado: "PAGADO", monto: 35, venceEn: VENCE, pagadoEn: "2026-12-02T12:00:00Z" });
      await avanzar(3100);
      await avanzar(1600);
      expect(cobro.onConfirmar).toHaveBeenCalledTimes(1);
      expect(cobro.onConfirmar).toHaveBeenCalledWith([{ formaPagoId: 11, monto: 35, pagoQrId: 7 }]);
      expect(api.anularCobroQr).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("con el teclado abierto, la hoja ocupa justo lo que se ve y se desplaza entera; al cerrarlo, vuelve a lo de siempre", async () => {
    // El `visualViewport` de mentira (como en `teclado.test.ts`): sin teclado, la ventana entera.
    const vista = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: vista });
    const mover = async (cambios: Partial<typeof vista>) => {
      Object.assign(vista, cambios);
      act(() => {
        vista.dispatchEvent(new Event("resize"));
      });
      await act(() => new Promise<void>((listo) => requestAnimationFrame(() => listo())));
    };
    celular();
    await montar();
    const marco = () => hoja().parentElement!;
    // Cerrada (montada y escondida) no se mide el teclado.
    await mover({ height: window.innerHeight - 350, offsetTop: 120 });
    expect(marco().style.top).toBe("");
    await mover({ height: window.innerHeight, offsetTop: 0 });
    abrirHoja();
    expect(marco()).not.toHaveAttribute("style");
    expect(hoja().className).toContain("max-h-[92dvh]");
    expect(hoja().className).toContain("overflow-y-auto");
    // «Confirmar cobro» por encima de la barrita de inicio del iPhone (2-dic).
    expect(hoja().className).toContain("pb-[env(safe-area-inset-bottom)]");

    // El teclado tapa 350 px y Android corre lo visible 120 px hacia abajo.
    await mover({ height: window.innerHeight - 350, offsetTop: 120 });
    expect(marco().style.top).toBe("120px");
    expect(marco().style.height).toBe(`${window.innerHeight - 350}px`);
    expect(hoja().className).toContain("max-h-full");
    // Encima del teclado no hace falta el margen de la barrita.
    expect(hoja().className).not.toContain("safe-area-inset-bottom");
    expect(confirmarEn(hoja())).toBeInTheDocument();

    await mover({ height: window.innerHeight, offsetTop: 0 });
    // (React deja `style=""` al sacarle el estilo: lo que importa es que no queda ni el alto ni el corrimiento.)
    expect(marco().style.top).toBe("");
    expect(marco().style.height).toBe("");
    expect(hoja().className).toContain("max-h-[92dvh]");
  });

  it("en una ventana baja (casi todos los teléfonos), el cobro apretado de la columna: el fiado en la fila de las apps", async () => {
    celular({ alto: 740 });
    await montar({ plataformas: { disponibles: ["YANGO"], onElegir: vi.fn() } });
    const enLaHoja = abrirHoja();
    expect(within(enLaHoja).getByText("Total").closest("div")).toHaveTextContent(/^Total · 1 unidadBs\s35,00$/);
    const fiado = within(enLaHoja).getByRole("button", { name: "Vender a crédito (fiado)" });
    expect(fiado).toHaveTextContent(/^Fiado$/);
    expect(within(enLaHoja).getByRole("button", { name: /Yango/ }).parentElement).toBe(fiado.parentElement);
    expect(confirmarEn(enLaHoja)).toHaveTextContent("Confirmar cobro · Bs 35,00");
  });

  it("en pantalla aparte (sin el cobro), la hoja de siempre, con «Cobrar», que se monta y se desmonta como siempre", async () => {
    celular();
    await montar({ cobro: undefined });
    /** Los «✕» del carrito: el de la columna (escondida en el celular) y, si está montada, el de la hoja. */
    const cruces = () => screen.getAllByRole("button", { name: "Cerrar carrito", hidden: true });
    expect(cruces()).toHaveLength(1);
    const enLaHoja = abrirHoja();
    // La de siempre; sólo suma el margen seguro de abajo (2-dic: la barrita del iPhone; 0 en lo demás).
    expect(enLaHoja.className).toBe(
      "relative flex max-h-[85dvh] w-full flex-col rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl",
    );
    expect(enLaHoja.parentElement).not.toHaveAttribute("style");
    expect(enLaHoja.parentElement).not.toHaveAttribute("hidden");
    expect(enLaHoja.parentElement).not.toHaveAttribute("inert");
    expect(screen.queryByRole("button", { name: /Confirmar cobro/ })).not.toBeInTheDocument();
    fireEvent.click(within(enLaHoja).getByRole("button", { name: "Cobrar Bs 35,00" }));
    expect(onCobrar).toHaveBeenCalled();
    expect(cruces()).toHaveLength(1);
    // Y tocar afuera también la desmonta.
    abrirHoja();
    fireEvent.click(hoja().previousElementSibling!);
    expect(cruces()).toHaveLength(1);
  });

  it("modificando una venta, la hoja sigue con su pie de siempre aunque llegue el cobro", async () => {
    celular();
    await montar({
      modificacion: { titulo: "Cambio de V-000012", resumen: null, etiqueta: "Cobrar Bs 4,00 de diferencia", vacio: "Sin nada" },
    });
    expect(within(abrirHoja()).getByRole("button", { name: "Cobrar Bs 4,00 de diferencia" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirmar cobro/ })).not.toBeInTheDocument();
  });

  it("en la farmacia, la hoja sigue con su «Cobrar» aunque llegue el cobro", async () => {
    celular();
    sesion.rubro = "FARMACIA";
    await montar();
    expect(within(abrirHoja()).getByRole("button", { name: "Cobrar Bs 35,00" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirmar cobro/ })).not.toBeInTheDocument();
  });
});
