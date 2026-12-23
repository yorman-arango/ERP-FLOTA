import { supabase } from '../supabase'
import { traducirError } from './errores'
import type { CategoriaResumen, MesResumen } from './tipos-bd'

// Resumen con gráficas. Las cifras son las mismas de Liquidación (RN-LIQ-01). Los meses van como "2026-10".

export type { CategoriaResumen, MesResumen }

/** El total de la flota en los últimos seis meses, del más viejo al más nuevo, terminando en `hasta`. */
export async function mesesDelResumen(organizacionId: string, hasta: string): Promise<MesResumen[]> {
  const { data, error } = await supabase.rpc('resumen_meses', { p_org: organizacionId, p_hasta: `${hasta}-01` })
  if (error) throw traducirError(error)
  return data
}

/** Las categorías más grandes y, sin id ni nombre, la suma de las demás. */
export async function categoriasDelResumen(organizacionId: string, mes: string): Promise<CategoriaResumen[]> {
  const { data, error } = await supabase.rpc('resumen_categorias', { p_org: organizacionId, p_mes: `${mes}-01` })
  if (error) throw traducirError(error)
  return data
}
