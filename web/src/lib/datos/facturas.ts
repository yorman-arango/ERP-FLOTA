import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { rangoDePagina, TAMANO_PAGINA, traerTodo, type Pagina } from './comun'
import { COLUMNAS_DETALLE, type GastoDetalle } from './gastos'
import type { FilaFacturaDetalle, FilaPagoDetalle, ResumenDeudas } from './tipos-bd'

// Facturas y pagos. Total, pagado, saldo y estado vienen calculados de la base de datos.

export type FacturaDetalle = Omit<FilaFacturaDetalle, 'organizacion_id'>
export type PagoDetalle = Omit<FilaPagoDetalle, 'organizacion_id'>
export type FiltroFacturas = 'por_pagar' | 'pagadas' | 'todas'

export type GastoNuevo = { vehiculo_id: string | null; categoria_id: string; valor: number; detalle: string | null }
export type DatosFactura = {
  id?: string
  organizacion_id: string
  proveedor_id: string | null
  /** Crea el proveedor junto con la factura. */
  proveedor_nuevo: string | null
  numero: string | null
  fecha_emision: string
  fecha_vencimiento: string | null
  detalle: string | null
  gastos_nuevos: GastoNuevo[]
}
export type DatosPago = {
  fecha_caja: string
  detalle: string | null
  aplicaciones: { factura_id: string; valor: number }[]
}
export type FiltroEnlazables = { mes: string; vehiculoId: string | null; categoriaId: string | null }

const COLUMNAS_FACTURA =
  'id, proveedor_id, proveedor_nombre, numero, fecha_emision, fecha_vencimiento, detalle, total, pagado, saldo, estado'
const COLUMNAS_PAGO =
  'id, factura_id, pago_id, valor, fecha_caja, detalle, anulado_en, anulado_motivo, total_pago, facturas'

/** Las que vencen primero van primero; sin vencimiento, al final. */
export async function listarFacturas(
  organizacionId: string,
  filtro: FiltroFacturas,
  pagina: number,
): Promise<Pagina<FacturaDetalle>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  let consulta = supabase
    .from('factura_detalle')
    .select(COLUMNAS_FACTURA, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
  if (filtro === 'por_pagar')
    consulta = consulta.neq('estado', 'pagada').order('fecha_vencimiento', { ascending: true, nullsFirst: false })
  if (filtro === 'pagadas') consulta = consulta.eq('estado', 'pagada')
  const { data, error, count } = await consulta
    .order('fecha_emision', { ascending: filtro === 'por_pagar' })
    .order('id')
    .range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}

export async function obtenerFactura(organizacionId: string, id: string): Promise<FacturaDetalle> {
  const { data, error } = await supabase
    .from('factura_detalle')
    .select(COLUMNAS_FACTURA)
    .eq('organizacion_id', organizacionId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró la factura: puede estar anulada o no tienes permiso.', 'no_encontrado')
  return data
}

/** Otras facturas con saldo del mismo proveedor, para pagarlas juntas. */
export async function otrasPorPagar(organizacionId: string, factura: FacturaDetalle): Promise<FacturaDetalle[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('factura_detalle')
      .select(COLUMNAS_FACTURA, { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .eq('proveedor_id', factura.proveedor_id)
      .neq('id', factura.id)
      .neq('saldo', 0)
      .order('fecha_emision')
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

export async function gastosDeFactura(organizacionId: string, facturaId: string): Promise<GastoDetalle[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('gasto_detalle')
      .select(COLUMNAS_DETALLE, { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .eq('factura_id', facturaId)
      .order('fecha_servicio')
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** Incluye los anulados, que se muestran como tales. */
export async function pagosDeFactura(facturaId: string): Promise<PagoDetalle[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('pago_detalle')
      .select(COLUMNAS_PAGO, { count: 'exact' })
      .eq('factura_id', facturaId)
      .order('fecha_caja', { ascending: false })
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** Gastos y líneas del recibo que todavía no están en una factura y podrían ser de este proveedor. */
export async function gastosEnlazables(
  organizacionId: string,
  proveedorId: string,
  filtro: FiltroEnlazables,
  pagina: number,
): Promise<Pagina<GastoDetalle>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  let consulta = supabase
    .from('gasto_detalle')
    .select(COLUMNAS_DETALLE, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .eq('mes', `${filtro.mes}-01`)
    .in('origen', ['gasto', 'recibo'])
    .is('factura_id', null)
    .or(`proveedor_id.is.null,proveedor_id.eq.${proveedorId}`)
  if (filtro.vehiculoId) consulta = consulta.eq('vehiculo_id', filtro.vehiculoId)
  if (filtro.categoriaId) consulta = consulta.eq('categoria_id', filtro.categoriaId)
  const { data, error, count } = await consulta
    .order('fecha_servicio', { ascending: false })
    .order('id')
    .range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}

/** Gastos que se deben y no tienen factura. */
export async function deudasSinFactura(organizacionId: string, pagina: number): Promise<Pagina<GastoDetalle>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  const { data, error, count } = await supabase
    .from('gasto_detalle')
    .select(COLUMNAS_DETALLE, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .is('factura_id', null)
    .neq('pendiente', 0)
    .order('fecha_servicio')
    .order('id')
    .range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}

export async function resumenDeudas(organizacionId: string): Promise<ResumenDeudas> {
  const { data, error } = await supabase.rpc('resumen_deudas', { p_org: organizacionId })
  if (error) throw traducirError(error)
  return data[0]
}

/** Devuelve el id de la factura. */
export async function guardarFactura(datos: DatosFactura): Promise<string> {
  const { data, error } = await supabase.rpc('guardar_factura', { p: datos })
  if (error) throw traducirError(error)
  return data
}

export async function enlazarAFactura(facturaId: string, gasto: Pick<GastoDetalle, 'origen' | 'id'>): Promise<void> {
  const { error } = await supabase.rpc('enlazar_a_factura', {
    p_factura: facturaId,
    p_gastos: gasto.origen === 'gasto' ? [gasto.id] : [],
    p_lineas: gasto.origen === 'recibo' ? [gasto.id] : [],
  })
  if (error) throw traducirError(error)
}

export async function quitarDeFactura(facturaId: string, gasto: Pick<GastoDetalle, 'origen' | 'id'>): Promise<void> {
  const { error } = await supabase.rpc('quitar_de_factura', { p_factura: facturaId, p_origen: gasto.origen, p_id: gasto.id })
  if (error) throw traducirError(error)
}

export async function anularFactura(id: string, motivo: string, anularGastos: boolean): Promise<void> {
  const { error } = await supabase.rpc('anular_factura', { p_id: id, p_motivo: motivo, p_anular_gastos: anularGastos })
  if (error) throw traducirError(error)
}

export async function registrarPago(datos: DatosPago): Promise<void> {
  const { error } = await supabase.rpc('registrar_pago', { p: datos })
  if (error) throw traducirError(error)
}

export async function anularPago(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('anular_pago', { p_id: id, p_motivo: motivo })
  if (error) throw traducirError(error)
}
