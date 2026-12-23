import { supabase } from '../supabase'
import { traducirError } from './errores'
import { rangoDePagina, TAMANO_PAGINA, type Pagina } from './comun'
import type { FilaPendiente } from './tipos-bd'

// Reúne lo pendiente de documentos, facturas, taller y gastos fijos. Todo se calcula en la base de datos.

export type Pendiente = Omit<FilaPendiente, 'organizacion_id' | 'urgencia'>

/** Lo vencido primero, luego lo que falta y lo próximo. `pagina` empieza en 1. */
export async function listarPendientes(organizacionId: string, pagina: number): Promise<Pagina<Pendiente>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  const { data, error, count } = await supabase
    .from('pendiente')
    .select(
      'clave, clase, referencia_id, vehiculo_id, conductor_id, titular, asunto, fecha, dias_restantes, mes, km_restantes, valor, situacion',
      { count: 'exact' },
    )
    .eq('organizacion_id', organizacionId)
    .order('urgencia')
    .order('fecha', { nullsFirst: false })
    .order('clave')
    .range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}
