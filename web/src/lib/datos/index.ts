// Capa de acceso a datos: único punto de contacto entre las pantallas y Supabase.
export { ErrorDeDatos, traducirError } from './errores'
export { usuarioActual, ingresar, salir, escucharSesion, type Usuario } from './sesion'
export {
  misOrganizaciones,
  crearOrganizacion,
  organizacionRecordada,
  recordarOrganizacion,
  type MiOrganizacion,
} from './organizaciones'
export {
  listarVehiculos,
  obtenerVehiculo,
  crearVehiculo,
  actualizarVehiculo,
  TAMANO_PAGINA,
  type Vehiculo,
  type DatosVehiculo,
  type Pagina,
} from './vehiculos'
export type { RolMembresia } from './tipos-bd'
