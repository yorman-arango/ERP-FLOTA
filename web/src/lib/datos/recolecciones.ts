import { supabase } from '../supabase'
import { traducirError } from './errores'
import { rangoDePagina, TAMANO_PAGINA, traerTodo, type Pagina } from './comun'
import type { FilaRecoleccion, FilaSaldoPorRecoger } from './tipos-bd'

// Lo que el propietario recoge de cada bus. El saldo lo calcula la base (vista saldo_por_recoger).

export type SaldoPorRecoger = Omit<FilaSaldoPorRecoger, 'organizacion_id'>
export type Recoleccion = Pick<FilaRecoleccion, 'id' | 'fecha_caja' | 'valor' | 'observaciones' | 'anulado_en' | 'anulado_motivo'>

const COLUMNAS_SALDO =
  'vehiculo_id, placa, movil, activo, desde, saldo_inicial, netos, recogido, saldo, ultima_recogida, dias_sin_dato, dias_por_revisar, apartado'

/** El saldo de cada bus de la organización, primero los activos. */
export async function listarSaldos(organizacionId: string): Promise<SaldoPorRecoger[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('saldo_por_recoger')
      .select(COLUMNAS_SALDO, { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('activo', { ascending: false })
      .order('placa')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** null si el bus no existe en esa organización o no se tiene permiso para verlo. */
export async function obtenerSaldo(organizacionId: string, vehiculoId: string): Promise<SaldoPorRecoger | null> {
  const { data, error } = await supabase
    .from('saldo_por_recoger')
    .select(COLUMNAS_SALDO)
    .eq('organizacion_id', organizacionId)
    .eq('vehiculo_id', vehiculoId)
    .maybeSingle()
  if (error) throw traducirError(error)
  return data
}

/** Recogidas de un bus, de la más reciente a la más antigua. Incluye las anuladas. */
export async function listarRecolecciones(vehiculoId: string, pagina: number): Promise<Pagina<Recoleccion>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  const { data, error, count } = await supabase
    .from('recoleccion')
    .select('id, fecha_caja, valor, observaciones, anulado_en, anulado_motivo', { count: 'exact' })
    .eq('vehiculo_id', vehiculoId)
    .order('fecha_caja', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id')
    .range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}

export async function fijarInicioRecoleccion(vehiculoId: string, desde: string, saldo: number): Promise<void> {
  const { error } = await supabase.rpc('fijar_inicio_recoleccion', { p_vehiculo: vehiculoId, p_desde: desde, p_saldo: saldo })
  if (error) throw traducirError(error)
}

export async function registrarRecoleccion(
  vehiculoId: string,
  fecha: string,
  valor: number,
  observaciones: string,
): Promise<void> {
  const { error } = await supabase.rpc('registrar_recoleccion', {
    p_vehiculo: vehiculoId,
    p_fecha: fecha,
    p_valor: valor,
    p_observaciones: observaciones,
  })
  if (error) throw traducirError(error)
}

export async function anularRecoleccion(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('anular_recoleccion', { p_id: id, p_motivo: motivo })
  if (error) throw traducirError(error)
}
