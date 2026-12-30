// Tablas de Base44 que son del ERP de buses (docs/mapeo-base44.md).
// La app vieja también tenía Tiendas y Salud: esas solo se nombran en el resumen, no se copian.
export const TABLAS = [
  // Flota y operación
  'Bus', 'AliasVehiculo', 'ConductorERP', 'AsignacionConductorVehiculo', 'OperacionDiariaVehiculo', 'LiquidacionDia',
  'Mantenimiento', 'DocumentoVehiculo', 'HistorialDocumental', 'BusAlertas', 'Taller', 'BusEspecialidadesTaller', 'BusHistorialTaller',
  // Liquidación mensual
  'BusLiquidacionMensual', 'LiquidacionEmpresaMes', 'BusLiquidacionEmpresaExterna', 'BusCompensacionEmpresa',
  'SolicitudEdicionLiquidacion', 'ComisionConductorMensual',
  // Gastos y fondos
  'Gasto', 'BusGastos', 'MovimientoGastoRapido', 'GastoEmpresa', 'BusReposiciones', 'MovimientoFondo', 'MovimientoFondoEmergencia',
  'FondoEmergenciaRegistro', 'GastoAutomaticoVehiculo', 'ConfiguracionGastoFijoVehiculo', 'ConfiguracionGastosRapidosMes',
  'GastoAutomaticoAuditoria', 'BusCategoriasGasto',
  // Administración y tarjeta integral
  'CargoAdministracion', 'AbonoAdministracion', 'BusAbonosAdministracion', 'BusAbonosTarjetaIntegral', 'TarjetaIntegral',
  'TarjetaIntegralImportacion', 'EstadoCuentasCobrar', 'ParametroEmpresa', 'Giro',
  // Combustible
  'CombustibleBiomax', 'BusImportacionesBiomax', 'BusRecargasCombustible', 'BusTransferenciasSaldoCombustible',
  // Facturas y préstamos
  'FacturaPendiente', 'FacturaBandejaEntrada', 'BusPagosFactura', 'BusHistorialFacturas', 'PrestamoBus', 'PrestamoConductor',
  // Cierres y configuración
  'CierreMensualContable', 'Empresa', 'ConfiguracionERP',
]

/** Se dejan por fuera a propósito, aunque existan. */
export const EXCLUIDAS = { HistorialCambio: 'compartida con Tiendas; no se migra', User: 'cuentas de acceso' }
