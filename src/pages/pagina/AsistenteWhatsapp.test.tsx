import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiWhatsapp, telefono, type VistaWhatsapp } from "../../lib/chat/apiWhatsapp";
import AsistenteWhatsapp from "./AsistenteWhatsapp";

const vista: VistaWhatsapp = {
  disponible: true,
  estado: "sin_vincular",
  detalle: "",
  numero: "",
  qr: "",
  codigo: "",
  encendido: true,
  motivoApagado: "",
  aTodos: false,
  notas: "",
  conIA: true,
  paginaLista: true,
  permitidos: [],
  ignorados: [],
  pausas: [],
  turnos: [],
  hoy: 0,
  tope: 50,
  calentando: true,
};

beforeEach(() => vi.restoreAllMocks());

describe("Mi asistente › WhatsApp", () => {
  it("deja probar el bot y muestra lo que contestaría", async () => {
    vi.spyOn(apiWhatsapp, "ver").mockResolvedValue(vista);
    const probar = vi
      .spyOn(apiWhatsapp, "probar")
      .mockResolvedValue({ respuesta: "Abrimos de 9 a 20.", via: "ia", derivar: false, motivo: "" });
    render(<AsistenteWhatsapp />);

    fireEvent.change(await screen.findByLabelText("Mensaje de prueba"), { target: { value: "hora?" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));

    expect(await screen.findByText("Abrimos de 9 a 20.")).toBeInTheDocument();
    expect(probar).toHaveBeenCalledWith(expect.stringMatching(/^[a-zA-Z0-9-]{1,40}$/), "hora?", []);
  });

  it("pide confirmación antes de contestar a todos", async () => {
    vi.spyOn(apiWhatsapp, "ver").mockResolvedValue(vista);
    const ajustes = vi.spyOn(apiWhatsapp, "ajustes").mockResolvedValue({ ...vista, aTodos: true });
    render(<AsistenteWhatsapp />);

    fireEvent.click(await screen.findByRole("button", { name: "Contestar a todos" }));
    expect(ajustes).not.toHaveBeenCalled();
    const confirmar = screen.getAllByRole("button", { name: "Contestar a todos" });
    fireEvent.click(confirmar[confirmar.length - 1]);
    expect(ajustes).toHaveBeenCalledWith({ aTodos: true });
  });

  it("sin el canal montado lo dice y no ofrece nada", async () => {
    vi.spyOn(apiWhatsapp, "ver").mockResolvedValue({ disponible: false, motivo: "sin_canal" });
    render(<AsistenteWhatsapp />);
    expect(await screen.findByText("WhatsApp todavía no está disponible")).toBeInTheDocument();
    expect(screen.queryByLabelText("Mensaje de prueba")).not.toBeInTheDocument();
  });

  it("muestra el número como lo lee una persona", () => {
    expect(telefono("59170012345")).toBe("+591 70012345");
    expect(telefono("lid:123456789")).toBe("Número oculto …6789");
  });
});
