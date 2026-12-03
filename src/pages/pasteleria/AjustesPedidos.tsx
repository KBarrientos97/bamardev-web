import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { Boton, Cargando, ErrorMsg, Input, useAviso, AvisoOk } from "../../components/ui";
import { apiPasteleria } from "../../lib/pasteleria/api";
import { fechaLarga } from "../../lib/pasteleria/fechas";
import { permisosDePedidos } from "../../lib/pasteleria/permisos";
import { mensajeDe } from "../../lib/pasteleria/reglas";
import type { AjustesPedidos as Ajustes, CambioDeAjustes } from "../../lib/pasteleria/tipos";
import { tieneFeature } from "../../lib/permisos";
import { useApi } from "../../lib/useApi";
import { useAuth } from "../../store/AuthContext";
import { SiNo } from "../tickets/piezas";
import { Contador, Opcion } from "./piezas";

const PORCENTAJES = [0, 30, 50];

/** Pantalla 13: «Ajustes de pedidos», con «Precios por tamaño» adentro. */
export default function AjustesPedidos() {
  const { negocio, usuario, puede } = useAuth();
  const navigate = useNavigate();
  const configura = permisosDePedidos({ features: negocio?.features, usuario }).configurar;
  const ajustes = useApi(() => apiPasteleria.ajustes(), []);
  const conPrecios = puede("precios_tamano");
  const tablas = useApi(
    () => (conPrecios ? apiPasteleria.tablas().catch(() => null) : Promise.resolve(null)),
    [conPrecios],
  );
  const cuantas = tablas.datos?.length;

  return (
    <div className="mx-auto max-w-xl space-y-4 p-4 lg:p-6">
      <h1 className="text-xl font-bold text-texto">Ajustes de pedidos</h1>
      {ajustes.cargando && !ajustes.datos ? (
        <Cargando texto="Cargando los ajustes…" />
      ) : !ajustes.datos ? (
        <ErrorMsg onReintentar={ajustes.recargar}>{ajustes.error}</ErrorMsg>
      ) : (
        configura && (
          <Formulario
            guardados={ajustes.datos}
            conExtra={tieneFeature(negocio?.features, "precio_libre")}
            onGuardado={ajustes.setDatos}
          />
        )
      )}
      {conPrecios && (
        <button
          type="button"
          onClick={() => navigate("/inventario/precios-por-tamano")}
          className="card flex w-full items-center gap-3 p-4 text-left hover:bg-muted"
        >
          <Icon name="tag" size={20} />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-texto">Precios por tamaño</span>
            <span className="block text-xs text-texto-3">
              {cuantas == null ? "Las listas por número de personas" : cuantas === 1 ? "1 lista" : `${cuantas} listas`}
            </span>
          </span>
          <Icon name="chevronRight" size={18} />
        </button>
      )}
    </div>
  );
}

function Formulario({
  guardados,
  conExtra,
  onGuardado,
}: {
  guardados: Ajustes;
  conExtra: boolean;
  onGuardado: (a: Ajustes) => void;
}) {
  const [dias, setDias] = useState(guardados.diasAnticipacion);
  const [pct, setPct] = useState(guardados.anticipoMinimoPct);
  const [otro, setOtro] = useState(!PORCENTAJES.includes(guardados.anticipoMinimoPct));
  const [textoPct, setTextoPct] = useState(String(guardados.anticipoMinimoPct));
  const [devolver, setDevolver] = useState(guardados.devolverAnticipo);
  const [extra, setExtra] = useState(guardados.extraPersonalizado);
  const [error, setError] = useState("");
  const [aviso, setAviso] = useAviso();
  const [guardando, setGuardando] = useState(false);

  const pctValido = Number.isInteger(pct) && pct >= 0 && pct <= 100 && (!otro || textoPct.trim() !== "");
  // Sólo viaja lo que cambió: el interruptor del extra crea o apaga un producto.
  const cambios: CambioDeAjustes = {
    ...(dias !== guardados.diasAnticipacion ? { diasAnticipacion: dias } : {}),
    ...(pct !== guardados.anticipoMinimoPct ? { anticipoMinimoPct: pct } : {}),
    ...(devolver !== guardados.devolverAnticipo ? { devolverAnticipo: devolver } : {}),
    ...(extra !== guardados.extraPersonalizado ? { extraPersonalizado: extra } : {}),
  };
  const hayCambios = Object.keys(cambios).length > 0;

  async function guardar() {
    setError("");
    setAviso("");
    if (!pctValido) return setError("El anticipo es un número entero de 0 a 100.");
    setGuardando(true);
    try {
      onGuardado(await apiPasteleria.guardarAjustes(cambios));
      setAviso("Ajustes guardados.");
    } catch (e) {
      setError(mensajeDe(e, "No se pudieron guardar los ajustes"));
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form
      className="card space-y-5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-texto">Días de anticipación</p>
          <p className="text-xs text-texto-3">
            La primera fecha que se puede elegir. Con lo guardado: {fechaLarga(guardados.primeraFecha)}.
          </p>
        </div>
        <Contador valor={dias} minimo={0} maximo={60} onCambiar={setDias} etiqueta="los días de anticipación" />
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-bold text-texto">Anticipo sugerido</legend>
        <p className="mb-2 text-xs text-texto-3">Se puede cobrar cualquier monto desde Bs 1. Con 100 % se paga entero; con 0 % se guarda sin anticipo.</p>
        <div className="grid grid-cols-4 gap-2">
          {PORCENTAJES.map((p) => (
            <Opcion
              key={p}
              activa={!otro && pct === p}
              onClick={() => {
                setOtro(false);
                setPct(p);
                setTextoPct(String(p));
              }}
            >
              {p} %
            </Opcion>
          ))}
          <Opcion activa={otro} onClick={() => setOtro(true)}>
            Otro
          </Opcion>
        </div>
        {otro && (
          <Input
            className="mt-2"
            inputMode="numeric"
            aria-label="Anticipo sugerido en porcentaje"
            placeholder="De 0 a 100"
            value={textoPct}
            onChange={(e) => {
              const t = e.target.value.replace(/\D/g, "").slice(0, 3);
              setTextoPct(t);
              setPct(t === "" ? guardados.anticipoMinimoPct : Number(t));
            }}
          />
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-bold text-texto">Si se cancela un pedido, el anticipo</legend>
        <div className="grid grid-cols-2 gap-2">
          <Opcion activa={!devolver} onClick={() => setDevolver(false)}>
            No se devuelve
          </Opcion>
          <Opcion activa={devolver} onClick={() => setDevolver(true)}>
            Se devuelve
          </Opcion>
        </div>
      </fieldset>

      {conExtra && (
        <SiNo activo={extra} onCambiar={setExtra} etiqueta="Extra personalizado" detalle="Cobrar algo que no está cargado" />
      )}

      <AvisoOk>{aviso}</AvisoOk>
      <ErrorMsg>{error}</ErrorMsg>
      <Boton type="submit" className="w-full" disabled={!hayCambios || guardando}>
        {guardando ? "Guardando…" : "Guardar ajustes"}
      </Boton>
    </form>
  );
}
