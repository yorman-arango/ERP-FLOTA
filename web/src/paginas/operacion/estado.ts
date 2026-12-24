import type { EstadoDia } from '../../lib/datos'

/** Cómo se muestra cada estado de un día. El color sale de la clase CSS con el mismo nombre. */
export const ESTADOS_DIA: Record<EstadoDia, { texto: string; simbolo: string }> = {
  cuadra: { texto: 'Cuadra', simbolo: '✓' },
  aceptado: { texto: 'Diferencia aceptada', simbolo: '≈' },
  por_revisar: { texto: 'Por revisar', simbolo: '!' },
  no_trabajo: { texto: 'No trabajó', simbolo: '–' },
  sin_dato: { texto: 'Sin dato', simbolo: '?' },
  futuro: { texto: 'Por venir', simbolo: '' },
}
export const LEYENDA_DIAS: EstadoDia[] = ['cuadra', 'aceptado', 'por_revisar', 'no_trabajo', 'sin_dato']
