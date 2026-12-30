/** Cuánto se propone sacar del fondo: el porcentaje del costo, sin pasar de lo que hay. */
export function partePropuesta(costo: number, porcentaje: number, enFondo: number): number {
  return Math.max(0, Math.min(Math.round((costo * porcentaje) / 100), enFondo))
}
