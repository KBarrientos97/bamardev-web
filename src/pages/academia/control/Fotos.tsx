import { useEffect, useState } from "react";
import { Icon } from "../../../components/Icon";
import PanelLateral from "../../../components/PanelLateral";
import VisorFotos from "../../../components/VisorFotos";
import { Boton, Cargando, ErrorMsg } from "../../../components/ui";
import { apiAcademia } from "../../../lib/academia/apiAcademia";
import { mesDe } from "../../../lib/academia/calendario";
import { listaDeFotos, NOMBRE_FOTO } from "../../../lib/academia/fotos";
import { fechaCorta, nombreDe } from "../../../lib/academia/formato";
import { TIPOS_FOTO, type PanelControl, type TipoFoto } from "../../../lib/academia/tipos";
import { useFiltroSede } from "../../../lib/academia/useFiltroSede";
import { fmtFecha, tiempoRelativo } from "../../../lib/format";
import { useApi } from "../../../lib/useApi";
import { BotonFila, Chip, EncabezadoPagina, LISTA, PaginaAcademia, ResumenPanel, SeccionPanel, Tarjeta } from "../piezas";
import { YNMas } from "./YNMas";

type FotoPendiente = PanelControl["fotosPorRevisar"][number];
type AprobadaPorOtro = NonNullable<PanelControl["fotosAprobadasPorOtros"]>[number];

/**
 * Fotos por revisar de a 10 (UX 13): con 150 inscripciones de marzo la lista
 * era una pared. El backend las manda todas; se pagina acá.
 */
const FOTOS_POR_PAGINA = 10;

/**
 * Estudiantes → Fotos (7-dic): la revisión de las fotos de las inscripciones,
 * que estaba arriba del Panel de control del dueño. Se revisan una tras otra
 * en el panel: "Está bien" o "Algo no cuadra" con el motivo.
 */
export default function Fotos() {
  const sede = useFiltroSede();
  const [revisando, setRevisando] = useState<FotoPendiente | null>(null);
  const [revisadas, setRevisadas] = useState<Record<number, "ok" | "observada">>({});
  const [paginaFotos, setPaginaFotos] = useState(1);
  const [aprobando, setAprobando] = useState<number | null>(null);
  const [errorFotos, setErrorFotos] = useState("");
  const datos = useApi(() => apiAcademia.control(mesDe(new Date()), sede.sucursalId), [sede.sucursalId]);
  const d = datos.datos;

  const pendientes = (d?.fotosPorRevisar ?? []).filter((f) => !revisadas[f.alumnoId]);
  const todasFotos = d?.fotosPorRevisar ?? [];
  // La lista llega cortada (50): el total dice cuántas hay de verdad (ronda 2, M2).
  const totalFotos = Math.max(d?.fotosPorRevisarTotal ?? todasFotos.length, todasFotos.length);
  const faltanVer = totalFotos - todasFotos.length;
  const pendientesTotal = pendientes.length + faltanVer;
  const paginasFotos = Math.max(1, Math.ceil(todasFotos.length / FOTOS_POR_PAGINA));
  const paginaVista = Math.min(paginaFotos, paginasFotos);
  const fotosDeLaPagina = todasFotos.slice((paginaVista - 1) * FOTOS_POR_PAGINA, paginaVista * FOTOS_POR_PAGINA);

  /**
   * A3: "Está bien" sin entrar al panel, para el que ya las vio (o confía en
   * quien inscribió). Lo que no cuadra se sigue marcando desde "Revisar".
   */
  async function aprobar(f: FotoPendiente) {
    setErrorFotos("");
    setAprobando(f.alumnoId);
    try {
      await apiAcademia.revisarFotos(f.alumnoId, { ok: true });
      setRevisadas((r) => ({ ...r, [f.alumnoId]: "ok" }));
    } catch (e) {
      setErrorFotos(e instanceof Error ? e.message : "No se pudieron aprobar las fotos");
    } finally {
      setAprobando(null);
    }
  }
  /**
   * L9: la revisión abierta desde «Aprobadas por otros» (no está entre las por
   * revisar: ya la aprobó alguien) sigue con la próxima de esa lista, no salta
   * a la cola de las que nadie revisó.
   */
  const deOtros = !!revisando && !todasFotos.some((x) => x.alumnoId === revisando.alumnoId);
  /** Lo que queda por revisar en la lista de la que vino la abierta (sin las ya revisadas acá). */
  const cola: FotoPendiente[] = deOtros
    ? (d?.fotosAprobadasPorOtros ?? []).filter((x) => !revisadas[x.alumnoId] || x.alumnoId === revisando?.alumnoId)
    : pendientes;

  return (
    // Con el panel abierto se corre a la izquierda; `w-auto` porque el `w-full` del marco más el margen se salía de la pantalla.
    <PaginaAcademia className={revisando ? "md:mr-[380px] md:w-auto" : ""}>
      <EncabezadoPagina
        titulo="Fotos por revisar"
        bajada="Foto y carnet de las inscripciones nuevas"
        acciones={
          <Boton disabled={!pendientes.length} onClick={() => setRevisando(pendientes[0])}>
            {pendientes.length
              ? faltanVer > 0
                ? `Revisar ${pendientes.length} de ${pendientesTotal} fotos`
                : `Revisar ${pendientes.length} ${pendientes.length === 1 ? "foto" : "fotos"}`
              : "Fotos al día"}
          </Boton>
        }
      />

      {sede.selector}

      {datos.error && !d ? (
        <ErrorMsg onReintentar={datos.recargar}>{datos.error}</ErrorMsg>
      ) : !d ? (
        <Cargando />
      ) : (
        <>
          <Tarjeta
            id="t-fotos"
            titulo="Fotos por revisar"
            contador={pendientesTotal}
            bajada="Inscripciones nuevas · foto y carnet por los dos lados"
            sinRelleno
          >
            {errorFotos && (
              <div className="px-4 pt-3 sm:px-5">
                <ErrorMsg>{errorFotos}</ErrorMsg>
              </div>
            )}
            {d.fotosPorRevisar.length === 0 ? (
              <p className="p-4 text-sm text-texto-3 sm:p-5">No hay fotos por revisar.</p>
            ) : (
              // En el celular, una lista con divisores; desde sm, una grilla de tarjetitas (de a dos con el panel abierto).
              <ul className={`divide-y divide-borde-soft sm:grid sm:grid-cols-2 sm:gap-3 sm:divide-y-0 sm:p-5 ${revisando ? "" : "lg:grid-cols-3"}`}>
                {fotosDeLaPagina.map((f) => {
                  const hecho = revisadas[f.alumnoId];
                  return (
                    <li
                      key={f.alumnoId}
                      className={`flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3 transition-colors sm:rounded-xl sm:border sm:border-borde-soft sm:p-3 sm:hover:border-primary-200 ${
                        hecho ? "bg-muted opacity-70" : "bg-white"
                      }`}
                    >
                      <span className="flex min-w-0 flex-1 basis-44 items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-50 text-primary-700"
                        >
                          <Icon name="camara" size={16} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-texto">{f.nombre}</span>
                          <span className="block truncate text-[12px] text-texto-3">
                            {f.inscritoPor} · {tiempoRelativo(f.inscritaEn).toLowerCase()}
                          </span>
                        </span>
                      </span>
                      {hecho ? (
                        <Chip tono={hecho === "ok" ? "verde" : "rojo"}>{hecho === "ok" ? "Revisada" : "Observada"}</Chip>
                      ) : (
                        <span className="flex shrink-0 items-center gap-2">
                          <BotonFila
                            variante="ghost"
                            onClick={() => setRevisando(f)}
                            aria-label={`Revisar la inscripción de ${f.nombre}`}
                          >
                            Revisar
                          </BotonFila>
                          <BotonFila
                            icono="check"
                            disabled={aprobando != null}
                            onClick={() => void aprobar(f)}
                            aria-label={`Aprobar las fotos de ${f.nombre}`}
                          >
                            {aprobando === f.alumnoId ? "Guardando…" : "Está bien"}
                          </BotonFila>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {faltanVer > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borde-soft px-4 py-2.5 text-[13px] text-texto-2 sm:px-5">
                <span>
                  Se muestran las primeras {todasFotos.length}, y {faltanVer} más. Al revisarlas, actualizá para ver las que siguen.
                </span>
                <BotonFila variante="ghost" onClick={datos.recargar}>
                  Actualizar
                </BotonFila>
              </div>
            )}
            {paginasFotos > 1 && (
              <nav
                aria-label="Páginas de fotos por revisar"
                className="flex items-center justify-between gap-3 border-t border-borde-soft px-4 py-2.5 text-[13px] text-texto-2 sm:px-5"
              >
                <span className="tabular-nums">
                  {(paginaVista - 1) * FOTOS_POR_PAGINA + 1}–{Math.min(todasFotos.length, paginaVista * FOTOS_POR_PAGINA)} de{" "}
                  {todasFotos.length}
                </span>
                <span className="flex gap-2">
                  <BotonFila variante="ghost" disabled={paginaVista <= 1} onClick={() => setPaginaFotos(paginaVista - 1)}>
                    Anteriores
                  </BotonFila>
                  <BotonFila variante="ghost" disabled={paginaVista >= paginasFotos} onClick={() => setPaginaFotos(paginaVista + 1)}>
                    Siguientes
                  </BotonFila>
                </span>
              </nav>
            )}
          </Tarjeta>

          <AprobadasPorOtros
            filas={d.fotosAprobadasPorOtros ?? []}
            total={d.fotosAprobadasPorOtrosTotal}
            dias={d.fotosAprobadasPorOtrosDias}
            revisadas={revisadas}
            onRevisar={setRevisando}
          />

          <FotosObservadas filas={d.fotosObservadas ?? []} total={d.fotosObservadasTotal} />

          <FotosFaltan filas={d.fotosFaltan ?? []} total={d.fotosFaltanTotal} />
        </>
      )}

      {revisando && (
        <PanelRevision
          key={revisando.alumnoId}
          f={revisando}
          restan={cola.filter((x) => x.alumnoId !== revisando.alumnoId).length}
          onCerrar={() => setRevisando(null)}
          onRevisada={(resultado) => {
            setRevisadas((r) => ({ ...r, [revisando.alumnoId]: resultado }));
            const siguiente = cola.find((x) => x.alumnoId !== revisando.alumnoId);
            setRevisando(siguiente ?? null);
          }}
        />
      )}
    </PaginaAcademia>
  );
}

/**
 * L9 (28-oct): las fotos que aprobó alguien que no es el administrador (la
 * recepción, con el permiso que el dueño le dio desde Roles) en los últimos
 * días. Salieron de «Fotos por revisar», pero el dueño las puede volver a
 * mirar: «Revisar» abre el mismo panel. Al revisarlas él (o si cambian una
 * foto) dejan de venir.
 */
function AprobadasPorOtros({
  filas,
  total,
  dias,
  revisadas,
  onRevisar,
}: {
  filas: AprobadaPorOtro[];
  total?: number;
  dias?: number;
  revisadas: Record<number, "ok" | "observada">;
  onRevisar: (f: AprobadaPorOtro) => void;
}) {
  if (!filas.length) return null;
  return (
    <Tarjeta
      id="t-aprobadas-otros"
      titulo="Aprobadas por otros"
      contador={Math.max(total ?? 0, filas.length)}
      bajada={`Las aprobó la recepción${dias ? ` en los últimos ${dias} días` : ""}: podés volver a mirarlas`}
      sinRelleno
    >
      <ul className={LISTA.lista}>
        {filas.map((f) => {
          const hecho = revisadas[f.alumnoId];
          const quien = [f.aprobadaPor ? `aprobó ${f.aprobadaPor}` : null, tiempoRelativo(f.aprobadaEn).toLowerCase()].filter(Boolean).join(" · ");
          return (
            <li key={f.alumnoId} className={`flex flex-wrap items-center justify-between gap-3 ${LISTA.itemHover} ${hecho ? "opacity-70" : ""}`}>
              <span className="flex min-w-0 flex-1 items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"
                >
                  <Icon name="check" size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-texto">{f.nombre}</span>
                  <span className="block truncate text-[12px] text-texto-3">
                    {[quien, f.grupo ? nombreDe(f.grupo) : null].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </span>
              {hecho ? (
                <Chip tono={hecho === "ok" ? "verde" : "rojo"}>{hecho === "ok" ? "Revisada" : "Observada"}</Chip>
              ) : (
                <BotonFila variante="ghost" onClick={() => onRevisar(f)} aria-label={`Volver a revisar las fotos de ${f.nombre}`}>
                  Revisar
                </BotonFila>
              )}
            </li>
          );
        })}
      </ul>
      <YNMas mostradas={filas.length} total={total} />
    </Tarjeta>
  );
}

/**
 * Las observadas (QA ronda 2, B-06): el dueño marcó que algo no cuadra y ya
 * no esperan su revisión sino que la recepción cambie la foto. Antes se
 * caían de todas las listas; acá quedan a la vista, con el motivo, hasta que
 * alguien sube la foto nueva (y vuelven a "por revisar").
 */
function FotosObservadas({ filas, total }: { filas: NonNullable<PanelControl["fotosObservadas"]>; total?: number }) {
  if (!filas.length) return null;
  return (
    <Tarjeta id="t-observadas" titulo="Fotos observadas" contador={Math.max(total ?? 0, filas.length)} bajada="Esperan que la recepción cambie la foto" sinRelleno>
      <ul className={LISTA.lista}>
        {filas.map((f) => {
          const cuales = listaDeFotos(f.observadas);
          const quien = [f.observadaPor, f.observadaEn ? tiempoRelativo(f.observadaEn).toLowerCase() : null].filter(Boolean).join(" · ");
          return (
            <li key={f.alumnoId} className={`flex flex-wrap items-center justify-between gap-3 ${LISTA.itemHover}`}>
              <span className="flex min-w-0 flex-1 items-start gap-3">
                <span
                  aria-hidden="true"
                  className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger-bg text-danger-text"
                >
                  <Icon name="alert" size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-texto">{f.nombre}</span>
                  <span className="block text-[13px] text-danger-text">
                    {f.observacion ?? "Observada"}
                    {cuales && <span className="text-texto-3"> · {cuales}</span>}
                  </span>
                  {(quien || f.grupo) && (
                    <span className="block truncate text-[12px] text-texto-3">
                      {[f.grupo ? nombreDe(f.grupo) : null, quien ? `observó ${quien}` : null].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
              </span>
              <BotonFila variante="ghost" icono="user" a={`/academia/alumnos/${f.alumnoId}`} aria-label={`Ver la ficha de ${f.nombre}`}>
                Ver ficha
              </BotonFila>
            </li>
          );
        })}
      </ul>
      <YNMas mostradas={filas.length} total={total} />
    </Tarjeta>
  );
}

/**
 * «Faltan fotos» (D3, 26-oct): quienes llegaron sin el carnet y se inscribieron
 * igual, con las fotos para después. No esperan al dueño sino a la recepción,
 * que las tiene que cargar en la ficha. Si el instituto no las pide, el backend
 * manda la lista vacía y el bloque no se dibuja.
 */
function FotosFaltan({ filas, total }: { filas: NonNullable<PanelControl["fotosFaltan"]>; total?: number }) {
  if (!filas.length) return null;
  return (
    <Tarjeta id="t-faltan-fotos" titulo="Faltan fotos" contador={Math.max(total ?? 0, filas.length)} bajada="Se inscribieron sin las fotos: hay que cargarlas" sinRelleno>
      <ul className={LISTA.lista}>
        {filas.map((f) => {
          const cuales = listaDeFotos(f.faltan ?? []);
          return (
            <li key={f.alumnoId} className={`flex flex-wrap items-center justify-between gap-3 ${LISTA.itemHover}`}>
              <span className="flex min-w-0 flex-1 items-start gap-3">
                <span aria-hidden="true" className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warning-bg text-warning-text">
                  <Icon name="camara" size={16} />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-texto">{f.nombre}</span>
                  <span className="block text-[13px] text-warning-text">{cuales ? `Falta: ${cuales}` : "Faltan fotos"}</span>
                  <span className="block truncate text-[12px] text-texto-3">
                    {[f.grupo ? nombreDe(f.grupo) : null, f.inscritoPor ? `inscribió ${f.inscritoPor}` : null, f.inscritaEn ? tiempoRelativo(f.inscritaEn).toLowerCase() : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </span>
              <BotonFila variante="ghost" icono="user" a={`/academia/alumnos/${f.alumnoId}`} aria-label={`Ver la ficha de ${f.nombre}`}>
                Ver ficha
              </BotonFila>
            </li>
          );
        })}
      </ul>
      <YNMas mostradas={filas.length} total={total} />
    </Tarjeta>
  );
}

/**
 * La revisión de una inscripción: las 3 fotos al lado de lo que se tipeó
 * (nombre, CI, nacimiento) para ver si cuadra. "Está bien" la marca
 * revisada; "Algo no cuadra" pide el motivo y la deja observada. Después
 * pasa a la siguiente.
 */
function PanelRevision({
  f,
  restan,
  onCerrar,
  onRevisada,
}: {
  f: FotoPendiente;
  restan: number;
  onCerrar: () => void;
  onRevisada: (r: "ok" | "observada") => void;
}) {
  const [urls, setUrls] = useState<Partial<Record<TipoFoto, string>>>({});
  /** L4: la foto abierta en grande (su lugar en TIPOS_FOTO), o null. */
  const [viendo, setViendo] = useState<number | null>(null);
  const [observando, setObservando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let vigente = true;
    const creadas: string[] = [];
    for (const tipo of TIPOS_FOTO) {
      apiAcademia
        .fotoComoUrl(f.alumnoId, tipo)
        .then((u) => {
          creadas.push(u);
          if (vigente) setUrls((x) => ({ ...x, [tipo]: u }));
        })
        .catch(() => {
          /* queda el marco vacío */
        });
    }
    return () => {
      vigente = false;
      creadas.forEach((u) => URL.revokeObjectURL?.(u));
    };
  }, [f.alumnoId]);

  async function revisar(ok: boolean) {
    if (!ok && motivo.trim().length < 3) return setError("Contá en pocas palabras qué no cuadra.");
    setOcupado(true);
    setError("");
    try {
      await apiAcademia.revisarFotos(f.alumnoId, ok ? { ok: true } : { ok: false, observacion: motivo.trim() });
      onRevisada(ok ? "ok" : "observada");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <PanelLateral
      abierto
      titulo={f.nombre}
      subtitulo={`${f.inscritoPor} · ${fechaCorta(f.inscritaEn)} · ${nombreDe(f.grupo)}`}
      onClose={onCerrar}
      acciones={
        <>
          {observando ? (
            <div className="flex gap-2">
              <Boton className="flex-1" variante="danger" disabled={ocupado} onClick={() => void revisar(false)}>
                Guardar motivo
              </Boton>
              <Boton variante="ghost" onClick={() => setObservando(false)}>
                Cancelar
              </Boton>
            </div>
          ) : (
            <div className="flex gap-2">
              <Boton className="flex-1" icono="check" disabled={ocupado} onClick={() => void revisar(true)}>
                Está bien
              </Boton>
              <Boton variante="ghost" className="flex-1" onClick={() => setObservando(true)}>
                Algo no cuadra
              </Boton>
            </div>
          )}
          <span className="text-center text-[12px] text-texto-3">{restan ? `Quedan ${restan} por revisar` : "Es la última"}</span>
        </>
      }
    >
      <div>
        <SeccionPanel titulo="Lo que se tipeó">
          <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-3">
            <Foto url={urls.FOTO} titulo={NOMBRE_FOTO.FOTO} alto onVer={() => setViendo(0)} />
            <ResumenPanel className="self-start">
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-texto-4">Nombre tipeado</dt>
                  <dd className="font-semibold text-texto">{f.nombre}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-texto-4">CI</dt>
                  <dd className="tabular-nums text-texto">{f.ci ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-texto-4">Fecha de nacimiento</dt>
                  <dd className="tabular-nums text-texto">{f.fechaNacimiento ? fmtFecha(f.fechaNacimiento) : "—"}</dd>
                </div>
              </dl>
            </ResumenPanel>
          </div>
        </SeccionPanel>
        <SeccionPanel titulo="Carnet">
          <div className="space-y-3">
            <Foto url={urls.CI_ANVERSO} titulo={NOMBRE_FOTO.CI_ANVERSO} onVer={() => setViendo(1)} />
            <Foto url={urls.CI_REVERSO} titulo={NOMBRE_FOTO.CI_REVERSO} onVer={() => setViendo(2)} />
          </div>
        </SeccionPanel>
        {observando && (
          <SeccionPanel titulo="Motivo">
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold text-texto-2">¿Qué no cuadra?</span>
              <textarea
                rows={3}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Por ejemplo: la foto no coincide con la del carnet"
                className="w-full rounded-xl border border-borde bg-white px-3.5 py-2.5 text-sm text-texto outline-none focus:border-primary focus:ring-2 focus:ring-primary-100"
              />
            </label>
          </SeccionPanel>
        )}
        <ErrorMsg>{error}</ErrorMsg>
      </div>
      {viendo != null && (
        <VisorFotos
          fotos={TIPOS_FOTO.map((t) => ({ url: urls[t], titulo: NOMBRE_FOTO[t] }))}
          inicial={viendo}
          titulo={f.nombre}
          onCerrar={() => setViendo(null)}
        />
      )}
    </PanelLateral>
  );
}

/**
 * Una foto del panel de revisión. Tocarla la abre en grande (L4): acá la cara
 * mide 96 px y el carnet no se alcanza a leer. El carnet va entero
 * (`object-contain`): recortado se perdían los bordes; la cara sí llena su
 * marco.
 */
function Foto({ url, titulo, alto = false, onVer }: { url?: string; titulo: string; alto?: boolean; onVer: () => void }) {
  const marco = `flex w-full items-center justify-center overflow-hidden rounded-xl border border-borde-soft bg-muted ${alto ? "aspect-[3/4]" : "aspect-[16/10]"}`;
  return (
    <figure>
      {url ? (
        <button
          type="button"
          onClick={onVer}
          aria-label={`Ver en grande: ${titulo}`}
          className={`${marco} cursor-zoom-in transition-colors hover:border-primary-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-100`}
        >
          <img src={url} alt={titulo} className={`h-full w-full ${alto ? "object-cover" : "object-contain"}`} />
        </button>
      ) : (
        <div className={marco}>
          <Icon name="camara" size={20} className="text-texto-4" />
        </div>
      )}
      <figcaption className="mt-1 text-[12px] text-texto-3">{titulo}</figcaption>
    </figure>
  );
}
