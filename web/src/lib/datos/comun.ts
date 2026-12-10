// Piezas compartidas por los módulos de la capa de datos.

export type Pagina<T> = { filas: T[]; total: number; pagina: number; tamano: number }

export const TAMANO_PAGINA = 25

/** Tamaño de cada lote al traer listas completas (por ejemplo, opciones de un selector). */
export const TAMANO_LOTE = 500

/** Los textos vacíos del formulario se guardan como null. */
export function textoONulo(valor: string): string | null {
  const limpio = valor.trim()
  return limpio === '' ? null : limpio
}

/** Rango de filas (inclusivo) que corresponde a una página que empieza en 1. */
export function rangoDePagina(pagina: number, tamano: number): [number, number] {
  const desde = (pagina - 1) * tamano
  return [desde, desde + tamano - 1]
}

/**
 * Trae TODAS las filas en lotes, sin cortar en silencio (regla 9).
 * `lote(desde, hasta)` devuelve las filas de ese rango y el total.
 */
export async function traerTodo<T>(
  lote: (desde: number, hasta: number) => Promise<{ filas: T[]; total: number }>,
): Promise<T[]> {
  const todas: T[] = []
  for (;;) {
    const { filas, total } = await lote(todas.length, todas.length + TAMANO_LOTE - 1)
    todas.push(...filas)
    if (filas.length === 0 || todas.length >= total) return todas
  }
}
