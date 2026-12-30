import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { categoriasDelMes } from './liquidacion'
import type { CategoriaLiquidacion, CierreAnio, EstadoMesInforme, FilaInforme, InformeAnual } from './tipos-bd'

// Informe anual. Las cifras son las mismas de Liquidación, sumadas en la base de datos (RN-LIQ-01, RN-LIQ-15).

export type { CierreAnio, EstadoMesInforme, FilaInforme, InformeAnual }

/** La flota, cada bus y los gastos generales: sus doce meses y el año. */
export async function informeAnual(organizacionId: string, anio: number): Promise<InformeAnual> {
  const { data, error } = await supabase.rpc('informe_anual', { p_org: organizacionId, p_anio: anio })
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No tienes permiso para ver el informe.', 'sin_permiso')
  return data
}

/** En qué se gastó en el año o en uno de sus meses ("2026-10"), de un bus o de toda la flota (null). */
export async function categoriasDelInforme(
  organizacionId: string,
  anio: number,
  mes: string | null,
  vehiculoId: string | null,
): Promise<CategoriaLiquidacion[]> {
  if (mes) return categoriasDelMes(organizacionId, mes, vehiculoId)
  const { data, error } = await supabase.rpc('informe_categorias', { p_org: organizacionId, p_anio: anio, p_vehiculo: vehiculoId })
  if (error) throw traducirError(error)
  return data
}

/** El cierre vigente (null = año abierto) y los que se reabrieron, del más nuevo al más viejo. */
export async function cierresDelAnio(organizacionId: string, anio: number): Promise<{ vigente: CierreAnio | null; reabiertos: CierreAnio[] }> {
  const { data, error } = await supabase.rpc('cierres_anio', { p_org: organizacionId, p_anio: anio })
  if (error) throw traducirError(error)
  return { vigente: data.find((c) => !c.reabierto_en) ?? null, reabiertos: data.filter((c) => c.reabierto_en) }
}

/** Cierra los meses que falten y el año. `motivo` es obligatorio si a algún mes le faltan datos; la base lo exige. */
export async function cerrarAnio(organizacionId: string, anio: number, motivo: string | null): Promise<void> {
  const { error } = await supabase.rpc('cerrar_anio', { p_org: organizacionId, p_anio: anio, p_motivo: motivo })
  if (error) throw traducirError(error)
}

export async function reabrirAnio(organizacionId: string, anio: number, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('reabrir_anio', { p_org: organizacionId, p_anio: anio, p_motivo: motivo })
  if (error) throw traducirError(error)
}
