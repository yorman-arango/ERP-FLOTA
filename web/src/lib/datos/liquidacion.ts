import { supabase } from '../supabase'
import { traducirError } from './errores'
import type { CategoriaLiquidacion, CierreMes, FilaLiquidacion } from './tipos-bd'

// Cuánto dejó cada bus en el mes, y su cierre. Todo se calcula en la base de datos: aquí no se suma nada (RN-LIQ-01).
// Los meses van como "2026-10".

export type { CategoriaLiquidacion, CierreMes, FilaLiquidacion }

/** Trae el total de la flota, cada bus y los gastos generales. Si el mes está cerrado, es la foto del cierre. */
export async function liquidacionDelMes(organizacionId: string, mes: string): Promise<FilaLiquidacion[]> {
  const { data, error } = await supabase.rpc('liquidacion_mes', { p_org: organizacionId, p_mes: `${mes}-01` })
  if (error) throw traducirError(error)
  return data
}

/** En qué se gastó, de un bus o de toda la flota (null). */
export async function categoriasDelMes(organizacionId: string, mes: string, vehiculoId: string | null): Promise<CategoriaLiquidacion[]> {
  const { data, error } = await supabase.rpc('liquidacion_categorias', {
    p_org: organizacionId,
    p_mes: `${mes}-01`,
    p_vehiculo: vehiculoId,
  })
  if (error) throw traducirError(error)
  return data
}

/** El cierre vigente (null = mes abierto) y los que se reabrieron, del más nuevo al más viejo. */
export async function cierresDelMes(organizacionId: string, mes: string): Promise<{ vigente: CierreMes | null; reabiertos: CierreMes[] }> {
  const { data, error } = await supabase.rpc('cierres_mes', { p_org: organizacionId, p_mes: `${mes}-01` })
  if (error) throw traducirError(error)
  return { vigente: data.find((c) => !c.reabierto_en) ?? null, reabiertos: data.filter((c) => c.reabierto_en) }
}

/** `motivo` es obligatorio si al mes le faltan datos; la base lo exige. */
export async function cerrarMes(organizacionId: string, mes: string, motivo: string | null): Promise<void> {
  const { error } = await supabase.rpc('cerrar_mes', { p_org: organizacionId, p_mes: `${mes}-01`, p_motivo: motivo })
  if (error) throw traducirError(error)
}

export async function reabrirMes(organizacionId: string, mes: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('reabrir_mes', { p_org: organizacionId, p_mes: `${mes}-01`, p_motivo: motivo })
  if (error) throw traducirError(error)
}
