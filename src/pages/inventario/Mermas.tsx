import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Chips, EncabezadoPagina } from "../../components/filtros";
import { AvisoOk, Badge, Boton, Cargando, Confirmar, ErrorMsg, useAviso } from "../../components/ui";
import { cierreMesDe } from "../../lib/cierreMes";
import { apiComidaPersonal } from "../../lib/comidaPersonal/api";
import { TEXTO_LISTO_COMIDA, textoDeLineas } from "../../lib/comidaPersonal/comidaPersonal";
import type { ComidaPersonal } from "../../lib/comidaPersonal/tipos";
import { fmtCantidad, fmtFechaHora, fmtMoney, isoDia } from "../../lib/format";
import { apiMermas } from "../../lib/mermas/api";
import { motivoQueMas, nombreDelMotivo } from "../../lib/mermas/mermas";
import type { Merma, ResumenMermas } from "../../lib/mermas/tipos";
import { tienePermiso } from "../../lib/permisos";
import { PERIODOS, rangoDelPeriodo, type PeriodoProduccion } from "../../lib/recetas/produccion";
import { useApi } from "../../lib/useApi";
import { useSucursales } from "../../lib/useSucursales";
import { useAuth } from "../../store/AuthContext";
import AnularComida from "./comidaPersonal/AnularComida";
import FormComidaPersonal from "./comidaPersonal/FormComidaPersonal";
import FormMerma from "./mermas/FormMerma";
import { PREGUNTA_ANULAR_MERMA, textoCantidadMerma, textoListoMerma } from "./mermas/textos";

/**
 * «Mermas» del restaurante (CONTRATO-produccion-mermas §4.2, 29-nov): lo que se
 * perdió sin venderse, con su motivo y lo que costó. Arriba, cuántas fueron,
 * cuánto se perdió y el motivo que más pesó (el resumen lo manda el backend ya
 * calculado: las anuladas no cuentan); abajo, cada merma con «Anular».
 *
 * Existe sólo con las recetas prendidas (ver `mermas` en `lib/permisos.ts`),
 * para quien maneja los insumos. La plata, sólo para quien ve los costos.
 *
 * Desde el 10-dic tiene dos pestañas: «Mermas» (producto dañado) y «Comida del
 * personal» (CONTRATO-comida-personal §2, pedido de Kevin: «mermas dejarlo para
 * producto dañado»). Cada una con su botón, sus tarjetas y su lista; el período y
 * la sucursal se comparten. La pestaña va en la URL (`?ver=personal`) para que
 * «Atrás» y recargar no la pierdan.
 *
 * No es la pantalla de mermas de la farmacia (`pages/farmacia/Mermas.tsx`, en
 * Reportes): ésa es otra cosa, de otro rubro.
 */
type Pestana = "mermas" | "personal";
const PESTANAS: readonly (readonly [Pestana, string])[] = [
  ["mermas", "Mermas"],
  ["personal", "Comida del personal"],
];

export default function Mermas() {
  const [params, setParams] = useSearchParams();
  const pestana: Pestana = params.get("ver") === "personal" ? "personal" : "mermas";
  // Los chips de sucursal, con el criterio de «Preparar»: sólo a la organización que ve dos o más.
  const suc = useSucursales({ incluirDepositos: true });
  const sucursalId = suc.elegirSucursal ? suc.sucursalId : null;
  const [periodo, setPeriodo] = useState<PeriodoProduccion>("SEMANA");
  const { negocio } = useAuth();
  const rango = rangoDelPeriodo(periodo, isoDia(new Date()), cierreMesDe(negocio));
  const [registrando, setRegistrando] = useState(false);
  // El cartel de «Listo» y los errores de anular son de cada pestaña: se limpian al cambiar de una a otra.
  const [errorAccion, setErrorAccion] = useState("");
  const personal = pestana === "personal";

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 sm:p-5">
      <EncabezadoPagina
        titulo="Mermas"
        subtitulo={personal ? "Lo que comió el personal" : "Lo que se perdió sin venderse"}
        accion={
          <Boton
            icono="plus"
            className="min-h-11"
            onClick={() => {
              setErrorAccion("");
              setRegistrando(true);
            }}
          >
            {personal ? "Registrar comida del personal" : "Registrar merma"}
          </Boton>
        }
      />

      <Chips
        titulo="Ver"
        valor={pestana}
        opciones={PESTANAS}
        envolver
        onChange={(v) => {
          setRegistrando(false);
          setErrorAccion("");
          setParams(v === "personal" ? { ver: "personal" } : {}, { replace: true });
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Chips titulo="Período" valor={periodo} opciones={PERIODOS} onChange={setPeriodo} envolver />
        {suc.elegirSucursal && (
          <Chips titulo="Sucursal" valor={suc.valorChip} opciones={suc.opciones} onChange={suc.alElegir} envolver />
        )}
      </div>

      {personal ? (
        <PestanaComida
          rango={rango}
          sucursalId={sucursalId}
          registrando={registrando}
          onCerrarRegistro={() => setRegistrando(false)}
          mostrarSucursal={suc.mostrarColumna}
        />
      ) : (
        <PestanaMermas
          rango={rango}
          sucursalId={sucursalId}
          registrando={registrando}
          onCerrarRegistro={() => setRegistrando(false)}
          mostrarSucursal={suc.mostrarColumna}
          errorAccion={errorAccion}
          setErrorAccion={setErrorAccion}
        />
      )}
    </div>
  );
}

type MostrarSucursal = ReturnType<typeof useSucursales>["mostrarColumna"];

/** La pestaña «Mermas»: producto dañado, vencido o que se cayó. */
function PestanaMermas({
  rango,
  sucursalId,
  registrando,
  onCerrarRegistro,
  mostrarSucursal,
  errorAccion,
  setErrorAccion,
}: {
  rango: { desde: string; hasta: string };
  sucursalId: number | null;
  registrando: boolean;
  onCerrarRegistro: () => void;
  mostrarSucursal: MostrarSucursal;
  errorAccion: string;
  setErrorAccion: (e: string) => void;
}) {
  const { usuario } = useAuth();
  // La plata, sólo para quien ve los costos (el backend la manda en null igual).
  const veCostos = tienePermiso(usuario, "costos.ver");
  // La clave es lo que se pide (los días y la sucursal), no el chip: dos chips que piden lo mismo no esperan nada.
  const clave = `${rango.desde}:${rango.hasta}:${sucursalId ?? ""}`;
  const lista = useApi(() => apiMermas.listar({ ...rango, sucursalId }), [clave], { clave });
  const [aviso, setAviso] = useAviso();
  const [aAnular, setAAnular] = useState<Merma | null>(null);
  const [anulando, setAnulando] = useState(false);

  const mermas = lista.datos?.mermas ?? [];
  // La sucursal de cada merma, sólo a la organización y si hay de más de una.
  const conSucursal = mostrarSucursal(mermas, (m) => m.almacen?.id);

  async function anular() {
    if (!aAnular || anulando) return;
    setAnulando(true);
    setErrorAccion("");
    try {
      await apiMermas.anular(aAnular.id);
      setAAnular(null);
      lista.recargar();
    } catch (e) {
      // El del backend tal cual («Esta merma ya está anulada»).
      setAAnular(null);
      setErrorAccion(e instanceof Error ? e.message : "No se pudo anular la merma.");
    } finally {
      setAnulando(false);
    }
  }

  return (
    <>
      <AvisoOk>{aviso}</AvisoOk>
      <ErrorMsg>{errorAccion}</ErrorMsg>

      {lista.error && !lista.datos ? (
        <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
      ) : !lista.datos ? (
        <Cargando />
      ) : (
        <>
          <Cifras resumen={lista.datos.resumen} veCostos={veCostos} />
          <section aria-label="Las mermas" className="card p-4">
            {mermas.length === 0 ? (
              <p className="text-[13px] text-texto-3">Sin mermas en estos días.</p>
            ) : (
              <ul className="divide-y divide-borde-soft">
                {mermas.map((m) => (
                  <FilaMerma
                    key={m.id}
                    merma={m}
                    veCostos={veCostos}
                    conSucursal={conSucursal}
                    onAnular={() => {
                      setErrorAccion("");
                      setAAnular(m);
                    }}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {registrando && (
        <FormMerma
          onClose={onCerrarRegistro}
          onRegistrada={(m) => {
            onCerrarRegistro();
            setAviso(textoListoMerma(m));
            lista.recargar();
          }}
        />
      )}

      <Confirmar
        abierto={aAnular != null}
        titulo="Anular la merma"
        texto={PREGUNTA_ANULAR_MERMA}
        etiquetaOk="Anular"
        peligroso
        procesando={anulando}
        onCancel={() => setAAnular(null)}
        onOk={() => void anular()}
      />
    </>
  );
}

/** La pestaña «Comida del personal»: lo que comió el personal, con su costo y «Anular». */
function PestanaComida({
  rango,
  sucursalId,
  registrando,
  onCerrarRegistro,
  mostrarSucursal,
}: {
  rango: { desde: string; hasta: string };
  sucursalId: number | null;
  registrando: boolean;
  onCerrarRegistro: () => void;
  mostrarSucursal: MostrarSucursal;
}) {
  const { usuario } = useAuth();
  const veCostos = tienePermiso(usuario, "costos.ver");
  const clave = `${rango.desde}:${rango.hasta}:${sucursalId ?? ""}`;
  const lista = useApi(() => apiComidaPersonal.listar({ ...rango, sucursalId }), [clave], { clave });
  const [aviso, setAviso] = useAviso();
  const [aAnular, setAAnular] = useState<ComidaPersonal | null>(null);

  const comidas = lista.datos?.comidas ?? [];
  const conSucursal = mostrarSucursal(comidas, (c) => c.sucursal.id);
  const resumen = lista.datos?.resumen;

  return (
    <>
      <AvisoOk>{aviso}</AvisoOk>

      {lista.error && !lista.datos ? (
        <ErrorMsg onReintentar={lista.recargar}>{lista.error}</ErrorMsg>
      ) : !lista.datos || !resumen ? (
        <Cargando />
      ) : (
        <>
          <section aria-label="Resumen" className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-3">
            <Cifra etiqueta="Veces" valor={String(resumen.veces)} />
            {veCostos && resumen.costo != null && <Cifra etiqueta="Costó" valor={fmtMoney(resumen.costo)} />}
            <Cifra
              etiqueta="Lo que más sale"
              valor={resumen.masSeguido ?? "—"}
              pie={resumen.masSeguido ? `${fmtCantidad(resumen.platos)} ${resumen.platos === 1 ? "plato" : "platos"}` : undefined}
            />
          </section>
          <section aria-label="La comida del personal" className="card p-4">
            {comidas.length === 0 ? (
              <p className="text-[13px] text-texto-3">Sin comida del personal en estos días.</p>
            ) : (
              <ul className="divide-y divide-borde-soft">
                {comidas.map((c) => (
                  <FilaComida key={c.id} comida={c} veCostos={veCostos} conSucursal={conSucursal} onAnular={() => setAAnular(c)} />
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {registrando && (
        <FormComidaPersonal
          onClose={onCerrarRegistro}
          onRegistrada={() => {
            onCerrarRegistro();
            setAviso(TEXTO_LISTO_COMIDA);
            lista.recargar();
          }}
        />
      )}

      {aAnular && (
        <AnularComida
          titulo="Anular la comida del personal"
          onCancel={() => setAAnular(null)}
          onAnular={async (motivo) => {
            await apiComidaPersonal.anular(aAnular.id, motivo);
            setAAnular(null);
            lista.recargar();
          }}
        />
      )}
    </>
  );
}

/**
 * Una comida: cuándo, qué, para quién, quién la cargó, a qué turno fue y lo que costó. Anulada va tachada
 * con «Anulada» y su motivo, como las mermas.
 */
function FilaComida({
  comida: c,
  veCostos,
  conSucursal,
  onAnular,
}: {
  comida: ComidaPersonal;
  veCostos: boolean;
  conSucursal: boolean;
  onAnular: () => void;
}) {
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3">
      <div className={`min-w-0 flex-[1_1_14rem] space-y-0.5 ${c.anulada ? "line-through decoration-texto-4" : ""}`}>
        <p className="text-xs text-texto-3">
          {fmtFechaHora(c.fecha)}
          {conSucursal ? ` · ${c.sucursal.nombre}` : ""}
        </p>
        <p className={`break-words text-[14px] font-semibold ${c.anulada ? "text-texto-3" : "text-texto"}`}>{textoDeLineas(c.lineas)}</p>
        {c.para && <p className="text-[13px] text-texto-2">Para: {c.para}</p>}
        <p className="text-[13px] text-texto-3">
          {c.registradoPor ? `Cargó: ${c.registradoPor}` : "Cargó: —"}
          {c.caja ? ` · Caja de ${c.caja.cajero}` : " · Sin turno"}
        </p>
        {veCostos && c.costo != null && <p className="text-[13px] font-semibold text-texto">{fmtMoney(c.costo)}</p>}
        {c.nota && <p className="break-words text-[13px] text-texto-3">{c.nota}</p>}
      </div>
      {c.anulada ? (
        <div className="shrink-0 text-right">
          <Badge tono="gris">Anulada</Badge>
          {c.motivoAnulacion && <p className="mt-1 max-w-[16rem] break-words text-[12px] text-texto-3">{c.motivoAnulacion}</p>}
        </div>
      ) : (
        <Boton variante="ghost" className="ml-auto min-h-11 shrink-0" onClick={onAnular}>
          Anular
        </Boton>
      )}
    </li>
  );
}

/** Las tres cifras: cuántas, cuánto se perdió (con `costos.ver`) y el motivo que más pesó. */
function Cifras({ resumen: r, veCostos }: { resumen: ResumenMermas; veCostos: boolean }) {
  const primero = r.porMotivo[0];
  const pie = primero
    ? veCostos && primero.costo != null
      ? fmtMoney(primero.costo)
      : primero.veces === 1
        ? "1 vez"
        : `${primero.veces} veces`
    : undefined;
  return (
    <section aria-label="Resumen" className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-3">
      <Cifra etiqueta="Mermas" valor={String(r.veces)} />
      {veCostos && r.costo != null && <Cifra etiqueta="Perdiste" valor={fmtMoney(r.costo)} />}
      <Cifra etiqueta="Lo que más" valor={motivoQueMas(r) ?? "—"} pie={pie} />
    </section>
  );
}

function Cifra({ etiqueta, valor, pie }: { etiqueta: string; valor: string; pie?: string }) {
  return (
    <div className="card min-w-0 p-4">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-texto-4">{etiqueta}</p>
      {/* Sin cortar: «Se desperdició al preparar» baja de renglón en el teléfono. */}
      <p className="mt-1.5 break-words text-lg font-bold leading-snug text-texto sm:text-xl">{valor}</p>
      {pie && <p className="mt-0.5 text-xs text-texto-3">{pie}</p>}
    </div>
  );
}

/** Una merma: cuándo, quién (y dónde), qué y cuánto, por qué, lo que costó, la nota y «Anular». */
function FilaMerma({
  merma: m,
  veCostos,
  conSucursal,
  onAnular,
}: {
  merma: Merma;
  veCostos: boolean;
  conSucursal: boolean;
  onAnular: () => void;
}) {
  return (
    <li className="flex flex-wrap items-start gap-x-3 gap-y-2 py-3">
      <div className={`min-w-0 flex-[1_1_14rem] space-y-0.5 ${m.anulada ? "line-through decoration-texto-4" : ""}`}>
        <p className="text-xs text-texto-3">
          {fmtFechaHora(m.fecha)}
          {m.usuario ? ` · ${m.usuario}` : ""}
          {conSucursal && m.almacen ? ` · ${m.almacen.nombre}` : ""}
        </p>
        <p className={`break-words text-[14px] font-semibold ${m.anulada ? "text-texto-3" : "text-texto"}`}>
          {m.producto.nombre} · {textoCantidadMerma(m)}
        </p>
        <p className="text-[13px] text-texto-2">{nombreDelMotivo(m.motivo)}</p>
        {veCostos && m.costo != null && <p className="text-[13px] font-semibold text-texto">{fmtMoney(m.costo)}</p>}
        {m.nota && <p className="break-words text-[13px] text-texto-3">{m.nota}</p>}
      </div>
      {m.anulada ? (
        <Badge tono="gris" className="shrink-0">
          Anulada
        </Badge>
      ) : (
        <Boton variante="ghost" className="ml-auto min-h-11 shrink-0" onClick={onAnular}>
          Anular
        </Boton>
      )}
    </li>
  );
}
