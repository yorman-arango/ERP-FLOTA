import { supabase } from '../supabase'
import { pesosDesdeTexto } from '../formato'
import { ErrorDeDatos, traducirError } from './errores'
import { rangoDePagina, TAMANO_PAGINA, textoONulo, traerTodo, type Pagina } from './comun'
import type { ClaveParametro, FilaAfiliacionDetalle, FilaConcepto, FilaParametroDetalle, SentidoConcepto } from './tipos-bd'

// Configuración de la operación: a qué empresa está afiliado cada bus, con qué valores trabaja
// y qué conceptos puede traer un recibo. Las vigencias las resuelve la base; aquí solo se leen y escriben.

export type Transportadora = { id: string; nombre: string }
export type Afiliacion = Omit<FilaAfiliacionDetalle, 'organizacion_id'>
export type Parametro = Omit<FilaParametroDetalle, 'organizacion_id'>
export type Concepto = Pick<FilaConcepto, 'id' | 'codigo' | 'nombre' | 'sentido' | 'activo' | 'categoria_id'>

export type DatosAfiliacion = {
  vehiculo_id: string
  transportadora_id: string
  fecha_inicio: string
  fecha_fin: string
}

/** El valor viene como texto ("3.000") y se guarda en pesos enteros. */
export type DatosParametro = {
  clave: ClaveParametro
  transportadora_id: string
  valor: string
  vigente_desde: string
}

const COLUMNAS_AFILIACION =
  'id, vehiculo_id, transportadora_id, fecha_inicio, fecha_fin, placa, movil, transportadora_nombre, estado'
const COLUMNAS_PARAMETRO = 'id, transportadora_id, clave, valor, vigente_desde, transportadora_nombre, estado'

const SIN_PERMISO = 'No se pudo guardar: el registro no existe o no tienes permiso para editarlo.'

export async function listarTransportadoras(): Promise<Transportadora[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('transportadora')
      .select('id, nombre', { count: 'exact' })
      .order('nombre')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

// ---------------------------------------------------------------- afiliaciones

export async function listarAfiliaciones(
  organizacionId: string,
  pagina: number,
  tamano: number = TAMANO_PAGINA,
): Promise<Pagina<Afiliacion>> {
  const [desde, hasta] = rangoDePagina(pagina, tamano)
  const { data, error, count } = await supabase
    .from('afiliacion_detalle')
    .select(COLUMNAS_AFILIACION, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .order('placa')
    .order('fecha_inicio', { ascending: false })
    .order('id')
    .range(desde, hasta)
  if (error?.code === 'PGRST103') return { filas: [], total: count ?? 0, pagina, tamano }
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano }
}

export async function guardarAfiliacion(organizacionId: string, datos: DatosAfiliacion, id?: string): Promise<void> {
  const fila = { ...datos, fecha_fin: textoONulo(datos.fecha_fin) }
  if (!id) {
    const { error } = await supabase.from('afiliacion').insert({ organizacion_id: organizacionId, ...fila })
    if (error) throw traducirError(error)
    return
  }
  const { data, error } = await supabase.from('afiliacion').update(fila).eq('id', id).select('id').maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos(SIN_PERMISO, '42501')
}

// ---------------------------------------------------------------- valores con vigencia

export async function listarParametros(
  organizacionId: string,
  pagina: number,
  tamano: number = TAMANO_PAGINA,
): Promise<Pagina<Parametro>> {
  const [desde, hasta] = rangoDePagina(pagina, tamano)
  const { data, error, count } = await supabase
    .from('parametro_detalle')
    .select(COLUMNAS_PARAMETRO, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .order('transportadora_nombre', { nullsFirst: false })
    .order('clave')
    .order('vigente_desde', { ascending: false })
    .range(desde, hasta)
  if (error?.code === 'PGRST103') return { filas: [], total: count ?? 0, pagina, tamano }
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano }
}

/** Valores de toda la organización; los demás son de una empresa. */
export const CLAVES_SIN_EMPRESA: ClaveParametro[] = [
  'tolerancia_cuadre',
  'dias_gasto_repetido',
  'dias_aviso_mantenimiento',
  'km_aviso_mantenimiento',
  'dias_aviso_documento',
  'dias_aviso_factura',
  'porcentaje_fondo',
]

export async function guardarParametro(organizacionId: string, datos: DatosParametro, id?: string): Promise<void> {
  const valor = pesosDesdeTexto(datos.valor)
  if (valor === null) throw new ErrorDeDatos('Escribe el valor en pesos.')
  const fila = {
    clave: datos.clave,
    transportadora_id: CLAVES_SIN_EMPRESA.includes(datos.clave) ? null : textoONulo(datos.transportadora_id),
    valor,
    vigente_desde: datos.vigente_desde,
  }
  if (!id) {
    const { error } = await supabase.from('parametro_operativo').insert({ organizacion_id: organizacionId, ...fila })
    if (error) throw traducirError(error)
    return
  }
  const { data, error } = await supabase.from('parametro_operativo').update(fila).eq('id', id).select('id').maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos(SIN_PERMISO, '42501')
}

/** Quita un valor digitado por error. Queda en la auditoría. */
export async function quitarParametro(id: string): Promise<void> {
  const { data, error } = await supabase.from('parametro_operativo').delete().eq('id', id).select('id').maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se pudo quitar: el valor no existe o no tienes permiso.', '42501')
}

// ---------------------------------------------------------------- conceptos

export async function listarConceptos(organizacionId: string): Promise<Concepto[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('concepto')
      .select('id, codigo, nombre, sentido, activo, categoria_id', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('activo', { ascending: false })
      .order('nombre')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}

export async function crearConcepto(organizacionId: string, nombre: string, sentido: SentidoConcepto): Promise<void> {
  const { error } = await supabase
    .from('concepto')
    .insert({ organizacion_id: organizacionId, nombre: nombre.trim(), sentido })
  if (error) throw traducirError(error)
}

export async function cambiarCategoriaConcepto(id: string, categoriaId: string): Promise<void> {
  const { data, error } = await supabase
    .from('concepto')
    .update({ categoria_id: categoriaId })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos(SIN_PERMISO, '42501')
}

export async function cambiarEstadoConcepto(id: string, activo: boolean): Promise<void> {
  const { data, error } = await supabase.from('concepto').update({ activo }).eq('id', id).select('id').maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos(SIN_PERMISO, '42501')
}
