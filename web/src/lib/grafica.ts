// Cómo se dibujan las gráficas del Resumen. Solo presentación: las cifras llegan calculadas de la base (RN-LIQ-01).

const MILLONES = new Intl.NumberFormat('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** 3400000 → "3,4". Lo que se vería como cero sin serlo sale como "< 0,1". */
export function enMillones(valor: number): string {
  const signo = valor < 0 ? '−' : ''
  if (valor !== 0 && Math.abs(valor) < 50_000) return `${signo}< 0,1`
  return signo + MILLONES.format(Math.abs(valor) / 1_000_000)
}

/** "2026-10-01" → "oct". */
export function mesCorto(fecha: string): string {
  return new Intl.DateTimeFormat('es-CO', { month: 'short', timeZone: 'UTC' })
    .format(new Date(`${fecha.slice(0, 7)}-01T00:00:00Z`))
    .slice(0, 3) // "sept" → "sep"
}

export type Barra = { desde: number; largo: number }

/**
 * Dónde empieza y cuánto mide cada barra, en % del espacio. Todas comparten la escala y el cero;
 * las negativas quedan antes del cero. Una cifra pequeña se alcanza a ver (1 %).
 */
export function barras(valores: number[]): { cero: number; barras: Barra[] } {
  const minimo = Math.min(0, ...valores)
  const rango = Math.max(0, ...valores) - minimo || 1
  const cero = ((0 - minimo) / rango) * 100
  return {
    cero,
    barras: valores.map((v) => {
      const largo = v === 0 ? 0 : Math.max(1, (Math.abs(v) / rango) * 100)
      return { desde: v < 0 ? cero - largo : cero, largo }
    }),
  }
}

/** Los que más dejaron (hasta `cuantos`) y todos los que perdieron, de mayor a menor. Si solo sobra uno, también sale. */
export function destacados<T extends { utilidad: number }>(filas: T[], cuantos: number): T[] {
  const orden = [...filas].sort((a, b) => b.utilidad - a.utilidad)
  const elegidos = orden.filter((f, i) => i < cuantos || f.utilidad < 0)
  return orden.length - elegidos.length === 1 ? orden : elegidos
}
