// Formato de valores para mostrar en pantalla (español de Colombia).
// Solo presentación: no calcula totales ni periodos (eso lo hace la base de datos).

const PESOS = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

/** 1500000 → "$ 1.500.000". null → "—". */
export function formatearPesos(valor: number | null | undefined): string {
  return valor === null || valor === undefined ? '—' : PESOS.format(valor)
}

/**
 * Pesos enteros a partir de lo que escribió el usuario: "1.500.000", "$1500000" o "1 500 000" → 1500000.
 * Vacío → null. Los pesos no llevan centavos: cualquier carácter que no sea dígito se ignora.
 */
export function pesosDesdeTexto(texto: string): number | null {
  const digitos = texto.replace(/\D/g, '')
  return digitos === '' ? null : Number(digitos)
}

/** Fecha de la base ("2026-03-01") → "01/03/2026". Sin zona horaria: es una fecha, no un instante. */
export function formatearFecha(fecha: string | null | undefined): string {
  if (!fecha) return '—'
  const [anio, mes, dia] = fecha.slice(0, 10).split('-')
  return `${dia}/${mes}/${anio}`
}

/** Instante de la base ("2026-12-09T15:00:00Z") → fecha y hora en la zona indicada. */
export function formatearFechaHora(instante: string, zonaHoraria = 'America/Bogota'): string {
  return new Intl.DateTimeFormat('es-CO', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: zonaHoraria,
  }).format(new Date(instante))
}
