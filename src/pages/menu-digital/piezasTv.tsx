import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import IconoProducto from "../../components/IconoProducto";
import { achicarHastaQueEntre, type PlatoTv } from "../../lib/menuDigital/paginar";

/**
 * Lo que comparten los diseños quietos y los animados con la letra gigante
 * («A++», Kevin, 22-dic: "cuando estás lejos no se ve nada").
 */

/**
 * Un texto tan grande como entre en su lugar: arranca en `max` y baja hasta
 * que ninguna palabra se corta y el alto no pasa de `alto`. Con un tamaño fijo,
 * o la letra quedaba chica para todos por culpa del nombre más largo, o ese
 * nombre se salía de la tarjeta.
 *
 * Si ni en `min` entra, termina en puntos suspensivos: nunca se sale.
 */
export function TextoQueEntra({
  texto,
  max,
  min,
  alto,
  className = "",
  style,
}: {
  texto: string;
  max: number;
  min: number;
  /** Alto disponible en px del lienzo. Sin él, va en un solo renglón. */
  alto?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [px, setPx] = useState(max);
  // La letra (Roboto) puede llegar después del primer dibujo y es de otro ancho.
  const [fuente, setFuente] = useState(0);
  useEffect(() => {
    let vivo = true;
    void document.fonts?.ready.then(() => vivo && setFuente(1));
    return () => {
      vivo = false;
    };
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const elegido = achicarHastaQueEntre(max, min, (p) => {
      el.style.fontSize = `${p}px`;
      return el.scrollWidth <= el.clientWidth + 1 && (alto === undefined || el.scrollHeight <= alto + p * 0.1);
    });
    el.style.fontSize = `${elegido}px`;
    setPx(elegido);
  }, [texto, max, min, alto, fuente]);

  const interlineado = alto === undefined ? 1.2 : 1.06;
  const lineas: CSSProperties =
    alto === undefined
      ? { whiteSpace: "nowrap", textOverflow: "ellipsis" }
      : { display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: Math.max(1, Math.floor((alto + px * 0.1) / (px * interlineado))) };
  return (
    <span ref={ref} className={`block min-w-0 overflow-hidden ${className}`} style={{ lineHeight: interlineado, ...lineas, ...style, fontSize: px }}>
      {texto}
    </span>
  );
}

/**
 * La tarjeta de un plato con la letra gigante: la foto a la izquierda, de
 * arriba a abajo, y al lado el nombre y el precio. Con la foto arriba, el
 * nombre y el precio se repartían un tercio de la tarjeta. Las fotos de los
 * platos son casi todas paradas, así que además se cortan menos.
 *
 * En una página de una sola fila la tarjeta es más alta que ancha: ahí sí va la
 * foto arriba.
 */
export function PlatoGigante({
  plato: x,
  url,
  alto,
  columnas,
  brillo,
  precio,
  claseFoto = "",
  estiloFoto,
  children,
}: {
  plato: PlatoTv;
  url: (ruta: string) => string;
  /** Alto de la tarjeta entera. */
  alto: number;
  columnas: number;
  /** El color que va detrás de una foto sin fondo o de un ícono. */
  brillo: string;
  /** Recibe el tamaño que le toca. */
  precio: (tam: number) => ReactNode;
  claseFoto?: string;
  estiloFoto?: CSSProperties;
  /** Encima de la foto (el destello del Mosaico). */
  children?: ReactNode;
}) {
  const ancho = (1488 - (columnas - 1) * 22) / columnas;
  const parada = alto > ancho * 0.7;
  const anchoFoto = parada ? ancho : Math.round(ancho * 0.43);
  const altoFoto = parada ? Math.round(alto * 0.55) : alto;
  const doble = columnas <= 2;
  // Con centavos ("18,50") el precio es el doble de ancho que "18".
  const centavos = !Number.isInteger(x.precio);
  const tamPrecio = doble ? (centavos ? 88 : 112) : centavos ? 58 : 80;
  const gris = x.agotado ? "grayscale(1) opacity(0.55)" : undefined;
  return (
    <div className={`flex h-full ${parada ? "flex-col text-center" : ""}`}>
      <div className="relative flex shrink-0 items-center justify-center overflow-hidden" style={{ width: parada ? "100%" : anchoFoto, height: parada ? altoFoto : undefined, background: `radial-gradient(circle at 50% 55%, ${brillo}, transparent 70%)` }}>
        {x.foto ? (
          <img
            src={url(x.foto)}
            alt=""
            className={`${claseFoto} ${x.fotoSinFondo ? "object-contain" : "h-full w-full object-cover"}`}
            style={{
              ...(x.fotoSinFondo ? { width: "94%", height: "90%" } : {}),
              filter: x.fotoSinFondo ? `${gris ?? ""} drop-shadow(0 10px 14px rgba(0,0,0,0.35))` : gris,
              ...estiloFoto,
            }}
          />
        ) : (
          <span className={`inline-flex ${claseFoto}`} style={{ opacity: x.agotado ? 0.4 : 1, ...estiloFoto }}>
            <IconoProducto nombre={x.nombre} icono={x.icono} size={Math.round(Math.min(anchoFoto, altoFoto) * 0.8)} />
          </span>
        )}
        {children}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col justify-center" style={{ padding: "14px 16px 14px 20px", gap: 14, opacity: x.agotado ? 0.55 : 1 }}>
        <h3>
          <TextoQueEntra
            texto={x.nombre}
            max={doble ? 70 : 50}
            min={26}
            alto={(parada ? alto - altoFoto : alto) - 28 - 14 - tamPrecio - 6}
            className="font-extrabold"
            style={{ textDecoration: x.agotado ? "line-through" : undefined }}
          />
        </h3>
        {precio(tamPrecio)}
      </div>
    </div>
  );
}
