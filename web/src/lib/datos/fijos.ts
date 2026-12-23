import { supabase } from '../supabase'
import { sumarDias, sumarMeses } from '../formato'
import { ErrorDeDatos, traducirError } from './errores'
import { traerTodo } from './comun'
import type { Gasto } from './gastos'
import type { FilaGastoFijo, FilaGastoFijoMes } from './tipos-bd'

// Gastos que se repiten cada mes. La app los propone; confirmarlos crea el gasto o enlaza uno que ya existe.

export type GastoFijo = Omit<FilaGastoFijo, 'organizacion_id' | 'created_at' | 'updated_at'>
export type GastoFijoMes = Omit<FilaGastoFijoMes, 'organizacion_id'>
export type GastoEnlazable = Pick<Gasto, 'id' | 'valor' | 'fecha_servicio' | 'detalle' | 'categoria_id'>

export type DatosGastoFijo = {
  id?: string
  organizacion_id: string
  nombre: string
  vehiculo_id: string | null
  categoria_id: string
  proveedor_id: string | null
  proveedor_nuevo: string | null
  valor: number
  dia: number
  /** Primer día del mes: "2026-10-01". */
  desde: string
  hasta: string | null
}

const COLUMNAS_MES =
  'gasto_fijo_id, mes, nombre, vehiculo_id, placa, categoria_id, categoria_nombre, proveedor_id, proveedor_nombre, valor_propuesto, fecha_propuesta, gasto_id, valor_confirmado, fecha_confirmada, omitido_id, estado'

/** Los de un mes ("2026-10"), en cualquier estado. */
export async function fijosDelMes(organizacionId: string, mes: string): Promise<GastoFijoMes[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('gasto_fijo_mes')
      .select(COLUMNAS_MES, { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .eq('mes', `${mes}-01`)
      .order('fecha_propuesta')
      .order('nombre')
      .order('gasto_fijo_id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** Los que ya pasaron su día y nadie ha confirmado, de cualquier mes. */
export async function fijosPendientes(organizacionId: string): Promise<GastoFijoMes[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('gasto_fijo_mes')
      .select(COLUMNAS_MES, { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .eq('estado', 'pendiente')
      .order('mes')
      .order('nombre')
      .order('gasto_fijo_id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

export async function listarFijos(organizacionId: string): Promise<GastoFijo[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('gasto_fijo')
      .select('id, nombre, vehiculo_id, categoria_id, proveedor_id, valor, dia, desde, hasta', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('nombre')
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

export async function guardarFijo(datos: DatosGastoFijo): Promise<void> {
  const { error } = await supabase.rpc('guardar_gasto_fijo', { p: datos })
  if (error) throw traducirError(error)
}

/** Solo si nunca se confirmó ni se omitió; si no, se le pone un último mes. */
export async function borrarFijo(id: string): Promise<void> {
  const { data, error } = await supabase.from('gasto_fijo').delete().eq('id', id).select('id').maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró el gasto fijo o no tienes permiso.', '42501')
}

/** Gastos del mismo bus y mes que se registraron a mano o en una factura y podrían ser este. */
export async function gastosSinFijo(organizacionId: string, vehiculoId: string | null, mes: string): Promise<GastoEnlazable[]> {
  return traerTodo(async (desde, hasta) => {
    let consulta = supabase
      .from('gasto')
      .select('id, valor, fecha_servicio, detalle, categoria_id', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .is('anulado_en', null)
      .is('gasto_fijo_id', null)
      .gte('fecha_servicio', `${mes}-01`)
      .lte('fecha_servicio', sumarDias(`${sumarMeses(mes, 1)}-01`, -1))
    consulta = vehiculoId ? consulta.eq('vehiculo_id', vehiculoId) : consulta.is('vehiculo_id', null)
    const { data, error, count } = await consulta.order('fecha_servicio').order('id').range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

type Confirmacion = { gasto_id: string } | { valor: number; fecha_servicio: string; fecha_caja: string | null }

/** `mes` es "2026-10-01", como viene en GastoFijoMes. */
export async function confirmarFijo(gastoFijoId: string, mes: string, datos: Confirmacion): Promise<void> {
  const { error } = await supabase.rpc('confirmar_gasto_fijo', { p: { gasto_fijo_id: gastoFijoId, mes, ...datos } })
  if (error) throw traducirError(error)
}

/** El gasto queda como un gasto cualquiera y el mes vuelve a estar pendiente. */
export async function soltarFijo(gastoId: string): Promise<void> {
  const { error } = await supabase.rpc('soltar_gasto_fijo', { p_gasto: gastoId })
  if (error) throw traducirError(error)
}

export async function omitirFijo(organizacionId: string, gastoFijoId: string, mes: string): Promise<void> {
  const { error } = await supabase
    .from('gasto_fijo_omitido')
    .insert({ organizacion_id: organizacionId, gasto_fijo_id: gastoFijoId, mes })
  if (error) throw traducirError(error)
}

export async function deshacerOmision(id: string): Promise<void> {
  const { error } = await supabase.from('gasto_fijo_omitido').delete().eq('id', id)
  if (error) throw traducirError(error)
}
