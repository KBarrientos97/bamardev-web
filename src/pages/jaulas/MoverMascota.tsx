import { useMemo, useState } from "react";
import { Boton, ErrorMsg, Modal } from "../../components/ui";
import { apiJaulas, type Estadia, type JaulaDelTablero } from "../../lib/jaulas/apiJaulas";
import { queHacerCon, sugerirJaula } from "../../lib/jaulas/jaulas";
import { SelectorJaula } from "./piezas";

/**
 * «Mover»: la mascota pasa a otra jaula libre de la misma sucursal (se liberó
 * la grande, o hay que juntar a dos hermanos cerca). Igual que al meterla, si
 * la nueva le queda chica se ofrece «Mover igual»; si ya la retiraron desde
 * otra PC, se cierra y el tablero se refresca sin decir nada.
 */
export default function MoverMascota({
  estadia,
  jaulas,
  onClose,
  onListo,
  onYaRetirada,
}: {
  estadia: Estadia;
  jaulas: JaulaDelTablero[];
  onClose: () => void;
  onListo: (aviso: string) => void;
  onYaRetirada: () => void;
}) {
  const libres = useMemo(() => jaulas.filter((j) => !j.estadia), [jaulas]);
  const sugerida = useMemo(
    () => sugerirJaula(libres.map((j) => ({ ...j, ocupada: false })), estadia.mascota.tamano)?.id ?? null,
    [libres, estadia.mascota.tamano],
  );
  const [elegida, setElegida] = useState<number | null>(sugerida);
  const [error, setError] = useState("");
  const [chica, setChica] = useState("");
  const [enviando, setEnviando] = useState(false);

  const mover = async (forzar: boolean) => {
    if (elegida == null) return setError("Elegí a qué jaula pasa.");
    setError("");
    setChica("");
    setEnviando(true);
    try {
      await apiJaulas.mover(estadia.id, { jaulaId: elegida, ...(forzar ? { forzar: true } : {}) });
      const jaula = jaulas.find((j) => j.id === elegida)?.nombre ?? "la otra jaula";
      onListo(`${estadia.mascota.nombre} pasó a ${jaula}.`);
    } catch (e) {
      const que = queHacerCon(e, "No se pudo mover");
      if (que.tipo === "RETIRADA") onYaRetirada();
      else if (que.tipo === "CHICA") setChica(que.mensaje);
      else setError(que.mensaje);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Modal
      abierto
      titulo={`Mover a ${estadia.mascota.nombre}`}
      subtitulo="Elegí la jaula libre a la que pasa."
      onClose={onClose}
      acciones={
        <>
          <Boton variante="ghost" onClick={onClose} disabled={enviando}>
            Cancelar
          </Boton>
          <Boton onClick={() => void mover(false)} disabled={enviando || libres.length === 0}>
            {enviando ? "Un momento…" : "Mover"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <SelectorJaula
          jaulas={libres}
          elegida={elegida}
          onElegir={(id) => {
            setElegida(id);
            setChica("");
          }}
          tamanoMascota={estadia.mascota.tamano}
          sugerida={sugerida}
        />
        <ErrorMsg>{error}</ErrorMsg>
        {chica && (
          <div role="alert" className="space-y-2 rounded-xl bg-warning-bg px-3.5 py-3 text-[13px] text-warning-text">
            <p>{chica}</p>
            <Boton variante="ghost" onClick={() => void mover(true)} disabled={enviando}>
              Mover igual
            </Boton>
          </div>
        )}
      </div>
    </Modal>
  );
}
