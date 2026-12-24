import type { DiaOperacion } from '../../lib/datos'

const cuantos = (n: number, uno: string, varios: string) => (n === 0 ? null : `${n} ${n === 1 ? uno : varios}`)

/** Lo que falta en los días de un bus, en palabras: "2 días sin dato, 1 por revisar". */
export function describirDias(dias: Pick<DiaOperacion, 'estado' | 'falta_acpm'>[]): string {
  const partes = [
    cuantos(dias.filter((d) => d.estado === 'sin_dato').length, 'día sin dato', 'días sin dato'),
    cuantos(dias.filter((d) => d.estado === 'por_revisar').length, 'recibo por revisar', 'recibos por revisar'),
    cuantos(dias.filter((d) => d.falta_acpm).length, 'día sin ACPM', 'días sin ACPM'),
  ].filter(Boolean)
  return partes.length ? partes.join(', ') : 'Sin nada pendiente'
}
