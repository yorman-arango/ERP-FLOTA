// Formato de valores para mostrar en pantalla (español de Colombia).
// Solo presentación: no calcula totales ni periodos (eso lo hace la base de datos).

const PESOS = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

/** 1500000 → "$ 1.500.000". null → "—". */
export function formatearPesos(valor: number | null | undefined): string {
  return valor === null || valor === undefined ? '—' : PESOS.format(valor)
}

const NUMERO = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })

/** 120000 → "120.000" (kilómetros, días). */
export function formatearNumero(valor: number): string {
  return NUMERO.format(valor)
}

/**
 * Pesos enteros a partir de lo que escribió el usuario: "1.500.000", "$1500000" o "1 500 000" → 1500000.
 * Vacío → null. Los pesos no llevan centavos: cualquier carácter que no sea dígito se ignora.
 */
export function pesosDesdeTexto(texto: string): number | null {
  const digitos = texto.replace(/\D/g, '')
  return digitos === '' ? null : Number(digitos)
}

/** Como pesosDesdeTexto, pero acepta un valor negativo: "-1.000" → -1000. */
export function pesosConSigno(texto: string): number | null {
  const valor = pesosDesdeTexto(texto)
  return valor !== null && valor !== 0 && /^\s*\$?\s*[-−]/.test(texto) ? -valor : valor
}

// Fechas de calendario ("2026-03-01"), sin hora ni zona: se operan en UTC para que no se corran un día.
const enUTC = (fecha: string) => new Date(`${fecha}T00:00:00Z`)
const aTexto = (d: Date) => d.toISOString().slice(0, 10)

export function esFecha(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false
  const d = enUTC(texto)
  return !Number.isNaN(d.getTime()) && aTexto(d) === texto
}

/** "2026-10". */
export function esMes(texto: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(texto)
}

export function sumarDias(fecha: string, dias: number): string {
  const d = enUTC(fecha)
  d.setUTCDate(d.getUTCDate() + dias)
  return aTexto(d)
}

/** "2026-12" + 1 → "2027-01". */
export function sumarMeses(mes: string, meses: number): string {
  const d = enUTC(`${mes}-01`)
  d.setUTCMonth(d.getUTCMonth() + meses)
  return aTexto(d).slice(0, 7)
}

/** 1 = lunes … 7 = domingo. */
export function diaDeLaSemana(fecha: string): number {
  return enUTC(fecha).getUTCDay() || 7
}

/** "2026-10" → "octubre de 2026". */
export function nombreMes(mes: string): string {
  return new Intl.DateTimeFormat('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(enUTC(`${mes}-01`))
}

/** "2026-10-01" → "jueves, 1 de octubre". */
export function formatearFechaLarga(fecha: string): string {
  return new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(enUTC(fecha))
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
