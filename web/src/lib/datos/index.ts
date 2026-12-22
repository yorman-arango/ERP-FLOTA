// Capa de acceso a datos: único punto de contacto entre las pantallas y Supabase.
export { ErrorDeDatos, traducirError } from './errores'
export { TAMANO_PAGINA, type Pagina } from './comun'
export {
  usuarioActual,
  ingresar,
  salir,
  escucharSesion,
  pedirRecuperacion,
  definirContrasena,
  type Usuario,
} from './sesion'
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
  opcionesVehiculos,
  type Vehiculo,
  type DatosVehiculo,
  type OpcionVehiculo,
} from './vehiculos'
export {
  listarConductores,
  obtenerConductor,
  crearConductor,
  actualizarConductor,
  opcionesConductores,
  type Conductor,
  type DatosConductor,
  type OpcionConductor,
} from './conductores'
export {
  listarAsignaciones,
  obtenerAsignacion,
  crearAsignacion,
  actualizarAsignacion,
  type Asignacion,
  type DatosAsignacion,
  type FiltroAsignaciones,
} from './asignaciones'
export {
  listarMiembros,
  cambiarRolMiembro,
  cambiarEstadoMiembro,
  listarInvitacionesPendientes,
  invitar,
  reenviarInvitacion,
  anularInvitacion,
  aceptarInvitaciones,
  type Miembro,
  type InvitacionPendiente,
  type RolInvitable,
  type EnvioInvitacion,
} from './miembros'
export {
  listarTransportadoras,
  listarAfiliaciones,
  guardarAfiliacion,
  listarParametros,
  guardarParametro,
  quitarParametro,
  listarConceptos,
  crearConcepto,
  cambiarEstadoConcepto,
  type Transportadora,
  type Afiliacion,
  type DatosAfiliacion,
  type Parametro,
  type DatosParametro,
  type Concepto,
} from './configuracion'
export {
  hoyEnOrganizacion,
  obtenerMes,
  obtenerRecibo,
  sugerenciasRecibo,
  calcularRecibo,
  guardarRecibo,
  aceptarDiferencia,
  anularRecibo,
  type Registro,
  type LineaRecibo,
  type CargaRecibo,
  type Recibo,
  type DatosRecibo,
  type Sugerencias,
} from './operacion'
export {
  listarSaldos,
  obtenerSaldo,
  listarRecolecciones,
  fijarInicioRecoleccion,
  registrarRecoleccion,
  anularRecoleccion,
  type SaldoPorRecoger,
  type Recoleccion,
} from './recolecciones'
export type {
  RolMembresia,
  RolAsignacion,
  EstadoAsignacion,
  ClaveParametro,
  EstadoParametro,
  SentidoConcepto,
  PagadoCon,
  EstadoDia,
  CuadreRecibo,
  DiaOperacion,
  ResumenMes,
} from './tipos-bd'
