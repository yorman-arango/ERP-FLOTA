import { supabase } from '../supabase'
import { formatearFecha, pesosDesdeTexto } from '../formato'
import { ErrorDeDatos, restriccionDe, traducirError } from './errores'
import { rangoDePagina, textoONulo, TAMANO_PAGINA, type Pagina } from './comun'
import type { FilaAsignacionDetalle, RolAsignacion } from './tipos-bd'

// Asignación = quién maneja qué bus, desde cuándo y con qué salario/comisión.
// Se lee de la vista asignacion_detalle (placa, conductor y estado calculado en la base)
// y se escribe en la tabla asignacion. Las reglas (sin traslape, fechas válidas, dinero ≥ 0)
// las impone la base; aquí solo se explican.

export type Asignacion = Omit<FilaAsignacionDetalle, 'organizacion_id'>

/** Lo que se escribe en el formulario. Dinero como texto ("1.500.000"); se guarda en pesos enteros. */
export type DatosAsignacion = {
  vehiculo_id: string
  conductor_id: string
  rol: RolAsignacion
  fecha_inicio: string
  fecha_fin: string
  motivo_fin: string
  salario_mensual: string
  comision_por_pasajero: string
  valor_por_viaje: string
  observaciones: string
}

export type FiltroAsignaciones = { vehiculoId?: string; conductorId?: string }

const COLUMNAS =
  'id, vehiculo_id, conductor_id, rol, fecha_inicio, fecha_fin, motivo_fin, salario_mensual, comision_por_pasajero, valor_por_viaje, observaciones, placa, movil, conductor_nombre, conductor_cedula, estado'

const NOMBRE_ROL: Record<RolAsignacion, string> = { principal: 'principal', secundario: 'secundario' }

function aFila(datos: DatosAsignacion) {
  const fechaFin = textoONulo(datos.fecha_fin)
  return {
    vehiculo_id: datos.vehiculo_id,
    conductor_id: datos.conductor_id,
    rol: datos.rol,
    fecha_inicio: datos.fecha_inicio,
    fecha_fin: fechaFin,
    motivo_fin: fechaFin ? textoONulo(datos.motivo_fin) : null,
    salario_mensual: pesosDesdeTexto(datos.salario_mensual),
    comision_por_pasajero: pesosDesdeTexto(datos.comision_por_pasajero),
    valor_por_viaje: pesosDesdeTexto(datos.valor_por_viaje),
    observaciones: textoONulo(datos.observaciones),
  }
}

/**
 * Página de asignaciones de la organización (opcionalmente de un vehículo o de un conductor).
 * Primero las que siguen abiertas, luego las más recientes.
 */
export async function listarAsignaciones(
  organizacionId: string,
  filtro: FiltroAsignaciones,
  pagina: number,
  tamano: number = TAMANO_PAGINA,
): Promise<Pagina<Asignacion>> {
  const [desde, hasta] = rangoDePagina(pagina, tamano)
  let consulta = supabase
    .from('asignacion_detalle')
    .select(COLUMNAS, { count: 'exact' })
    .eq('organizacion_id', organizacionId)
  if (filtro.vehiculoId) consulta = consulta.eq('vehiculo_id', filtro.vehiculoId)
  if (filtro.conductorId) consulta = consulta.eq('conductor_id', filtro.conductorId)

  const { data, error, count } = await consulta
    .order('fecha_fin', { ascending: false, nullsFirst: true })
    .order('fecha_inicio', { ascending: false })
    .order('id')
    .range(desde, hasta)

  if (error?.code === 'PGRST103') return { filas: [], total: count ?? 0, pagina, tamano }
  if (error) throw traducirError(error)
  return { filas: data, total: count ?? data.length, pagina, tamano }
}

export async function obtenerAsignacion(id: string): Promise<Asignacion> {
  const { data, error } = await supabase.from('asignacion_detalle').select(COLUMNAS).eq('id', id).maybeSingle()
  if (error) throw traducirError(error)
  if (!data) throw new ErrorDeDatos('No se encontró la asignación o no tienes permiso para verla.', 'no_encontrado')
  return data
}

export async function crearAsignacion(organizacionId: string, datos: DatosAsignacion): Promise<string> {
  const fila = aFila(datos)
  const { data, error } = await supabase
    .from('asignacion')
    .insert({ organizacion_id: organizacionId, ...fila })
    .select('id')
    .single()
  if (error) throw await explicarError(error, organizacionId, fila)
  return data.id
}

export async function actualizarAsignacion(id: string, organizacionId: string, datos: DatosAsignacion): Promise<void> {
  const fila = aFila(datos)
  const { data, error } = await supabase.from('asignacion').update(fila).eq('id', id).select('id').maybeSingle()
  if (error) throw await explicarError(error, organizacionId, fila, id)
  if (!data) throw new ErrorDeDatos('No se pudo guardar: la asignación no existe o no tienes permiso para editarla.', '42501')
}

// ---------------------------------------------------------------- traslapes

type FilaEscrita = ReturnType<typeof aFila>

/**
 * Si la base rechazó la asignación por traslape (RN-OPE-02), busca con cuál choca para decirlo con nombre y fechas.
 * La regla la decide la base; esta consulta solo explica el rechazo.
 */
async function explicarError(error: unknown, organizacionId: string, fila: FilaEscrita, idPropio?: string) {
  const traducido = traducirError(error)
  if (restriccionDe(error) !== 'asignacion_sin_traslape_vehiculo') return traducido

  try {
    const choque = await buscarTraslape(organizacionId, fila, idPropio)
    if (!choque) return traducido
    const hastaTexto = choque.fecha_fin ? formatearFecha(choque.fecha_fin) : 'sin fecha de fin'
    return new ErrorDeDatos(
      `El vehículo ${choque.placa} ya tiene conductor ${NOMBRE_ROL[fila.rol]} en esas fechas: ` +
        `${choque.conductor_nombre} (${formatearFecha(choque.fecha_inicio)} – ${hastaTexto}). ` +
        'Termina esa asignación antes o cambia las fechas.',
      traducido.codigo,
    )
  } catch {
    return traducido
  }
}

async function buscarTraslape(organizacionId: string, fila: FilaEscrita, idPropio?: string) {
  // Dos rangos [inicio, fin] se cruzan si cada uno empieza antes de que termine el otro (fin null = abierto).
  let consulta = supabase
    .from('asignacion_detalle')
    .select('placa, conductor_nombre, fecha_inicio, fecha_fin')
    .eq('organizacion_id', organizacionId)
    .eq('vehiculo_id', fila.vehiculo_id)
    .eq('rol', fila.rol)
    .or(`fecha_fin.is.null,fecha_fin.gte.${fila.fecha_inicio}`)
  if (fila.fecha_fin) consulta = consulta.lte('fecha_inicio', fila.fecha_fin)
  if (idPropio) consulta = consulta.neq('id', idPropio)

  const { data, error } = await consulta.order('fecha_inicio').limit(1)
  if (error) throw error
  return data[0] ?? null
}
