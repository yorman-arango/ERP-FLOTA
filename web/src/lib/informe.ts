import type { FilaInforme } from './datos'

// Cómo se leen los meses del informe anual. Solo presentación: las cifras llegan calculadas de la base (RN-LIQ-15).

/** "2026-10-01" → "octubre". */
export function mesSolo(fecha: string): string {
  return new Intl.DateTimeFormat('es-CO', { month: 'long', timeZone: 'UTC' }).format(new Date(`${fecha.slice(0, 7)}-01T00:00:00Z`))
}

/** Junta los meses seguidos: ["…-01-01", "…-02-01", "…-03-01", "…-07-01"] → "enero a marzo y julio". */
export function nombrarMeses(fechas: string[]): string {
  const numero = (f: string) => Number(f.slice(5, 7))
  const grupos: string[][] = []
  for (const f of [...fechas].sort()) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo && numero(f) === numero(ultimo[ultimo.length - 1]) + 1) ultimo.push(f)
    else grupos.push([f])
  }
  const partes = grupos.flatMap((g) => (g.length > 2 ? [`${mesSolo(g[0])} a ${mesSolo(g[g.length - 1])}`] : g.map(mesSolo)))
  return new Intl.ListFormat('es-CO', { type: 'conjunction' }).format(partes)
}

/** El mes que más dejó y el que menos. Solo entre los que ya terminaron y tienen datos; con menos de dos no hay qué comparar. */
export function mejorYPeor(meses: FilaInforme[]): { mejor: FilaInforme; peor: FilaInforme } | null {
  const orden = meses
    .filter((m) => m.estado === 'cerrado' || m.estado === 'completo' || m.estado === 'incompleto')
    .sort((a, b) => b.utilidad - a.utilidad)
  const [mejor, peor] = [orden[0], orden[orden.length - 1]]
  return orden.length < 2 || mejor.utilidad === peor.utilidad ? null : { mejor, peor }
}
