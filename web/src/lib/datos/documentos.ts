import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { textoONulo, traerTodo } from './comun'
import type { FilaDocumento, FilaDocumentoVigente, FilaTipoDocumento, TitularDocumento } from './tipos-bd'

// Documentos con vencimiento. El estado y los días que faltan vienen de la base de datos.

export type TipoDocumento = Pick<FilaTipoDocumento, 'id' | 'nombre' | 'aplica_a' | 'obligatorio' | 'activo'>
export type DocumentoVigente = Omit<FilaDocumentoVigente, 'organizacion_id'>
export type Documento = Pick<
  FilaDocumento,
  'id' | 'numero' | 'expedido_por' | 'desde' | 'vence' | 'anulado_en' | 'anulado_motivo'
>
/** De quién es: un bus o un conductor. */
export type Titular = { clase: TitularDocumento; id: string }
export type DatosDocumento = { numero: string; expedido_por: string; desde: string; vence: string }
export type DatosTipoDocumento = { nombre: string; aplica_a: TitularDocumento; obligatorio: boolean; activo: boolean }

const columnaDe = (t: Titular) => (t.clase === 'vehiculo' ? 'vehiculo_id' : 'conductor_id')

/** Lo que tiene cada bus y conductor activo, y lo obligatorio que falta. Primero lo que falta, luego lo que vence antes. */
export async function documentosVigentes(organizacionId: string): Promise<DocumentoVigente[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('documento_vigente')
      .select(
        'tipo_id, tipo_nombre, aplica_a, obligatorio, vehiculo_id, conductor_id, titular, documento_id, numero, expedido_por, desde, vence, dias_restantes, estado',
        { count: 'exact' },
      )
      .eq('organizacion_id', organizacionId)
      .order('vence', { nullsFirst: true })
      .order('titular')
      .order('tipo_nombre')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** Todas las versiones, también las anuladas. */
export async function historialDocumento(organizacionId: string, tipoId: string, titular: Titular): Promise<Documento[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('documento')
      .select('id, numero, expedido_por, desde, vence, anulado_en, anulado_motivo', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .eq('tipo_id', tipoId)
      .eq(columnaDe(titular), titular.id)
      .order('vence', { ascending: false })
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

/** Sin `id` registra una versión nueva; con `id` corrige esa versión. */
export async function guardarDocumento(
  organizacionId: string,
  tipoId: string,
  titular: Titular,
  datos: DatosDocumento,
  id?: string,
): Promise<void> {
  const { error } = await supabase.rpc('guardar_documento', {
    p: {
      id,
      organizacion_id: organizacionId,
      tipo_id: tipoId,
      [columnaDe(titular)]: titular.id,
      numero: textoONulo(datos.numero),
      expedido_por: textoONulo(datos.expedido_por),
      desde: textoONulo(datos.desde),
      vence: datos.vence,
    },
  })
  if (error) throw traducirError(error)
}

export async function anularDocumento(id: string, motivo: string): Promise<void> {
  const { error } = await supabase.rpc('anular_documento', { p_id: id, p_motivo: motivo })
  if (error) throw traducirError(error)
}

// ---------------------------------------------------------------- tipos de documento

export async function listarTiposDocumento(organizacionId: string): Promise<TipoDocumento[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('tipo_documento')
      .select('id, nombre, aplica_a, obligatorio, activo', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('activo', { ascending: false })
      .order('aplica_a', { ascending: false })
      .order('nombre')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

export async function guardarTipoDocumento(organizacionId: string, datos: DatosTipoDocumento, id?: string): Promise<void> {
  const nombre = datos.nombre.trim()
  if (!id) {
    const { error } = await supabase
      .from('tipo_documento')
      .insert({ organizacion_id: organizacionId, nombre, aplica_a: datos.aplica_a, obligatorio: datos.obligatorio })
    if (error) throw traducirError(error)
    return
  }
  const { data, error } = await supabase
    .from('tipo_documento')
    .update({ nombre, obligatorio: datos.obligatorio, activo: datos.activo })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se pudo guardar: el registro no existe o no tienes permiso para editarlo.', '42501')
}
