import { supabase } from '../supabase'
import { ErrorDeDatos, traducirError } from './errores'
import { rangoDePagina, textoONulo, traerTodo, TAMANO_PAGINA, type Pagina } from './comun'
import type { FilaVehiculo } from './tipos-bd'

export type Vehiculo = Pick<
  FilaVehiculo,
  'id' | 'placa' | 'movil' | 'nombre' | 'numero_ruta' | 'color' | 'activo' | 'motivo_inactivacion'
>

/** Lo que se escribe en el formulario. Los textos vacíos se guardan como null. */
export type DatosVehiculo = {
  placa: string
  movil: string
  nombre: string
  numero_ruta: string
  color: string
  activo: boolean
  motivo_inactivacion: string
}

const COLUMNAS = 'id, placa, movil, nombre, numero_ruta, color, activo, motivo_inactivacion'

// La placa se envía tal cual la escribió el usuario: la base la normaliza (RN-DAT-03).
function aFila(datos: DatosVehiculo) {
  return {
    placa: datos.placa.trim(),
    movil: textoONulo(datos.movil),
    nombre: textoONulo(datos.nombre),
    numero_ruta: textoONulo(datos.numero_ruta),
    color: textoONulo(datos.color),
    activo: datos.activo,
    motivo_inactivacion: datos.activo ? null : textoONulo(datos.motivo_inactivacion),
  }
}

/** Página de vehículos de la organización, ordenados por placa. `pagina` empieza en 1. */
export async function listarVehiculos(
  organizacionId: string,
  pagina: number,
  tamano: number = TAMANO_PAGINA,
): Promise<Pagina<Vehiculo>> {
  const [desde, hasta] = rangoDePagina(pagina, tamano)
  const { data, error, count } = await supabase
    .from('vehiculo')
    .select(COLUMNAS, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
    .order('placa')
    .range(desde, hasta)

  // PGRST103: la página pedida está más allá del final (por ejemplo, después de borrar filas).
  if (error?.code === 'PGRST103') return { filas: [], total: count ?? 0, pagina, tamano }
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano }
}

export async function obtenerVehiculo(id: string): Promise<Vehiculo> {
  const { data, error } = await supabase.from('vehiculo').select(COLUMNAS).eq('id', id).maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró el vehículo o no tienes permiso para verlo.', 'no_encontrado')
  return data
}

export async function crearVehiculo(organizacionId: string, datos: DatosVehiculo): Promise<Vehiculo> {
  const { data, error } = await supabase
    .from('vehiculo')
    .insert({ organizacion_id: organizacionId, ...aFila(datos) })
    .select(COLUMNAS)
    .single()
  if (error) throw traducirError(error)
  return data
}

export async function actualizarVehiculo(id: string, datos: DatosVehiculo): Promise<Vehiculo> {
  // Si RLS impide editar, PostgREST no devuelve error sino cero filas: se trata como "sin permiso".
  const { data, error } = await supabase.from('vehiculo').update(aFila(datos)).eq('id', id).select(COLUMNAS).maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se pudo guardar: el vehículo no existe o no tienes permiso para editarlo.', '42501')
  return data
}

export type OpcionVehiculo = Pick<FilaVehiculo, 'id' | 'placa' | 'movil' | 'activo'>

/** Todos los vehículos de la organización (para selectores), ordenados por placa. */
export async function opcionesVehiculos(organizacionId: string): Promise<OpcionVehiculo[]> {
  return traerTodo(async (desde, hasta) => {
    const { data, error, count } = await supabase
      .from('vehiculo')
      .select('id, placa, movil, activo', { count: 'exact' })
      .eq('organizacion_id', organizacionId)
      .order('placa')
      .range(desde, hasta)
    if (error) throw traducirError(error)
    return { filas: data, total: count ?? data.length }
  })
}
