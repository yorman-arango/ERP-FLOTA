// Convierte el texto que saca el lector en los datos de la tarjeta. Lo que no se entiende queda vacío:
// nunca se completa con una suposición, porque una persona lo revisa contra el documento.

export type Cobro = { nombre: string; valor: number }
export type TarjetaLeida = {
  placa: string | null
  /** "2026-07": el mes que dice el documento. */
  periodo: string | null
  numero: string | null
  total: number | null
  /** Lo que la empresa ya descontó: total menos neto. */
  anticipos: number | null
  cobros: Cobro[]
}

const MONTO = /([-−]\s*)?\$?\s*([-−]\s*)?(\d{1,3}(?:[.,]\d{3})+),\d{2}(?!\d)/g

function montos(texto: string): number[] {
  return [...texto.matchAll(MONTO)].map((m) => {
    const valor = Number(m[3].replace(/\D/g, ''))
    return m[1] || m[2] ? -valor : valor
  })
}

/** El lector confunde estos caracteres: sirve para comparar, no para mostrar. */
const sinConfusiones = (t: string) =>
  t.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/[OQD]/g, '0').replace(/[IL]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/Z/g, '2')

export const mismaPlaca = (a: string, b: string) => sinConfusiones(a) === sinConfusiones(b)

/** Igual que la clave de la base: solo letras y números, sin tildes. */
export const claveCobro = (nombre: string) =>
  nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')

/** `cuerpo` es la página completa; `pie`, solo la parte de abajo, donde están los totales. */
export function interpretar(cuerpo: string, pie: string): TarjetaLeida {
  const cobros: Cobro[] = []
  for (const linea of cuerpo.split('\n')) {
    // Código (AGR006; a veces se lee AGROO6), nombre y, de último, el valor. Puede haber una base antes.
    const m = linea.match(/^[^A-Za-z0-9]*[A-Z]{3}[0-9OQILSBZ]{2,5}[^A-Za-z0-9]+(.+)$/)
    const valores = m ? montos(m[1]) : []
    if (!m || valores.length === 0) continue
    // Después del nombre viene el conductor, separado por varios espacios.
    const nombre = m[1].split(/\s{3,}|\||\$/)[0].replace(/^[^\p{L}]+|[^\p{L}\d.]+$/gu, '').replace(/\s+/g, ' ')
    if (nombre) cobros.push({ nombre, valor: valores[valores.length - 1] })
  }
  const valorDe = (rotulo: RegExp) => {
    const linea = pie.split('\n').find((l) => rotulo.test(l))
    return linea ? (montos(linea).at(-1) ?? null) : null
  }
  const total = valorDe(/\bTOTAL\b/)
  const neto = valorDe(/\bNETO\b/)
  const periodo = cuerpo.match(/PER[IÍ1]ODO\W*(20\d{2})\s*[-–—]\s*(0[1-9]|1[0-2])\b/i)
  return {
    placa: cuerpo.match(/PLACA\W*([A-Z0-9]{3}[\s-]?[A-Z0-9]{3})\b/i)?.[1] ?? null,
    periodo: periodo ? `${periodo[1]}-${periodo[2]}` : null,
    numero: cuerpo.match(/\bTITM\W*\d{4,}/i)?.[0].replace(/\s/g, '') ?? null,
    total,
    anticipos: total !== null && neto !== null && neto <= total ? total - neto : null,
    cobros,
  }
}

/** Cobro conocido que se escribe casi igual (hasta dos letras distintas): se propone, no se cambia solo. */
export function parecido(nombre: string, conocidos: string[]): string | null {
  const clave = claveCobro(nombre)
  if (!clave || conocidos.some((c) => claveCobro(c) === clave)) return null
  return conocidos.find((c) => distancia(claveCobro(c), clave) <= 2) ?? null
}

function distancia(a: string, b: string): number {
  let fila = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i]
    for (let j = 1; j <= b.length; j++)
      nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    fila = nueva
  }
  return fila[b.length]
}

/** Lo que falta (o sobra, si es negativo) para que los cobros sumen el total. La base lo vuelve a comprobar. */
export const diferenciaConTotal = (total: number, valores: (number | null)[]) => total - valores.reduce<number>((s, v) => s + (v ?? 0), 0)
