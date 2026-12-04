import { useEffect, useRef, type ReactNode } from "react";
import { useConsultaMedia } from "../lib/agenda/useEsCelular";
import { Icon } from "./Icon";
import { Modal } from "./ui";

/**
 * Los paneles de escritorio abiertos, el último arriba. Escape cierra sólo el
 * de arriba: con uno encima de otro (el aula dentro de la sede) cerraba los dos
 * y se perdía lo tipeado (ronda 1, W5).
 */
const pilaDePaneles: symbol[] = [];

/**
 * El detalle de una fila (PLAN-ACADEMIAS §5, versión limpia): tocar la fila
 * abre un panel lateral de 380 px en escritorio, o una hoja inferior en el
 * celular, con el detalle y las acciones. La fila no dibuja todas sus
 * acciones: a lo sumo un enlace ("Cobrar").
 *
 * En escritorio el panel no tapa la lista con un velo: se puede tocar otra
 * fila y el panel cambia (como en el lienzo E3 v2). Escape lo cierra. Quien
 * lo usa le deja lugar a la derecha con `ESPACIO_PANEL` mientras está abierto.
 */
export default function PanelLateral({
  abierto,
  titulo,
  subtitulo,
  onClose,
  children,
  acciones,
  cerrarAlClicAfuera,
  ventana = false,
}: {
  abierto: boolean;
  titulo: string;
  subtitulo?: string;
  onClose: () => void;
  children: ReactNode;
  /** Abajo, fijas: la acción principal primero y a lo ancho. */
  acciones?: ReactNode;
  /**
   * `false` en los paneles con formulario: en el celular son una hoja y un
   * toque afuera borraba lo tipeado (ver `Modal`). Se cierra con la X o Cancelar.
   */
  cerrarAlClicAfuera?: boolean;
  /**
   * Una ventana grande al centro en vez del panel del costado: el centro de un
   * grupo, que con su lista de estudiantes no entraba en una columna (3-dic).
   * En el celular sigue siendo la hoja de siempre.
   */
  ventana?: boolean;
}) {
  const celular = useConsultaMedia("(max-width: 767px)");
  /** Se dibuja como diálogo (`Modal`), que ya maneja Escape y el foco. */
  const dialogo = celular || ventana;
  // El `onClose` de quien lo usa suele ser una función en línea, nueva en cada
  // render: si el efecto dependiera de ella se volvería a registrar a cada
  // vuelta (cuando vence un aviso, por ejemplo) y el panel de abajo pasaría a ser
  // el "de arriba" de la pila, cerrándose con Escape en lugar del aula que está
  // encima (ronda 2, B2). Se lee de una ref y el registro es uno solo.
  const alCerrar = useRef(onClose);
  alCerrar.current = onClose;

  useEffect(() => {
    if (!abierto || dialogo) return;
    const mio = Symbol("panel");
    pilaDePaneles.push(mio);
    const alTecla = (e: KeyboardEvent) => {
      // Con un diálogo encima (un motivo, un PIN), Escape es de él. Y entre
      // paneles, del que está arriba.
      if (e.key === "Escape" && pilaDePaneles[pilaDePaneles.length - 1] === mio && !document.querySelector('[role="dialog"][aria-modal="true"]')) alCerrar.current();
    };
    document.addEventListener("keydown", alTecla);
    return () => {
      document.removeEventListener("keydown", alTecla);
      const i = pilaDePaneles.indexOf(mio);
      if (i >= 0) pilaDePaneles.splice(i, 1);
    };
  }, [abierto, dialogo]);

  // Foco (ronda 2, B8): al abrirse en escritorio el panel recibe el foco (si adentro
  // no hay ya un campo con `autoFocus`) y al cerrarse se lo devuelve a lo que lo
  // abrió. Sin esto, quien navega con teclado o lector de pantalla quedaba en la fila
  // de atrás sin saber que apareció algo, y al cerrar perdía el lugar. En el celular es
  // un `Modal`, que ya lo maneja.
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!abierto || dialogo) return;
    const anterior = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (panel.current && !panel.current.contains(document.activeElement)) panel.current.focus({ preventScroll: true });
    return () => {
      if (anterior && anterior.isConnected) anterior.focus({ preventScroll: true });
    };
  }, [abierto, dialogo]);

  if (!abierto) return null;

  if (dialogo) {
    return (
      <Modal
        abierto
        titulo={titulo}
        subtitulo={subtitulo}
        onClose={onClose}
        ancho={ventana ? "max-w-5xl" : "max-w-md"}
        cerrarAlClicAfuera={cerrarAlClicAfuera}
        acciones={
          acciones ? (
            <div className={`flex w-full flex-col gap-2 ${ventana ? "sm:flex-row sm:flex-wrap sm:items-center sm:justify-end" : ""}`}>{acciones}</div>
          ) : undefined
        }
      >
        {children}
      </Modal>
    );
  }

  return (
    <aside
      ref={panel}
      role="complementary"
      aria-label={titulo}
      tabIndex={-1}
      className="fixed inset-y-0 right-0 z-30 flex w-[380px] max-w-full flex-col border-l border-borde bg-white shadow-[-12px_0_32px_rgba(15,23,42,0.06)] focus:outline-none"
    >
      <header className="flex items-start justify-between gap-3 border-b border-borde-soft px-6 pb-4 pt-6">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-texto">{titulo}</h2>
          {subtitulo && <p className="mt-0.5 text-[13px] text-texto-3">{subtitulo}</p>}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-borde bg-white text-texto-2 transition-colors hover:border-primary-200 hover:bg-muted"
        >
          <Icon name="close" size={18} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
      {acciones && <div className="flex flex-col gap-2 border-t border-borde-soft bg-muted px-6 py-4">{acciones}</div>}
    </aside>
  );
}
