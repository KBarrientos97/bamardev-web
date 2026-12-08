import { iconoPorLlave } from "../iconosArticulo";
import { urlDeImagen } from "./apiPagina";
import { paleta } from "./aspecto";
import { formatoPrecio } from "./catalogo";
import { precioConExtras, subtotalLinea, totalPedido, type DatosPedido, type LineaPedido } from "./pedido";

/**
 * El pedido como IMAGEN (8-dic, pedido del dueño): una boleta con el logo y el
 * color del negocio, cada producto con su foto, el total y la entrega. Se dibuja
 * a mano en un canvas y no desde el HTML: así sale igual en cualquier teléfono.
 */

export interface PedidoParaImagen {
  negocio: string;
  /** El color del negocio (#rrggbb). */
  color: string;
  logoUrl?: string | null;
  lineas: LineaPedido[];
  datos: DatosPedido;
  sucursal?: string | null;
  /** «Sede» en el instituto, «Sucursal» en los demás. */
  etiquetaSucursal?: string;
}

export interface FilaImagen {
  titulo: string;
  detalle: string;
  /** Lo que suma la línea; vacío si se confirma después. */
  importe: string;
  extras: string[];
}

export function filasDeImagen(lineas: LineaPedido[]): FilaImagen[] {
  return lineas.map((l) => {
    const unitario = formatoPrecio(precioConExtras(l), l.desde);
    const sub = subtotalLinea(l);
    return {
      titulo: l.titulo,
      detalle: unitario ? `${l.cantidad} × ${unitario}` : `${l.cantidad} × precio a consultar`,
      importe: sub != null ? (formatoPrecio(sub) ?? "") : "",
      extras: (l.hijas ?? []).map((h) => `+ ${h.cantidad > 1 ? `${h.cantidad} × ` : ""}${h.nombre}${h.incluido ? "" : " (extra)"}`),
    };
  });
}

export function totalDeImagen(lineas: LineaPedido[]): string {
  const { total, aConfirmar } = totalPedido(lineas);
  if (total <= 0) return "A confirmar";
  return `${formatoPrecio(total)}${aConfirmar ? " +" : ""}`;
}

/** Los renglones de abajo: cómo se entrega, a nombre de quién y la nota. */
export function datosDeImagen(p: PedidoParaImagen): [string, string][] {
  const d = p.datos;
  const filas: [string, string][] = [
    ["Entrega", d.entrega === "DELIVERY" ? `Delivery a ${d.direccion.trim()}` : "Paso a recoger"],
  ];
  if (p.sucursal) filas.push([p.etiquetaSucursal ?? "Sucursal", p.sucursal]);
  if (d.nombre.trim()) filas.push(["A nombre de", d.nombre.trim()]);
  if (d.nota.trim()) filas.push(["Nota", d.nota.trim()]);
  return filas;
}

/** El texto corto que acompaña a la imagen en el chat. */
export function pieDeImagen(p: PedidoParaImagen): string {
  const entrega = p.datos.entrega === "DELIVERY" ? `Delivery a: ${p.datos.direccion.trim()}` : "Paso a recoger";
  return `Hola ${p.negocio}, te mando mi pedido.\nTotal: ${totalDeImagen(p.lineas)}\n${entrega}`;
}

/** Corta un texto en renglones que entran en `ancho`; lo que sobra termina en «…». */
export function partirTexto(medir: (t: string) => number, texto: string, ancho: number, maximo: number): string[] {
  const renglones: string[] = [];
  let actual = "";
  const cerrar = () => {
    if (actual) renglones.push(actual);
    actual = "";
  };
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const junto = actual ? `${actual} ${palabra}` : palabra;
    if (medir(junto) <= ancho) {
      actual = junto;
      continue;
    }
    cerrar();
    // Una palabra más ancha que el renglón se parte donde se pueda.
    let resto = palabra;
    while (medir(resto) > ancho && resto.length > 1) {
      let corte = resto.length - 1;
      while (corte > 1 && medir(resto.slice(0, corte)) > ancho) corte--;
      renglones.push(resto.slice(0, corte));
      resto = resto.slice(corte);
    }
    actual = resto;
  }
  cerrar();
  if (renglones.length <= maximo) return renglones;
  const visibles = renglones.slice(0, maximo);
  let ultimo = visibles[maximo - 1];
  while (ultimo && medir(`${ultimo}…`) > ancho) ultimo = ultimo.slice(0, -1);
  visibles[maximo - 1] = `${ultimo.trimEnd()}…`;
  return visibles;
}

// ── El dibujo ──────────────────────────────────────────────────────────────

const ANCHO = 1080;
const MARGEN = 56;
const FOTO = 150;
const LETRA = "Roboto, system-ui, -apple-system, sans-serif";

/** La foto ya lista para el canvas, o null: sin ella va la inicial. */
async function cargar(url: string | null | undefined): Promise<ImageBitmap | null> {
  if (!url) return null;
  try {
    // `reload`: la copia que dejó el <img> de la página no sirve para el canvas (CORS).
    const r = await fetch(url, { cache: "reload" });
    if (!r.ok) return null;
    return await createImageBitmap(await r.blob());
  } catch {
    return null;
  }
}

function caja(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radio: number) {
  c.beginPath();
  c.moveTo(x + radio, y);
  c.arcTo(x + w, y, x + w, y + h, radio);
  c.arcTo(x + w, y + h, x, y + h, radio);
  c.arcTo(x, y + h, x, y, radio);
  c.arcTo(x, y, x + w, y, radio);
  c.closePath();
}

/** Recorta la imagen al cuadrado (o la mete entera) dentro de una esquina redondeada. */
function pegar(c: CanvasRenderingContext2D, img: ImageBitmap, x: number, y: number, lado: number, radio: number, entera = false) {
  const escala = (entera ? Math.min : Math.max)(lado / img.width, lado / img.height) * (entera ? 0.84 : 1);
  const w = img.width * escala;
  const h = img.height * escala;
  c.save();
  caja(c, x, y, lado, lado, radio);
  c.clip();
  c.drawImage(img, x + (lado - w) / 2, y + (lado - h) / 2, w, h);
  c.restore();
}

export async function dibujarPedido(p: PedidoParaImagen): Promise<Blob | null> {
  const lienzo = document.createElement("canvas");
  const c = lienzo.getContext("2d");
  if (!c) return null;
  const { oscuro, tinte } = paleta(p.color);
  const fuente = (px: number, peso = 400) => {
    c.font = `${peso} ${px}px ${LETRA}`;
  };
  const medir = (t: string) => c.measureText(t).width;

  const [logo, fotos] = await Promise.all([
    cargar(p.logoUrl),
    Promise.all(
      p.lineas.map(async (l) => {
        const foto = await cargar(urlDeImagen(l.fotoUrl ?? null));
        if (foto) return { img: foto, entera: !!l.fotoSinFondo };
        const icono = await cargar(iconoPorLlave(l.icono)?.src);
        return icono ? { img: icono, entera: true } : null;
      }),
    ),
  ]);

  // Primero se mide todo: el alto del lienzo depende de cuánto se pidió.
  const xTexto = MARGEN + FOTO + 28;
  const anchoTexto = ANCHO - MARGEN - xTexto - 230;
  const filas = filasDeImagen(p.lineas).map((f) => {
    fuente(36, 700);
    const titulo = partirTexto(medir, f.titulo, anchoTexto, 2);
    fuente(28);
    const extras = f.extras.flatMap((e) => partirTexto(medir, e, anchoTexto, 2));
    const alto = Math.max(FOTO, titulo.length * 46 + 44 + extras.length * 38 + 12);
    return { ...f, titulo, extras, alto };
  });
  fuente(32);
  const datos = datosDeImagen(p).map(([rotulo, valor]) => ({
    rotulo,
    renglones: partirTexto(medir, valor, ANCHO - MARGEN * 2 - 64 - 230, 4),
  }));

  const altoCabecera = 240;
  const altoLista = filas.reduce((n, f) => n + f.alto + 36, 0);
  const altoDatos = 48 + datos.reduce((n, d) => n + d.renglones.length * 44 + 14, 0);
  lienzo.width = ANCHO;
  lienzo.height = altoCabecera + 44 + altoLista + 150 + altoDatos + 64;

  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, lienzo.width, lienzo.height);
  c.textBaseline = "alphabetic";

  // Cabecera con el color del negocio.
  c.fillStyle = oscuro;
  c.fillRect(0, 0, ANCHO, altoCabecera);
  let x = MARGEN;
  if (logo) {
    c.fillStyle = "#ffffff";
    caja(c, x, 56, 128, 128, 28);
    c.fill();
    pegar(c, logo, x, 56, 128, 28);
    x += 160;
  }
  c.fillStyle = "#ffffff";
  fuente(52, 800);
  c.fillText(partirTexto(medir, p.negocio, ANCHO - x - MARGEN, 1)[0] ?? "", x, 118);
  fuente(30);
  c.globalAlpha = 0.85;
  const cuando = new Date().toLocaleString("es-BO", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  c.fillText(`Nuevo pedido · ${cuando}`, x, 166);
  c.globalAlpha = 1;

  // Los productos.
  let y = altoCabecera + 44;
  filas.forEach((f, i) => {
    c.fillStyle = tinte;
    caja(c, MARGEN, y, FOTO, FOTO, 24);
    c.fill();
    const foto = fotos[i];
    if (foto) pegar(c, foto.img, MARGEN, y, FOTO, 24, foto.entera);
    else {
      c.fillStyle = oscuro;
      fuente(64, 800);
      c.textAlign = "center";
      c.fillText((f.titulo[0] ?? "?").charAt(0).toUpperCase(), MARGEN + FOTO / 2, y + FOTO / 2 + 22);
      c.textAlign = "left";
    }
    let yt = y + 40;
    c.fillStyle = "#111827";
    fuente(36, 700);
    for (const r of f.titulo) {
      c.fillText(r, xTexto, yt);
      yt += 46;
    }
    c.fillStyle = "#6B7280";
    fuente(30);
    c.fillText(f.detalle, xTexto, yt);
    yt += 44;
    fuente(28);
    for (const r of f.extras) {
      c.fillText(r, xTexto, yt);
      yt += 38;
    }
    c.textAlign = "right";
    c.fillStyle = f.importe ? "#111827" : "#6B7280";
    fuente(f.importe ? 36 : 28, f.importe ? 800 : 400);
    c.fillText(f.importe || "a confirmar", ANCHO - MARGEN, y + 40);
    c.textAlign = "left";
    y += f.alto + 36;
    c.fillStyle = "#EEF0F3";
    c.fillRect(MARGEN, y - 19, ANCHO - MARGEN * 2, 2);
  });

  // El total.
  c.fillStyle = tinte;
  caja(c, MARGEN, y, ANCHO - MARGEN * 2, 112, 24);
  c.fill();
  c.fillStyle = oscuro;
  fuente(40, 800);
  c.fillText("Total", MARGEN + 32, y + 70);
  c.textAlign = "right";
  fuente(54, 800);
  c.fillText(totalDeImagen(p.lineas), ANCHO - MARGEN - 32, y + 75);
  c.textAlign = "left";
  y += 150;

  // Entrega, nombre y nota.
  y += 24;
  for (const d of datos) {
    c.fillStyle = "#6B7280";
    fuente(32);
    c.fillText(d.rotulo, MARGEN + 32, y);
    c.fillStyle = "#111827";
    fuente(32, 600);
    for (const r of d.renglones) {
      c.fillText(r, MARGEN + 262, y);
      y += 44;
    }
    y += 14;
  }

  c.fillStyle = "#9CA3AF";
  fuente(24);
  c.textAlign = "center";
  c.fillText("Armado en la página del negocio · BamarDev", ANCHO / 2, lienzo.height - 40);

  return new Promise((listo) => lienzo.toBlob(listo, "image/png"));
}
