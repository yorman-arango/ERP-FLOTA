import type { FacturaDetalle } from '../../lib/datos'

export const ESTADOS: Record<FacturaDetalle['estado'], { nombre: string; clase: string }> = {
  vencida: { nombre: 'Vencida', clase: 'etiqueta peligro' },
  pendiente: { nombre: 'Por pagar', clase: 'etiqueta' },
  abonada: { nombre: 'Abonada', clase: 'etiqueta' },
  pagada: { nombre: 'Pagada', clase: 'etiqueta exito' },
  sin_gastos: { nombre: 'Sin gastos', clase: 'etiqueta alerta' },
}

export const nombreFactura = (f: Pick<FacturaDetalle, 'numero'>) => (f.numero ? `Factura ${f.numero}` : 'Factura sin número')
