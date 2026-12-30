import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { rangoDePagina, TAMANO_PAGINA, traerTodo, type Pagina } from './comun'
import { COLUMNAS_DETALLE, type GastoDetalle } from './gastos'
import type { FilaKmVehiculo, FilaMantenimientoProximo, FilaServicioDetalle, FilaTallerDetalle, FilaTipoMantenimiento } from './tipos-bd'

// Servicios de taller, kilometraje y próximos mantenimientos. El costo y el estado vienen de la base de datos.

export type TipoMantenimiento = Pick<FilaTipoMantenimiento, 'id' | 'nombre' | 'cada_km' | 'cada_dias' | 'activo'>
export type KmVehiculo = Omit<FilaKmVehiculo, 'organizacion_id'>
export type MantenimientoProximo = Omit<FilaMantenimientoProximo, 'organizacion_id'>
export type ServicioDetalle = Omit<FilaServicioDetalle, 'organizacion_id'>

export type TallerDetalle = Omit<FilaTallerDetalle, 'organizacion_id'>

export type DatosServicio = {
  id?: string
  vehiculo_id: string
  tipo_id: string
  proveedor_id: string | null
  /** Crea el taller junto con el servicio. */
  proveedor_nuevo: string | null
  fecha_servicio: string
  km: number | null
  trabajo: string | null
  proximo_km: number | null
  proxima_fecha: string | null
  /** El costo es uno de estos tres, o ninguno. */
  gasto_id: string | null
  linea_id: string | null
  gasto_nuevo: { categoria_id: string; valor: number; fecha_caja: string | null } | null
}
export type DatosTipo = { nombre: string; cada_km: number | null; cada_dias: number | null; activo: boolean }

const COLUMNAS_SERVICIO =
  'id, vehiculo_id, placa, tipo_id, tipo_nombre, proveedor_id, proveedor_nombre, fecha_servicio, km, trabajo, proximo_km, proxima_fecha, costo_origen, costo_id, costo, costo_fecha, costo_compartido'

const COLUMNAS_TALLER =
  'id, nombre, nit, telefono, es_taller, activo, contacto, direccion, trabajos, notas, servicios, ultimo_servicio, gastado, pendiente'

/** El directorio completo, primero los activos: se busca en la pantalla. */
export async function listarTalleres(organizacionId: string): Promise<TallerDetalle[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('taller_detalle')
      .select(COLUMNAS_TALLER, { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('activo', { ascending: false })
      .order('nombre')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** null si no existe, ya no es taller o no se tiene permiso. */
export async function obtenerTaller(organizacionId: string, id: string): Promise<TallerDetalle | null> {
  const { data, error } = await supabase
    .from('taller_detalle')
    .select(COLUMNAS_TALLER)
    .eq('organizacion_id', organizacionId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw traducirError(error)
  return data
}

/** Los vencidos primero. */
export async function listarProximos(organizacionId: string): Promise<MantenimientoProximo[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('mantenimiento_proximo')
      .select(
        'servicio_id, vehiculo_id, placa, tipo_id, tipo_nombre, ultimo, proximo_km, proxima_fecha, km_actual, fecha_km, estado, urgencia',
        { count: 'exact' },
      )
      .eq('organizacion_id', organizacionId)
      .order('urgencia')
      .order('placa')
      .order('tipo_nombre')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** Kilometraje más reciente de cada bus activo. */
export async function listarKm(organizacionId: string): Promise<KmVehiculo[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('km_vehiculo')
      .select('vehiculo_id, placa, movil, activo, km, fecha_km', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .eq('activo', true)
      .order('placa')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** Si ya había una lectura de ese día, la corrige. */
export async function registrarKm(vehiculoId: string, fecha: string, km: number): Promise<void> {
  const { error } = await supabase.rpc('registrar_km', { p_vehiculo: vehiculoId, p_fecha: fecha, p_km: km })
  if (error) throw traducirError(error)
}

export async function listarServicios(
  organizacionId: string,
  filtro: { vehiculoId?: string; tallerId?: string },
  pagina: number,
): Promise<Pagina<ServicioDetalle>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  let consulta = supabase
    .from('servicio_detalle')
    .select(COLUMNAS_SERVICIO, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
  if (filtro.vehiculoId) consulta = consulta.eq('vehiculo_id', filtro.vehiculoId)
  if (filtro.tallerId) consulta = consulta.eq('proveedor_id', filtro.tallerId)
  const { data, error, count } = await consulta
    .order('fecha_servicio', { ascending: false })
    .order('id')
    .range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}

export async function obtenerServicio(organizacionId: string, id: string): Promise<ServicioDetalle> {
  const { data, error } = await supabase
    .from('servicio_detalle')
    .select(COLUMNAS_SERVICIO)
    .eq('organizacion_id', organizacionId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró el servicio: puede estar anulado o no tienes permiso.', 'no_encontrado')
  return data
}

/** Lo que pudo pagar un servicio: gastos y líneas del recibo de ese bus en el mes ("2026-10"). */
export async function costosPosibles(organizacionId: string, vehiculoId: string, mes: string): Promise<GastoDetalle[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('gasto_detalle')
      .select(COLUMNAS_DETALLE, { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .eq('vehiculo_id', vehiculoId)
      .eq('mes', `${mes}-01`)
      .in('origen', ['gasto', 'recibo'])
      .order('fecha_servicio', { ascending: false })
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

export async function guardarServicio(datos: DatosServicio): Promise<void> {
  const { error } = await supabase.rpc('guardar_servicio', { p: datos })
  if (error) throw traducirError(error)
}

export async function anularServicio(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('anular_servicio', { p_id: id, p_motivo: motivo })
  if (error) throw traducirError(error)
}

// ---------------------------------------------------------------- tipos de mantenimiento

export async function listarTipos(organizacionId: string): Promise<TipoMantenimiento[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('tipo_mantenimiento')
      .select('id, nombre, cada_km, cada_dias, activo', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('activo', { ascending: false })
      .order('nombre')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

export async function guardarTipo(organizacionId: string, datos: DatosTipo, id?: string): Promise<void> {
  const fila = { nombre: datos.nombre.trim(), cada_km: datos.cada_km, cada_dias: datos.cada_dias }
  if (!id) {
    const { error } = await supabase.from('tipo_mantenimiento').insert({ organizacion_id: organizacionId, ...fila })
    if (error) throw traducirError(error)
    return
  }
  const { data, error } = await supabase
    .from('tipo_mantenimiento')
    .update({ ...fila, activo: datos.activo })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se pudo guardar: el registro no existe o no tienes permiso para editarlo.', '42501')
}
