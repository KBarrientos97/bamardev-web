import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Boton, ErrorMsg, Modal } from "../../components/ui";
import { urlDeImagen } from "../../lib/pagina/apiPagina";
import { mezcla, paleta, type Paleta } from "../../lib/pagina/aspecto";
import { LADO_INSIGNIA_QR, svgDeQrMarca, textoEnlace } from "../../lib/pagina/qr";
import { MarcaBamarDev } from "./VistaPagina";

export interface DatosCartel {
  nombre: string;
  rubro?: string;
  iniciales: string;
  logoUrl: string | null;
  colorHex: string;
  reservar: boolean;
  /**
   * La dirección de la PÁGINA del negocio (`link.bamardev.com/<negocio>`): es
   * lo que codifica el QR y lo que se imprime debajo. No el enlace corto de
   * `go`: ese no se usa en lo que el negocio reparte.
   */
  url: string;
}

/** Los diseños del cartel. El negocio elige; el resto del armado es el mismo. */
export type EstiloCartel = "marca" | "noche" | "suave" | "marco" | "afiche";

export const ESTILOS_CARTEL: { id: EstiloCartel; nombre: string }[] = [
  { id: "marca", nombre: "Marca" },
  { id: "noche", nombre: "Noche" },
  { id: "suave", nombre: "Suave" },
  { id: "marco", nombre: "Marco" },
  { id: "afiche", nombre: "Afiche" },
];

/**
 * El cartel A5 del mostrador (lienzo CartelQR, B3). Lleva el QR de la PÁGINA
 * del negocio, y lo dice: en un local el QR más conocido es el del banco, y
 * nadie debe creer que este sirve para pagar ni que lo cobra.
 *
 * Todo con estilos en línea: se imprime en una ventana aparte con su propia
 * hoja A5 (la app fija el papel del ticket, 80 mm, para todo lo demás), y se
 * descarga como imagen con html-to-image.
 */

const FUENTE = "Roboto, system-ui, sans-serif";
const ANCHO = 420;
const ALTO = 595;

/** El nombre largo baja de tamaño en vez de partirse en cuatro renglones. */
/** Un nombre de más de dos renglones: los diseños apretados le quitan altura al QR. */
const nombreLargo = (nombre: string) => nombre.length > 28;

const tamNombre = (nombre: string, base: number) => (nombre.length > 30 ? base - 6 : nombre.length > 21 ? base - 3 : base);

function Raiz({ children, fondo, testId }: { children: ReactNode; fondo: string; testId?: string }) {
  return (
    <div
      data-testid={testId}
      style={{
        position: "relative",
        width: ANCHO,
        height: ALTO,
        boxSizing: "border-box",
        background: fondo,
        fontFamily: FUENTE,
        color: "#1F2937",
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  );
}

/** El logo del negocio, o sus iniciales si no cargó uno. */
function Insignia({
  datos,
  c,
  lado,
  anillo = 0,
  colorAnillo = "#ffffff",
  sombra,
}: {
  datos: DatosCartel;
  c: Paleta;
  lado: number;
  anillo?: number;
  colorAnillo?: string;
  sombra?: string;
}) {
  const logo = urlDeImagen(datos.logoUrl);
  const caja: CSSProperties = {
    width: lado,
    height: lado,
    boxSizing: "border-box",
    borderRadius: 999,
    border: anillo ? `${anillo}px solid ${colorAnillo}` : undefined,
    boxShadow: sombra,
    flex: "none",
    overflow: "hidden",
  };
  if (logo) {
    return <img src={logo} alt="" crossOrigin="anonymous" style={{ ...caja, objectFit: "cover", background: "#ffffff", display: "block" }} />;
  }
  return (
    <div
      style={{
        ...caja,
        background: `linear-gradient(135deg, ${c.acento}, ${c.barra})`,
        color: "#ffffff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.round(lado * 0.36),
        fontWeight: 700,
        letterSpacing: 0.5,
      }}
    >
      {datos.iniciales}
    </div>
  );
}

/**
 * El QR de la página: módulos del color de la marca, con el logo en el centro
 * y una etiqueta que dice qué es.
 */
function QrMarca({
  datos,
  c,
  lado,
  relleno,
  radio,
  borde,
  sombra,
  forma = "redondo",
  colorQr,
  colorEtiqueta,
}: {
  datos: DatosCartel;
  c: Paleta;
  lado: number;
  relleno: number;
  radio: number;
  borde?: string;
  sombra?: string;
  forma?: "redondo" | "cuadrado";
  colorQr?: string;
  colorEtiqueta: string;
}) {
  const svg = useMemo(
    () => svgDeQrMarca(datos.url, { color: colorQr ?? c.oscuro, forma, hueco: true }),
    [datos.url, colorQr, c.oscuro, forma],
  );
  const interior = lado - relleno * 2;
  const insignia = Math.round(interior * LADO_INSIGNIA_QR);
  return (
    <div
      style={{
        position: "relative",
        width: lado,
        height: lado,
        boxSizing: "border-box",
        padding: relleno,
        background: "#ffffff",
        borderRadius: radio,
        border: borde,
        boxShadow: sombra,
        flex: "none",
      }}
    >
      <div
        role="img"
        aria-label={`Código QR de la página ${textoEnlace(datos.url)}`}
        style={{ position: "relative", width: interior, height: interior }}
      >
        <div style={{ position: "absolute", inset: 0 }} dangerouslySetInnerHTML={{ __html: svg }} />
        <div style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)" }}>
          <Insignia datos={datos} c={c} lado={insignia} anillo={3} sombra="0 1px 4px rgba(0,0,0,.25)" />
        </div>
      </div>
      <span
        style={{
          position: "absolute",
          top: -12,
          left: "50%",
          transform: "translateX(-50%)",
          whiteSpace: "nowrap",
          background: colorEtiqueta,
          color: "#ffffff",
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: 0.8,
          textTransform: "uppercase",
          padding: "4px 12px",
          borderRadius: 999,
          boxShadow: "0 2px 6px rgba(0,0,0,.18)",
        }}
      >
        QR de nuestra página
      </span>
    </div>
  );
}

/** Lo que se lee debajo del QR: cómo escanearlo y que no es para pagar. */
function Leyenda({ color, suave, enlace }: { color: string; suave: string; enlace: { texto: string; color: string } }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, textAlign: "center" }}>
      <span style={{ fontSize: 14, fontWeight: 600, color }}>Escaneá con la cámara del celular</span>
      <span style={{ fontSize: 11.5, fontWeight: 500, color: suave }}>No es un QR de pago: te lleva a nuestra página</span>
      <span style={{ marginTop: 5, fontSize: 14, fontWeight: 700, color: enlace.color, wordBreak: "break-all" }}>{enlace.texto}</span>
    </div>
  );
}

function Titulo({ reservar }: { reservar: boolean }) {
  return reservar ? (
    <>
      Reservá tu turno
      <br />y seguinos
    </>
  ) : (
    <>
      Seguinos y
      <br />
      encontranos
    </>
  );
}

function Pie({ color, borde }: { color: string; borde?: string }) {
  return (
    <div
      style={{
        flex: "none",
        borderTop: borde,
        padding: "10px 28px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        fontSize: 11,
        color,
      }}
    >
      <MarcaBamarDev size={16} />
      Powered by BamarDev
    </div>
  );
}

// ── Marca: la barra de color con el logo grande que la cruza ────────────────
function CartelMarca({ datos, c, testId }: { datos: DatosCartel; c: Paleta; testId?: string }) {
  return (
    <Raiz fondo="#ffffff" testId={testId}>
      <div style={{ position: "relative", height: 104, flex: "none", overflow: "hidden", background: `linear-gradient(135deg, ${c.barra}, ${c.acento})` }}>
        <div style={{ position: "absolute", width: 250, height: 250, borderRadius: 999, right: -80, top: -120, background: "rgba(255,255,255,.13)" }} />
        <div style={{ position: "absolute", width: 150, height: 150, borderRadius: 999, left: -50, bottom: -80, background: "rgba(255,255,255,.1)" }} />
        <div style={{ position: "absolute", width: 70, height: 70, borderRadius: 999, left: 70, top: 18, background: "rgba(255,255,255,.08)" }} />
      </div>
      <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "0 28px", marginTop: -40 }}>
        <Insignia datos={datos} c={c} lado={84} anillo={5} sombra="0 4px 14px rgba(0,0,0,.22)" />
        <strong style={{ marginTop: 9, fontSize: tamNombre(datos.nombre, 25), lineHeight: 1.15 }}>{datos.nombre}</strong>
        {datos.rubro && (
          <span style={{ marginTop: 3, fontSize: 12, fontWeight: 600, letterSpacing: 1.2, textTransform: "uppercase", color: c.oscuro }}>{datos.rubro}</span>
        )}
        <h1 style={{ margin: "10px 0 0", fontSize: 21, lineHeight: 1.2, fontWeight: 700, color: c.oscuro }}>
          <Titulo reservar={datos.reservar} />
        </h1>
        <div style={{ marginTop: nombreLargo(datos.nombre) ? 16 : 24 }}>
          <QrMarca datos={datos} c={c} lado={nombreLargo(datos.nombre) ? 190 : 204} relleno={14} radio={22} borde={`1.5px solid ${mezcla(c.acento, "#ffffff", 0.7)}`} sombra="0 10px 26px rgba(0,0,0,.13)" colorEtiqueta={c.barra} />
        </div>
        <div style={{ marginTop: 12 }}>
          <Leyenda color="#1F2937" suave="#6B7280" enlace={{ texto: textoEnlace(datos.url), color: c.oscuro }} />
        </div>
      </div>
      <Pie color="#6B7280" borde="1px solid #F0F1F4" />
    </Raiz>
  );
}

// ── Noche: fondo oscuro del color de la marca y el QR en una tarjeta blanca ─
function CartelNoche({ datos, c, testId }: { datos: DatosCartel; c: Paleta; testId?: string }) {
  const fondo = `radial-gradient(circle at 18% 0%, ${c.acento} 0%, ${c.barra} 42%, ${mezcla(c.barra, "#000000", 0.5)} 100%)`;
  return (
    <Raiz fondo={fondo} testId={testId}>
      {[470, 340].map((d) => (
        <div
          key={d}
          style={{
            position: "absolute",
            width: d,
            height: d,
            borderRadius: 999,
            left: (ANCHO - d) / 2,
            top: 262 - d / 2 + 60,
            border: "1px solid rgba(255,255,255,.13)",
          }}
        />
      ))}
      <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "30px 28px 0", color: "#ffffff" }}>
        <Insignia datos={datos} c={c} lado={92} anillo={4} colorAnillo="rgba(255,255,255,.92)" sombra="0 0 0 8px rgba(255,255,255,.14), 0 8px 24px rgba(0,0,0,.35)" />
        <strong style={{ marginTop: 14, fontSize: tamNombre(datos.nombre, 26), lineHeight: 1.15 }}>{datos.nombre}</strong>
        {datos.rubro && (
          <span style={{ marginTop: 3, fontSize: 12, fontWeight: 600, letterSpacing: 1.4, textTransform: "uppercase", opacity: 0.8 }}>{datos.rubro}</span>
        )}
        <h1 style={{ margin: "12px 0 0", fontSize: 22, lineHeight: 1.2, fontWeight: 700 }}>
          <Titulo reservar={datos.reservar} />
        </h1>
        <div style={{ marginTop: nombreLargo(datos.nombre) ? 22 : 26 }}>
          <QrMarca datos={datos} c={c} lado={nombreLargo(datos.nombre) ? 202 : 226} relleno={15} radio={26} sombra="0 14px 36px rgba(0,0,0,.4)" colorEtiqueta={c.acento === c.barra ? "#111827" : mezcla(c.barra, "#000000", 0.35)} />
        </div>
        <div style={{ marginTop: 12 }}>
          <Leyenda color="#ffffff" suave="rgba(255,255,255,.78)" enlace={{ texto: textoEnlace(datos.url), color: "#ffffff" }} />
        </div>
      </div>
      <Pie color="rgba(255,255,255,.72)" />
    </Raiz>
  );
}

// ── Suave: fondo tintado con una tarjeta blanca y el logo que la corona ─────
function CartelSuave({ datos, c, testId }: { datos: DatosCartel; c: Paleta; testId?: string }) {
  return (
    <Raiz fondo={c.tinte} testId={testId}>
      <div style={{ position: "absolute", width: 260, height: 260, borderRadius: 999, left: -90, top: -90, background: c.acento, opacity: 0.2 }} />
      <div style={{ position: "absolute", width: 220, height: 220, borderRadius: 999, right: -80, bottom: -70, background: c.acento, opacity: 0.17 }} />
      <div style={{ position: "absolute", width: 80, height: 80, borderRadius: 999, right: 40, top: 22, background: c.acento, opacity: 0.12 }} />
      <div
        style={{
          position: "relative",
          margin: "52px 24px 0",
          flex: 1,
          minHeight: 0,
          background: "#ffffff",
          borderRadius: 30,
          boxShadow: "0 14px 34px rgba(0,0,0,.12)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          textAlign: "center",
          padding: "52px 24px 0",
        }}
      >
        <div style={{ position: "absolute", top: -44, left: "50%", transform: "translateX(-50%)" }}>
          <Insignia datos={datos} c={c} lado={88} anillo={5} sombra="0 6px 18px rgba(0,0,0,.2)" />
        </div>
        <strong style={{ fontSize: tamNombre(datos.nombre, 24), lineHeight: 1.15 }}>{datos.nombre}</strong>
        {datos.rubro && (
          <span style={{ marginTop: 3, fontSize: 12, fontWeight: 600, letterSpacing: 1.2, textTransform: "uppercase", color: c.oscuro }}>{datos.rubro}</span>
        )}
        <h1 style={{ margin: "8px 0 0", fontSize: 20, lineHeight: 1.2, fontWeight: 700, color: c.oscuro }}>
          <Titulo reservar={datos.reservar} />
        </h1>
        <div style={{ marginTop: 28 }}>
          <QrMarca datos={datos} c={c} lado={206} relleno={12} radio={20} borde={`2px solid ${c.tinte}`} colorEtiqueta={c.barra} />
        </div>
        <div style={{ marginTop: 12 }}>
          <Leyenda color="#1F2937" suave="#6B7280" enlace={{ texto: textoEnlace(datos.url), color: c.oscuro }} />
        </div>
      </div>
      <Pie color={c.oscuro} />
    </Raiz>
  );
}

// ── Marco: sobrio, con doble filete y letra con serifa ──────────────────────
function CartelMarco({ datos, c, testId }: { datos: DatosCartel; c: Paleta; testId?: string }) {
  return (
    <Raiz fondo="#ffffff" testId={testId}>
      <div style={{ position: "absolute", inset: 14, border: `4px solid ${c.acento}`, borderRadius: 26 }} />
      <div style={{ position: "absolute", inset: 24, border: `1px solid ${mezcla(c.acento, "#ffffff", 0.55)}`, borderRadius: 18 }} />
      <div style={{ position: "relative", flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "36px 40px 0" }}>
        <Insignia datos={datos} c={c} lado={82} anillo={3} colorAnillo={c.acento} />
        <strong style={{ marginTop: 11, fontSize: tamNombre(datos.nombre, 20), lineHeight: 1.2, letterSpacing: 2.4, textTransform: "uppercase", color: "#111827" }}>
          {datos.nombre}
        </strong>
        <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8, width: 150 }}>
          <span style={{ flex: 1, height: 1, background: c.acento }} />
          <span style={{ width: 7, height: 7, background: c.acento, transform: "rotate(45deg)" }} />
          <span style={{ flex: 1, height: 1, background: c.acento }} />
        </div>
        <h1 style={{ margin: "10px 0 0", fontFamily: "Georgia, 'Times New Roman', serif", fontSize: 26, lineHeight: 1.18, fontWeight: 700, color: c.oscuro }}>
          <Titulo reservar={datos.reservar} />
        </h1>
        <div style={{ marginTop: 24 }}>
          <QrMarca datos={datos} c={c} lado={194} relleno={12} radio={12} borde="1px solid #E5E7EB" forma="cuadrado" colorQr="#111827" colorEtiqueta={c.oscuro} />
        </div>
        <div style={{ marginTop: 10 }}>
          <Leyenda color="#1F2937" suave="#6B7280" enlace={{ texto: textoEnlace(datos.url), color: c.oscuro }} />
        </div>
      </div>
      <div style={{ position: "relative", flex: "none", paddingBottom: 22 }}>
        <Pie color="#6B7280" />
      </div>
    </Raiz>
  );
}

// ── Afiche: letras grandes sobre el color, y el QR cruzando el corte ───────
function CartelAfiche({ datos, c, testId }: { datos: DatosCartel; c: Paleta; testId?: string }) {
  return (
    <Raiz fondo="#ffffff" testId={testId}>
      <div
        style={{
          position: "relative",
          height: 268,
          flex: "none",
          overflow: "hidden",
          background: `linear-gradient(160deg, ${c.acento} 0%, ${c.barra} 100%)`,
          color: "#ffffff",
          padding: "26px 28px 0",
        }}
      >
        <div
          style={{
            position: "absolute",
            right: 0,
            top: 0,
            width: 230,
            height: 230,
            backgroundImage: "radial-gradient(rgba(255,255,255,.22) 1.6px, transparent 1.8px)",
            backgroundSize: "15px 15px",
          }}
        />
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12 }}>
          <Insignia datos={datos} c={c} lado={54} anillo={3} />
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            <strong style={{ fontSize: tamNombre(datos.nombre, 19), lineHeight: 1.15 }}>{datos.nombre}</strong>
            {datos.rubro && <span style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: 1.2, textTransform: "uppercase", opacity: 0.85 }}>{datos.rubro}</span>}
          </div>
        </div>
        <h1 style={{ position: "relative", margin: "24px 0 0", fontSize: datos.reservar ? 35 : 43, lineHeight: 1.05, fontWeight: 800, letterSpacing: -0.5, textTransform: "uppercase", whiteSpace: "nowrap" }}>
          <Titulo reservar={datos.reservar} />
        </h1>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", marginTop: -58 }}>
        <QrMarca datos={datos} c={c} lado={226} relleno={14} radio={26} sombra="0 14px 34px rgba(0,0,0,.22)" colorEtiqueta={c.oscuro} />
        <div style={{ marginTop: 13 }}>
          <Leyenda color="#1F2937" suave="#6B7280" enlace={{ texto: textoEnlace(datos.url), color: c.oscuro }} />
        </div>
      </div>
      <Pie color="#6B7280" borde="1px solid #F0F1F4" />
    </Raiz>
  );
}

export function Cartel({ datos, estilo = "marca", testId }: { datos: DatosCartel; estilo?: EstiloCartel; testId?: string }) {
  const c = paleta(datos.colorHex);
  switch (estilo) {
    case "noche":
      return <CartelNoche datos={datos} c={c} testId={testId} />;
    case "suave":
      return <CartelSuave datos={datos} c={c} testId={testId} />;
    case "marco":
      return <CartelMarco datos={datos} c={c} testId={testId} />;
    case "afiche":
      return <CartelAfiche datos={datos} c={c} testId={testId} />;
    default:
      return <CartelMarca datos={datos} c={c} testId={testId} />;
  }
}

/** Imprime el cartel en una ventana aparte con su hoja A5. */
function imprimir(nodo: HTMLElement, titulo: string) {
  const v = window.open("", "_blank", "width=600,height=820");
  if (!v) return false;
  // `print-color-adjust`: sin él el navegador imprime sin fondos (las barras de
  // color saldrían blancas y el texto blanco, invisible).
  v.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${titulo.replace(/</g, "")}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700;800&display=swap">
<style>*{-webkit-print-color-adjust:exact;print-color-adjust:exact}@page{size:A5 portrait;margin:0}html,body{margin:0;padding:0}
.hoja{width:148mm;height:210mm;display:flex;align-items:center;justify-content:center;overflow:hidden}
.hoja>div{transform:scale(1.33);transform-origin:center;flex:none}
@media screen{body{background:#e5e7eb}.hoja{background:#fff;margin:12px auto;box-shadow:0 4px 16px rgba(0,0,0,.15)}}</style>
</head><body><div class="hoja">${nodo.outerHTML}</div></body></html>`);
  v.document.close();
  const lanzar = () => {
    v.focus();
    v.print();
  };
  // Las imágenes (logo) tienen que estar cargadas antes de imprimir.
  if (v.document.readyState === "complete") setTimeout(lanzar, 300);
  else v.addEventListener("load", () => setTimeout(lanzar, 300));
  return true;
}

const CLAVE_ESTILO = "bamar.cartelQr.estilo";

function estiloGuardado(): EstiloCartel {
  try {
    const g = localStorage.getItem(CLAVE_ESTILO);
    if (ESTILOS_CARTEL.some((e) => e.id === g)) return g as EstiloCartel;
  } catch {
    /* sin almacenamiento: queda el primero */
  }
  return "marca";
}

export default function CartelQR({
  abierto,
  onClose,
  datos,
}: {
  abierto: boolean;
  onClose: () => void;
  datos: DatosCartel;
}) {
  const [estilo, setEstilo] = useState<EstiloCartel>(estiloGuardado);
  const [error, setError] = useState("");
  const [bajando, setBajando] = useState(false);
  const nodo = useRef<HTMLDivElement>(null);
  const listo = datos.url !== "";

  useEffect(() => {
    if (abierto) setError("");
  }, [abierto]);

  const elegir = (id: EstiloCartel) => {
    setEstilo(id);
    try {
      localStorage.setItem(CLAVE_ESTILO, id);
    } catch {
      /* no es grave: se vuelve a elegir la próxima vez */
    }
  };

  const descargar = async () => {
    const el = nodo.current?.firstElementChild as HTMLElement | null;
    if (!el) return;
    setBajando(true);
    try {
      const { toPng } = await import("html-to-image");
      const png = await toPng(el, { pixelRatio: 3, backgroundColor: "#ffffff", cacheBust: true });
      const a = document.createElement("a");
      a.href = png;
      a.download = `cartel-qr-${datos.nombre.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
      a.click();
    } catch {
      setError("No se pudo generar la imagen. Probá con Imprimir y guardá como PDF.");
    } finally {
      setBajando(false);
    }
  };

  return (
    <Modal
      abierto={abierto}
      titulo="Cartel QR para el mostrador"
      subtitulo="Hoja A5. El QR lleva a tu página: elegí el diseño que más se parezca a tu local."
      onClose={onClose}
      ancho="max-w-xl"
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose}>
            Cerrar
          </Boton>
          <Boton variante="ghost" icono="download" onClick={descargar} disabled={!listo || bajando}>
            {bajando ? "Generando…" : "Descargar imagen"}
          </Boton>
          <Boton
            icono="printer"
            disabled={!listo}
            onClick={() => {
              const el = nodo.current?.firstElementChild as HTMLElement | null;
              if (el && !imprimir(el, `Cartel QR · ${datos.nombre}`)) {
                setError("El navegador bloqueó la ventana de impresión. Permití las ventanas emergentes.");
              }
            }}
          >
            Imprimir
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <ErrorMsg>{error}</ErrorMsg>
        {listo && (
          <div role="radiogroup" aria-label="Diseño del cartel" className="flex justify-center gap-2 overflow-x-auto pb-1">
            {ESTILOS_CARTEL.map((e) => {
              const activo = e.id === estilo;
              return (
                <button
                  key={e.id}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  aria-label={`Diseño ${e.nombre}`}
                  data-testid={`cartel-estilo-${e.id}`}
                  onClick={() => elegir(e.id)}
                  className={`flex flex-none flex-col items-center gap-1 rounded-xl border-2 p-1.5 transition ${
                    activo ? "border-primary bg-primary/5" : "border-transparent hover:border-borde"
                  }`}
                >
                  {/* La miniatura es el mismo cartel, a escala: lo que se ve es lo que sale. */}
                  <span aria-hidden className="pointer-events-none block overflow-hidden rounded-md shadow-sm" style={{ width: ANCHO * 0.17, height: ALTO * 0.17 }}>
                    <span style={{ display: "block", width: ANCHO, height: ALTO, transform: "scale(0.17)", transformOrigin: "top left" }}>
                      <Cartel datos={datos} estilo={e.id} />
                    </span>
                  </span>
                  <span className={`text-[12px] font-semibold ${activo ? "text-primary" : "text-texto-2"}`}>{e.nombre}</span>
                </button>
              );
            })}
          </div>
        )}
        <div className="flex justify-center overflow-x-auto rounded-xl bg-slate-100 p-3">
          <div ref={nodo} className="origin-top shadow-lg max-sm:scale-[0.78] max-sm:-mb-32">
            {listo ? (
              <Cartel datos={datos} estilo={estilo} testId="cartel-qr" />
            ) : (
              !error && <div style={{ width: ANCHO, height: ALTO, background: "#fff" }} aria-busy="true" />
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
