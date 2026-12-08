/** «y 30 más»: la lista llega cortada y el total dice cuántas hay de verdad (ronda 2, M2). */
export function YNMas({ mostradas, total }: { mostradas: number; total?: number }) {
  if (total == null || total <= mostradas) return null;
  return <p className="border-t border-borde-soft px-4 py-2.5 text-[13px] text-texto-3 sm:px-5">y {total - mostradas} más</p>;
}
