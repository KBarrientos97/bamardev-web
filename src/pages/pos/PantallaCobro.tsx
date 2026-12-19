import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../components/Icon";
import { QrParaCobrar } from "../../components/QrCobro";
import { useCobroQrBanco } from "../../lib/cobroQrBanco";
import InputMonto from "../../components/InputMonto";
import { Boton, Campo, ErrorMsg } from "../../components/ui";
import { atajosDeEfectivo } from "../../lib/billetes";
import { formaPagoFaltante } from "../../lib/formaPagoFaltante";
import {
  aCentavos,
  cubre,
  esPositivo,
  excede,
  restoEnEfectivo,
  vuelto,
} from "../../lib/dinero";
import { fmtMoney } from "../../lib/format";
import { leerMonto, montoParaEditar } from "../../lib/montoTecleado";
import { useCoincideMedia } from "../../lib/useCoincideMedia";
import { useAuth } from "../../store/AuthContext";
import type { FormaPago, PagoInput } from "../../types";
import type { PropinaInput } from "../../lib/belleza/apiExtras";
import { useExtrasCobro, type ProfesionalCobro } from "./belleza/ExtrasCobro";

type Metodo = "EFECTIVO" | "QR" | "MIXTO";

/**
 * Las formas de pago se resuelven por NOMBRE: los ids son autoincrementales
 * por negocio, así que el "Efectivo" de un negocio no tiene el mismo id que
 * el de otro.
 */
function buscarForma(formas: FormaPago[], nombre: string): FormaPago | undefined {
  return formas.find((f) => f.nombre.toLowerCase() === nombre.toLowerCase());
}

/** El tope de la propina de una mesa: el `@Max` de `CobrarMesaDto` en el backend. */
const PROPINA_MESA_MAXIMA = 100_000;

/**
 * Con el QR del banco cobrando todo, cuánto se deja a la vista el «Pago
 * recibido» antes de registrar la venta sola (dueño, 24-nov: el cobro se
 * confirma solo, sin que la cajera toque nada).
 */
const ESPERA_VENTA_AUTOMATICA_MS = 1500;

/**
 * Lo que el cliente suele entregar: el total justo y los billetes o monedas de
 * Bolivia que lo cubren solos. Antes se redondeaba a múltiplos (Bs 40, Bs 150…)
 * y salían montos que no son un billete (QA de Kevin, 25-oct).
 */
function sugerenciasEfectivo(total: number): number[] {
  // El total exacto siempre sirve: es el caso de "justo".
  // `aCentavos` y no `Math.ceil(total * 100)`: en punto flotante 35.2 * 100
  // da 3520.0000000000005 y el chip "justo" decía un centavo de más.
  return [aCentavos(total), ...atajosDeEfectivo(total)];
}

export default function PantallaCobro({
  total,
  subtitulo,
  avisoEnvio,
  formasPago,
  profesionales,
  onAtras,
  onConfirmar,
  onCredito,
  enviando,
  error,
  titulo = "Cobrar",
  encabezado,
  bloqueado = false,
  destino,
  recibidoVacioEsExacto = false,
  qrEnUnPaso = false,
  cobroDeMesa,
  incrustado = false,
  compacto = false,
  alLadoDelFiado,
  qrBanco = false,
  sinMixto = false,
  textoConfirmar,
  totalCambiante = false,
  enColumnas = false,
  anticipo = 0,
}: {
  total: number;
  /**
   * El anticipo por QR que el cliente ya pagó al reservar la cita (17-dic-2026):
   * entra como un pago por QR ya recibido y se cobra sólo el resto.
   */
  anticipo?: number;
  /** Qué se está cobrando ("Mesa 4 · Juan"), para no cobrar la mesa equivocada. */
  subtitulo?: string;
  /** Nota al pie cuando hay una tarifa de envío que no entra en este cobro. */
  avisoEnvio?: string;
  formasPago: FormaPago[];
  /** Belleza (propinas): los profesionales de la venta. Sin esto, no hay propina. */
  profesionales?: ProfesionalCobro[];
  onAtras: () => void;
  /**
   * `extra` sólo viaja con propinas (las de belleza, o la de una mesa en
   * `propinaMesa`); el cobro de siempre no lo trae.
   */
  onConfirmar: (
    pagos: PagoInput[],
    extra?: { propinas?: PropinaInput[]; propinaMesa?: number },
  ) => void;
  /** Sólo se ofrece si el plan incluye fiado. Lleva las propinas anotadas acá. */
  onCredito?: (extra?: { propinas?: PropinaInput[] }) => void;
  enviando: boolean;
  error: string;
  /** El título de la cabecera. El POS dice "Cobrar"; el instituto, "Cobrar a estudiante". */
  titulo?: string;
  /**
   * Lo que va arriba del total, dentro del área que scrollea. Academia (A1)
   * pone ahí al estudiante, sus cuotas y el monto editable: así elegir cuánto
   * y con qué se paga es UNA pantalla y se confirma una sola vez. El POS no
   * lo pasa y se ve como siempre.
   */
  encabezado?: ReactNode;
  /** Confirmar apagado sin decir "Registrando…": falta algo de arriba (el monto). */
  bloqueado?: boolean;
  /**
   * Lo que va ANTES del total, sin reemplazarlo (a diferencia de `encabezado`):
   * el mesero que cobra con varias cajas abiertas en el local elige acá a cuál
   * va la cuenta. El POS y el resto de los cobros no lo pasan.
   */
  destino?: ReactNode;
  /**
   * "Efectivo recibido" vacío = el monto justo, sin "no alcanza" (Cobrar a
   * estudiante, QA 23-oct). El POS no lo pasa: ahí se sigue pidiendo.
   */
  recibidoVacioEsExacto?: boolean;
  /**
   * El QR se confirma con el mismo botón de cobrar («Llegó el QR · Confirmar
   * cobro»), sin el paso previo de marcar que llegó (Cobrar a estudiante,
   * auditoría 26-oct D4). El aviso de revisar el banco queda. El POS, belleza
   * y billar no lo pasan: siguen con las dos confirmaciones.
   */
  qrEnUnPaso?: boolean;
  /**
   * Cobrar el QR con el del banco (PLAN-QR-AUTOMATICO D4): si el negocio tiene
   * su cuenta del banco, el QR sale por el monto exacto y el cobro se confirma
   * solo cuando el banco avisa; al vender viaja el `pagoQrId`. Sólo lo piden las
   * pantallas cuyo cobro termina en `POST /ventas` (el POS y el mostrador de la
   * academia): la mesa, el billar y las demás siguen con el QR fijo y la
   * confirmación a mano, porque su endpoint no valida el `pagoQrId`. Sin cuenta
   * del banco, es el QR de siempre aunque se pase.
   */
  qrBanco?: boolean;
  /**
   * Se cobra una mesa del salón: desde la caja, o el mesero que la cobra él
   * mismo. Suma el campo de la propina de la mesa —no entra al cajón: va al
   * turno del mesero— y, si cobra el mesero, el aviso del efectivo que se
   * queda encima. Sin esto (el POS de mostrador, belleza, el instituto) el
   * cobro es el de siempre.
   */
  cobroDeMesa?: "caja" | "mesero";
  /**
   * El cobro va dentro del carrito del punto de venta, al lado de los
   * productos (Configuración › Punto de venta › «En la misma pantalla»,
   * 16-nov). Sin la cabecera «← Cobrar» ni el cartel del total (el total ya
   * está en el carrito), más apretado, y sin robarle el foco al buscador al
   * aparecer: en una tablet abría el teclado tapando los productos. Devuelve
   * dos piezas para el carrito: lo que scrollea (el medio de pago, el efectivo,
   * el QR) y el pie con «Confirmar», que queda siempre a la vista. Sin esto
   * —belleza, billar, el instituto, las mesas— el cobro es el de siempre.
   */
  incrustado?: boolean;
  /**
   * Incrustado en una ventana baja (17-nov): en 1366×768, con el fiado y las
   * apps de delivery, la lista del carrito quedaba en renglón y medio. Lo
   * recibido se rotula dentro del campo, el fiado va en una fila con las apps
   * (`alLadoDelFiado`) y hay menos aire entre las piezas. Los montos, los
   * medios de pago, los montos rápidos y «Confirmar» quedan del mismo tamaño.
   * Sin esto (o sin `incrustado`) nada cambia.
   */
  compacto?: boolean;
  /** Con `compacto`: los botones de Yango y PedidosYa, en la misma fila que el del fiado. */
  alLadoDelFiado?: ReactNode;
  /**
   * Un solo medio por cobro: sin «Mixto» (pastelería, «Registrar pago»: el
   * servidor recibe un medio). Sin esto, los tres de siempre.
   */
  sinMixto?: boolean;
  /** El texto del botón principal, en lugar de «Confirmar cobro · total» (pastelería). */
  textoConfirmar?: string;
  /**
   * El monto se elige en esta misma pantalla (pastelería: el anticipo y los
   * pagos de un pedido, en `destino`): al cambiar, el QR confirmado vuelve a
   * pedir confirmación y el efectivo no roba el foco del campo del monto.
   */
  totalCambiante?: boolean;
  /**
   * Pastelería, cobros de un pedido (3-dic): con lugar, lo que se paga
   * (`destino`) queda a la izquierda y cómo se paga a la derecha, sin el cartel
   * del total (ya está en `destino` y en el botón) y con los medios y el QR
   * apretados: en una laptop los medios de pago quedaban abajo, fuera de la
   * vista. En una columna el orden es el de siempre.
   */
  enColumnas?: boolean;
}) {
  // Apretado sólo dentro del carrito: como pantalla aparte siempre hay lugar.
  const apretado = incrustado && compacto;
  /**
   * Se maneja con el dedo (teléfono, tablet): ningún campo toma el foco solo,
   * porque sube el teclado y tapa media pantalla (2-dic, la regla de Kevin del
   * 26-nov). Con mouse, el efectivo listo para teclear, como siempre.
   */
  const conDedo = useCoincideMedia("(pointer: coarse)");
  /** Los medios de pago en un renglón y el QR al lado de su botón. */
  const enFila = incrustado || enColumnas;
  const { incluye, negocio, usuario } = useAuth();
  const formaEfectivo = buscarForma(formasPago, "Efectivo");
  const formaQr = buscarForma(formasPago, "QR");

  // Dos condiciones, como en la app: que el plan incluya QR/mixto y que el
  // negocio TENGA la forma de pago dada de alta. Normalmente van juntas, pero
  // si faltara la segunda, ofrecer el método termina en un cobro que el backend
  // rechaza con el cliente enfrente.
  const permiteQr = incluye("pago_qr_mixto") && !!formaQr;

  // Belleza fase 4: vale como pago y propinas. Fuera de belleza (o sin las
  // features) no dibuja nada y deja todo en cero: el cobro de siempre.
  const extras = useExtrasCobro({
    ctx: { features: negocio?.features, rubro: negocio?.tipoNegocio, usuario },
    total,
    profesionales: profesionales ?? [],
    formasPago,
    permiteQr,
  });
  /**
   * El anticipo de la reserva, ya pagado por QR: nunca más que lo que queda
   * después del vale (si sacaron servicios del carrito, la cita queda para
   * revisar en el cierre).
   */
  const anticipoAplicado = Math.max(0, Math.min(anticipo, Math.round((total - extras.montoVale) * 100) / 100));
  /** Los pagos que ya están: el vale y el anticipo de la reserva. */
  const pagosPrevios: PagoInput[] = [
    ...extras.pagosVale,
    ...(anticipoAplicado > 0 && formaQr ? [{ formaPagoId: formaQr.id, monto: anticipoAplicado }] : []),
  ];
  /** Lo que queda por cobrar en efectivo o QR, después del vale y el anticipo. */
  const aCubrir = Math.round((total - extras.montoVale - anticipoAplicado) * 100) / 100;
  /**
   * No hay efectivo ni QR que pedir: el vale cubre todo, o la venta sale en 0
   * (una sesión de paquete, QA PER-10) y se pasa por acá sólo por la propina.
   */
  const nadaQueCobrar = aCubrir <= 0.004;
  /** La propina en efectivo se recibe en mano junto con el cobro. */
  const extraEfectivo = extras.propinasEfectivo;
  /**
   * La propina por QR llega en la MISMA transferencia que la venta (QA
   * DIA-02): la pantalla pide el total que el cliente transfiere. Al backend
   * los pagos van sin ella (suman el total de la venta) y la propina aparte.
   */
  const extraQr = extras.propinasQr;
  const propinasTotal = Math.round((extraEfectivo + extraQr) * 100) / 100;
  const extra = extras.propinas.length ? { propinas: extras.propinas } : undefined;

  const [metodo, setMetodo] = useState<Metodo>("EFECTIVO");
  const [recibido, setRecibido] = useState("");
  const [montoQr, setMontoQr] = useState("");
  const [errorLocal, setErrorLocal] = useState("");
  /**
   * El cajero vio el pago acreditado en su banco. Nadie verifica la
   * transferencia por nosotros: sin este paso la venta quedaba registrada como
   * cobrada por el solo hecho de haber elegido QR. Igual que en la app.
   */
  const [qrConfirmado, setQrConfirmado] = useState(false);
  /**
   * Incrustado, el cobro queda armado mientras se sigue cargando el pedido: si
   * después de confirmar el QR se agrega o se quita algo, el total ya no es el
   * que se vio entrar en el banco, y registrar el nuevo por QR sería cobrar
   * algo que nadie vio. Se vuelve a pedir la confirmación. El método y lo
   * tecleado en el efectivo quedan. (Como pantalla aparte esto no pasa: para
   * cambiar el pedido hay que salir, y al volver arranca de cero.)
   */
  const [totalVisto, setTotalVisto] = useState(total);
  if ((incrustado || totalCambiante) && aCentavos(total) !== aCentavos(totalVisto)) {
    setTotalVisto(total);
    setQrConfirmado(false);
  }
  /**
   * La propina de una mesa, tecleada como cualquier monto de la caja. Viaja
   * aparte de los pagos y no toca el vuelto: no es plata del cajón.
   */
  const [propinaMesa, setPropinaMesa] = useState("");
  const propinaMesaNum = cobroDeMesa ? Math.max(0, aCentavos(leerMonto(propinaMesa) ?? 0)) : 0;

  // En centavos, como los guarda el backend: con tres decimales el QR más el
  // efectivo dejaban de sumar el total (400). Y se lee como en el cierre:
  // "1.500" son mil quinientos, no Bs 1,50 (26-oct).
  const recibidoTecleado = aCentavos(leerMonto(recibido) ?? 0);
  const qrNum = aCentavos(leerMonto(montoQr) ?? 0);

  /** Cambiar de método o el monto del QR obliga a confirmar de nuevo. */
  function elegirMetodo(m: Metodo) {
    setMetodo(m);
    setQrConfirmado(false);
    setErrorLocal("");
  }

  /**
   * Tocar un atajo o escribir lo recibido borra el error de antes: quedaba
   * "Lo recibido no alcanza…" en rojo debajo de "CAMBIO Bs 19,00" hasta el
   * próximo Confirmar, y se leía como si el billete no alcanzara.
   */
  function cambiarRecibido(valor: string) {
    setRecibido(valor);
    setErrorLocal("");
  }

  // En mixto, el QR cubre una parte y el efectivo el resto.
  const aCubrirEnEfectivo = metodo === "MIXTO" ? restoEnEfectivo(aCubrir, qrNum) : aCubrir;
  // Lo que hay que recibir en mano: la parte en efectivo y la propina en
  // efectivo (sin propinas, es exactamente lo de siempre).
  const enMano = Math.round((aCubrirEnEfectivo + extraEfectivo) * 100) / 100;
  // Vacío y con `recibidoVacioEsExacto`: lo recibido es justo lo que hay que recibir.
  const recibidoNum = recibidoVacioEsExacto && recibido.trim() === "" ? enMano : recibidoTecleado;
  const cambio = metodo === "QR" ? 0 : vuelto(recibidoNum, enMano);
  const falta =
    metodo === "QR" ? 0 : Math.max(0, Math.round((enMano - recibidoNum) * 100) / 100);
  /**
   * Cobrando el mesero: el efectivo de la venta que se queda encima. Es la
   * entrega que nace en el backend y que la caja le va a pedir; lo que entra
   * por QR no pasa por su mano y no se entrega.
   */
  const efectivoDelMesero =
    cobroDeMesa === "mesero" && !nadaQueCobrar && metodo !== "QR" ? aCubrirEnEfectivo : 0;

  const sugerencias = useMemo(() => sugerenciasEfectivo(enMano), [enMano]);
  /** Lo que va debajo de «Efectivo recibido». */
  const pistaRecibido =
    // En mixto, lo que falta en mano es el resto de la venta MÁS la
    // propina en efectivo (QA DIA-02: decía sólo el resto).
    metodo === "MIXTO"
      ? `Falta cubrir ${fmtMoney(enMano)}${extraEfectivo > 0 ? " (incluye la propina)" : ""}`
      : extraEfectivo > 0
        ? `Incluye la propina en efectivo (${fmtMoney(extraEfectivo)})`
        : undefined;
  /** Lo que tiene que entrar por QR: la parte de la venta más la propina por QR. */
  const qrConPropina = (deLaVenta: number) => Math.round((deLaVenta + extraQr) * 100) / 100;

  // El QR del banco: el monto exacto que tiene que entrar (la parte en QR más la
  // propina por QR). Con otro método, o sin cuenta del banco, no hace nada.
  const montoQrBanco = metodo === "QR" ? qrConPropina(aCubrir) : metodo === "MIXTO" && qrNum > 0 ? qrConPropina(qrNum) : 0;
  const cobroBanco = useCobroQrBanco({ habilitado: qrBanco && permiteQr && !nadaQueCobrar, monto: montoQrBanco });
  /** El pago por QR está listo: la cajera lo confirmó a mano o el banco ya avisó. */
  const qrListo = qrConfirmado || cobroBanco.estado === "pagado";
  /**
   * Con el QR del banco el cobro espera al banco: ni el «un solo paso» de la
   * academia deja cobrar antes de que entre el pago. Si el banco no pudo abrir
   * el QR, no manda y la caja sigue con el QR fijo.
   */
  const esperaAlBanco = cobroBanco.manda && !qrListo;
  /** Lo que se manda al backend para ligar el pago por QR con el cobro del banco. */
  const ligaBanco = cobroBanco.estado === "pagado" && cobroBanco.id != null ? { pagoQrId: cobroBanco.id } : {};

  /**
   * Las propinas viajan sólo si hay: el cobro de siempre llama igual que antes.
   * La de una mesa va en `propinaMesa`, aparte de los pagos.
   */
  function enviar(pagos: PagoInput[]) {
    const conTodo = esPositivo(propinaMesaNum) ? { ...extra, propinaMesa: propinaMesaNum } : extra;
    if (conTodo) onConfirmar(pagos, conTodo);
    else onConfirmar(pagos);
  }

  function confirmar() {
    setErrorLocal("");

    // El tope del backend (CobrarMesaDto). Más que esto es un monto tecleado en
    // el campo equivocado, y el rechazo del backend viene en inglés.
    if (excede(propinaMesaNum, PROPINA_MESA_MAXIMA))
      return setErrorLocal(`La propina no puede pasar de ${fmtMoney(PROPINA_MESA_MAXIMA)}.`);

    // El vale cubre todo (o no hay nada que cobrar): ni efectivo ni QR. La
    // propina en efectivo se recibe en mano y la registra el backend.
    // El anticipo entra como pago por QR: sin la forma QR el backend lo rechaza.
    if (anticipoAplicado > 0 && !formaQr) return setErrorLocal(formaPagoFaltante(formasPago, "QR"));
    if (nadaQueCobrar) return enviar(pagosPrevios);

    if (metodo === "EFECTIVO") {
      if (!formaEfectivo) return setErrorLocal(formaPagoFaltante(formasPago, "Efectivo"));
      // Con tolerancia: 3 x 8.90 da 26.700000000000003 y el cajero que teclea
      // 26.70 quedaba "faltando Bs 0.00".
      if (!cubre(recibidoNum, enMano))
        return setErrorLocal("Lo recibido no alcanza para cubrir el total.");
      return enviar(
        [
          ...pagosPrevios,
          // Lo recibido de la VENTA: la propina en efectivo va aparte.
          { formaPagoId: formaEfectivo.id, monto: aCubrir, recibido: recibidoNum - extraEfectivo },
        ],
      );
    }

    if (metodo === "QR") {
      if (!formaQr) return setErrorLocal(formaPagoFaltante(formasPago, "QR"));
      if (esperaAlBanco) return setErrorLocal("Esperá a que el banco confirme el pago por QR antes de cobrar.");
      if (!qrListo && !qrEnUnPaso)
        return setErrorLocal("Confirmá que el pago por QR llegó antes de cobrar.");
      return enviar([...pagosPrevios, { formaPagoId: formaQr.id, monto: aCubrir, ...ligaBanco }]);
    }

    // Mixto: se reparte entre QR y efectivo, y la suma tiene que dar el total.
    if (!formaEfectivo || !formaQr)
      return setErrorLocal("Faltan formas de pago cargadas para cobrar mixto.");
    if (!esPositivo(qrNum)) return setErrorLocal("Poné cuánto se paga por QR.");
    if (!excede(aCubrir, qrNum))
      return setErrorLocal("Si el QR cubre todo, cobrá con el método QR.");
    if (esperaAlBanco) return setErrorLocal("Esperá a que el banco confirme el pago por QR antes de cobrar.");
    if (!qrListo && !qrEnUnPaso)
      return setErrorLocal("Confirmá que el pago por QR llegó antes de cobrar.");
    if (!cubre(recibidoNum, enMano))
      return setErrorLocal("El efectivo recibido no cubre lo que falta.");

    enviar(
      [
        ...pagosPrevios,
        { formaPagoId: formaQr.id, monto: qrNum, ...ligaBanco },
        {
          formaPagoId: formaEfectivo.id,
          monto: aCubrirEnEfectivo,
          recibido: recibidoNum - extraEfectivo,
        },
      ],
    );
  }

  // Cobrando TODO por el QR del banco, la venta se registra sola apenas el
  // banco confirma: ya no hay nada que la cajera tenga que revisar ni teclear.
  // En mixto no: falta el efectivo, que se recibe y se teclea en mano. Una sola
  // vez por cobro: si el backend rechaza la venta (sin stock, caja cerrada…),
  // el error queda a la vista y reintentar es el botón, no un bucle.
  const confirmarAhora = useRef(confirmar);
  const estaEnviando = useRef(enviando);
  useEffect(() => {
    confirmarAhora.current = confirmar;
    estaEnviando.current = enviando;
  });
  const ventaAutomatica = useRef<number | null>(null);
  useEffect(() => {
    const id = cobroBanco.id;
    if (metodo !== "QR" || cobroBanco.estado !== "pagado" || id == null) return;
    if (ventaAutomatica.current === id) return;
    const t = setTimeout(() => {
      if (ventaAutomatica.current === id || estaEnviando.current) return;
      ventaAutomatica.current = id;
      confirmarAhora.current();
    }, ESPERA_VENTA_AUTOMATICA_MS);
    return () => clearTimeout(t);
  }, [metodo, cobroBanco.estado, cobroBanco.id]);

  // El total y cómo paga. Con lugar va a la izquierda; si arriba hay un
  // detalle (el del instituto), ése ocupa la izquierda y esto encabeza la
  // derecha, donde se cobra: abajo del detalle el total quedaba fuera de la
  // vista. En una columna el orden es el mismo de siempre.
  const conDetalle = encabezado != null && encabezado !== false;
  /** El botón de abajo hace también de «llegó el QR»: sólo cuando hay un QR que esperar. */
  const conQrEnUnPaso = qrEnUnPaso && !cobroBanco.manda && !nadaQueCobrar && (metodo === "QR" || (metodo === "MIXTO" && qrNum > 0));
  // Sin la capacidad no se dibujan botones apagados: el cobro es en
  // efectivo y punto, como en un negocio que no cobra por QR.
  const metodos = permiteQr && !nadaQueCobrar && (
    <div className={`grid gap-2 ${sinMixto ? "grid-cols-2" : "grid-cols-3"}`}>
      <BotonMetodo
        activo={metodo === "EFECTIVO"}
        icono="dollar"
        label="Efectivo"
        onClick={() => elegirMetodo("EFECTIVO")}
        compacto={enFila}
      />
      <BotonMetodo
        activo={metodo === "QR"}
        icono="qr"
        label="QR"
        onClick={() => elegirMetodo("QR")}
        compacto={enFila}
      />
      {!sinMixto && (
        <BotonMetodo
          activo={metodo === "MIXTO"}
          icono="swap"
          label="Mixto"
          onClick={() => elegirMetodo("MIXTO")}
          compacto={enFila}
        />
      )}
    </div>
  );
  const cartelDelTotal = (
      <div className={`rounded-2xl bg-marca p-5 text-center text-white ${enColumnas ? "@3xl:hidden" : ""}`}>
        <p className="text-xs font-semibold uppercase tracking-wide opacity-90">
          Total a cobrar
        </p>
        <p className="mt-1 text-4xl font-extrabold tracking-tight">{fmtMoney(total)}</p>
        {avisoEnvio && (
          <p className="mt-1.5 text-[13px] opacity-90">{avisoEnvio}</p>
        )}
        {extras.montoVale > 0 && (
          <p className="mt-1.5 text-[13px] opacity-90">
            Gift card −{fmtMoney(extras.montoVale)} · resta {fmtMoney(aCubrir)}
          </p>
        )}
        {anticipoAplicado > 0 && (
          <p className="mt-1.5 text-[13px] opacity-90">
            Ya pagado por QR al reservar −{fmtMoney(anticipoAplicado)} · resta {fmtMoney(aCubrir)}
          </p>
        )}
      </div>
  );
  const totalYMetodo = (
    <>
      {cartelDelTotal}

      {extras.ui}

      {metodos}
    </>
  );

  /** Lo que se recibe: el QR del mixto, el efectivo con sus atajos y el vuelto, el QR, las propinas. */
  const detalle = (
    <>
          {metodo === "MIXTO" && (
            <>
              <Campo
                label="Monto pagado por QR"
                hint={
                  extraQr > 0
                    ? `De la venta; el resto, en efectivo. La propina por QR (${fmtMoney(extraQr)}) se suma aparte`
                    : "El resto se cobra en efectivo"
                }
              >
                <InputMonto
                  value={montoQr}
                  onChange={(texto) => {
                    // Cambiar el monto invalida lo confirmado: lo que entró al
                    // banco ya no es lo que dice la pantalla. Que al salir del
                    // campo "50" pase a "50,00" no lo cambia.
                    if (leerMonto(texto) !== leerMonto(montoQr)) setQrConfirmado(false);
                    setMontoQr(texto);
                  }}
                  placeholder="0,00"
                  className="text-lg font-bold"
                />
              </Campo>

              {qrNum > 0 && (
                <div className={`rounded-2xl border border-borde bg-white ${enFila ? "p-3" : "p-5"}`}>
                  {extraQr > 0 && !enFila && (
                    <p className="mb-3 text-center text-sm font-semibold text-texto">
                      Cobrá {fmtMoney(qrConPropina(qrNum))} por QR
                      <span className="block text-xs font-normal text-texto-3">
                        incluye {fmtMoney(extraQr)} de propina
                      </span>
                    </p>
                  )}
                  <QrParaCobrar
                    confirmado={qrListo}
                    onConfirmar={() => setQrConfirmado(true)}
                    banco={cobroBanco}
                    sinBoton={qrEnUnPaso}
                    monto={fmtMoney(qrConPropina(qrNum))}
                    // En el carrito, el QR al lado del botón (ver QrParaCobrar).
                    compacto={enFila}
                    leyenda={
                      enFila ? (
                        <p className="text-sm font-semibold leading-snug text-texto">
                          Cobrá {fmtMoney(qrConPropina(qrNum))} por QR
                          {extraQr > 0 && (
                            <span className="block text-xs font-normal text-texto-3">
                              incluye {fmtMoney(extraQr)} de propina
                            </span>
                          )}
                        </p>
                      ) : undefined
                    }
                  />
                </div>
              )}
            </>
          )}

          {metodo !== "QR" && !nadaQueCobrar && (
            <>
              {apretado ? (
                // Ventana baja: el rótulo va dentro del campo (el nombre sigue
                // para el lector de pantalla) y lo que falta, debajo, igual.
                <div>
                  <InputMonto
                    value={recibido}
                    onChange={cambiarRecibido}
                    placeholder="Efectivo recibido"
                    aria-label="Efectivo recibido"
                    // El monto tecleado, grande como siempre; el rótulo, como rótulo.
                    className="text-lg font-bold placeholder:text-sm placeholder:font-semibold"
                  />
                  {pistaRecibido && <span className="mt-1 block text-xs text-texto-4">{pistaRecibido}</span>}
                </div>
              ) : (
              <Campo label="Efectivo recibido" hint={pistaRecibido}>
                <InputMonto
                  value={recibido}
                  onChange={cambiarRecibido}
                  placeholder="0,00"
                  // Con un vale aplicado no se roba el foco: el campo aparece mientras
                  // la cajera todavía está tecleando cuánto usar del vale.
                  // Con encabezado (el cobro del instituto) tampoco: en el celular
                  // el teclado tapaba de quién es el cobro y cuánto se reparte.
                  // En el carrito tampoco: aparece con el primer producto, y el
                  // foco es del buscador (en una tablet abría el teclado). Y con
                  // el dedo nunca: el teclado sube recién al tocar el campo.
                  autoFocus={extras.montoVale === 0 && !encabezado && !incrustado && !totalCambiante && !conDedo}
                  className="text-lg font-bold"
                />
              </Campo>
              )}

              <div className="flex flex-wrap gap-2">
                {sugerencias.map((s) => (
                  <button
                    key={s}
                    onClick={() => cambiarRecibido(montoParaEditar(s))}
                    className="rounded-xl border border-borde bg-white px-3.5 py-2 text-[13px] font-semibold text-texto-2 transition-colors hover:border-primary hover:bg-primary-50 hover:text-primary-700"
                  >
                    {fmtMoney(s)}
                  </button>
                ))}
              </div>

              {/* Pagando la venta en efectivo, la propina por QR es una
                  transferencia aparte: que no se olvide. */}
              {metodo === "EFECTIVO" && extraQr > 0 && (
                <p role="note" className="rounded-xl bg-primary-50 px-4 py-2.5 text-[13px] font-semibold text-primary-700">
                  Además, la propina de {fmtMoney(extraQr)} se cobra por QR, aparte.
                </p>
              )}

              {enFila ? (
                // En el carrito, en un renglón: el monto grande sigue, el alto no.
                <p
                  className={`flex items-baseline justify-between gap-3 rounded-xl px-4 ${apretado ? "py-1" : "py-2"} ${
                    falta > 0 ? "bg-warning-bg text-warning-text" : "bg-primary-50 text-primary-700"
                  }`}
                >
                  <span className="text-xs font-semibold uppercase tracking-wide">{falta > 0 ? "Falta" : "Cambio"}</span>
                  <span className="text-xl font-extrabold tabular-nums">{fmtMoney(falta > 0 ? falta : cambio)}</span>
                </p>
              ) : (
              <div
                className={`rounded-xl px-4 py-3 text-center ${
                  falta > 0 ? "bg-warning-bg text-warning-text" : "bg-primary-50 text-primary-700"
                }`}
              >
                {falta > 0 ? (
                  <>
                    <p className="text-xs font-semibold uppercase tracking-wide">Falta</p>
                    <p className="text-2xl font-extrabold">{fmtMoney(falta)}</p>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-semibold uppercase tracking-wide">Cambio</p>
                    <p className="text-2xl font-extrabold">{fmtMoney(cambio)}</p>
                  </>
                )}
              </div>
              )}
            </>
          )}

          {metodo === "QR" && !nadaQueCobrar && (
            <div className={`rounded-2xl border border-borde bg-white ${enFila ? "p-3" : "p-5"}`}>
              {!enFila && (
              <p className="mb-3 text-center text-sm font-semibold text-texto">
                Cobrá {fmtMoney(qrConPropina(aCubrir))} por QR
                {extraQr > 0 && (
                  <span className="block text-xs font-normal text-texto-3">
                    incluye {fmtMoney(extraQr)} de propina
                  </span>
                )}
              </p>
              )}
              <QrParaCobrar
                confirmado={qrListo}
                onConfirmar={() => setQrConfirmado(true)}
                banco={cobroBanco}
                sinBoton={qrEnUnPaso}
                monto={fmtMoney(qrConPropina(aCubrir))}
                // En el carrito, el QR al lado del botón y el monto arriba de él:
                // uno debajo del otro no entraba en 1366×768 (QA 16-nov).
                compacto={enFila}
                leyenda={
                  enFila ? (
                    <p className="text-sm font-semibold leading-snug text-texto">
                      Cobrá {fmtMoney(qrConPropina(aCubrir))} por QR
                      {extraQr > 0 && (
                        <span className="block text-xs font-normal text-texto-3">
                          incluye {fmtMoney(extraQr)} de propina
                        </span>
                      )}
                    </p>
                  ) : undefined
                }
              />
              {/* QA DIA-02 (c): el QR no lleva la propina en efectivo, pero la
                  caja la espera. Sin el aviso, nadie la cobraba. */}
              {extraEfectivo > 0 && (
                <p
                  role="alert"
                  className="mt-3 rounded-xl bg-warning-bg px-4 py-2.5 text-center text-[13px] font-semibold text-warning-text"
                >
                  Además, recibí {fmtMoney(extraEfectivo)} de propina en efectivo: el QR no la incluye.
                </p>
              )}
            </div>
          )}

          {/* Nada que cobrar de la venta (vale o sesión de paquete) pero sí
              propina: lo que se recibe es sólo eso (QA DIA-02 d). */}
          {nadaQueCobrar && propinasTotal > 0 && (
            <div className="space-y-1 rounded-2xl border border-borde bg-white p-4 text-center text-sm font-semibold text-texto">
              {extraEfectivo > 0 && <p>Recibí {fmtMoney(extraEfectivo)} de propina en efectivo</p>}
              {extraQr > 0 && <p>Cobrá {fmtMoney(extraQr)} de propina por QR</p>}
            </div>
          )}

          {/* La propina de la mesa, como en la app (caja y "Cobrar yo"). No
              suma al total ni al vuelto: se anota para el turno del mesero
              (Mi turno, Ventas por mesero), que desde la web nunca la recibía. */}
          {cobroDeMesa && (
            <Campo
              label="Propina (opcional)"
              hint={
                cobroDeMesa === "mesero"
                  ? "No entra al cajón ni se entrega en caja: se anota en tu turno."
                  : "No entra al cajón: va al turno del mesero."
              }
            >
              <InputMonto value={propinaMesa} onChange={setPropinaMesa} placeholder="0,00" />
            </Campo>
          )}
    </>
  );

  const pie = (
    <>
          {/* El error va en el PIE, pegado al botón, y no al final del área que
              scrollea: en un celular cobrando con método MIXTO la pantalla es
              larga (total, métodos, QR, efectivo, sugerencias, vuelto) y el
              mensaje se escribía arriba, fuera de la vista. El cajero tocaba
              "Confirmar", no veía pasar nada y volvía a tocar. */}
          {/* Antes de cobrar, el mesero lee cuánto efectivo se queda encima y
              que la caja se lo va a pedir: es lo que hace seguro que cobre él
              (la entrega nace sola en el backend). Va en el pie, junto al
              botón, como en la app. */}
          {esPositivo(efectivoDelMesero) && (
            <p role="note" className="rounded-xl bg-warning-bg px-4 py-2.5 text-[13px] font-semibold text-warning-text">
              Te quedás con {fmtMoney(efectivoDelMesero)} en efectivo. Entregalos en caja y esperá que te los aprueben.
            </p>
          )}
          <ErrorMsg>{errorLocal || error}</ErrorMsg>
          <Boton
            onClick={confirmar}
            // Con el QR del banco, el botón espera: se enciende cuando entra el pago.
            disabled={enviando || bloqueado || (esperaAlBanco && (metodo === "QR" || (metodo === "MIXTO" && qrNum > 0)))}
            className="w-full py-3 text-base"
          >
            {enviando
              ? "Registrando…"
              : (textoConfirmar ??
                `${conQrEnUnPaso ? "Llegó el QR · " : ""}Confirmar cobro · ${fmtMoney(total)}${propinasTotal > 0 ? ` + ${fmtMoney(propinasTotal)} de propina` : ""}`)}
          </Boton>
          {apretado && alLadoDelFiado ? (
            // Ventana baja: el fiado y las apps de delivery en una fila, que se
            // reparten el ancho. «Fiado» corto; el nombre entero, al pasar el
            // mouse y para el lector de pantalla.
            <div className="flex gap-2">
              {onCredito && (
                <Boton
                  variante="ghost"
                  onClick={() => onCredito(extra)}
                  disabled={enviando}
                  aria-label="Vender a crédito (fiado)"
                  title="Vender a crédito (fiado)"
                  className="min-w-0 flex-1 px-2"
                >
                  Fiado
                </Boton>
              )}
              {alLadoDelFiado}
            </div>
          ) : (
            onCredito && (
              <Boton variante="ghost" onClick={() => onCredito(extra)} disabled={enviando} className="w-full">
                Vender a crédito (fiado)
              </Boton>
            )
          )}
    </>
  );

  // En el carrito (16-nov): dos piezas sueltas, que el carrito acomoda entre
  // sus totales y los botones de las apps de delivery. La de arriba es la que se
  // achica y scrollea si no entra (el QR, sobre todo): así «Confirmar» nunca
  // queda abajo, fuera de la vista, en una pantalla de 1366×768.
  if (incrustado) {
    return (
      <>
        <div
          aria-label="Cómo paga"
          role="group"
          className={`min-h-24 shrink overflow-y-auto border-t border-borde-soft px-4 empty:hidden ${
            apretado ? "space-y-2 py-2" : "space-y-3 py-3"
          }`}
        >
          {extras.ui}
          {/* Lo del cartel del total que no es el total (ése ya está en el carrito). */}
          {extras.montoVale > 0 && (
            <p className="text-[13px] font-semibold text-texto-2">
              Gift card −{fmtMoney(extras.montoVale)} · resta {fmtMoney(aCubrir)}
            </p>
          )}
          {anticipoAplicado > 0 && (
            <p className="text-[13px] font-semibold text-texto-2">
              Ya pagado por QR al reservar −{fmtMoney(anticipoAplicado)} · resta {fmtMoney(aCubrir)}
            </p>
          )}
          {avisoEnvio && <p className="text-[13px] text-texto-3">{avisoEnvio}</p>}
          {metodos}
          {detalle}
        </div>
        <div className={`shrink-0 space-y-2 border-t border-borde-soft px-4 ${apretado ? "py-2" : "py-3"}`}>{pie}</div>
      </>
    );
  }

  // Con lugar (26-oct), en dos columnas: el total y cómo paga a la izquierda,
  // lo que se recibe a la derecha, con "Confirmar" debajo. Se mide el lugar
  // que tiene (`@container`) y no la ventana: también vive en el panel de
  // "Cobrar a estudiante", que es angosto aun en la PC.
  return (
    <div className="@container flex h-full min-h-0 w-full flex-col">
      <div className="flex items-center gap-2 border-b border-borde bg-white py-3 px-[max(1rem,calc(50%-16rem+1rem))] @3xl:px-[max(1.5rem,calc(50%-30rem+1.5rem))]">
        <button
          onClick={onAtras}
          aria-label="Volver"
          className="rounded-lg p-1.5 text-texto-2 hover:bg-muted"
        >
          <Icon name="arrowLeft" size={20} />
        </button>
        <div className="min-w-0">
          <h1 className="text-[15px] font-bold text-texto">{titulo}</h1>
          {/* Qué se está cobrando. Sin esto la cabecera decía sólo "Cobrar", y
              la cajera que atiende mostrador y salón a la vez —con dos mesas
              esperando— no tenía cómo verificar que estaba cobrando la
              correcta: el único chequeo posible era que el monto le sonara. */}
          {subtitulo && (
            <p className="truncate text-xs text-texto-3">{subtitulo}</p>
          )}
        </div>
      </div>

      <div className={`relative min-h-0 flex-1 space-y-4 overflow-y-auto py-4 px-[max(1rem,calc(50%-16rem+1rem))] @3xl:px-[max(1.5rem,calc(50%-30rem+1.5rem))] @3xl:grid @3xl:grid-cols-2 @3xl:content-start @3xl:items-start @3xl:gap-6 @3xl:space-y-0 ${enColumnas ? "" : "@3xl:py-6"}`}>
        <div className="space-y-4">
          {destino}
          {conDetalle ? encabezado : enColumnas ? cartelDelTotal : totalYMetodo}
        </div>

        <div className="space-y-4">
          {conDetalle && totalYMetodo}
          {!conDetalle && enColumnas && (
            <>
              {extras.ui}
              {metodos}
            </>
          )}
          {detalle}
        </div>
      </div>

      <div className="border-t border-borde bg-white py-4 px-[max(1rem,calc(50%-16rem+1rem))] @3xl:px-[max(1.5rem,calc(50%-30rem+1.5rem))]">
        <div className="space-y-2 @3xl:ml-auto @3xl:w-[calc(50%-0.75rem)]">{pie}</div>
      </div>
    </div>
  );
}

function BotonMetodo({
  activo,
  icono,
  label,
  onClick,
  deshabilitado,
  compacto = false,
}: {
  activo: boolean;
  icono: "dollar" | "qr" | "swap";
  label: string;
  onClick: () => void;
  deshabilitado?: boolean;
  /** En el carrito: el ícono al lado del nombre, en un solo renglón (40 px de alto y no 70). */
  compacto?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={deshabilitado}
      aria-pressed={compacto ? activo : undefined}
      className={`flex ${
        compacto ? "min-h-10 items-center justify-center gap-1.5 px-2 py-2" : "flex-col items-center gap-1.5 px-3 py-3"
      } rounded-xl border text-[13px] font-semibold transition-colors disabled:opacity-40 ${
        activo
          ? "border-primary bg-primary-50 text-primary-700"
          : "border-borde bg-white text-texto-2 enabled:hover:bg-muted"
      }`}
    >
      <Icon name={icono} size={compacto ? 17 : 20} />
      {label}
    </button>
  );
}
