/**
 * El enlace para que el cliente se registre solo en el club (`/club/<llave>`,
 * publico/club) y el cartel que se imprime con su QR (Kevin, 21-dic).
 */

/** Absoluto, porque se copia, se manda por WhatsApp y se abre en otro celular. */
export function urlRegistroClub(origen: string, llave: string): string {
  return `${origen}/club/${encodeURIComponent(llave)}`;
}

const escapar = (t: string) =>
  t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * El cartel para pegar en la pared o en las mesas: la invitación, las reglas
 * del club y el QR. Sin datos de nadie: es un papel que va a la vista de todos.
 * `svg` viene de la librería de QR, no de un usuario; lo demás se escapa.
 */
export function htmlCartelClub(args: { reglas: string[]; svg: string; url: string }): string {
  const reglas = args.reglas.map((r) => `<li>${escapar(r)}</li>`).join("");
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>Sumate al club de jugadores</title>
<style>
  body { font-family: system-ui, sans-serif; text-align: center; margin: 0; padding: 40px 24px; color: #111827; }
  h1 { font-size: 34px; margin: 0 0 14px; }
  ul { list-style: none; padding: 0; margin: 0 auto 26px; max-width: 520px; font-size: 18px; color: #374151; }
  li { margin: 4px 0; }
  .qr { width: 300px; height: 300px; margin: 0 auto; }
  h2 { font-size: 22px; margin: 22px 0 0; font-weight: 600; color: #374151; }
  p { margin: 18px 0 0; font-size: 13px; color: #6b7280; word-break: break-all; }
</style></head>
<body>
  <h1>Sumate al club de jugadores</h1>
  <ul>${reglas}</ul>
  <div class="qr">${args.svg}</div>
  <h2>Escaneá, poné tu nombre y tu celular, y listo</h2>
  <p>${escapar(args.url)}</p>
</body></html>`;
}
