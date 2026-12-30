# Mapeo Base44 → sistema nuevo

Las 55 entidades de la versión Base44 y a dónde van. "Se calcula" significa que no se migra ni se guarda.

## Estrategia de migración

El paso 1 lo hace `herramientas/base44/` (ver `README.md` §27).

1. **Antes de migrar nada**, exportar cada entidad y anotar cuántas filas tiene y la fecha de su último registro.
   Varios módulos existen en dos generaciones (`Gasto`/`BusGastos`, `AbonoAdministracion`/`BusAbonosAdministracion`,
   `LiquidacionEmpresaMes`/`BusLiquidacionEmpresaExterna`, `LiquidacionDia`/`OperacionDiariaVehiculo`).
   Esas cifras dicen cuál está viva y cuál es solo historia.
2. **Migrar por módulo, al terminarlo**, no todo al final.
3. **Alcance reducido** (3 buses, ~5 meses): migrar catálogos (vehículos, conductores, talleres, documentos vigentes)
   y los meses cerrados como foto de totales. No traer las inconsistencias de Base44.
4. Cada script de importación produce un **reporte de lo que no pudo migrar**.
5. Las credenciales de WhatsApp que estaban en `ConfiguracionERP` **no se copian**; si se usan, se rotan.

## Qué está vivo (copia del 2026-12-30)

- **La fuente de la operación es `BusLiquidacionMensual`** (`semanas[].dias[]`): ingreso, pasajeros, ACPM, conductor y `gastos_varios` de cada día.
  `LiquidacionDia`, `Gasto`, `AbonoAdministracion` y `MovimientoFondo` son una copia parcial de octubre de 2026: no se cargan.
- `BusGastos` repite los gastos del día: solo se usa para sacar categoría y taller. Tiene fechas de 2027 que son errores.
- La alistada y los varios activados con un clic también están en `MovimientoGastoRapido`: revisar que no se carguen dos veces.
- `CombustibleBiomax` confirma el ACPM del día y aporta los galones. No se suma otra vez.
- Los anticipos («abono administración») y el fondo están dentro de los gastos del día: van a anticipo y fondo, no a gasto.
- `TarjetaIntegralImportacion` tiene la mayoría de los documentos dos veces como vigentes: se identifica cada uno por `hash_pdf`.
- En la transportadora de giro neto solo hay un valor al mes, sin recibos diarios: espera a que exista el giro en el ERP.
- Las liquidaciones no dicen quién manejó.
- Vacías: `Mantenimiento`, `CierreMensualContable`, `EstadoCuentasCobrar`, `GastoEmpresa` y otras.

## 1. Flota y operación

| Entidad Base44 | Destino | Acción |
|---|---|---|
| Bus | `vehiculo` | Migra el catálogo. `empresa`, `conductor`, `conductor2` y las comisiones no pasan como columnas (van a `asignacion`) |
| AliasVehiculo | `historial_placa` | Solo como tabla de equivalencias durante la migración |
| ConductorERP | `conductor` | Migra; salario, comisión y `bus_id` van a `asignacion` |
| AsignacionConductorVehiculo | `asignacion` | Migra, validando traslapes |
| OperacionDiariaVehiculo | `registro_diario` + `carga_combustible` + `gasto` + `servicio_taller` | Se divide; sin totales guardados |
| LiquidacionDia | `registro_diario` | Se absorbe (verificar cuál generación está viva) |
| Mantenimiento | `servicio_taller` | Se consolida |
| DocumentoVehiculo | `documento` | Una fila por versión; `dias_restantes`, `estado`, `color_estado` y banderas de alerta se calculan |
| HistorialDocumental | `documento` (versiones anteriores) | Se consolida |
| BusAlertas | `alerta` | No migra; se regenera |
| Taller | `proveedor` con `es_taller` | Migra nombre, teléfono, contacto, dirección y qué trabajos hace |
| BusEspecialidadesTaller | `proveedor.trabajos` | Texto; lo que de verdad hizo cada taller sale de sus servicios |
| BusHistorialTaller | `servicio_taller` | Se consolida |

## 2. Liquidación mensual

| Entidad Base44 | Destino | Acción |
|---|---|---|
| BusLiquidacionMensual (con `semanas` y `dias`) | `cierre_periodo` | Semanas y días no se guardan (salen del registro diario). Solo los meses cerrados pasan como foto |
| LiquidacionEmpresaMes | `comprobante_empresa` | Módulo 6. Lo que informa la transportadora se guarda tal cual |
| BusLiquidacionEmpresaExterna | `comprobante_empresa` / `giro` | Módulo 6. Aclarar si duplica a la anterior |
| BusCompensacionEmpresa | movimiento de conciliación | Módulo 6. Pedir ejemplo al cliente |
| SolicitudEdicionLiquidacion | reapertura de cierre (RN-LIQ-04) | No migra. `tienda_id`/`gerente_id` son de Tiendas |
| ComisionConductorMensual | `comision_pago` | La comisión se calcula; solo se guarda el pago y los ajustes manuales |

## 3. Gastos y fondos

| Entidad Base44 | Destino | Acción |
|---|---|---|
| Gasto, BusGastos, MovimientoGastoRapido, GastoEmpresa, BusReposiciones | `gasto` | Se consolidan en una sola tabla. `BusGastos` tiene 5 formas de clasificar y 6 columnas de estado |
| MovimientoFondo, MovimientoFondoEmergencia, FondoEmergenciaRegistro | `movimiento_fondo` | Libro de movimientos; el saldo se calcula |
| GastoAutomaticoVehiculo, ConfiguracionGastoFijoVehiculo, ConfiguracionGastosRapidosMes | `gasto_fijo` | Concepto, valor, día del mes, vigencia. Solo mensuales; se proponen y se confirman |
| GastoAutomaticoAuditoria | `auditoria` | No migra |
| BusCategoriasGasto | `categoria_gasto` | Migra como catálogo |

## 4. Administración y tarjeta integral

| Entidad Base44 | Destino | Acción |
|---|---|---|
| CargoAdministracion | `tarjeta_integral_concepto` | Se reemplaza |
| AbonoAdministracion, BusAbonosAdministracion, BusAbonosTarjetaIntegral | `pago` + `aplicacion_pago` | Se consolidan (hoy dos entidades para el mismo concepto → doble conteo) |
| TarjetaIntegral | `tarjeta_integral_concepto` | Se consolida; `regla_migracion`, `periodo_original`, `evidencia_historica` son cicatrices de migraciones y no pasan |
| TarjetaIntegralImportacion | `tarjeta_integral` + `importacion` | `estado_conciliacion` se calcula; `estado_administrativo` es manual |
| EstadoCuentasCobrar | `estado_cuenta_cobrar` + `importacion` | Módulo 6 |
| ParametroEmpresa | `parametro_operativo` | Con vigencia y sin traslape |
| Giro | `giro` | Módulo 6; único por (vehículo, mes_servicio) |

## 5. Combustible

| Entidad Base44 | Destino | Acción |
|---|---|---|
| CombustibleBiomax | `carga_combustible` (origen importado) | Único por código de factura |
| BusImportacionesBiomax | `importacion` | Hash único |
| BusRecargasCombustible, BusTransferenciasSaldoCombustible | `movimiento_saldo_combustible` | Una tabla de movimientos |

## 6. Facturas y préstamos

| Entidad Base44 | Destino | Acción |
|---|---|---|
| FacturaPendiente | `factura` | Estado, pagado y saldo se calculan |
| FacturaBandejaEntrada | `bandeja_factura` | Captura/OCR; no se migra el histórico de la bandeja |
| BusPagosFactura | `pago` + `aplicacion_pago` | Se consolida |
| BusHistorialFacturas | `auditoria` | No migra |
| PrestamoBus | `prestamo` + `movimiento_prestamo` | Los abonos incrustados pasan a movimientos |
| PrestamoConductor | `prestamo` + `movimiento_prestamo` | No cambia la utilidad (RN-LIQ-06) |

## 7. Cierres y auditoría

| Entidad Base44 | Destino | Acción |
|---|---|---|
| CierreMensualContable | `cierre_periodo` | Migra los cierres con su foto de totales |
| HistorialCambio (compartida con Tiendas) | `auditoria` | No migra; solo lo que corresponda al ERP si hace falta |

## 8. Compartidas

| Entidad Base44 | Destino | Acción |
|---|---|---|
| Empresa | `organizacion` | Solo nombre, nombre legal, NIT, contacto y módulos. Planes, licencias, créditos de IA, contadores de uso y facturación no pasan |
| ConfiguracionERP | configuración por organización | Moneda, zona horaria, `fecha_corte`, tolerancia, destinatarios de alertas. Restos de `big_agency_*` no pasan |
