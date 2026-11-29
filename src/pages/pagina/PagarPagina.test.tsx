import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EstadoCuentaPublico, PagoPublico } from "../../lib/academia/tipos";

/**
 * P6 · Pagar: el estado de cuenta del enlace que manda la recepción (o al que
 * se llega con el carnet, M5). Lo próximo a pagar, qué se puede pagar y cómo
 * (QR fijo con comprobante, o «pagá en la academia»), y nada de carnet,
 * teléfono ni apellidos.
 */

vi.mock("../../lib/pagina/usePaginaPublica", () => ({
  usePaginaPublica: () => ({ pagina: { nombre: "CCTP Horizonte", color: { clave: "INDIGO", hex: "#3B42A9" } }, error: null }),
}));

vi.mock("../../lib/academia/apiPublica", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/academia/apiPublica")>();
  return { ...real, apiAcademiaPublica: { estadoCuenta: vi.fn(), subirComprobante: vi.fn(), pedirQr: vi.fn(), estadoQr: vi.fn(), cancelarQr: vi.fn() } };
});

// El canvas no existe en jsdom: la foto "achicada" es el mismo archivo.
vi.mock("../../lib/academia/fotos", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../lib/academia/fotos")>();
  return { ...real, prepararFoto: vi.fn(async (f: File) => new Blob([f], { type: "image/webp" })) };
});

// Armar la imagen del comprobante necesita un navegador de verdad: acá sólo se
// comprueba qué comprobante se pide bajar y con qué nombre.
vi.mock("../../lib/compartirTicket", () => ({ descargarComoImagen: vi.fn(async () => true) }));

import { apiAcademiaPublica, ErrorPublico } from "../../lib/academia/apiPublica";
import { descargarComoImagen } from "../../lib/compartirTicket";
import PagarPagina from "./PagarPagina";

const PAGO: PagoPublico = {
  estado: "ACTIVA",
  modo: "FIJO",
  grupoLleno: false,
  opciones: [
    { clave: "CUOTA", titulo: "Pagar M2 · Degradados", detalle: "La próxima cuota", monto: 500, ahorro: null, etiqueta: "M2 · Degradados", vence: "2026-10-10" },
  ],
  enRevision: null,
  rechazado: null,
};

const ESTADO: EstadoCuentaPublico = {
  instituto: { nombre: "CCTP Horizonte", logoUrl: null, telefono: "70000000" },
  alumno: { nombres: "Camila" },
  curso: "Barbería",
  grupo: { nombre: "L-M-V 09:00", sede: "Central" },
  cuotas: [
    { concepto: "M1 · Corte clásico", monto: 500, pagado: 500, saldo: 0, vence: "2026-09-10", vencida: false, estado: "PAGADA" },
    { concepto: "M2 · Degradados", monto: 500, pagado: 0, saldo: 500, vence: "2026-10-10", vencida: true, estado: "PENDIENTE" },
  ],
  proxima: { concepto: "M2 · Degradados", saldo: 500, vence: "2026-10-10", vencida: true },
  saldoTotal: 500,
  qr: { tipo: "FIJO", imagenUrl: "https://cdn.test/qr.png" },
  pago: PAGO,
};

/** Una preinscripción: todavía sin cuotas, con el completo y el primer mes. */
const PREINSCRITO: EstadoCuentaPublico = {
  ...ESTADO,
  cuotas: [],
  proxima: null,
  saldoTotal: 0,
  pago: {
    ...PAGO,
    estado: "PREINSCRITA",
    opciones: [
      { clave: "COMPLETO", titulo: "Pagar el curso completo", detalle: "Ahorrás Bs 150 contra pagar mes a mes", monto: 1350, ahorro: 150, etiqueta: "Pago completo", vence: null },
      { clave: "CUOTA", titulo: "Pagar el primer mes", detalle: "Es lo que asegura tu cupo", monto: 500, ahorro: null, etiqueta: "Primer mes", vence: null },
    ],
  },
};

async function montar() {
  render(
    <MemoryRouter initialEntries={["/p/horizonte/pagar/K7Q2abcdef"]}>
      <Routes>
        <Route path="/p/:subdominio/pagar/:token" element={<PagarPagina />} />
      </Routes>
    </MemoryRouter>,
  );
  await act(async () => {});
}

beforeEach(() => vi.clearAllMocks());

describe("P6 · Pagar", () => {
  it("saluda, dice cuánto y cuándo venció, y muestra el QR fijo del instituto", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(ESTADO);
    await montar();
    expect(apiAcademiaPublica.estadoCuenta).toHaveBeenCalledWith("horizonte", "K7Q2abcdef");
    expect(screen.getByRole("heading", { name: "Hola, Camila" })).toBeInTheDocument();
    expect(screen.getByText("Venció el 10-oct")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /QR de CCTP Horizonte/ })).toHaveAttribute("src", "https://cdn.test/qr.png");
    expect(screen.getByRole("region", { name: "Tu estado de cuenta" })).toHaveTextContent("Pagado");
  });

  it("sin QR configurado, pagá en el instituto", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({ ...ESTADO, qr: null, pago: { ...PAGO, modo: "NINGUNO" } });
    await montar();
    expect(screen.getByText("Pagá en el instituto")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /enviar comprobante/ })).not.toBeInTheDocument();
  });

  it("un enlace que no existe no muestra nada del estudiante", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockRejectedValue(new ErrorPublico("No existe", 404));
    await montar();
    expect(screen.getByText("Este enlace no existe o ya no está activo")).toBeInTheDocument();
  });
});

describe("M5 · Pagar desde la página", () => {
  it("una preinscripción no se dice «al día»: es donde paga para asegurar su lugar", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(PREINSCRITO);
    await montar();
    expect(screen.queryByText(/Estás al día/)).not.toBeInTheDocument();
    expect(screen.getByText(/Estás preinscrito/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Tu estado de cuenta" })).not.toBeInTheDocument();
    // Las dos formas con el monto que calculó el servidor.
    expect(screen.getByRole("radio", { name: /Pagar el curso completo.*Bs 1\.350/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Pagar el primer mes.*Bs 500/ })).not.toBeChecked();
    expect(screen.getByText("Ahorrás Bs 150", { selector: "span" })).toBeInTheDocument();
  });

  it("el QR pide el monto de lo que eligió, y el comprobante se manda con ESA opción (el monto no viaja)", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(PREINSCRITO);
    vi.mocked(apiAcademiaPublica.subirComprobante).mockResolvedValue({ ok: true, monto: 500, etiqueta: "Primer mes" });
    await montar();
    fireEvent.click(screen.getByRole("radio", { name: /Pagar el primer mes/ }));
    expect(screen.getByText(/y pagá Bs 500$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ya pagué Bs 500/ })).toBeInTheDocument();

    const archivo = new File(["x"], "captura.png", { type: "image/png" });
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Foto o captura del comprobante"), { target: { files: [archivo] } });
    });
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({
      ...PREINSCRITO,
      pago: { ...PREINSCRITO.pago, enRevision: { monto: 500, etiqueta: "Primer mes", enviadoEn: "2026-11-03T12:00:00Z" } },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Ya pagué Bs 500/ }));
    });
    expect(apiAcademiaPublica.subirComprobante).toHaveBeenCalledTimes(1);
    const [sub, token, cuerpo, foto] = vi.mocked(apiAcademiaPublica.subirComprobante).mock.calls[0];
    expect([sub, token]).toEqual(["horizonte", "K7Q2abcdef"]);
    expect(cuerpo).toEqual({ opcion: "CUOTA" });
    expect(foto).toBeInstanceOf(Blob);
    // La página pide el estado de nuevo y ahora dice que lo están revisando.
    expect(apiAcademiaPublica.estadoCuenta).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Recibimos tu comprobante")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /enviar comprobante/ })).not.toBeInTheDocument();
  });

  it("una parte para asegurar el cupo: el estudiante elige cuánto, del mínimo al total (04-nov)", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({
      ...PREINSCRITO,
      pago: {
        ...PREINSCRITO.pago,
        opciones: [
          ...PREINSCRITO.pago.opciones,
          { clave: "ADELANTO", titulo: "Pagar una parte para asegurar mi cupo", detalle: "Elegís cuánto", monto: 300, montoMaximo: 1500, ahorro: null, etiqueta: "Adelanto", vence: null },
        ],
      },
    });
    vi.mocked(apiAcademiaPublica.subirComprobante).mockResolvedValue({ ok: true, monto: 700, etiqueta: "Adelanto" });
    await montar();
    fireEvent.click(screen.getByRole("radio", { name: /Pagar una parte.*desde Bs 300/ }));
    const campo = screen.getByLabelText("Cuánto vas a pagar");
    // Arranca en el mínimo.
    expect(screen.getByRole("button", { name: /Ya pagué Bs 300/ })).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: "100" } });
    expect(screen.getByText(/Elegí un monto de Bs 300 a Bs 1\.500/)).toBeInTheDocument();
    fireEvent.change(campo, { target: { value: "700" } });
    expect(screen.getByText(/y pagá Bs 700$/)).toBeInTheDocument();
    const archivo = new File(["x"], "captura.png", { type: "image/png" });
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Foto o captura del comprobante"), { target: { files: [archivo] } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Ya pagué Bs 700/ }));
    });
    expect(vi.mocked(apiAcademiaPublica.subirComprobante).mock.calls[0][2]).toEqual({ opcion: "ADELANTO", monto: 700 });
  });

  it("sin la foto no se manda nada", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(PREINSCRITO);
    await montar();
    fireEvent.click(screen.getByRole("button", { name: /Ya pagué Bs 1\.350/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Subí la foto o la captura de tu comprobante");
    expect(apiAcademiaPublica.subirComprobante).not.toHaveBeenCalled();
  });

  it("un rechazo del servidor se muestra y deja volver a intentar", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(PREINSCRITO);
    vi.mocked(apiAcademiaPublica.subirComprobante).mockRejectedValue(new ErrorPublico("El comprobante tiene que ser PNG, JPG o WebP", 400, "COMPROBANTE_INVALIDO"));
    await montar();
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Foto o captura del comprobante"), { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /enviar comprobante/ }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("tiene que ser PNG, JPG o WebP");
    expect(screen.getByRole("button", { name: /enviar comprobante/ })).toBeEnabled();
  });

  it("con el comprobante en revisión no se ofrece pagar otra vez", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({
      ...ESTADO,
      pago: { ...PAGO, enRevision: { monto: 500, etiqueta: "M2 · Degradados", enviadoEn: "2026-11-03T12:00:00Z" } },
    });
    await montar();
    expect(screen.getByText("Recibimos tu comprobante")).toBeInTheDocument();
    expect(screen.getByText(/M2 · Degradados · Bs 500/)).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /QR de/ })).not.toBeInTheDocument();
  });

  it("si lo rechazaron, dice por qué, que la deuda sigue y deja subir otro", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({
      ...ESTADO,
      pago: { ...PAGO, rechazado: { motivo: "No vemos el pago en la cuenta del instituto", monto: 500, etiqueta: "M2 · Degradados", en: "2026-11-03T12:00:00Z" } },
    });
    await montar();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos confirmar tu último comprobante");
    expect(screen.getByRole("alert")).toHaveTextContent("No vemos el pago en la cuenta del instituto");
    expect(screen.getByRole("button", { name: /enviar comprobante/ })).toBeInTheDocument();
  });

  it("sin QR, una preinscripción queda preinscrita y paga en la academia (con los montos)", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({ ...PREINSCRITO, qr: null, pago: { ...PREINSCRITO.pago, modo: "NINGUNO" } });
    await montar();
    expect(screen.getByText("Quedaste preinscrito; pagá en la academia")).toBeInTheDocument();
    expect(screen.getByText("Bs 1.350")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /enviar comprobante/ })).not.toBeInTheDocument();
  });

  it("con el grupo lleno una preinscripción no puede pagar: se comunica con la academia", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({ ...PREINSCRITO, pago: { ...PREINSCRITO.pago, grupoLleno: true, opciones: [] } });
    await montar();
    expect(screen.getByText("El grupo está lleno, comunicate con la academia")).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /QR de/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /WhatsApp/ })[0]).toHaveAttribute("href", "https://wa.me/59170000000");
  });
});


describe("QR del banco (PLAN-QR-AUTOMATICO): el pago se acredita solo", () => {
  const AUTOMATIZADO: EstadoCuentaPublico = {
    ...PREINSCRITO,
    qr: null,
    pago: { ...PREINSCRITO.pago, modo: "AUTOMATIZADO", esperando: null },
  };
  const QR = { monto: 500, etiqueta: "Primer mes", venceEn: "2099-01-01T00:00:00Z", imagenQr: "data:image/png;base64,AAAA" };

  afterEach(() => vi.useRealTimers());

  async function pedirElPrimerMes() {
    fireEvent.click(screen.getByRole("radio", { name: /Pagar el primer mes/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Pagar con QR/ }));
    });
  }

  it("no ofrece subir comprobante ni muestra un QR fijo: ofrece pagar con el QR del banco", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
    await montar();
    expect(screen.getByRole("button", { name: /Pagar con QR/ })).toBeInTheDocument();
    expect(screen.queryByLabelText("Foto o captura del comprobante")).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /QR de CCTP Horizonte/ })).not.toBeInTheDocument();
  });

  it("pide el QR con la opción elegida (el monto no viaja) y lo muestra con su cuenta regresiva", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
    vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
    await montar();
    await pedirElPrimerMes();
    expect(apiAcademiaPublica.pedirQr).toHaveBeenCalledWith("horizonte", "K7Q2abcdef", { opcion: "CUOTA" });
    expect(screen.getByRole("img", { name: /QR para pagar Bs 500/ })).toHaveAttribute("src", QR.imagenQr);
    expect(screen.getByRole("status")).toHaveTextContent(/Esperando tu pago/);
  });

  it("recargar la página con un QR abierto lo vuelve a mostrar sin pedir otro", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({
      ...AUTOMATIZADO,
      pago: { ...AUTOMATIZADO.pago, esperando: { opcion: "CUOTA", ...QR } },
    });
    await montar();
    expect(apiAcademiaPublica.pedirQr).not.toHaveBeenCalled();
    expect(screen.getByRole("img", { name: /QR para pagar Bs 500/ })).toBeInTheDocument();
    // Y vuelve a abrirse en la ventana grande: era lo que estaba haciendo.
    expect(screen.getByRole("dialog", { name: "Pagar con QR" })).toBeInTheDocument();
  });

  describe("la ventana grande del QR (24-nov)", () => {
    it("al pedir el QR se abre una ventana con el monto, el QR y la espera, y traba el scroll de atrás", async () => {
      vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
      vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
      await montar();
      await pedirElPrimerMes();
      const ventana = screen.getByRole("dialog", { name: "Pagar con QR" });
      expect(ventana).toHaveTextContent("Bs 500");
      expect(ventana).toHaveTextContent("Primer mes");
      expect(within(ventana).getByRole("img", { name: /QR para pagar Bs 500/ })).toHaveAttribute("src", QR.imagenQr);
      expect(within(ventana).getByRole("status")).toHaveTextContent(/Esperando tu pago/);
      expect(within(ventana).getByRole("link", { name: /Descargar el QR/ })).toBeInTheDocument();
      expect(document.body.style.overflow).toBe("hidden");
      // Un solo QR a la vista: el de la tarjeta de atrás no se repite.
      expect(screen.getAllByRole("img", { name: /QR para pagar Bs 500/ })).toHaveLength(1);
    });

    it("«Cerrar» deja la tarjeta con el QR chico, «Ver el QR en grande» la vuelve a abrir y Escape la cierra", async () => {
      vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
      vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
      await montar();
      await pedirElPrimerMes();
      fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.body.style.overflow).not.toBe("hidden");
      expect(screen.getByRole("img", { name: /QR para pagar Bs 500/ })).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent(/Esperando tu pago/);

      fireEvent.click(screen.getByRole("button", { name: "Ver el QR en grande" }));
      expect(screen.getByRole("dialog", { name: "Pagar con QR" })).toBeInTheDocument();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("el pago entra con la ventana abierta: la misma ventana dice «¡Pago recibido!» y el botón vuelve a la cuenta", async () => {
      vi.useFakeTimers();
      vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
      vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
      vi.mocked(apiAcademiaPublica.estadoQr).mockResolvedValue({ estado: "ACREDITADO", monto: 500, etiqueta: "Primer mes" });
      await montar();
      await pedirElPrimerMes();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3100);
      });
      const ventana = screen.getByRole("dialog", { name: "Pago recibido" });
      expect(ventana).toHaveTextContent("¡Pago recibido!");
      await act(async () => {
        fireEvent.click(within(ventana).getByRole("button", { name: "Ver mi estado de cuenta" }));
      });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.body.style.overflow).not.toBe("hidden");
    });

    it("un QR que vence cierra la ventana y deja pedir otro", async () => {
      vi.useFakeTimers();
      vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
      vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
      vi.mocked(apiAcademiaPublica.estadoQr).mockResolvedValue({ estado: "VENCIDO" });
      await montar();
      await pedirElPrimerMes();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3100);
      });
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(/El QR venció sin pagarse/);
    });
  });

  it("cuando el banco avisa, lo dice y deja volver al estado de cuenta", async () => {
    vi.useFakeTimers();
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
    vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
    vi.mocked(apiAcademiaPublica.estadoQr).mockResolvedValue({ estado: "ESPERANDO", venceEn: QR.venceEn });
    await montar();
    await pedirElPrimerMes();

    // Todavía no pagó: sigue esperando.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(apiAcademiaPublica.estadoQr).toHaveBeenCalledWith("horizonte", "K7Q2abcdef");
    expect(screen.queryByText("¡Pago recibido!")).not.toBeInTheDocument();

    vi.mocked(apiAcademiaPublica.estadoQr).mockResolvedValue({ estado: "ACREDITADO", monto: 500, etiqueta: "Primer mes" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(screen.getByText("¡Pago recibido!")).toBeInTheDocument();
    expect(screen.getByText(/Ya se sumó a tu cuenta y tu lugar quedó asegurado/)).toBeInTheDocument();

    const antes = vi.mocked(apiAcademiaPublica.estadoCuenta).mock.calls.length;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Ver mi estado de cuenta" }));
    });
    expect(vi.mocked(apiAcademiaPublica.estadoCuenta).mock.calls.length).toBe(antes + 1);
    // Y la tarjeta se va: el botón tiene que hacer algo a la vista (antes quedaba igual).
    expect(screen.queryByText("¡Pago recibido!")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ver mi estado de cuenta" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Pagar con QR/ })).toBeInTheDocument();
  });

  it("si el pago entró pero la academia lo confirma a mano, la página lo dice (no pide pagar de nuevo)", async () => {
    vi.useFakeTimers();
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
    vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
    vi.mocked(apiAcademiaPublica.estadoQr).mockResolvedValue({ estado: "EN_REVISION", monto: 500, etiqueta: "Primer mes" });
    await montar();
    await pedirElPrimerMes();
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue({
      ...AUTOMATIZADO,
      pago: { ...AUTOMATIZADO.pago, enRevision: { monto: 500, etiqueta: "Primer mes", enviadoEn: "2026-11-24T12:00:00Z", viaBanco: true } },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(screen.getByText("Recibimos tu pago")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pagar con QR/ })).not.toBeInTheDocument();
  });

  it("un QR vencido avisa y deja pedir otro", async () => {
    vi.useFakeTimers();
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
    vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
    vi.mocked(apiAcademiaPublica.estadoQr).mockResolvedValue({ estado: "VENCIDO" });
    await montar();
    await pedirElPrimerMes();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3100);
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/El QR venció sin pagarse/);
    expect(screen.getByRole("button", { name: /Pagar con QR/ })).toBeInTheDocument();
  });

  it("«Elegir otra cosa» cierra el QR en el banco y vuelve a las opciones", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
    vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
    vi.mocked(apiAcademiaPublica.cancelarQr).mockResolvedValue({ ok: true });
    await montar();
    await pedirElPrimerMes();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Elegir otra cosa para pagar" }));
    });
    expect(apiAcademiaPublica.cancelarQr).toHaveBeenCalledWith("horizonte", "K7Q2abcdef");
    expect(screen.getByRole("button", { name: /Pagar con QR/ })).toBeInTheDocument();
  });

  it("si al cancelar resulta que ya pagó, el QR se queda: no se paga dos veces", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
    vi.mocked(apiAcademiaPublica.pedirQr).mockResolvedValue(QR);
    vi.mocked(apiAcademiaPublica.cancelarQr).mockResolvedValue({ ok: true, pagado: true });
    await montar();
    await pedirElPrimerMes();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Elegir otra cosa para pagar" }));
    });
    expect(screen.getByRole("button", { name: "Elegir otra cosa para pagar" })).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Qué vas a pagar" })).toBeNull();
  });

  it("un rechazo al abrir el QR se muestra y no deja la pantalla trabada", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(AUTOMATIZADO);
    vi.mocked(apiAcademiaPublica.pedirQr).mockRejectedValue(new ErrorPublico("No pudimos generar el QR para pagar.", 409, "QR_NO_GENERADO"));
    await montar();
    await pedirElPrimerMes();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos generar el QR para pagar.");
    expect(screen.getByRole("button", { name: /Pagar con QR/ })).toBeEnabled();
  });
});

describe("El comprobante en cada cuota pagada del estado de cuenta", () => {
  const PAGOS = [
    { comprobante: "EL-000012", fecha: "2026-11-20T15:30:00.000Z", total: 500, formas: ["QR"], conceptos: [{ concepto: "M2 · Degradados", monto: 500 }] },
    { comprobante: "EL-000007", fecha: "2026-10-05T14:00:00.000Z", total: 350, formas: ["Efectivo", "QR"], conceptos: [{ concepto: "M1 · Corte clásico", monto: 350 }] },
  ];
  /** M1 pagada con el pago 1 (EL-000007); M2 sin pagos todavía. */
  const CON_PAGOS: EstadoCuentaPublico = {
    ...ESTADO,
    cuotas: [{ ...ESTADO.cuotas[0], pagos: [1] }, { ...ESTADO.cuotas[1], pagos: [] }],
    pagosHechos: PAGOS,
  };

  it("no hay sección «Tus pagos» ni «Guardá este enlace»: el comprobante vive en el renglón", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(CON_PAGOS);
    await montar();
    expect(screen.queryByRole("region", { name: "Tus pagos" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Guardá este enlace/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Copiar enlace/ })).not.toBeInTheDocument();
  });

  it("sólo la cuota pagada tiene su ícono, y sólo el ícono (sin texto)", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(CON_PAGOS);
    await montar();
    const cuenta = screen.getByRole("region", { name: "Tu estado de cuenta" });
    const iconos = cuenta.querySelectorAll("button[aria-label^='Descargar comprobante']");
    expect(iconos).toHaveLength(1);
    expect(iconos[0]).toHaveAttribute("aria-label", "Descargar comprobante EL-000007");
    expect(iconos[0].textContent).toBe("");
    // Está en el renglón de M1, no en el de M2.
    expect(iconos[0].closest("li")).toHaveTextContent("M1 · Corte clásico");
  });

  it("un backend anterior (sin `pagos` en las cuotas) no muestra íconos ni se rompe", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(ESTADO);
    await montar();
    expect(screen.queryByRole("button", { name: /Descargar comprobante/ })).not.toBeInTheDocument();
  });

  it("el ícono arma ESE comprobante y lo baja con su número en el nombre", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(CON_PAGOS);
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Descargar comprobante EL-000007" }));
    });
    expect(descargarComoImagen).toHaveBeenCalledTimes(1);
    const [nodo, nombre] = vi.mocked(descargarComoImagen).mock.calls[0];
    expect(nombre).toBe("comprobante-EL-000007");
    // El comprobante lleva el instituto, lo pagado y el total; nunca el carnet ni el teléfono.
    expect(nodo.textContent).toContain("CCTP Horizonte");
    expect(nodo.textContent).toContain("M1 · Corte clásico");
    expect(nodo.textContent).toContain("Bs 350,00");
    expect(nodo.textContent).not.toContain("70000000");
  });

  it("si no se pudo armar la imagen lo dice y deja volver a probar", async () => {
    vi.mocked(apiAcademiaPublica.estadoCuenta).mockResolvedValue(CON_PAGOS);
    vi.mocked(descargarComoImagen).mockResolvedValueOnce(false);
    await montar();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Descargar comprobante EL-000007" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/No se pudo preparar el comprobante/);
    expect(screen.getByRole("button", { name: "Descargar comprobante EL-000007" })).toBeEnabled();
  });
});
