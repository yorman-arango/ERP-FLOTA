import type { Deudor, Prestamo } from '../../lib/datos'

export const ESTADOS_PRESTAMO: Record<Prestamo['estado'], { nombre: string; clase: string }> = {
  debe: { nombre: 'Debe', clase: 'etiqueta alerta' },
  pagado: { nombre: 'Pagado', clase: 'etiqueta exito' },
  sin_movimientos: { nombre: 'Anulado', clase: 'etiqueta apagada' },
}

export const CLASES_DEUDOR: Record<Deudor['clase'], string> = {
  conductor: 'Conductor',
  vehiculo: 'Bus propio',
  tercero: 'Otra persona',
}

export function deudorDe(p: Prestamo): Deudor {
  if (p.conductor_id) return { clase: 'conductor', id: p.conductor_id, nombre: '' }
  if (p.vehiculo_id) return { clase: 'vehiculo', id: p.vehiculo_id, nombre: '' }
  return { clase: 'tercero', id: '', nombre: p.tercero ?? '' }
}
