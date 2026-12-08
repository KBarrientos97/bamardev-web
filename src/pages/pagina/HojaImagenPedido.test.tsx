import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { datosDeImagen, filasDeImagen, partirTexto, pieDeImagen, totalDeImagen, type PedidoParaImagen } from "../../lib/pagina/imagenPedido";
import HojaImagenPedido from "./HojaImagenPedido";

const dibujar = vi.fn();
let celular = false;

vi.mock("../../lib/pagina/imagenPedido", async (original) => ({
  ...(await original<typeof import("../../lib/pagina/imagenPedido")>()),
  dibujarPedido: () => dibujar(),
}));
vi.mock("../../lib/compartirTicket", () => ({
  esCelular: () => celular,
  puedeCompartirImagen: () => true,
}));

const PEDIDO: PedidoParaImagen = {
  negocio: "Boutique Alma",
  color: "#b3285a",
  lineas: [
    { id: 1, titulo: "Tenis blancos · 36 a 39", precio: 350, desde: false, cantidad: 2 },
    { id: 2, titulo: "Arreglo", precio: null, desde: false, cantidad: 1 },
  ],
  datos: { nombre: "Ana", entrega: "DELIVERY", direccion: "Calle 1", nota: "" },
};
const CHAT = "https://wa.me/59170000130?text=hola";

describe("el contenido de la imagen del pedido", () => {
  it("lleva cada producto, el total y la entrega", () => {
    expect(filasDeImagen(PEDIDO.lineas).map((f) => [f.titulo, f.detalle, f.importe])).toEqual([
      ["Tenis blancos · 36 a 39", "2 × Bs 350", "Bs 700"],
      ["Arreglo", "1 × precio a consultar", ""],
    ]);
    expect(totalDeImagen(PEDIDO.lineas)).toBe("Bs 700 +");
    expect(datosDeImagen(PEDIDO)).toEqual([
      ["Entrega", "Delivery a Calle 1"],
      ["A nombre de", "Ana"],
    ]);
    expect(pieDeImagen(PEDIDO)).toContain("Delivery a: Calle 1");
  });

  it("corta los textos largos sin pasarse del ancho", () => {
    const medir = (t: string) => t.length;
    expect(partirTexto(medir, "uno dos tres", 7, 3)).toEqual(["uno dos", "tres"]);
    expect(partirTexto(medir, "uno dos tres cuatro", 7, 1)).toEqual(["uno do…"]);
    expect(partirTexto(medir, "abcdefghij", 4, 5).every((r) => r.length <= 4)).toBe(true);
  });
});

describe("la hoja para enviar la imagen", () => {
  const share = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    dibujar.mockResolvedValue(new Blob(["x"], { type: "image/png" }));
    URL.createObjectURL = vi.fn(() => "blob:pedido");
    URL.revokeObjectURL = vi.fn();
    Object.assign(navigator, { share, canShare: () => true });
  });
  afterEach(() => {
    celular = false;
    share.mockClear();
  });

  it("en el celular comparte la imagen y deja el chat como respaldo", async () => {
    celular = true;
    render(<HojaImagenPedido pedido={PEDIDO} urlChat={CHAT} onCerrar={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Enviar imagen por WhatsApp" }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0].files[0].name).toBe("mi-pedido.png");
    expect(screen.getByRole("link", { name: /No te aparece el chat/ })).toHaveAttribute("href", CHAT);
  });

  it("en la compu ofrece copiar, descargar y abrir el chat", async () => {
    render(<HojaImagenPedido pedido={PEDIDO} urlChat={CHAT} onCerrar={() => {}} />);
    expect(await screen.findByRole("link", { name: "Descargar" })).toHaveAttribute("download", "mi-pedido.png");
    expect(screen.getByRole("button", { name: "Copiar imagen" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute("href", CHAT);
  });

  it("si no se puede dibujar, el pedido igual sale escrito", async () => {
    dibujar.mockResolvedValue(null);
    render(<HojaImagenPedido pedido={PEDIDO} urlChat={CHAT} onCerrar={() => {}} />);
    expect(await screen.findByText(/No pudimos armar la imagen/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute("href", CHAT);
  });
});
