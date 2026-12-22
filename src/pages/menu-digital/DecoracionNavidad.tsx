import "./animado.css";
import type { CSSProperties } from "react";
import { esClaro } from "../../lib/tickets/llamado";
import type { NavidadMenu } from "../../types/menuDigital";

/**
 * La decoración de Navidad de una TV del menú (Kevin, 22-dic). Va encima de
 * cualquier diseño, quieto o animado: al sacarla la TV queda como estaba.
 *
 * Son dos capas. `FondoNavidad` (nieve, estrellas y pinos) va DETRÁS de los
 * platos: nada pasa por encima de un nombre ni de un precio. `GuirnaldaNavidad`
 * cuelga arriba, en los px que el tablero le deja libres (`AIRE_NAVIDAD`).
 *
 * Todo con transform y opacity, como el resto de animado.css: los TV box son
 * de pocos recursos.
 */

const FOCOS = ["#FF4D4D", "#FFD166", "#4CD97B", "#5BC0FF"];

/** `demora` negativa: la nieve ya está cayendo cuando la TV arranca. */
function Nieve({ copos, color }: { copos: number; color: string }) {
  return (
    <>
      {Array.from({ length: copos }, (_, i) => {
        const lado = 6 + ((i * 5) % 11);
        const y = (i * 211 + 60) % 880;
        const ms = 11000 + ((i * 1370) % 9000);
        return (
          <span
            key={i}
            className="absolute rounded-full"
            style={
              {
                left: `${(i * 61.8) % 100}%`,
                top: y,
                width: lado,
                height: lado,
                background: color,
                // Suaves: atrás de una lista pasan entre los nombres.
                opacity: 0.22 + ((i * 3) % 5) * 0.07,
                "--y": `${y}px`,
                "--x": `${i % 2 ? 70 : -60}px`,
                animation: `md-nevar ${ms}ms linear -${(i * 1913) % ms}ms infinite`,
              } as CSSProperties
            }
          />
        );
      })}
    </>
  );
}

function Estrellas() {
  return (
    <>
      {Array.from({ length: 34 }, (_, i) => {
        const lado = 3 + (i % 3) * 2;
        return (
          <span
            key={i}
            className="absolute rounded-full"
            style={{
              left: `${(i * 38.2 + 3) % 100}%`,
              top: (i * 97 + 20) % 620,
              width: lado,
              height: lado,
              background: i % 4 ? "#FFFFFF" : "#FFD166",
              opacity: 0.7,
              animation: `md-titilar ${2400 + (i % 5) * 600}ms ease-in-out -${i * 370}ms infinite`,
            }}
          />
        );
      })}
    </>
  );
}

/** Un pino de tres pisos, con la punta en (x, y). */
function pino(x: number, y: number, alto: number): string {
  const a = alto * 0.36;
  const piso = (k: number, ancho: number) => `M${x} ${y + alto * k}l${a * ancho} ${alto * 0.42}h${-2 * a * ancho}z`;
  return `${piso(0, 0.6)}${piso(0.25, 0.8)}${piso(0.52, 1)}`;
}

export function FondoNavidad({ estilo, fondo }: { estilo: NavidadMenu; fondo: string }) {
  const claro = esClaro(fondo);
  const nieve = claro ? "#6FA8D6" : "#FFFFFF";
  const pinos = [40, 150, 235, 1330, 1440, 1550].map((x, i) => pino(x, 640 + ((i * 37) % 70), 200)).join("");
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {estilo === "noche" && (
        <>
          <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, #071029 0%, #12305E 100%)" }} />
          <Estrellas />
        </>
      )}
      <svg viewBox="0 0 1600 900" className="absolute inset-0 h-full w-full">
        <path d={pinos} fill={estilo === "noche" ? "#0A2A2E" : claro ? "#1F6B43" : "#063B22"} opacity={estilo === "noche" ? 0.9 : claro ? 0.16 : 0.4} />
        <path d="M0 850 Q 220 770 480 835 T 980 825 T 1600 800 V 900 H 0 Z" fill={nieve} opacity={claro ? 0.2 : 0.14} />
        <path d="M0 880 Q 300 820 700 868 T 1600 846 V 900 H 0 Z" fill={nieve} opacity={claro ? 0.25 : 0.2} />
      </svg>
      <Nieve copos={estilo === "clasica" ? 20 : 30} color={nieve} />
    </div>
  );
}

const TRAMOS = 8;
const ANCHO = 1600 / TRAMOS;
/** La altura de la guirnalda en un punto: cuelga entre clavo y clavo. */
const caida = (x: number) => {
  const t = (x % ANCHO) / ANCHO;
  return 4 + 4 * 18 * t * (1 - t);
};
const CUERDA = `M0 4${Array.from({ length: TRAMOS }, (_, i) => `Q${i * ANCHO + ANCHO / 2} 40 ${(i + 1) * ANCHO} 4`).join("")}`;

/** Arriba, de punta a punta: luces de colores o, en la Clásica, rama de pino con esferas. */
export function GuirnaldaNavidad({ estilo, fondo }: { estilo: NavidadMenu; fondo: string }) {
  const clasica = estilo === "clasica";
  const cada = clasica ? 50 : 40;
  const luces = Array.from({ length: Math.floor(1600 / cada) }, (_, i) => i * cada + cada / 2);
  return (
    <svg viewBox="0 0 1600 50" className="pointer-events-none absolute left-0 top-0" style={{ width: 1600, height: 50, zIndex: 3 }} aria-hidden="true">
      {clasica ? (
        <>
          <path d={CUERDA} fill="none" stroke="#0B4D2C" strokeWidth={15} />
          <path d={CUERDA} fill="none" stroke="#1F8A4C" strokeWidth={17} strokeDasharray="3 5" />
        </>
      ) : (
        <path d={CUERDA} fill="none" stroke={esClaro(fondo) ? "#2F5D45" : "#0A2F1C"} strokeWidth={4} />
      )}
      {luces.map((x, i) => {
        const y = caida(x) + (clasica ? 9 : 11);
        const color = clasica ? ["#FFD45E", "#FFFFFF", "#E8322B"][i % 3] : FOCOS[i % FOCOS.length];
        return (
          <g key={x} style={{ animation: `md-foquito 2400ms ease-in-out -${(i % 3) * 800}ms infinite` }}>
            {!clasica && <circle cx={x} cy={y + 2} r={14} fill={color} opacity={0.28} />}
            {clasica ? <circle cx={x} cy={y} r={8} fill={color} /> : <ellipse cx={x} cy={y + 2} rx={6} ry={9} fill={color} />}
            <circle cx={x - 2.5} cy={y - 2} r={2} fill="#FFFFFF" opacity={0.8} />
          </g>
        );
      })}
    </svg>
  );
}

/** Los dos arbolitos con regalos de la presentación con el logo. */
export function ArbolesNavidad() {
  return (
    <>
      {[60, 1300].map((left) => (
        <svg key={left} viewBox="0 0 240 340" className="pointer-events-none absolute" style={{ left, bottom: 26, width: 240, height: 340 }} aria-hidden="true">
          <rect x={106} y={268} width={28} height={40} fill="#7A4A21" />
          <path d="M120 40 178 128H62Z M120 92 200 196H40Z M120 152 220 274H20Z" fill="#1F8A4C" />
          <path d="M120 40V274H20L98 152H84L40 196 92 128H62Z" fill="#000000" opacity={0.12} />
          {[[96, 116], [142, 110], [76, 178], [122, 168], [166, 184], [54, 252], [102, 240], [148, 252], [190, 256]].map(([x, y], i) => (
            <circle key={x} cx={x} cy={y} r={9} fill={FOCOS[i % 4]} style={{ animation: `md-foquito 2400ms ease-in-out -${(i % 3) * 800}ms infinite` }} />
          ))}
          <path d="M120 8 128 30 151 31 133 45 139 67 120 54 101 67 107 45 89 31 112 30Z" fill="#FFD166" />
          <g>
            <rect x={22} y={278} width={62} height={48} rx={4} fill="#E8322B" />
            <rect x={48} y={278} width={10} height={48} fill="#FFD166" />
            <rect x={150} y={286} width={74} height={40} rx={4} fill="#FFFFFF" />
            <rect x={182} y={286} width={10} height={40} fill="#E8322B" />
            <path d="M53 278q-22-18-20 0zM53 278q22-18 20 0z" fill="#FFD166" />
            <path d="M187 286q-22-18-20 0zM187 286q22-18 20 0z" fill="#E8322B" />
          </g>
        </svg>
      ))}
    </>
  );
}
