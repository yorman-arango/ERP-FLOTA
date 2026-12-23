import { supabase } from '../supabase'
import { traducirError } from './errores'
import type { FilaLiquidacion } from './tipos-bd'

// Cuánto dejó cada bus en el mes. Todo se calcula en la base de datos: aquí no se suma nada (RN-LIQ-01).

export type { FilaLiquidacion }

/** `mes` es "2026-10". Trae el total de la flota, cada bus y los gastos generales. */
export async function liquidacionDelMes(organizacionId: string, mes: string): Promise<FilaLiquidacion[]> {
  const { data, error } = await supabase.rpc('liquidacion_mes', { p_org: organizacionId, p_mes: `${mes}-01` })
  if (error) throw traducirError(error)
  return data
}
