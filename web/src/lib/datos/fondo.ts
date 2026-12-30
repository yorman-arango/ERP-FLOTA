import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { rangoDePagina, TAMANO_PAGINA, type Pagina } from './comun'
import type { FilaEmergencia, FilaFondo } from './tipos-bd'

// Fondo de emergencias. Los saldos vienen calculados de fondo_saldos(): aquí no se suma nada.

export type Emergencia = Omit<FilaEmergencia, 'organizacion_id'>

export type DatosEmergencia = {
  vehiculo_id: string
  fecha: string
  detalle: string
  categoria_id: string
  proveedor_id: string | null
  proveedor_nuevo: string | null
  costo_total: number
  valor_fondo: number
  /** Lo que no pusieron ni el fondo ni el propietario lo cubrió la empresa. */
  valor_propietario: number
}

const COLUMNAS =
  'id, vehiculo_id, placa, movil, fecha, detalle, costo_total, valor_fondo, valor_propietario, valor_empresa, gasto_id, categoria_nombre, proveedor_nombre'

export async function saldosFondo(organizacionId: string): Promise<FilaFondo[]> {
  const { data, error } = await supabase.rpc('fondo_saldos', { p_org: organizacionId })
  if (error) throw traducirError(error)
  return data
}

/** Qué parte de un daño se propone sacar del fondo en una fecha (50 = la mitad). */
export async function porcentajeFondo(organizacionId: string, fecha: string): Promise<number | null> {
  const { data, error } = await supabase.rpc('parametro_vigente', {
    p_org: organizacionId,
    p_transportadora: null,
    p_clave: 'porcentaje_fondo',
    p_fecha: fecha,
  })
  if (error) throw traducirError(error)
  return data
}

export async function listarEmergencias(organizacionId: string, pagina: number): Promise<Pagina<Emergencia>> {
  const [desde, hasta] = rangoDePagina(pagina, TAMANO_PAGINA)
  const { data, error, count } = await supabase
    .from('emergencia_detalle')
    .select(COLUMNAS, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .order('fecha', { ascending: false })
    .order('id')
    .range(desde, hasta)
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano: TAMANO_PAGINA }
}

export async function obtenerEmergencia(organizacionId: string, id: string): Promise<Emergencia> {
  const { data, error } = await supabase.from('emergencia_detalle').select(COLUMNAS).eq('organizacion_id', organizacionId).eq('id', id).maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró la emergencia: puede estar anulada.', 'no_encontrado')
  return data
}

export async function fijarFondoInicial(vehiculoId: string, valor: number): Promise<void> {
  const { error } = await supabase.rpc('fijar_fondo_inicial', { p_vehiculo: vehiculoId, p_valor: valor })
  if (error) throw traducirError(error)
}

export async function registrarEmergencia(datos: DatosEmergencia): Promise<void> {
  const { error } = await supabase.rpc('registrar_emergencia', { p: datos })
  if (error) throw traducirError(error)
}

export async function anularEmergencia(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('anular_emergencia', { p_id: id, p_motivo: motivo })
  if (error) throw traducirError(error)
}
