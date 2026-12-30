import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { rangoDePagina, TAMANO_PAGINA, textoONulo, traerTodo, type Pagina } from './comun'
import type { FilaCategoria, FilaGasto, FilaGastoDetalle, FilaProveedor, TotalGastos } from './tipos-bd'

// Gastos, categorías y proveedores. Aquí no se suma nada: los totales salen de gastos_mes().

export type Categoria = Pick<FilaCategoria, 'id' | 'codigo' | 'nombre' | 'activo'>
export type Proveedor = Pick<FilaProveedor, 'id' | 'nombre' | 'nit' | 'telefono' | 'es_taller' | 'activo' | 'contacto' | 'direccion' | 'trabajos' | 'notas'>
export type GastoDetalle = Omit<FilaGastoDetalle, 'organizacion_id'>
export type Gasto = Omit<FilaGasto, 'organizacion_id' | 'gasto_fijo_id' | 'anulado_por' | 'created_at' | 'updated_at'>

/** De qué se muestran los gastos: toda la organización, solo los generales (sin bus) o un bus. */
export type AlcanceGastos = 'todos' | 'generales' | { vehiculoId: string }

export type DatosGasto = {
  id?: string
  organizacion_id: string
  vehiculo_id: string | null
  categoria_id: string
  proveedor_id: string | null
  /** Crea el proveedor junto con el gasto. */
  proveedor_nuevo: string | null
  valor: number
  fecha_servicio: string
  /** null = todavía se debe. */
  fecha_caja: string | null
  detalle: string | null
}

export type DatosProveedor = {
  nombre: string
  nit: string
  telefono: string
  contacto: string
  direccion: string
  trabajos: string
  notas: string
  es_taller: boolean
  activo: boolean
}

const SIN_PERMISO = 'No se pudo guardar: el registro no existe o no tienes permiso para editarlo.'
export const COLUMNAS_DETALLE =
  'origen, id, vehiculo_id, fecha_servicio, mes, fecha_caja, categoria_id, categoria_nombre, descripcion, proveedor_id, proveedor_nombre, valor, placa, factura_id, factura_numero, pendiente'
const COLUMNAS_PROVEEDOR = 'id, nombre, nit, telefono, es_taller, activo, contacto, direccion, trabajos, notas'

// ---------------------------------------------------------------- gastos

/** `mes` es "2026-10". */
export async function totalesGastos(organizacionId: string, mes: string, alcance: AlcanceGastos): Promise<TotalGastos[]> {
  const { data, error } = await supabase.rpc('gastos_mes', {
    p_org: organizacionId,
    p_mes: `${mes}-01`,
    p_vehiculo: typeof alcance === 'object' ? alcance.vehiculoId : null,
    p_generales: alcance === 'generales',
  })
  if (error) throw traducirError(error)
  return data
}

export async function listarGastos(
  organizacionId: string,
  mes: string,
  alcance: AlcanceGastos,
  pagina: number,
): Promise<Pagina<GastoDetalle>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  let consulta = supabase
    .from('gasto_detalle')
    .select(COLUMNAS_DETALLE, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .eq('mes', `${mes}-01`)
  if (alcance === 'generales') consulta = consulta.is('vehiculo_id', null)
  else if (alcance !== 'todos') consulta = consulta.eq('vehiculo_id', alcance.vehiculoId)
  const { data, error, count } = await consulta
    .order('fecha_servicio', { ascending: false })
    .order('id')
    .range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}

export async function obtenerGasto(organizacionId: string, id: string): Promise<Gasto> {
  const { data, error } = await supabase
    .from('gasto')
    .select('id, vehiculo_id, categoria_id, proveedor_id, valor, fecha_servicio, fecha_caja, detalle, factura_id, anulado_en, anulado_motivo')
    .eq('organizacion_id', organizacionId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró el gasto o no tienes permiso para verlo.', 'no_encontrado')
  return data
}

/** Gastos que podrían ser el mismo (RN-GAS-13). Solo sirve para avisar. */
export async function gastosParecidos(
  organizacionId: string,
  vehiculoId: string | null,
  valor: number,
  fecha: string,
  excluir?: string,
): Promise<GastoDetalle[]> {
  const { data, error } = await supabase.rpc('gastos_parecidos', {
    p_org: organizacionId,
    p_vehiculo: vehiculoId,
    p_valor: valor,
    p_fecha: fecha,
    p_excluir: excluir ?? null,
  })
  if (error) throw traducirError(error)
  return data
}

export async function guardarGasto(datos: DatosGasto): Promise<void> {
  const { error } = await supabase.rpc('guardar_gasto', { p: datos })
  if (error) throw traducirError(error)
}

export async function anularGasto(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('anular_gasto', { p_id: id, p_motivo: motivo })
  if (error) throw traducirError(error)
}

// ---------------------------------------------------------------- categorías

export async function listarCategorias(organizacionId: string): Promise<Categoria[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('categoria_gasto')
      .select('id, codigo, nombre, activo', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('activo', { ascending: false })
      .order('nombre')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

export async function crearCategoria(organizacionId: string, nombre: string): Promise<void> {
  const { error } = await supabase.from('categoria_gasto').insert({ organizacion_id: organizacionId, nombre: nombre.trim() })
  if (error) throw traducirError(error)
}

export async function cambiarEstadoCategoria(id: string, activo: boolean): Promise<void> {
  const { data, error } = await supabase.from('categoria_gasto').update({ activo }).eq('id', id).select('id').maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos(SIN_PERMISO, '42501')
}

// ---------------------------------------------------------------- proveedores

export async function listarProveedores(organizacionId: string, pagina: number): Promise<Pagina<Proveedor>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  const { data, error, count } = await supabase
    .from('proveedor')
    .select(COLUMNAS_PROVEEDOR, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .order('activo', { ascending: false })
    .order('nombre')
    .range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}

export async function opcionesProveedores(organizacionId: string): Promise<Pick<Proveedor, 'id' | 'nombre' | 'activo'>[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('proveedor')
      .select('id, nombre, activo', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('nombre')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** "900.123.456-7" → "900123456": se guarda sin puntos ni dígito de verificación. */
export function nitCanonico(texto: string): string | null {
  return textoONulo(texto.split('-')[0].replace(/[.\s]/g, ''))
}

export async function guardarProveedor(organizacionId: string, datos: DatosProveedor, id?: string): Promise<void> {
  const fila = {
    nombre: datos.nombre.trim(),
    nit: nitCanonico(datos.nit),
    telefono: textoONulo(datos.telefono),
    contacto: textoONulo(datos.contacto),
    direccion: textoONulo(datos.direccion),
    trabajos: textoONulo(datos.trabajos),
    notas: textoONulo(datos.notas),
    es_taller: datos.es_taller,
  }
  if (!id) {
    const { error } = await supabase.from('proveedor').insert({ organizacion_id: organizacionId, ...fila })
    if (error) throw traducirError(error)
    return
  }
  const { data, error } = await supabase
    .from('proveedor')
    .update({ ...fila, activo: datos.activo })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos(SIN_PERMISO, '42501')
}
