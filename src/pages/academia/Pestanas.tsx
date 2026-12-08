import type { ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useContadorPreinscripciones } from "../../lib/academia/contadorPreinscripciones";
import { usePalabras } from "../../lib/academia/usePalabras";
import { usePideFotos } from "../../lib/academia/usePideFotos";
import { revisaPagosEnLinea } from "../../lib/permisos";
import { useAuth } from "../../store/AuthContext";

/**
 * Menos renglones en el menú del instituto (dueño, 7-dic): lo que habla de lo
 * mismo va en UNA entrada con pestañas. Estudiantes junta las inscripciones
 * online (si hay alguna por atender) y las fotos por revisar; Docentes, sus pagos. Cada pestaña es la
 * pantalla de siempre en su ruta y pide su sección.
 */

interface Pestana {
  a: string;
  label: string;
  contador?: number;
}

function Barra({ etiqueta, pestanas }: { etiqueta: string; pestanas: Pestana[] }) {
  if (pestanas.length < 2) return null;
  return (
    <nav aria-label={etiqueta} className="border-b border-borde-soft bg-white">
      {/* Corren de costado en el celular en vez de partirse en dos renglones. */}
      <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6 lg:px-8">
        {pestanas.map((t) => (
          <NavLink
            key={t.a}
            to={t.a}
            end
            className={({ isActive }) =>
              `flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-3 text-sm font-semibold transition-colors ${
                isActive ? "border-primary text-primary-700" : "border-transparent text-texto-3 hover:text-texto"
              }`
            }
          >
            {t.label}
            {!!t.contador && <span className="rounded-full bg-primary-50 px-1.5 text-[12px] tabular-nums text-primary-700">{t.contador}</span>}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}

export function ConPestanasEstudiantes({ children }: { children: ReactNode }) {
  const { puede, usuario } = useAuth();
  const p = usePalabras();
  const pideFotos = usePideFotos();
  const online = puede("academia_preinscripciones");
  const porAtender = useContadorPreinscripciones(online, revisaPagosEnLinea(usuario));
  const { pathname } = useLocation();
  const pestanas: Pestana[] = [];
  if (puede("academia_alumnos")) pestanas.push({ a: "/academia/alumnos", label: p.Alumnos });
  // Con el pago obligatorio al inscribirse nada queda esperando (dueño, 7-dic):
  // la bandeja sólo se ofrece cuando hay algo por atender (o ya se está en ella).
  if (online && (porAtender > 0 || pathname === "/academia/preinscripciones"))
    pestanas.push({ a: "/academia/preinscripciones", label: "Inscripciones online", contador: porAtender });
  if (pideFotos && puede("academia_control")) pestanas.push({ a: "/academia/fotos", label: "Fotos" });
  return (
    <>
      <Barra etiqueta={p.Alumnos} pestanas={pestanas} />
      {children}
    </>
  );
}

export function ConPestanasDocentes({ children }: { children: ReactNode }) {
  const { puede } = useAuth();
  const p = usePalabras();
  const pestanas: Pestana[] = [];
  if (puede("personal")) pestanas.push({ a: "/academia/docentes", label: `${p.Docente}s` });
  if (puede("academia_planilla")) pestanas.push({ a: "/academia/planilla", label: "Pagos" });
  return (
    <>
      <Barra etiqueta={`${p.Docente}s`} pestanas={pestanas} />
      {children}
    </>
  );
}
