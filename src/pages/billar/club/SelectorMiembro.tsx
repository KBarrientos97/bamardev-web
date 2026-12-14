import { useEffect, useRef, useState } from "react";
import { Boton, Input, Modal } from "../../../components/ui";
import { ApiError } from "../../../lib/api";
import { ErrorAccion, Nota } from "../ui";
import { apiClub, type MiembroLista } from "./apiClub";
import { fmtTiempoClub } from "./calculoClub";

/**
 * Elegir al cliente frecuente de una mesa: se busca por celular o por nombre y,
 * si no está, se lo registra ahí mismo (nombre y celular, nada más). El celular
 * es lo que lo identifica: uno repetido no crea otro cliente, devuelve el que
 * ya existe. Los campos arrancan vacíos: ninguno se rellena solo.
 */
export default function SelectorMiembro({
  abierto,
  onClose,
  onElegir,
  titulo = "Club de jugadores",
}: {
  abierto: boolean;
  onClose: () => void;
  onElegir: (m: MiembroLista) => void | Promise<void>;
  titulo?: string;
}) {
  const [q, setQ] = useState("");
  const [lista, setLista] = useState<MiembroLista[] | null>(null);
  const [fallo, setFallo] = useState("");
  const [nuevo, setNuevo] = useState(false);
  const [nombre, setNombre] = useState("");
  const [celular, setCelular] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errorNuevo, setErrorNuevo] = useState("");
  const [repetido, setRepetido] = useState<{ miembroId: number; nombre: string } | null>(null);
  const pedido = useRef(0);

  useEffect(() => {
    if (!abierto) return;
    setQ("");
    setLista(null);
    setFallo("");
    setNuevo(false);
    setNombre("");
    setCelular("");
    setErrorNuevo("");
    setRepetido(null);
  }, [abierto]);

  useEffect(() => {
    if (!abierto || q.trim().length < 2) {
      setLista(null);
      return;
    }
    const mio = ++pedido.current;
    // Un respiro entre teclas: cada letra no tiene que ser un pedido.
    const t = setTimeout(() => {
      apiClub
        .miembros(q.trim(), "activos")
        .then((r) => {
          if (mio !== pedido.current) return;
          setLista(r);
          setFallo("");
        })
        .catch((err) => {
          if (mio !== pedido.current) return;
          setFallo(err instanceof Error ? err.message : "No se pudo buscar.");
        });
    }, 250);
    return () => clearTimeout(t);
  }, [q, abierto]);

  const registrar = async () => {
    if (guardando) return;
    setGuardando(true);
    setErrorNuevo("");
    setRepetido(null);
    try {
      const m = await apiClub.crearMiembro(nombre.trim(), celular.trim());
      await onElegir(m);
    } catch (err) {
      if (err instanceof ApiError && err.codigo === "CELULAR_REPETIDO") {
        const d = err.detalle as { miembroId?: number; nombre?: string } | undefined;
        if (d?.miembroId) setRepetido({ miembroId: d.miembroId, nombre: d.nombre ?? "otro cliente" });
      }
      setErrorNuevo(err instanceof Error ? err.message : "No se pudo registrar.");
    } finally {
      setGuardando(false);
    }
  };

  const elegirRepetido = async () => {
    if (!repetido) return;
    const r = await apiClub.miembros(celular.trim(), "activos").catch(() => []);
    const m = r.find((x) => x.id === repetido.miembroId);
    if (m) await onElegir(m);
  };

  const puedeRegistrar = nombre.trim().length >= 2 && celular.replace(/\D/g, "").length >= 7;

  return (
    <Modal abierto={abierto} titulo={titulo} onClose={onClose}>
      {!nuevo ? (
        <div className="space-y-3">
          <Input
            type="search"
            placeholder="Celular o nombre"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Buscar cliente frecuente"
          />
          {fallo && <ErrorAccion texto={fallo} />}
          {lista && lista.length === 0 && <Nota tono="gris">No hay nadie con eso en el club.</Nota>}
          <ul className="space-y-1.5">
            {(lista ?? []).map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => void onElegir(m)}
                  className="flex w-full items-center gap-3 rounded-xl border border-borde px-3.5 py-2.5 text-left hover:bg-muted"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-texto">{m.nombre}</span>
                    <span className="block truncate text-[12px] text-texto-3">
                      {m.celular} · {fmtTiempoClub(m.horas)} de {fmtTiempoClub(m.metaHoras)}
                    </span>
                  </span>
                  {m.recompensasDisponibles > 0 && (
                    <span className="shrink-0 rounded-full bg-primary-50 px-2 py-0.5 text-[11px] font-bold text-primary-700">
                      {m.recompensasDisponibles} {m.recompensasDisponibles === 1 ? "recompensa" : "recompensas"}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
          <Boton variante="ghost" className="w-full" onClick={() => setNuevo(true)}>
            + Registrar nuevo
          </Boton>
        </div>
      ) : (
        <div className="space-y-3">
          <label className="block text-[13px] font-semibold text-texto-2">
            Nombre
            <Input className="mt-1" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} />
          </label>
          <label className="block text-[13px] font-semibold text-texto-2">
            Celular
            <Input
              className="mt-1"
              inputMode="tel"
              value={celular}
              onChange={(e) => setCelular(e.target.value)}
              maxLength={20}
            />
          </label>
          {errorNuevo && <ErrorAccion texto={errorNuevo} />}
          {repetido && (
            <Boton variante="ghost" className="w-full" onClick={() => void elegirRepetido()}>
              <span className="truncate">Usar a {repetido.nombre}</span>
            </Boton>
          )}
          <div className="flex gap-2">
            <Boton variante="ghost" className="flex-1" onClick={() => setNuevo(false)}>
              Volver
            </Boton>
            <Boton className="flex-1" disabled={!puedeRegistrar || guardando} onClick={() => void registrar()}>
              Registrar
            </Boton>
          </div>
        </div>
      )}
    </Modal>
  );
}
