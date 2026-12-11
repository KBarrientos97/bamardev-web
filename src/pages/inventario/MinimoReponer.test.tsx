import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Preparado } from "../../lib/recetas/tiposProduccion";
import { avisaAlCerrar, historialDePrueba } from "../../test/historial";
import type { Almacen, Insumo, UnidadMedida } from "../../types";

/**
 * «Avisarme cuando queden menos de…» (CONTRATO-dia-a-dia-tablero-movil-2dic
 * §5.4): el campo en la ficha del insumo con recetas (viaja como
 * `puntoReorden`) y en la del preparado (`minimo`), y las insignias «Reponer»
 * y «Sin stock» en la lista de insumos y en las tarjetas de Producción.
 */

vi.setConfig({ testTimeout: 30_000 });

vi.mock("../../store/AuthContext", () => ({
  useAuth: () => ({
    rubro: "RESTAURANTE",
    puede: (s: string) => ["insumos", "produccion", "movimientos"].includes(s),
    usuario: { id: 1, sucursalId: null, sucursal: null, permisos: ["insumos.gestionar"] },
    negocio: {
      id: 1,
      tipoNegocio: "RESTAURANTE",
      features: [],
      recetas: { activas: true, elegirPresa: false, puroDoble: true, produccion: true },
    },
  }),
}));

vi.mock("../../lib/api", () => ({
  api: {
    getInsumos: vi.fn(),
    getComprasInsumos: vi.fn(),
    getCategorias: vi.fn(async () => [{ id: 1, nombre: "Cocina" }]),
    getUnidades: vi.fn(),
    getAlmacenes: vi.fn(async () => []),
    getSucursales: vi.fn(),
    crearInsumo: vi.fn(),
    actualizarInsumo: vi.fn(),
  },
}));

vi.mock("../../lib/recetas/apiProduccion", () => ({
  apiProduccion: { preparados: vi.fn(), producciones: vi.fn() },
  nuevaClaveDeEnvio: () => "clave-de-prueba",
}));

vi.mock("../../lib/recetas/api", () => ({
  apiRecetas: { insumos: vi.fn(async () => []) },
}));

import { api } from "../../lib/api";
import { apiProduccion } from "../../lib/recetas/apiProduccion";
import Insumos from "./Insumos";
import { FormInsumoReceta } from "./InsumosReceta";
import Produccion from "./Produccion";

const KG: UnidadMedida = { id: 1, nombre: "Kilogramo", abreviatura: "kg", activo: true };
const LITRO: UnidadMedida = { id: 2, nombre: "Litro", abreviatura: "l", activo: true };
const UNIDAD: UnidadMedida = { id: 3, nombre: "Unidad", abreviatura: "und", activo: true };
const PRINCIPAL: Almacen = { id: 1, nombre: "Principal", grupo: null, activo: true, tipo: "SUCURSAL", esPrincipal: true, direccion: null, telefono: null };

function insumo(id: number, nombre: string, extra: Partial<Insumo> = {}): Insumo {
  return {
    id,
    nombre,
    codigo: null,
    categoria: { id: 1, nombre: "Cocina" },
    categoriaId: 1,
    unidad: { id: 1, nombre: "Kilogramo", abreviatura: "kg" },
    unidadMedidaId: 1,
    stock: 20,
    costoCompra: 6,
    puntoReorden: 0,
    proveedor: null,
    vencimiento: null,
    almacen: null,
    habilitado: true,
    compraUnidad: "Kilo",
    compraContenido: 1,
    seCuenta: true,
    ...extra,
  };
}

function preparado(id: number, nombre: string, extra: Partial<Preparado> = {}): Preparado {
  return {
    id,
    nombre,
    categoriaId: 1,
    unidad: "Unidad",
    stock: 10,
    minimo: 0,
    porcionNombre: null,
    rindeCantidad: null,
    rindePorciones: null,
    porciones: null,
    seCuenta: true,
    partes: null,
    rinde: 1,
    costo: null,
    enPlatos: 0,
    sinCosto: [],
    lineas: [],
    ...extra,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getUnidades).mockResolvedValue([KG, LITRO, UNIDAD]);
  vi.mocked(api.getSucursales).mockResolvedValue([PRINCIPAL]);
  vi.mocked(api.crearInsumo).mockResolvedValue(insumo(40, "Nuevo"));
  vi.mocked(api.actualizarInsumo).mockResolvedValue(insumo(40, "Editado"));
});

function montarForm(props: { insumo: Insumo | null; preparado?: boolean }) {
  render(
    <MemoryRouter>
      <FormInsumoReceta
        preparado={props.preparado}
        insumo={props.insumo}
        plantilla={null}
        categorias={[{ id: 1, nombre: "Cocina" } as never]}
        unidades={[KG, LITRO, UNIDAD]}
        registraCompras
        onClose={vi.fn()}
        onGuardado={vi.fn()}
      />
    </MemoryRouter>,
  );
}

const campoMinimo = (form: HTMLElement) => within(form).getByRole("textbox", { name: "Avisarme cuando queden menos de" });
/** El renglón del campo y su unidad. */
const filaDelMinimo = (form: HTMLElement) => campoMinimo(form).parentElement!.parentElement!;
const sinCampoMinimo = (form: HTMLElement) =>
  expect(within(form).queryByRole("textbox", { name: "Avisarme cuando queden menos de" })).not.toBeInTheDocument();

describe("el mínimo en la ficha del insumo con recetas", () => {
  it("aparece con «Lo cuento»: arranca vacío, dice la unidad base y viaja como `puntoReorden`", async () => {
    montarForm({ insumo: null });
    const form = screen.getByRole("dialog", { name: "Nuevo insumo" });
    // Sin elegir cómo se controla (el backend lo deja en «lo estimo») no se pide.
    sinCampoMinimo(form);
    fireEvent.change(within(form).getByRole("textbox", { name: "Nombre" }), { target: { value: "Arroz" } });
    fireEvent.change(within(form).getByRole("combobox", { name: "Categoría" }), { target: { value: "1" } });
    fireEvent.click(within(within(form).getByRole("group", { name: "Cómo lo comprás" })).getByRole("button", { name: "Quintal" }));
    fireEvent.click(within(form).getByRole("button", { name: /^Lo cuento/ }));
    const minimo = campoMinimo(form);
    expect(minimo).toHaveValue("");
    expect(within(form).getByText("Opcional: vacío, no avisa.")).toBeInTheDocument();
    expect(filaDelMinimo(form)).toHaveTextContent("kilos");
    fireEvent.change(minimo, { target: { value: "5,5" } });
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    const enviado = vi.mocked(api.crearInsumo).mock.calls[0][0];
    expect(enviado).toMatchObject({ nombre: "Arroz", puntoReorden: 5.5, seCuenta: true });
    expect(enviado).not.toHaveProperty("minimo");
  });

  it("con «Lo estimo» no hay stock que vigilar: el campo no está y viaja el mínimo que ya tenía", async () => {
    montarForm({ insumo: insumo(10, "Arroz", { seCuenta: false, puntoReorden: 7 }) });
    const form = screen.getByRole("dialog", { name: "Editar insumo" });
    sinCampoMinimo(form);
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(api.actualizarInsumo).toHaveBeenCalledWith(10, expect.objectContaining({ puntoReorden: 7, seCuenta: false }));
  });

  it("si se pasa a «Lo estimo», lo escrito en el mínimo no se manda", async () => {
    montarForm({ insumo: insumo(10, "Arroz", { puntoReorden: 4 }) });
    const form = screen.getByRole("dialog", { name: "Editar insumo" });
    fireEvent.change(campoMinimo(form), { target: { value: "9" } });
    fireEvent.click(within(form).getByRole("button", { name: /^Lo estimo/ }));
    sinCampoMinimo(form);
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(api.actualizarInsumo).toHaveBeenCalledWith(10, expect.objectContaining({ puntoReorden: 4, seCuenta: false }));
  });

  it("en una edición se ve el que tiene; vaciarlo es «sin aviso» (0)", async () => {
    montarForm({ insumo: insumo(10, "Arroz", { puntoReorden: 10 }) });
    const form = screen.getByRole("dialog", { name: "Editar insumo" });
    const minimo = campoMinimo(form);
    expect(minimo).toHaveValue("10");
    fireEvent.change(minimo, { target: { value: "" } });
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(api.actualizarInsumo).toHaveBeenCalledWith(10, expect.objectContaining({ puntoReorden: 0 }));
  });

  it("un número fuera de lo que se acepta no se guarda", async () => {
    montarForm({ insumo: insumo(10, "Arroz") });
    const form = screen.getByRole("dialog", { name: "Editar insumo" });
    fireEvent.change(campoMinimo(form), { target: { value: "200000" } });
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    expect(await within(form).findByText("«Avisarme cuando queden menos de» tiene que ser un número de 0 a 100.000.")).toBeInTheDocument();
    expect(api.actualizarInsumo).not.toHaveBeenCalled();
  });
});

describe("el mínimo en la ficha del preparado", () => {
  it("el alta lo manda como `minimo`", async () => {
    montarForm({ insumo: null, preparado: true });
    const form = screen.getByRole("dialog", { name: "Nuevo preparado" });
    sinCampoMinimo(form);
    fireEvent.change(within(form).getByRole("textbox", { name: "Nombre" }), { target: { value: "Pollo marinado" } });
    fireEvent.change(within(form).getByRole("combobox", { name: "Categoría" }), { target: { value: "1" } });
    fireEvent.click(within(within(form).getByRole("group", { name: "En qué lo medís" })).getByRole("button", { name: "Unidad" }));
    fireEvent.click(within(form).getByRole("button", { name: /^Lo cuento/ }));
    expect(campoMinimo(form)).toHaveValue("");
    expect(filaDelMinimo(form)).toHaveTextContent("unidades");
    // En el teléfono también, el campo angosto y la unidad a su derecha (3-dic).
    expect(campoMinimo(form).parentElement).toHaveClass("w-28", "shrink-0");
    expect(filaDelMinimo(form)).not.toHaveClass("flex-wrap");
    fireEvent.change(campoMinimo(form), { target: { value: "2" } });
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(api.crearInsumo).toHaveBeenCalledWith({
      nombre: "Pollo marinado",
      unidadMedidaId: 3,
      categoriaId: 1,
      minimo: 2,
      rindeCantidad: 1,
      seCuenta: true,
      partes: null,
      sePrepara: true,
    });
  });

  it("la edición muestra el que tiene y lo manda sólo si cambió (vacío = sin aviso)", async () => {
    const llajua = insumo(41, "Llajua", {
      unidad: { id: 2, nombre: "Litro", abreviatura: "l" },
      unidadMedidaId: 2,
      puntoReorden: 4,
      sePrepara: true,
      compraUnidad: null,
      compraContenido: null,
    });
    montarForm({ insumo: llajua, preparado: true });
    const form = screen.getByRole("dialog", { name: "Editar preparado" });
    expect(campoMinimo(form)).toHaveValue("4");
    fireEvent.change(campoMinimo(form), { target: { value: "" } });
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    const enviado = vi.mocked(api.actualizarInsumo).mock.calls[0][1];
    expect(enviado).toMatchObject({ minimo: null, sePrepara: true });
    expect(enviado).not.toHaveProperty("puntoReorden");
  });

  it("un preparado que se estima no lo pide ni lo manda", async () => {
    const salsa = insumo(42, "Salsa", {
      unidad: { id: 2, nombre: "Litro", abreviatura: "l" },
      unidadMedidaId: 2,
      puntoReorden: 4,
      seCuenta: false,
      sePrepara: true,
      compraUnidad: null,
      compraContenido: null,
    });
    montarForm({ insumo: salsa, preparado: true });
    const form = screen.getByRole("dialog", { name: "Editar preparado" });
    sinCampoMinimo(form);
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    const enviado = vi.mocked(api.actualizarInsumo).mock.calls[0][1];
    expect(enviado).not.toHaveProperty("minimo");
    expect(enviado).not.toHaveProperty("puntoReorden");
  });
});

describe("«Reponer» y «Sin stock»", () => {
  it("en la lista de insumos con recetas: en el mínimo o debajo, «Reponer»; en cero, «Sin stock»; lo que se estima, ninguna", async () => {
    vi.mocked(api.getInsumos).mockResolvedValue([
      insumo(1, "Arroz", { stock: 5, puntoReorden: 5 }),
      insumo(2, "Aceite", { stock: 0, puntoReorden: 3 }),
      insumo(3, "Papa", { stock: 30, puntoReorden: 5 }),
      // «Lo estimo»: no tiene stock que vigilar.
      insumo(4, "Sal", { stock: 0, seCuenta: false }),
      insumo(5, "Harina", { stock: 2, puntoReorden: 5, seCuenta: false }),
    ]);
    render(
      <MemoryRouter>
        <Insumos />
      </MemoryRouter>,
    );
    const tarjeta = async (nombre: string) => (await screen.findByRole("heading", { name: nombre })).closest("li")!;
    expect(within(await tarjeta("Arroz")).getByText("Reponer")).toBeInTheDocument();
    expect(within(await tarjeta("Aceite")).getByText("Sin stock")).toBeInTheDocument();
    expect(within(await tarjeta("Aceite")).queryByText("Reponer")).not.toBeInTheDocument();
    for (const nombre of ["Papa", "Sal", "Harina"]) {
      const t = await tarjeta(nombre);
      expect(within(t).queryByText("Reponer"), nombre).not.toBeInTheDocument();
      expect(within(t).queryByText("Sin stock"), nombre).not.toBeInTheDocument();
    }
    // Tampoco entran en los filtros de stock.
    fireEvent.click(screen.getByRole("button", { name: "Sin stock" }));
    expect(screen.getByRole("heading", { name: "Aceite" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Sal" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bajo stock" }));
    expect(screen.getByRole("heading", { name: "Arroz" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Harina" })).not.toBeInTheDocument();
  });

  it("en las tarjetas de Producción, con el mínimo del preparado; «Editar» lo trae al formulario", async () => {
    vi.mocked(apiProduccion.preparados).mockResolvedValue({
      preparados: [
        preparado(8, "Pollo broaster", { stock: 2, minimo: 5 }),
        preparado(9, "Llajua", { unidad: "Litro", stock: 0, minimo: 0 }),
        preparado(10, "Silpancho", { stock: 30, minimo: 5 }),
        // «Lo estimo»: no tiene stock que vigilar.
        preparado(11, "Salsa de maní", { unidad: "Litro", stock: 0, seCuenta: false }),
        preparado(12, "Arroz cocido", { unidad: "Kilogramo", stock: 1, minimo: 5, seCuenta: false }),
      ],
      insumos: [],
    });
    vi.mocked(apiProduccion.producciones).mockResolvedValue({ producciones: [] });
    render(
      <MemoryRouter>
        <Produccion />
      </MemoryRouter>,
    );
    const tarjeta = async (nombre: string) => (await screen.findByRole("heading", { name: nombre, level: 3 })).closest("li")!;
    expect(within(await tarjeta("Pollo broaster")).getByText("Reponer")).toBeInTheDocument();
    expect(within(await tarjeta("Llajua")).getByText("Sin stock")).toBeInTheDocument();
    for (const nombre of ["Silpancho", "Salsa de maní", "Arroz cocido"]) {
      const t = await tarjeta(nombre);
      expect(within(t).queryByText("Reponer"), nombre).not.toBeInTheDocument();
      expect(within(t).queryByText("Sin stock"), nombre).not.toBeInTheDocument();
    }

    await waitFor(() => expect(api.getUnidades).toHaveBeenCalled());
    fireEvent.click(within(await tarjeta("Pollo broaster")).getByRole("button", { name: "Editar" }));
    const form = screen.getByRole("dialog", { name: "Editar preparado" });
    expect(campoMinimo(form)).toHaveValue("5");
  });
});

describe("la ficha del insumo: salir sin guardar y la porción (2-dic)", () => {
  function abrir(insumoEditado: Insumo | null = null) {
    const onClose = vi.fn();
    render(
      <MemoryRouter>
        <FormInsumoReceta
          insumo={insumoEditado}
          plantilla={null}
          categorias={[{ id: 1, nombre: "Cocina" } as never]}
          unidades={[KG, LITRO, UNIDAD]}
          registraCompras
          onClose={onClose}
          onGuardado={vi.fn()}
        />
      </MemoryRouter>,
    );
    return { onClose, form: screen.getByRole("dialog", { name: insumoEditado ? "Editar insumo" : "Nuevo insumo" }) };
  }

  it("sin cambios cierra directo; con algo escrito pregunta, y Escape cierra sólo la pregunta", () => {
    const { onClose, form } = abrir();
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.change(within(form).getByRole("textbox", { name: "Nombre" }), { target: { value: "Arroz" } });
    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(
      within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByText(
        "Tenés cambios en la ficha que todavía no guardaste. Si salís ahora, se pierden.",
      ),
    ).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Salir sin guardar" })).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(within(form).getByRole("textbox", { name: "Nombre" })).toHaveValue("Arroz");

    fireEvent.click(within(form).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("con «Sirvo» escrito, elegir cómo se llama la porción es obligatorio: lo marca en rojo y no guarda", async () => {
    const { form } = abrir();
    fireEvent.change(within(form).getByRole("textbox", { name: "Nombre" }), { target: { value: "Arroz" } });
    fireEvent.change(within(form).getByRole("combobox", { name: "Categoría" }), { target: { value: "1" } });
    fireEvent.click(within(within(form).getByRole("group", { name: "Cómo lo comprás" })).getByRole("button", { name: "Quintal" }));
    fireEvent.change(within(form).getByRole("textbox", { name: "Sirvo (cuántas)" }), { target: { value: "8" } });
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(api.crearInsumo).not.toHaveBeenCalled();
    expect(within(form).getByText("Elegí cómo se llama lo que servís.")).toHaveClass("text-danger-text");

    fireEvent.click(within(form).getByRole("button", { name: "porciones" }));
    expect(within(form).queryByText("Elegí cómo se llama lo que servís.")).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    });
    expect(api.crearInsumo).toHaveBeenCalledWith(expect.objectContaining({ rindePorciones: 8, porcionNombre: "porción" }));
  });

  it("«Cómo lo controlás» dice primero lo que pasa y después para qué conviene, con ejemplos de una cocina (3-dic)", () => {
    const { form } = abrir();
    expect(within(form).getByRole("button", { name: /^Lo cuento/ })).toHaveTextContent(
      "Te avisa cuando queda poco y dice para cuántos platos alcanza. Para lo importante: pollos, carnes, gaseosas, o el arroz si es tu plato fuerte.",
    );
    expect(within(form).getByRole("button", { name: /^Lo estimo/ })).toHaveTextContent(
      "Sólo calcula cuánto debería quedar, sin avisos. Para lo que no vale la pena medir: sal, condimentos, aceite.",
    );
  });

  // 3-dic: el atrás del navegador (el gesto del teléfono) se llevaba la ficha con lo escrito.
  describe("el atrás del navegador", () => {
    let h: ReturnType<typeof historialDePrueba>;
    beforeEach(() => {
      h = historialDePrueba(5);
    });
    afterEach(() => h.limpiar());

    it("con algo escrito se queda y pregunta; «Salir sin guardar» cierra la ficha sin repetir el viaje", () => {
      const { onClose, form } = abrir();
      fireEvent.change(within(form).getByRole("textbox", { name: "Nombre" }), { target: { value: "Arroz" } });
      h.viajar(4);
      expect(h.go).toHaveBeenCalledWith(1);
      h.viajar(5);
      expect(h.router).not.toHaveBeenCalled();
      fireEvent.click(within(screen.getByRole("dialog", { name: "Salir sin guardar" })).getByRole("button", { name: "Salir sin guardar" }));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(h.go).toHaveBeenCalledTimes(1);
    });

    it("una edición sin tocar: el atrás hace lo de siempre, y cerrar la pestaña no avisa", () => {
      const { onClose } = abrir(insumo(10, "Arroz", { seCuenta: true, puntoReorden: 7 }));
      expect(avisaAlCerrar()).toBe(false);
      h.viajar(4);
      expect(h.router).toHaveBeenCalledTimes(1);
      expect(h.go).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });
  });
});

describe("la ayuda del mínimo en el bulto con que se compra (7-dic)", () => {
  const paquete = (extra: Partial<Insumo> = {}) =>
    insumo(20, "Bolsas", {
      unidad: { id: 3, nombre: "Unidad", abreviatura: "und" },
      unidadMedidaId: 3,
      compraUnidad: "Paquete",
      compraContenido: 100,
      ...extra,
    });

  it("dice a cuánto equivale lo que se escribe, en vivo", () => {
    montarForm({ insumo: paquete() });
    const form = screen.getByRole("dialog", { name: "Editar insumo" });
    expect(within(form).queryByText(/^Equivale a/)).not.toBeInTheDocument();
    fireEvent.change(campoMinimo(form), { target: { value: "100" } });
    expect(within(form).getByText("Equivale a 1 paquete.")).toBeInTheDocument();
    fireEvent.change(campoMinimo(form), { target: { value: "30" } });
    expect(within(form).getByText("Equivale a menos de 1 paquete.")).toBeInTheDocument();
    fireEvent.change(campoMinimo(form), { target: { value: "250" } });
    expect(within(form).getByText("Equivale a 2,5 paquetes.")).toBeInTheDocument();
    fireEvent.change(campoMinimo(form), { target: { value: "" } });
    expect(within(form).queryByText(/^Equivale a/)).not.toBeInTheDocument();
  });

  it("con un insumo que se compra por kilo no agrega nada: la ficha queda como siempre", () => {
    montarForm({ insumo: insumo(10, "Arroz", { puntoReorden: 10 }) });
    const form = screen.getByRole("dialog", { name: "Editar insumo" });
    expect(within(form).queryByText(/^Equivale a/)).not.toBeInTheDocument();
  });
});
