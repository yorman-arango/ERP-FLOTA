import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { categoriasDelMes } from './liquidacion'
import type { CategoriaLiquidacion, EstadoMesInforme, FilaInforme, InformeAnual } from './tipos-bd'

// Informe anual. Las cifras son las mismas de Liquidación, sumadas en la base de datos (RN-LIQ-01, RN-LIQ-15).

export type { EstadoMesInforme, FilaInforme, InformeAnual }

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
