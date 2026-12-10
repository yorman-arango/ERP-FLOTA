import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { rangoDePagina, textoONulo, traerTodo, TAMANO_PAGINA, type Pagina } from './comun'
import type { FilaConductor } from './tipos-bd'

// Los conductores son DATOS que administra el propietario: por ahora no inician sesión
// (decisión 2026-12-09, ver docs/progreso.md). Su ficha tiene datos personales (Ley 1581 de 2012).

export type Conductor = Pick<
  FilaConductor,
  | 'id'
  | 'nombre'
  | 'cedula'
  | 'telefono'
  | 'fecha_ingreso'
  | 'eps'
  | 'arl'
  | 'caja_compensacion'
  | 'activo'
  | 'motivo_inactivacion'
>

/** Lo que se escribe en el formulario. Los textos vacíos se guardan como null. */
export type DatosConductor = {
  nombre: string
  cedula: string
  telefono: string
  fecha_ingreso: string
  eps: string
  arl: string
  caja_compensacion: string
  activo: boolean
  motivo_inactivacion: string
}

export type OpcionConductor = Pick<FilaConductor, 'id' | 'nombre' | 'cedula' | 'activo'>

const COLUMNAS = 'id, nombre, cedula, telefono, fecha_ingreso, eps, arl, caja_compensacion, activo, motivo_inactivacion'

// La cédula se envía tal cual: la base la normaliza (RN-DAT-04).
function aFila(datos: DatosConductor) {
  return {
    nombre: datos.nombre.trim(),
    cedula: datos.cedula.trim(),
    telefono: textoONulo(datos.telefono),
    fecha_ingreso: textoONulo(datos.fecha_ingreso),
    eps: textoONulo(datos.eps),
    arl: textoONulo(datos.arl),
    caja_compensacion: textoONulo(datos.caja_compensacion),
    activo: datos.activo,
    motivo_inactivacion: datos.activo ? null : textoONulo(datos.motivo_inactivacion),
  }
}

/** Página de conductores de la organización: activos primero, luego por nombre. `pagina` empieza en 1. */
export async function listarConductores(
  organizacionId: string,
  pagina: number,
  tamano: number = TAMANO_PAGINA,
): Promise<Pagina<Conductor>> {
  const [desde, hasta] = rangoDePagina(pagina, tamano)
  const { data, error, count } = await supabase
    .from('conductor')
    .select(COLUMNAS, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .order('activo', { ascending: false })
    .order('nombre')
    .order('id')
    .range(desde, hasta)

  if (error?.code === 'PGRST103') return { filas: [], total: count ?? 0, pagina, tamano }
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano }
}

export async function obtenerConductor(id: string): Promise<Conductor> {
  const { data, error } = await supabase.from('conductor').select(COLUMNAS).eq('id', id).maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró el conductor o no tienes permiso para verlo.', 'no_encontrado')
  return data
}

export async function crearConductor(organizacionId: string, datos: DatosConductor): Promise<Conductor> {
  const { data, error } = await supabase
    .from('conductor')
    .insert({ organizacion_id: organizacionId, ...aFila(datos) })
    .select(COLUMNAS)
    .single()
  if (error) throw traducirError(error)
  return data
}

export async function actualizarConductor(id: string, datos: DatosConductor): Promise<Conductor> {
  const { data, error } = await supabase.from('conductor').update(aFila(datos)).eq('id', id).select(COLUMNAS).maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se pudo guardar: el conductor no existe o no tienes permiso para editarlo.', '42501')
  return data
}

/** Todos los conductores de la organización (para selectores): activos primero, luego por nombre. */
export async function opcionesConductores(organizacionId: string): Promise<OpcionConductor[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('conductor')
      .select('id, nombre, cedula, activo', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('activo', { ascending: false })
      .order('nombre')
      .order('id')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}
