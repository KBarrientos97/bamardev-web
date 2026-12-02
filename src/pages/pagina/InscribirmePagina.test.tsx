import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CursoPublico, GrupoPublico } from "../../lib/academia/tipos";

/**
 * Qué grupo llega elegido (28-nov): el de la dirección si se publica; sin
 * grupo, el primero con lugar; con uno que no está, se pasa a `/inscribirme`
 * y se avisa.
 */

vi.mock("../../lib/pagina/usePaginaPublica", () => ({
  usePaginaPublica: () => ({
    pagina: {
      nombre: "Horizonte",
      color: { clave: "INDIGO", hex: "#3B42A9" },
      destacado: { tipo: "WHATSAPP", url: "https://wa.me/59170000000" },
      botones: [],
      redes: [],
    },
    error: null,
  }),
}));

vi.mock("../../lib/academia/apiPublica", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/academia/apiPublica")>();
  return {
    ...real,
    apiAcademiaPublica: {
      cursos: vi.fn(),
      carnet: vi.fn(),
      preinscribir: vi.fn(),
      solicitud: vi.fn(),
      cancelarSolicitud: vi.fn(),
      estadoCuenta: vi.fn(),
      estadoQr: vi.fn(),
      cancelarQr: vi.fn(),
    },
  };
});

import { apiAcademiaPublica, ErrorPublico } from "../../lib/academia/apiPublica";
import InscribirmePagina from "./InscribirmePagina";

const grupo = (id: number, horaInicio: string, cuposLibres: number): GrupoPublico => ({
  id,
  sede: { id: 1, nombre: "Central" },
  dias: [1, 3, 5],
  horaInicio,
  horaFin: "23:00",
  fechaInicio: "2099-01-11",
  cuposLibres,
});

const curso = (grupos: GrupoPublico[]): CursoPublico => ({
  id: 1,
  nombre: "Tatuajes",
  descripcion: null,
  horasTotales: 0,
  fotoUrl: null,
  materias: ["M1"],
  desde: 500,
  grupos,
});

function Donde() {
  return <p data-testid="ruta">{useLocation().pathname}</p>;
}

async function montar(ruta: string) {
  render(
    <MemoryRouter initialEntries={[ruta]}>
      <Routes>
        <Route path="/p/:subdominio/inscribirme" element={<InscribirmePagina />} />
        <Route path="/p/:subdominio/inscribirme/:grupoId" element={<InscribirmePagina />} />
      </Routes>
      <Donde />
    </MemoryRouter>,
  );
}

const elegido = () => screen.getAllByRole("radio").find((r) => r.getAttribute("aria-checked") === "true")?.textContent;
const AVISO = /ya no recibe inscripciones. Revisá/;

describe("InscribirmePagina: el grupo de la dirección", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([curso([grupo(1, "08:00", 0), grupo(2, "10:00", 5), grupo(3, "15:00", 5)])]);
  });

  it("sin grupo, llega elegido el primero con lugar", async () => {
    await montar("/p/horizonte/inscribirme");
    await screen.findByText("¿A qué hora venís?", { selector: "h1" });
    expect(elegido()).toContain("10:00");
    expect(screen.queryByText(AVISO)).toBeNull();
  });

  it("con un grupo que se publica, ese", async () => {
    await montar("/p/horizonte/inscribirme/3");
    await screen.findByText("¿A qué hora venís?", { selector: "h1" });
    expect(elegido()).toContain("15:00");
    expect(screen.getByTestId("ruta").textContent).toBe("/p/horizonte/inscribirme/3");
  });

  it.each(["99", "abc"])("con uno que no está (%s), va a /inscribirme y lo avisa", async (id) => {
    await montar(`/p/horizonte/inscribirme/${id}`);
    await screen.findByText(AVISO);
    expect(screen.getByTestId("ruta").textContent).toBe("/p/horizonte/inscribirme");
    expect(elegido()).toContain("10:00");
  });

  it("sin ningún grupo, lo dice en vez de dar vueltas", async () => {
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([curso([])]);
    await montar("/p/horizonte/inscribirme/99");
    await screen.findByText("Por ahora no hay grupos con la inscripción abierta");
  });
});

describe("InscribirmePagina: completar es más fácil (28-nov)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([{ ...curso([grupo(2, "10:00", 5)]), pideFotos: false }]);
    vi.mocked(apiAcademiaPublica.carnet).mockResolvedValue({ nombre: null });
  });

  const siguiente = () => fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));

  async function hastaLosDatos() {
    await montar("/p/horizonte/inscribirme");
    await screen.findByText("¿A qué hora venís?", { selector: "h1" });
    siguiente();
    fireEvent.change(screen.getByLabelText("Carnet de identidad"), { target: { value: "1234567" } });
    siguiente();
    await screen.findByLabelText("Apellidos");
  }

  it("sin pedir fotos son 3 pasos, y «Siguiente» marca lo que falta", async () => {
    await hastaLosDatos();
    expect(screen.getByRole("progressbar", { name: "Paso 2 de 3: Tus datos" })).toBeTruthy();
    expect(screen.queryByText("Escribí tus apellidos.")).toBeNull();
    siguiente();
    expect(screen.getByText("Escribí tus apellidos.")).toBeTruthy();
    expect(screen.getByLabelText(/^Apellidos/).getAttribute("aria-invalid")).toBe("true");

    fireEvent.change(screen.getByLabelText(/^Apellidos/), { target: { value: "Rojas" } });
    fireEvent.change(screen.getByLabelText(/^Nombres/), { target: { value: "Ana" } });
    fireEvent.change(screen.getByLabelText(/^Fecha de nacimiento/), { target: { value: "05031999" } });
    fireEvent.change(screen.getByLabelText(/^WhatsApp/), { target: { value: "70000000" } });
    expect((screen.getByLabelText(/^Fecha de nacimiento/) as HTMLInputElement).value).toBe("05/03/1999");
    siguiente();
    // Del 2 se pasa al pago: sin el paso de las fotos.
    expect(screen.getByText("¿Cómo querés pagar?")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Paso 3 de 3: Pago" })).toBeTruthy();
  });

  it("al recargar vuelve lo escrito y el paso", async () => {
    await hastaLosDatos();
    fireEvent.change(screen.getByLabelText(/^Apellidos/), { target: { value: "Rojas" } });
    cleanup();
    await montar("/p/horizonte/inscribirme");
    expect(((await screen.findByLabelText(/^Apellidos/)) as HTMLInputElement).value).toBe("Rojas");
    expect((screen.getByLabelText("Carnet de identidad") as HTMLInputElement).value).toBe("1234567");
  });
});

describe("InscribirmePagina: hay que pagar para inscribirse (28-nov)", () => {
  const conPago = () => ({
    ...curso([
      {
        ...grupo(2, "10:00", 5),
        opciones: [
          { clave: "CUOTA" as const, titulo: "Pagar el primer mes", detalle: "", monto: 500, ahorro: null, planPagoId: 1 },
          { clave: "ADELANTO" as const, titulo: "Pagar una parte", detalle: "", monto: 100, montoMaximo: 1500, ahorro: null, planPagoId: 1 },
        ],
      },
    ]),
    pideFotos: false,
    pagoObligatorio: true,
  });

  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([conPago()]);
    vi.mocked(apiAcademiaPublica.carnet).mockResolvedValue({ nombre: "Ana" });
  });

  const tocar = (nombre: string | RegExp) => fireEvent.click(screen.getByRole("button", { name: nombre }));

  async function hastaElPago() {
    await montar("/p/horizonte/inscribirme");
    await screen.findByText("¿A qué hora venís?", { selector: "h1" });
    tocar("Siguiente");
    fireEvent.change(screen.getByLabelText("Carnet de identidad"), { target: { value: "1234567" } });
    tocar("Siguiente");
    // A un estudiante conocido el carnet lo deja directo en el pago.
    await screen.findByText("Reservá tu cupo", { selector: "h1" });
    // Sin casilla: la privacidad se acepta al mandar, y se avisa con su enlace.
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.getByRole("link", { name: "política de privacidad" })).toBeTruthy();
  }

  const QR = { monto: 100, etiqueta: "Adelanto", venceEn: "2099-01-01T00:00:00.000Z", imagenQr: "data:image/png;base64,AAAA" };

  it("un solo paso: elige la reserva y sale el QR; al pagar queda inscrito", async () => {
    vi.mocked(apiAcademiaPublica.preinscribir).mockResolvedValue({
      ok: true,
      grupo: { nombre: "g", sede: "Central", fechaInicio: "2099-01-11", direccion: null },
      token: null,
      requierePago: true,
      solicitud: "abcdefghij123456",
      qr: QR,
    });
    vi.mocked(apiAcademiaPublica.solicitud).mockResolvedValue({ estado: "ESPERANDO", venceEn: QR.venceEn });
    await hastaElPago();
    // La reserva viene elegida: es lo más barato.
    expect(elegido()).toContain("Reserva");
    tocar(/Pagar con QR/);
    await screen.findByRole("link", { name: /Guardar el QR/ });
    expect(vi.mocked(apiAcademiaPublica.preinscribir).mock.calls[0][1]).toMatchObject({ opcion: "ADELANTO", planPagoId: 1, conocido: true });

    // Recargar la pestaña vuelve al QR, y el banco ya confirmó.
    cleanup();
    vi.mocked(apiAcademiaPublica.solicitud).mockResolvedValue({ estado: "PAGADO", monto: 100, etiqueta: "Adelanto", token: "tok1234567890" });
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({ pago: { enRevision: null } } as never);
    await montar("/p/horizonte/inscribirme");
    await screen.findByText(/Quedaste inscrito/);
    // Y se le recuerda cómo completar: el resto del primer mes o del curso.
    expect(screen.getByRole("heading", { name: "¡Tu cupo está reservado, Ana!" })).toBeTruthy();
    expect(screen.getByText("El primer mes").parentElement?.textContent).toContain("Bs 400");
    expect(screen.getByRole("link", { name: "Ver mi estado de cuenta" }).getAttribute("href")).toContain("/pagar/tok1234567890");
  });

  /** El carnet ya estaba anotado en el grupo: el servidor contesta su cuenta. */
  async function yaAnotado(pago: Record<string, unknown>) {
    vi.mocked(apiAcademiaPublica.preinscribir).mockResolvedValue({
      ok: true,
      grupo: { nombre: "g", sede: "Central", fechaInicio: "2099-01-11", direccion: null },
      token: "tok1234567890",
    });
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({
      instituto: { nombre: "Horizonte" },
      grupo: { sede: "Central" },
      qr: null,
      pago: { modo: "AUTOMATIZADO", grupoLleno: false, enRevision: null, opciones: conPago().grupos[0].opciones, ...pago },
    } as never);
    vi.mocked(apiAcademiaPublica.estadoQr).mockResolvedValue({ estado: "ESPERANDO", venceEn: QR.venceEn });
    await hastaElPago();
    tocar(/Pagar con QR/);
  }

  /** El preinscrito: el servidor manda el QR y el enlace de su cuenta. */
  async function preinscrito() {
    vi.mocked(apiAcademiaPublica.preinscribir).mockResolvedValue({
      ok: true,
      grupo: { nombre: "g", sede: "Central", fechaInicio: "2099-01-11", direccion: null },
      token: "tok1234567890",
      requierePago: true,
      qr: QR,
    });
    vi.mocked(apiAcademiaPublica.estadoQr).mockResolvedValue({ estado: "ESPERANDO", venceEn: QR.venceEn });
    await hastaElPago();
    tocar(/Pagar con QR/);
    await screen.findByRole("link", { name: /Guardar el QR/ });
  }

  it("el preinscrito ve el mismo QR, y «Elegir otra cosa» vuelve al pago sin decirle «¡Listo!»", async () => {
    vi.mocked(apiAcademiaPublica.cancelarQr).mockResolvedValue({ ok: true });
    await preinscrito();
    expect(screen.getByRole("img", { name: "QR para pagar Bs 100" })).toBeTruthy();
    tocar("Elegir otra cosa para pagar");
    await screen.findByText("Reservá tu cupo", { selector: "h1" });
    expect(apiAcademiaPublica.cancelarQr).toHaveBeenCalledWith("horizonte", "tok1234567890");
    expect(screen.queryByText(/¡Listo|Quedaste|Ya estás inscrito/)).toBeNull();
  });

  it("el preinscrito paga y queda inscrito en esa misma pantalla", async () => {
    await preinscrito();
    vi.mocked(apiAcademiaPublica.estadoQr).mockResolvedValue({ estado: "ACREDITADO", monto: 100, etiqueta: "Adelanto" });
    cleanup();
    await montar("/p/horizonte/inscribirme");
    expect(await screen.findByRole("heading", { name: "¡Tu cupo está reservado, Ana!" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ver mi estado de cuenta" }).getAttribute("href")).toContain("/pagar/tok1234567890");
  });

  it("si al cancelar resulta que ya pagó, no vuelve a ofrecerle pagar", async () => {
    vi.mocked(apiAcademiaPublica.cancelarQr).mockResolvedValue({ ok: true, pagado: true });
    await preinscrito();
    await act(async () => tocar("Elegir otra cosa para pagar"));
    expect(screen.getByRole("link", { name: /Guardar el QR/ })).toBeTruthy();
    expect(screen.queryByText("Reservá tu cupo")).toBeNull();
  });

  it("sin QR por un pago en revisión, no dice «¡Listo!» ni que quedó inscrito", async () => {
    await yaAnotado({ estado: "PREINSCRITA", opciones: [], enRevision: { monto: 100, etiqueta: "Adelanto", enviadoEn: "2099-01-01", viaBanco: true } });
    expect(await screen.findByRole("heading", { name: "Estamos revisando tu pago, Ana" })).toBeTruthy();
    expect(screen.queryByText(/¡Listo|Quedaste preinscrito/)).toBeNull();
  });

  it("si ya está inscrito se lo dice, sin hablar de preinscripción", async () => {
    await yaAnotado({ estado: "ACTIVA" });
    expect(await screen.findByRole("heading", { name: "Ya estás inscrito, Ana" })).toBeTruthy();
    expect(screen.queryByText(/Quedaste preinscrito/)).toBeNull();
    expect(screen.queryByText(/Cuando estés inscrito/)).toBeNull();
  });

  const conDescuento = () => ({
    ...conPago(),
    materias: ["Modulo 1: Fundamentos", "Modulo 2: Sombreado", "Modulo 3: Perfeccionamiento"],
    precioModulo: 500,
    grupos: [
      {
        ...conPago().grupos[0],
        opciones: [
          { clave: "COMPLETO" as const, titulo: "", detalle: "", monto: 1300, ahorro: 200, planPagoId: 2 },
          ...conPago().grupos[0].opciones!,
        ],
      },
    ],
  });

  it("el conocido pasa directo al pago, y con «No soy yo» vuelve al carnet", async () => {
    await hastaElPago();
    expect(screen.getByText("Hola, Ana")).toBeTruthy();
    expect(apiAcademiaPublica.carnet).toHaveBeenCalledTimes(1);
    tocar("No soy yo");
    expect((screen.getByLabelText("Carnet de identidad") as HTMLInputElement).value).toBe("");
    expect(screen.queryByText(/ya tenemos tus datos/)).toBeNull();
  });

  it("al poner el carnet, el ya inscrito va directo a sus cuotas", async () => {
    vi.mocked(apiAcademiaPublica.carnet).mockResolvedValue({ nombre: "Ana", tokenInscrito: "tok1234567890" });
    await montar("/p/horizonte/inscribirme");
    await screen.findByText("¿A qué hora venís?", { selector: "h1" });
    tocar("Siguiente");
    fireEvent.change(screen.getByLabelText("Carnet de identidad"), { target: { value: "1234567" } });
    tocar("Siguiente");
    expect(await screen.findByRole("heading", { name: "Ya estás inscrito, Ana" })).toBeTruthy();
    expect(vi.mocked(apiAcademiaPublica.carnet).mock.calls[0][1]).toMatchObject({ ci: "1234567", grupoId: 2 });
    expect(screen.getByRole("link", { name: "Ir a mis cuotas" }).getAttribute("href")).toContain("/pagar/tok1234567890");
    expect(screen.queryByRole("button", { name: "Siguiente" })).toBeNull();
    expect(apiAcademiaPublica.preinscribir).not.toHaveBeenCalled();
    // Con otro carnet se vuelve a preguntar.
    tocar("Usar otro carnet");
    expect((screen.getByLabelText("Carnet de identidad") as HTMLInputElement).value).toBe("");
  });

  it("si cambia de horario, al estudiante se le revisa el carnet de nuevo", async () => {
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([
      { ...conPago(), grupos: [conPago().grupos[0], { ...conPago().grupos[0], ...grupo(3, "15:00", 5) }] },
    ]);
    await hastaElPago();
    tocar("Atrás");
    tocar("Atrás");
    fireEvent.click(screen.getByRole("radio", { name: /15:00/ }));
    vi.mocked(apiAcademiaPublica.carnet).mockResolvedValue({ nombre: "Ana", tokenInscrito: "tok1234567890" });
    tocar("Siguiente");
    tocar("Siguiente");
    expect(await screen.findByRole("link", { name: "Ir a mis cuotas" })).toBeTruthy();
    expect(vi.mocked(apiAcademiaPublica.carnet).mock.calls.at(-1)![1]).toMatchObject({ grupoId: 3 });
  });

  it("dice cómo se completa la reserva, sin hacer elegir un plan", async () => {
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([conDescuento()]);
    await hastaElPago();
    expect(screen.getByText("El primer mes").parentElement?.textContent).toContain("Bs 400");
    expect(screen.getByText("O todo el curso").parentElement?.textContent).toContain("Bs 1.200");
    expect(screen.getByText("Con descuento, antes del 11 ene")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    // Eligiendo otra cosa, el detalle de la reserva se va y cambia el botón.
    fireEvent.click(screen.getByRole("radio", { name: /Todo el curso/ }));
    expect(screen.queryByText("O todo el curso")).toBeNull();
    expect(screen.getByRole("button", { name: "Pagar con QR · Bs 1.300" })).toBeTruthy();
  });

  /** Drick, enero de 2027: Mes a mes (3 × 600), Modular (800 + 600, el 3.º gratis) y Todo el curso (1.300). */
  const conModular = () => ({
    ...conPago(),
    materias: ["Modulo 1: Fundamentos", "Modulo 2: Sombreado", "Modulo 3: Perfeccionamiento"],
    planes: [
      { id: 1, nombre: "Mes a mes", generado: "MES_A_MES" as const },
      { id: 2, nombre: "Pago completo", generado: "COMPLETO" as const },
      { id: 4, nombre: "Modular", generado: null },
    ],
    grupos: [
      {
        ...conPago().grupos[0],
        opciones: [
          { clave: "COMPLETO" as const, titulo: "", detalle: "", monto: 1300, ahorro: 500, planPagoId: 2, plan: { nombre: "Pago completo", pagos: [1300], gratis: 0, total: 1300 } },
          { clave: "CUOTA" as const, titulo: "", detalle: "", monto: 600, ahorro: null, planPagoId: 1, plan: { nombre: "Mes a mes", pagos: [600, 600, 600], gratis: 0, total: 1800 } },
          { clave: "PLAN:4" as const, titulo: "Pagar el primer pago de Modular", detalle: "", monto: 800, ahorro: 400, planPagoId: 4, plan: { nombre: "Modular", pagos: [800, 600], gratis: 1, total: 1400 } },
          { clave: "ADELANTO" as const, titulo: "", detalle: "", monto: 100, montoMaximo: 1800, ahorro: null, planPagoId: 1 },
        ],
      },
    ],
  });

  it("con varios planes se ven todos, cada uno como en la hoja de precios (3-dic)", async () => {
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([conModular()]);
    await hastaElPago();
    // La lista: el Mes a mes, el Modular y todo el curso, con sus pagos y su total.
    expect(screen.getByRole("radio", { name: /Primer mes/ }).textContent).toContain("Son 3 pagos de Bs 600, uno por mes");
    const modular = screen.getByRole("radio", { name: /Primer pago · Modular/ });
    expect(modular.textContent).toContain("Bs 800 + Bs 600 + gratis · total Bs 1.400");
    expect(modular.textContent).toContain("ahorrás Bs 400");
    expect(screen.getByRole("radio", { name: /Todo el curso/ }).textContent).toContain("Bs 1.300");
    // Y el recuadro de la reserva dice cómo completar con cada uno.
    expect(screen.getByText("El primer mes").parentElement?.textContent).toContain("Bs 500");
    expect(screen.getByText("El primer pago del Modular").parentElement?.textContent).toContain("Bs 700");
    expect(screen.getByText("O todo el curso").parentElement?.textContent).toContain("Bs 1.200");
    // «¿Cómo funciona?» lista los planes del grupo.
    fireEvent.click(screen.getByRole("button", { name: /Cómo funciona/ }));
    const info = screen.getByRole("dialog").textContent;
    expect(info).toContain("Mes a mes: 3 × Bs 600 = Bs 1.800");
    expect(info).toContain("Modular: Bs 800 + Bs 600 + gratis = Bs 1.400 (ahorrás Bs 400)");
    expect(info).toContain("Todo junto: Bs 1.300 (ahorrás Bs 500)");
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("elegir el Modular paga su primer pago y se inscribe con ese plan", async () => {
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([conModular()]);
    vi.mocked(apiAcademiaPublica.preinscribir).mockResolvedValue({
      ok: true,
      grupo: { nombre: "g", sede: "Central", fechaInicio: "2099-01-11", direccion: null },
      token: null,
      requierePago: true,
      solicitud: "abcdefghij123456",
      qr: { monto: 800, etiqueta: "Primer pago", venceEn: "2099-01-01T00:00:00.000Z", imagenQr: "data:image/png;base64,AAAA" },
    });
    await hastaElPago();
    fireEvent.click(screen.getByRole("radio", { name: /Primer pago · Modular/ }));
    tocar("Pagar con QR · Bs 800");
    await screen.findByRole("link", { name: /Guardar el QR/ });
    expect(vi.mocked(apiAcademiaPublica.preinscribir).mock.calls[0][1]).toMatchObject({ opcion: "PLAN:4", planPagoId: 4 });
  });

  it("la primera pantalla va corta y el detalle sale en los botones de información", async () => {
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([conDescuento()]);
    await montar("/p/horizonte/inscribirme");
    await screen.findByText("¿A qué hora venís?", { selector: "h1" });
    expect(screen.getByText(/reservás con/).textContent).toBe("3 meses · reservás con Bs 100");
    expect(screen.getByText("Lu·Mi·Vi")).toBeTruthy();
    expect(screen.getByText("Elegí la hora:")).toBeTruthy();
    expect(screen.getByText("Mañana")).toBeTruthy();
    // Con una sola sede no se la nombra, y los módulos no están a la vista.
    expect(screen.queryByText(/Sede Central/)).toBeNull();
    expect(screen.queryByText("Sombreado")).toBeNull();

    tocar("Info");
    const info = screen.getByRole("dialog").textContent;
    expect(info).toContain("Sombreado");
    expect(info).toContain("Sede Central");
    expect(info).toContain("Asegurá tu lugar con Bs 100");
    expect(info).toContain("3 × Bs 500 = Bs 1.500");
    expect(info).toContain("Bs 1.300 (ahorrás Bs 200)");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    tocar("Info");
    tocar("Entendido");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("avisa los lugares sólo cuando quedan 5 o menos", async () => {
    const c = conPago();
    const g = (id: number, hora: string, libres: number) => ({ ...c.grupos[0], id, horaInicio: hora, cuposLibres: libres });
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([
      { ...c, grupos: [g(1, "08:00", 6), g(2, "10:00", 5), g(3, "15:00", 2), g(4, "17:00", 1), g(5, "19:00", 0)] },
    ]);
    await montar("/p/horizonte/inscribirme");
    await screen.findByText("¿A qué hora venís?", { selector: "h1" });
    const hora = (h: string) => screen.getByRole("radio", { name: new RegExp(`^${h}`) });
    expect(hora("08:00").textContent).toBe("08:00a 23:00");
    expect(hora("10:00").textContent).toContain("Quedan 5");
    expect(hora("15:00").textContent).toContain("Quedan 2");
    expect(hora("17:00").textContent).toContain("Último cupo");
    expect(hora("19:00").textContent).toContain("Lleno");
    // Con el grupo lleno no se puede elegir.
    fireEvent.click(hora("19:00"));
    expect(elegido()).toContain("08:00");
  });

  it("con varias fechas se elige la fecha y abajo salen sólo sus horas", async () => {
    const c = conPago();
    const g = (id: number, fechaInicio: string, hora: string, libres = 9) => ({ ...c.grupos[0], id, fechaInicio, horaInicio: hora, cuposLibres: libres });
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([
      {
        ...c,
        grupos: [g(1, "2099-01-11", "08:00"), g(2, "2099-01-11", "15:00"), g(3, "2099-02-08", "10:00"), g(4, "2099-02-08", "15:00"), g(5, "2099-03-08", "08:00", 0)],
      },
    ]);
    await montar("/p/horizonte/inscribirme");
    await screen.findByText("¿Cuándo empezás?", { selector: "h1" });
    const horas = () => screen.getAllByRole("radio").map((r) => r.textContent?.slice(0, 5));
    const fecha = (nombre: RegExp) => screen.getByRole("button", { name: nombre });
    expect(horas()).toEqual(["08:00", "15:00"]);
    expect(fecha(/11 de enero/).getAttribute("aria-pressed")).toBe("true");

    // Se conserva la hora si la otra fecha la tiene.
    fireEvent.click(screen.getByRole("radio", { name: /^15:00/ }));
    fireEvent.click(fecha(/8 de febrero/));
    expect(horas()).toEqual(["10:00", "15:00"]);
    expect(elegido()).toContain("15:00");

    // Una fecha llena se puede mirar, pero no deja seguir.
    fireEvent.click(fecha(/8 de marzo.*lleno/));
    expect(horas()).toEqual(["08:00"]);
    tocar("Siguiente");
    expect(screen.getByRole("alert").textContent).toContain("lleno");
  });

  it("con dos sedes sí dice en cuál es cada horario", async () => {
    const c = conPago();
    vi.mocked(apiAcademiaPublica.cursos).mockResolvedValue([
      { ...c, grupos: [c.grupos[0], { ...grupo(3, "15:00", 5), sede: { id: 2, nombre: "Norte" } }] },
    ]);
    await montar("/p/horizonte/inscribirme");
    await screen.findByText("¿A qué hora venís?", { selector: "h1" });
    // Mismo día y fecha en dos sedes: una ficha por cada una.
    expect(screen.getByText(/Sede Central/)).toBeTruthy();
    expect(screen.getByText(/Sede Norte/)).toBeTruthy();
  });

  it("el anti-robot no se ve: el botón espera la verificación y sigue solo", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "0xCLAVE_PUBLICA");
    let widget: Parameters<NonNullable<Window["turnstile"]>["render"]>[1] | undefined;
    window.turnstile = {
      render: vi.fn((_caja, o) => {
        widget = o;
        return "w1";
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };
    try {
      await montar("/p/horizonte/inscribirme");
      await screen.findByText("¿A qué hora venís?", { selector: "h1" });
      tocar("Siguiente");
      await act(async () => {});
      expect(widget?.appearance).toBe("interaction-only");
      fireEvent.change(screen.getByLabelText("Carnet de identidad"), { target: { value: "1234567" } });
      tocar("Siguiente");
      expect(screen.getByRole("button", { name: "Verificando…" })).toBeTruthy();
      expect(apiAcademiaPublica.carnet).not.toHaveBeenCalled();

      // Cloudflare duda: recién ahí se pide tildar.
      act(() => widget!["before-interactive-callback"]!());
      expect(screen.getByText(/Tildá el recuadro/)).toBeTruthy();
      await act(async () => widget!.callback!("tok-1"));
      await screen.findByText("Reservá tu cupo", { selector: "h1" });
      expect(vi.mocked(apiAcademiaPublica.carnet).mock.calls[0][1]).toMatchObject({ captcha: "tok-1" });
    } finally {
      vi.unstubAllEnvs();
      delete window.turnstile;
    }
  });

  it("si el banco no genera el QR ofrece WhatsApp", async () => {
    vi.mocked(apiAcademiaPublica.preinscribir).mockRejectedValue(
      new ErrorPublico("No pudimos generar el QR para pagar. Escribinos por WhatsApp para inscribirte.", 409, "QR_NO_GENERADO"),
    );
    await hastaElPago();
    tocar(/Pagar con QR/);
    const a = await screen.findByRole("link", { name: "Escribirnos por WhatsApp" });
    expect(decodeURIComponent(a.getAttribute("href")!)).toContain("No me salió el QR");
  });
});
