import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import CartelQR, { Cartel, ESTILOS_CARTEL, type DatosCartel } from "./CartelQR";

const datos: DatosCartel = {
  nombre: "TATOOS Drick Academy",
  iniciales: "TD",
  logoUrl: null,
  colorHex: "#1E4A7A",
  reservar: false,
  url: "https://link-qa.bamardev.com/academiatatuajes",
};

describe("Cartel QR del mostrador", () => {
  beforeEach(() => localStorage.clear());

  it.each(ESTILOS_CARTEL.map((e) => e.id))("el diseño %s lleva la dirección de la página y avisa que no es un QR de pago", (estilo) => {
    render(<Cartel datos={datos} estilo={estilo} testId="cartel" />);
    const cartel = screen.getByTestId("cartel");
    expect(cartel.textContent).toContain("link-qa.bamardev.com/academiatatuajes");
    expect(cartel.textContent).toContain("QR de nuestra página");
    expect(cartel.textContent).toContain("No es un QR de pago");
    expect(cartel.textContent).toContain(datos.nombre);
    // Nunca el enlace corto de `go`: lo que el negocio reparte es la página.
    expect(cartel.textContent).not.toMatch(/\bgo(-qa)?\.bamardev/);
    expect(cartel.querySelector("svg")).not.toBeNull();
  });

  it("la reserva cambia el título en todos los diseños", () => {
    for (const { id } of ESTILOS_CARTEL) {
      const { unmount } = render(<Cartel datos={{ ...datos, reservar: true }} estilo={id} testId="cartel" />);
      expect(screen.getByTestId("cartel").textContent).toMatch(/Reserv/i);
      unmount();
    }
  });

  it("sin logo usa las iniciales y con logo, la imagen", () => {
    const { rerender } = render(<Cartel datos={datos} estilo="marca" testId="cartel" />);
    const logo = 'img[src="https://x.test/logo.png"]';
    expect(screen.getByTestId("cartel").querySelector(logo)).toBeNull();
    expect(screen.getByTestId("cartel").textContent).toContain("TD");
    rerender(<Cartel datos={{ ...datos, logoUrl: "https://x.test/logo.png" }} estilo="marca" testId="cartel" />);
    // Dos veces: arriba, en grande, y en el centro del QR.
    expect(screen.getByTestId("cartel").querySelectorAll(logo)).toHaveLength(2);
  });

  it("el modal ofrece los diseños, recuerda el elegido y no arma el cartel sin dirección", () => {
    const { unmount } = render(<CartelQR abierto onClose={() => undefined} datos={datos} />);
    expect(screen.getAllByRole("radio")).toHaveLength(ESTILOS_CARTEL.length);
    expect(screen.getByRole("radio", { name: "Diseño Marca" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByTestId("cartel-estilo-noche"));
    expect(screen.getByRole("radio", { name: "Diseño Noche" })).toHaveAttribute("aria-checked", "true");
    expect(localStorage.getItem("bamar.cartelQr.estilo")).toBe("noche");
    unmount();

    // La próxima vez abre con el último que se eligió.
    render(<CartelQR abierto onClose={() => undefined} datos={datos} />);
    expect(screen.getByRole("radio", { name: "Diseño Noche" })).toHaveAttribute("aria-checked", "true");
  });

  it("sin dirección de la página no hay cartel que imprimir", () => {
    render(<CartelQR abierto onClose={() => undefined} datos={{ ...datos, url: "" }} />);
    expect(screen.queryByTestId("cartel-qr")).toBeNull();
    expect(screen.getByRole("button", { name: "Imprimir" })).toBeDisabled();
  });
});
