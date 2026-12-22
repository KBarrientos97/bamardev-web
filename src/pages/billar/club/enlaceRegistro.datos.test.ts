import { describe, expect, it } from "vitest";
import { htmlCartelClub, urlRegistroClub } from "./enlaceRegistro.datos";

describe("el enlace para que el cliente se anote solo en el club", () => {
  it("es absoluto y lleva la llave", () => {
    expect(urlRegistroClub("https://app-qa.bamardev.com", "abc_DEF-123")).toBe(
      "https://app-qa.bamardev.com/club/abc_DEF-123",
    );
  });

  it("el cartel lleva la invitación, las reglas y el QR, con el texto escapado", () => {
    const html = htmlCartelClub({
      reglas: ["Por cada 10 h de mesa ganás Bs 20,00 de descuento en el tiempo de mesa.", "Se usa <siempre>."],
      svg: "<svg id=\"qr\"></svg>",
      url: "https://x.com/club/a<b>",
    });
    expect(html).toContain("<h1>Sumate al club de jugadores</h1>");
    expect(html).toContain("<li>Por cada 10 h de mesa ganás Bs 20,00 de descuento en el tiempo de mesa.</li>");
    expect(html).toContain("<li>Se usa &lt;siempre&gt;.</li>");
    expect(html).toContain('<svg id="qr"></svg>');
    expect(html).toContain("https://x.com/club/a&lt;b&gt;");
    expect(html).toContain("Escaneá, poné tu nombre y tu celular, y listo");
  });
});
