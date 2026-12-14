import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Icon } from "../../components/Icon";
import InputMonto from "../../components/InputMonto";
import { Input, Modal } from "../../components/ui";
import { aCentavos } from "../../lib/dinero";
import { fmtMoney } from "../../lib/format";
import { cuentaDe, horaDe } from "./calculo";
import { useDialogos } from "./dialogos";
import {
  conPersonas,
  errorDeNombres,
  estadoInicial,
  faltaRepartir,
  filasDe,
  leerEstado,
  LARGO_NOMBRE,
  MAX_PERSONAS,
  MIN_PERSONAS,
  partesDe,
  textoCobrar,
  type EstadoDivision,
  type ModoDivision,
} from "./DividirCuenta.datos";
import { useAhora } from "./reloj";
import { tipoDe, useBillar } from "./store";
import type { CuentaSinMesa, Mesa } from "./tipos";
import { BotonB, Nota, Rotulo, Segmentado } from "./ui";
import { vistaCuenta } from "./vista";

/**
 * Dividir la cuenta entre varios (pedido de Kevin, 12-dic): cada uno paga SU
 * parte con su nombre, y la última persona cobra y cierra.
 *
 * La división se congela al empezar (`base`) y vive en `sessionStorage`: cada
 * «Cobrar» abre el diálogo de pago ENCIMA de éste (la pila de diálogos), y al
 * volver el componente se monta de nuevo. Sin guardarla, el cajero perdía los
 * nombres y las asignaciones después del primer cobro.
 *
 * Cada pago viaja con `pagador`. Quién ya pagó sale de ESOS pagos (los que
 * trae la mesa o la cuenta), no de un estado local: si otro cajero cobra desde
 * otro equipo, acá también se ve.
 */
export function DividirCuenta({ mesa, cuenta, onClose }: { mesa?: Mesa; cuenta?: CuentaSinMesa; onClose: () => void }) {
  const e = useBillar();
  const ahora = useAhora();
  const navigate = useNavigate();
  const { abrir, cerrarTodo } = useDialogos();

  const sesion = mesa?.sesion ?? cuenta?.sesion;
  const calc = useMemo(() => {
    if (!sesion) return null;
    return mesa ? cuentaDe(sesion, tipoDe(e, mesa), ahora) : cuenta ? vistaCuenta(cuenta, ahora).calc : null;
  }, [sesion, mesa, cuenta, e, ahora]);

  const clave = `billar.dividir.${sesion?.id ?? "?"}`;
  const pagos = useMemo(() => (sesion?.pagos ?? []).map((p) => ({ pagador: p.pagador, monto: p.monto })), [sesion]);

  const [estado, setEstado] = useState<EstadoDivision>(() => {
    const guardado = leerEstado(guardadoEn(clave)) ?? estadoInicial();
    const yaCobraron = filasDe(guardado, [], pagos).some((f) => f.pagado);
    // Con cobros hechos la base no se toca: las partes de los demás no pueden moverse.
    // Sin ellos, se vuelve a calcular a la hora de ahora (el tiempo siguió corriendo).
    if (!calc || (guardado.base && yaCobraron)) return guardado;
    return { ...guardado, base: baseDe(calc, ahora) };
  });
  useEffect(() => guardarEn(clave, JSON.stringify(estado)), [clave, estado]);

  if (!sesion || !calc) return null;

  const consumos = sesion.consumos.filter((c) => !c.anulado);
  const divisibles = consumos.map((c) => ({ id: c.id, monto: aCentavos(c.precio * c.cant) }));
  const partes = partesDe(estado, divisibles);
  const filas = filasDe(estado, partes, pagos);
  const hayPagadas = filas.some((f) => f.pagado);
  const errorNombres = errorDeNombres(estado);
  const falta = estado.modo === "libres" && estado.base ? faltaRepartir(partes, estado.base.saldo) : 0;
  const titulo = mesa ? `Dividir la cuenta · Mesa ${mesa.id}` : `Dividir la cuenta · ${cuenta?.nombre ?? ""}`;
  const base = estado.base;
  const cambiar = (c: Partial<EstadoDivision>) => setEstado((x) => ({ ...x, ...c }));

  const cobrar = (indice: number) => {
    const f = filas[indice];
    const pagador = f.nombre.trim();
    if (mesa) abrir({ tipo: "pago", mesaId: mesa.id, monto: f.monto, pagador });
    else if (cuenta) abrir({ tipo: "pagoCuenta", cuentaId: cuenta.id, monto: f.monto, pagador });
  };
  const cobrarYCerrar = () => {
    if (mesa) {
      cerrarTodo();
      navigate(`/billar/cerrar/${mesa.id}`);
    } else if (cuenta) abrir({ tipo: "cobrarCuenta", cuentaId: cuenta.id });
  };

  return (
    <Modal
      abierto
      titulo={titulo}
      onClose={onClose}
      cerrarAlClicAfuera={false}
      ancho="max-w-lg"
      acciones={<BotonB onClick={onClose}>Cerrar</BotonB>}
    >
      <div className="space-y-4">
        <div>
          <p className="text-[15px] font-bold text-texto">
            Saldo a dividir: <span className="tabular-nums">{fmtMoney(base?.saldo ?? 0)}</span>
          </p>
          <p className="text-xs text-texto-3">
            calculado a las {horaDe(base?.hora ?? ahora)}
            {!hayPagadas && base && Math.abs(calc.saldo - base.saldo) > 0.005 && (
              <>
                {" · "}
                <button
                  type="button"
                  className="font-semibold text-primary-700 underline"
                  onClick={() => cambiar({ base: baseDe(calc, ahora) })}
                >
                  Recalcular ({fmtMoney(calc.saldo)})
                </button>
              </>
            )}
          </p>
        </div>
        <Nota tono="gris" icono="info">
          Si siguen jugando, el tiempo sigue sumando: la diferencia la paga el último.
        </Nota>
        {hayPagadas && <Nota tono="ambar">Ya hay partes cobradas: la cantidad y la forma de dividir no se cambian.</Nota>}

        <div>
          <Rotulo icono="users">¿Entre cuántos?</Rotulo>
          <div className="mt-2 flex items-center gap-3">
            <button
              type="button"
              aria-label="Una persona menos"
              disabled={hayPagadas || estado.n <= MIN_PERSONAS}
              onClick={() => setEstado((x) => conPersonas(x, x.n - 1))}
              className="flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold ring-1 ring-inset ring-borde hover:bg-muted disabled:opacity-40"
            >
              −
            </button>
            <span className="w-8 text-center text-xl font-extrabold tabular-nums">{estado.n}</span>
            <button
              type="button"
              aria-label="Una persona más"
              disabled={hayPagadas || estado.n >= MAX_PERSONAS}
              onClick={() => setEstado((x) => conPersonas(x, x.n + 1))}
              className="flex h-11 w-11 items-center justify-center rounded-full text-lg font-bold ring-1 ring-inset ring-borde hover:bg-muted disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>

        <Segmentado<ModoDivision>
          etiqueta="Cómo dividir"
          valor={estado.modo}
          onCambiar={(modo) => !hayPagadas && cambiar({ modo })}
          opciones={[
            { valor: "iguales", texto: "Partes iguales" },
            { valor: "consumo", texto: "Cada uno lo suyo" },
            { valor: "libres", texto: "Montos libres" },
          ]}
        />

        {estado.modo === "consumo" && (
          <section className="space-y-3">
            {consumos.length === 0 ? (
              <Nota tono="gris">Sin consumos: queda igual que partes iguales.</Nota>
            ) : (
              <ul className="divide-y divide-borde-soft">
                {consumos.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className="min-w-0 flex-1 basis-40 truncate text-[13px] font-semibold text-texto">
                      {c.cant}× {c.nombre} · {fmtMoney(c.precio * c.cant)}
                    </span>
                    <select
                      aria-label={`Quién paga ${c.nombre}`}
                      disabled={hayPagadas}
                      value={String(estado.asignacion[c.id] ?? "todos")}
                      onChange={(ev) =>
                        cambiar({
                          asignacion: {
                            ...estado.asignacion,
                            [c.id]: ev.target.value === "todos" ? "todos" : Number(ev.target.value),
                          },
                        })
                      }
                      className="h-10 min-w-0 max-w-[11rem] flex-1 rounded-xl border border-borde bg-white px-2 text-[13px] font-semibold"
                    >
                      <option value="todos">Entre todos</option>
                      {estado.nombres.map((n, i) => (
                        <option key={i} value={i}>
                          {n.trim() || `Persona ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
            )}
            {calc.tiempoBs > 0 && (
              <div>
                <p className="text-[13px] font-semibold text-texto">El tiempo ({fmtMoney(calc.tiempoBs)}) lo pagan:</p>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {estado.nombres.map((n, i) => {
                    const activo = estado.pagaTiempo.includes(i);
                    return (
                      <button
                        key={i}
                        type="button"
                        aria-pressed={activo}
                        disabled={hayPagadas}
                        onClick={() => {
                          // Siempre queda alguien: un tiempo sin nadie que lo pague se cobraría de menos.
                          const nuevo = activo ? estado.pagaTiempo.filter((x) => x !== i) : [...estado.pagaTiempo, i];
                          if (nuevo.length) cambiar({ pagaTiempo: nuevo.sort((a, b) => a - b) });
                        }}
                        className={`min-h-10 max-w-[10rem] truncate rounded-full px-3 text-[13px] font-semibold transition-colors disabled:opacity-60 ${
                          activo ? "bg-primary-boton text-white" : "bg-white text-texto-2 ring-1 ring-inset ring-borde"
                        }`}
                      >
                        {n.trim() || `Persona ${i + 1}`}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}

        {errorNombres && <Nota tono="ambar">{errorNombres}</Nota>}

        <ul className="space-y-2" aria-label="Partes">
          {filas.map((f) => (
            <li key={f.indice} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-borde px-3 py-2.5">
              <Input
                aria-label={`Nombre de la persona ${f.indice + 1}`}
                value={estado.nombres[f.indice]}
                maxLength={LARGO_NOMBRE}
                // Quien ya pagó queda atado a su nombre: renombrarlo lo dejaría "sin pagar".
                disabled={f.pagado}
                onChange={(ev) => cambiar({ nombres: estado.nombres.map((n, i) => (i === f.indice ? ev.target.value : n)) })}
                className="min-w-0 flex-1 basis-28 font-semibold max-sm:h-10"
              />
              {estado.modo === "libres" && !f.pagado ? (
                <InputMonto
                  aria-label={`Monto de ${f.nombre}`}
                  value={estado.libres[f.indice]}
                  onChange={(t) => cambiar({ libres: estado.libres.map((x, i) => (i === f.indice ? t : x)) })}
                  placeholder="0,00"
                  className="w-24 text-right tabular-nums max-sm:h-10"
                />
              ) : (
                // En celular, con la parte sin pagar el monto ya lo dice el botón «Cobrar Bs X»: se saca para que
                // cada persona ocupe dos renglones y no tres (el probador, 390 px: con 3 se veían 2 y había que deslizar).
                <span className={`w-24 text-right text-[15px] font-bold tabular-nums text-texto ${f.pagado ? "" : "max-sm:hidden"}`}>
                  {fmtMoney(f.pagado ? f.pagadoBs : f.monto)}
                </span>
              )}
              {f.pagado ? (
                <span className="inline-flex min-h-10 items-center gap-1 rounded-full bg-primary-50 px-3 text-[13px] font-bold text-primary-700">
                  <Icon name="check" size={14} />
                  Pagado
                </span>
              ) : f.esUltima ? (
                <BotonB variante="verde" icono="check" disabled={!!errorNombres} onClick={cobrarYCerrar} className="max-sm:w-full">
                  Cobrar y cerrar
                </BotonB>
              ) : (
                <BotonB
                  variante="verde"
                  disabled={!!errorNombres || !(aCentavos(f.monto) > 0) || falta < -0.005}
                  onClick={() => cobrar(f.indice)}
                  className="max-sm:w-full"
                >
                  {textoCobrar(f.monto, !!errorNombres, falta)}
                </BotonB>
              )}
              {f.esUltima && Math.abs(calc.saldo - f.monto) > 0.005 && (
                <p className="basis-full text-xs text-amber-700">
                  El saldo de ahora es {fmtMoney(calc.saldo)} (el tiempo siguió).
                </p>
              )}
            </li>
          ))}
        </ul>

        {estado.modo === "libres" && (
          <p
            role="status"
            className={`text-[13px] font-semibold ${
              falta < -0.005 ? "text-rose-700" : falta > 0.005 ? "text-amber-700" : "text-primary-700"
            }`}
          >
            {falta < -0.005
              ? `Te pasaste por ${fmtMoney(-falta)}`
              : falta > 0.005
                ? `Falta repartir ${fmtMoney(falta)}`
                : "Todo repartido"}
          </p>
        )}
      </div>
    </Modal>
  );
}

function baseDe(calc: { saldo: number; total: number; tiempoBs: number }, hora: number) {
  return { saldo: calc.saldo, total: calc.total, tiempoBs: calc.tiempoBs, hora };
}

// `sessionStorage` puede no estar (modo privado, tests): sin él se pierde la
// división al cerrar el diálogo, pero la pantalla anda igual.
function guardadoEn(clave: string): string | null {
  try {
    return sessionStorage.getItem(clave);
  } catch {
    return null;
  }
}

function guardarEn(clave: string, valor: string) {
  try {
    sessionStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: no se guarda */
  }
}
