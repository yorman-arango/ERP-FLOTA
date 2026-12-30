import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import type { Database, FilaTarjetaMes } from './tipos-bd'

// Tarjeta integral. Lo que falta por pagar viene calculado de tarjetas_mes(): aquí no se suma nada.

type Tablas = Database['public']['Tables']
export type Tarjeta = Omit<Tablas['tarjeta_integral']['Row'], 'organizacion_id' | 'anulado_en' | 'created_at' | 'updated_at'>
export type LineaTarjeta = Omit<Database['public']['Views']['tarjeta_linea_detalle']['Row'], 'organizacion_id' | 'tarjeta_id' | 'orden'>
export type ConceptoTarjeta = Pick<Tablas['tarjeta_concepto']['Row'], 'id' | 'nombre' | 'clave' | 'categoria_id' | 'en_recibos'>

export type DatosTarjeta = {
  vehiculo_id: string
  /** Mes que dice el documento: "2026-07-01". El servicio es del mes anterior. */
  periodo: string
  numero: string
  total: number
  anticipos_documento: number
  archivo: string | null
  lineas: { nombre: string; valor: number }[]
}

const DEPOSITO = 'tarjetas'
const EXTENSIONES: Record<string, string> = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
const MAXIMO = 10 * 1024 * 1024

export async function tarjetasDelMes(organizacionId: string, mes: string): Promise<FilaTarjetaMes[]> {
  const { data, error } = await supabase.rpc('tarjetas_mes', { p_org: organizacionId, p_mes: `${mes}-01` })
  if (error) throw traducirError(error)
  return data
}

export async function obtenerTarjeta(organizacionId: string, id: string): Promise<Tarjeta> {
  const { data, error } = await supabase
    .from('tarjeta_integral')
    .select('id, vehiculo_id, mes, periodo_documento, numero, total, anticipos_documento, archivo, pago_fecha, pago_valor')
    .eq('organizacion_id', organizacionId)
    .eq('id', id)
    .is('anulado_en', null)
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró la tarjeta: puede estar anulada.', 'no_encontrado')
  return data
}

export async function lineasTarjeta(organizacionId: string, tarjetaId: string): Promise<LineaTarjeta[]> {
  const { data, error } = await supabase
    .from('tarjeta_linea_detalle')
    .select('id, valor, concepto_id, nombre, en_recibos, categoria_nombre')
    .eq('organizacion_id', organizacionId)
    .eq('tarjeta_id', tarjetaId)
    .order('orden')
  if (error) throw traducirError(error)
  return data
}

export async function conceptosTarjeta(organizacionId: string): Promise<ConceptoTarjeta[]> {
  const { data, error } = await supabase
    .from('tarjeta_concepto')
    .select('id, nombre, clave, categoria_id, en_recibos')
    .eq('organizacion_id', organizacionId)
    .order('nombre')
  if (error) throw traducirError(error)
  return data
}

export async function cambiarConceptoTarjeta(id: string, cambio: { categoria_id?: string; en_recibos?: boolean }): Promise<void> {
  const { data, error } = await supabase.from('tarjeta_concepto').update(cambio).eq('id', id).select('id').maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No tienes permiso para esta acción.', '42501')
}

/** Guarda el documento en el depósito privado de la organización y devuelve su ruta. */
export async function subirDocumentoTarjeta(organizacionId: string, archivo: File): Promise<string> {
  const extension = EXTENSIONES[archivo.type]
  if (!extension) throw new ErrorDeDatos('Ese archivo no sirve. Usa un PDF o una foto (JPG, PNG o WebP).')
  if (archivo.size > MAXIMO) throw new ErrorDeDatos('El archivo pesa más de 10 MB. Usa uno más liviano.')
  const ruta = `${organizacionId}/${crypto.randomUUID()}.${extension}`
  const { error } = await supabase.storage.from(DEPOSITO).upload(ruta, archivo, { contentType: archivo.type })
  if (error) throw new ErrorDeDatos('No se pudo guardar el documento. Revisa tu internet e intenta de nuevo.')
  return ruta
}

/** Enlace que vence en cinco minutos: el depósito es privado. */
export async function enlaceDocumentoTarjeta(ruta: string): Promise<string> {
  const { data, error } = await supabase.storage.from(DEPOSITO).createSignedUrl(ruta, 300)
  if (error) throw new ErrorDeDatos('No se pudo abrir el documento. Intenta de nuevo.')
  return data.signedUrl
}

export async function guardarTarjeta(datos: DatosTarjeta): Promise<string> {
  const { data, error } = await supabase.rpc('guardar_tarjeta', { p: datos })
  if (error) throw traducirError(error)
  return data
}

/** Sin fecha ni valor, quita el pago. */
export async function pagarTarjeta(id: string, fecha: string | null, valor: number | null): Promise<void> {
  const { error } = await supabase.rpc('pagar_tarjeta', { p_id: id, p_fecha: fecha, p_valor: valor })
  if (error) throw traducirError(error)
}

export async function anularTarjeta(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('anular_tarjeta', { p_id: id, p_motivo: motivo })
  if (error) throw traducirError(error)
}
