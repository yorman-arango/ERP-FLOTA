import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { rangoDePagina, TAMANO_PAGINA, textoONulo, traerTodo, type Pagina } from './comun'
import type { FilaMovimientoPrestamo, FilaPrestamo, ResumenPrestamos } from './tipos-bd'

// Préstamos y sus movimientos. El saldo y el total que se debe vienen calculados de la base de datos.

export type Prestamo = Omit<FilaPrestamo, 'organizacion_id'>
export type MovimientoPrestamo = Omit<FilaMovimientoPrestamo, 'organizacion_id'>
export type FiltroPrestamos = 'debe' | 'pagado' | 'todos'

/** Quién debe: un conductor, un bus propio u otra persona. */
export type Deudor = { clase: 'conductor' | 'vehiculo' | 'tercero'; id: string; nombre: string }

export type DatosMovimiento = {
  tipo: 'entrega' | 'abono'
  valor: number
  /** Con linea_id se usa la fecha del recibo. */
  fecha_caja: string | null
  detalle: string
  linea_id?: string
}

const COLUMNAS = 'id, conductor_id, vehiculo_id, tercero, detalle, deudor, entregado, abonado, saldo, ultimo, estado'
const COLUMNAS_MOVIMIENTO =
  'id, prestamo_id, deudor, tipo, valor, fecha_caja, detalle, linea_id, registro_id, recibo_vehiculo_id, recibo_placa, recibo_concepto, anulado_en, anulado_motivo'

const aFila = (d: Deudor) => ({
  conductor_id: d.clase === 'conductor' ? textoONulo(d.id) : null,
  vehiculo_id: d.clase === 'vehiculo' ? textoONulo(d.id) : null,
  tercero: d.clase === 'tercero' ? textoONulo(d.nombre) : null,
})

export async function resumenPrestamos(organizacionId: string): Promise<ResumenPrestamos> {
  const { data, error } = await supabase.rpc('resumen_prestamos', { p_org: organizacionId })
  if (error) throw traducirError(error)
  return data[0]
}

export async function listarPrestamos(organizacionId: string, filtro: FiltroPrestamos, pagina: number): Promise<Pagina<Prestamo>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  let consulta = supabase.from('prestamo_detalle').select(COLUMNAS, { count: 'exact' }).eq('organizacion_id', organizacionId)
  if (filtro !== 'todos') consulta = consulta.eq('estado', filtro)
  const { data, error, count } = await consulta.order('deudor').order('id').range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}

/** Los que todavía se deben, para elegir a cuál se suma una entrega. */
export async function prestamosPorCobrar(organizacionId: string): Promise<Prestamo[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('prestamo_detalle')
      .select(COLUMNAS, { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .eq('estado', 'debe')
      .order('deudor')
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

export async function obtenerPrestamo(organizacionId: string, id: string): Promise<Prestamo> {
  const { data, error } = await supabase
    .from('prestamo_detalle')
    .select(COLUMNAS)
    .eq('organizacion_id', organizacionId)
    .eq('id', id)
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró el préstamo o no tienes permiso para verlo.', 'no_encontrado')
  return data
}

/** Incluye los anulados, que se muestran como tales. */
export async function movimientosDePrestamo(prestamoId: string): Promise<MovimientoPrestamo[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('movimiento_prestamo_detalle')
      .select(COLUMNAS_MOVIMIENTO, { count: 'exact' })
      .eq('prestamo_id', prestamoId)
      .order('fecha_caja', { ascending: false })
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** Lo que ya está marcado como préstamo en un recibo. */
export async function prestamosDeRecibo(registroId: string): Promise<MovimientoPrestamo[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('movimiento_prestamo_detalle')
      .select(COLUMNAS_MOVIMIENTO, { count: 'exact' })
      .eq('registro_id', registroId)
      .is('anulado_en', null)
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** Crea el préstamo con su primera entrega. Devuelve su id. */
export async function crearPrestamo(
  organizacionId: string,
  deudor: Deudor,
  detallePrestamo: string,
  movimiento: DatosMovimiento,
): Promise<string> {
  const { data, error } = await supabase.rpc('registrar_movimiento_prestamo', {
    p: { organizacion_id: organizacionId, ...aFila(deudor), prestamo_detalle: detallePrestamo, ...movimiento },
  })
  if (error) throw traducirError(error)
  return data
}

export async function registrarMovimientoPrestamo(prestamoId: string, movimiento: DatosMovimiento): Promise<void> {
  const { error } = await supabase.rpc('registrar_movimiento_prestamo', { p: { prestamo_id: prestamoId, ...movimiento } })
  if (error) throw traducirError(error)
}

export async function corregirPrestamo(id: string, deudor: Deudor, detalle: string): Promise<void> {
  const { error } = await supabase.rpc('guardar_prestamo', { p: { id, ...aFila(deudor), detalle } })
  if (error) throw traducirError(error)
}

export async function anularMovimientoPrestamo(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('anular_movimiento_prestamo', { p_id: id, p_motivo: motivo })
  if (error) throw traducirError(error)
}
