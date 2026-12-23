import type { DocumentoVigente } from '../../lib/datos'

export const ESTADOS_DOCUMENTO: Record<DocumentoVigente['estado'], { nombre: string; clase: string }> = {
  falta: { nombre: 'Falta', clase: 'etiqueta alerta' },
  vencido: { nombre: 'Vencido', clase: 'etiqueta alerta' },
  por_vencer: { nombre: 'Por vencer', clase: 'etiqueta alerta' },
  al_dia: { nombre: 'Al día', clase: 'etiqueta exito' },
}

/** Días que faltan, calculados por la base: 3 → "faltan 3 días"; -1 → "hace 1 día". */
export function enDias(dias: number): string {
  if (dias === 0) return 'es hoy'
  const n = Math.abs(dias)
  const texto = `${n} ${n === 1 ? 'día' : 'días'}`
  return dias < 0 ? `hace ${texto}` : `${n === 1 ? 'falta' : 'faltan'} ${texto}`
}

export const rutaDocumento = (d: Pick<DocumentoVigente, 'aplica_a' | 'vehiculo_id' | 'conductor_id' | 'tipo_id'>) =>
  `/documentos/${d.aplica_a}/${d.vehiculo_id ?? d.conductor_id}/${d.tipo_id}`
