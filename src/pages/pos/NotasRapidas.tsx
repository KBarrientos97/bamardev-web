import { alternarNotaRapida, tieneNotaRapida } from "../../lib/notasRapidas";

/**
 * Las notas rápidas del negocio, para tocar en vez de escribir
 * (CONTRATO-pos-rapido §5.3): «Extra ají», «Sin ají». Cada una prende o apaga
 * su frase en la nota de la línea (`alternarNotaRapida`); lo escrito a mano no
 * se toca. Van debajo del campo de la nota en el pedido y en la hoja del plato.
 *
 * Puesta, llena (el mismo verde de «Pura papa» en la hoja); sin poner, con
 * borde. Una que ya no entra en la nota (pasaría de 200 letras) se apaga: el
 * backend rechazaría la venta entera por una nota larga. Las pastillas bajan de
 * renglón y nunca cambian de tamaño al tocarlas: sólo cambia el color, así nada
 * se corre bajo el dedo.
 *
 * Sin frases (lo de fábrica) no dibuja nada, ni un contenedor vacío: la nota
 * queda exactamente como siempre.
 */
export default function NotasRapidas({
  notas,
  nota,
  onCambiar,
  tamano = "linea",
}: {
  /** Las frases que cargó el negocio, en su orden. */
  notas: readonly string[];
  /** Lo que dice la nota ahora (lo que está en el campo). */
  nota: string;
  /** La nota con la frase puesta o sacada. */
  onCambiar: (nota: string) => void;
  /** En la línea del pedido, 36 px de alto; en la hoja del plato, 48 (se toca con la hoja en la mano). */
  tamano?: "linea" | "hoja";
}) {
  if (notas.length === 0) return null;
  return (
    <div role="group" aria-label="Notas rápidas" className={`flex flex-wrap ${tamano === "hoja" ? "gap-2" : "gap-1.5"}`}>
      {notas.map((frase) => {
        const puesta = tieneNotaRapida(nota, frase);
        const nueva = alternarNotaRapida(nota, frase);
        return (
          <button
            key={frase}
            type="button"
            aria-pressed={puesta}
            disabled={nueva === null}
            onClick={() => {
              if (nueva !== null) onCambiar(nueva);
            }}
            className={`${tamano === "hoja" ? "min-h-12" : "min-h-9"} min-w-0 max-w-full break-words rounded-full border px-3 py-1 text-[13px] font-semibold transition-colors disabled:opacity-40 ${
              puesta
                ? "border-primary-boton bg-primary-boton text-white"
                : "border-borde bg-white text-texto-2 enabled:hover:bg-muted"
            }`}
          >
            {frase}
          </button>
        );
      })}
    </div>
  );
}
