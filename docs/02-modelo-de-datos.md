# 02 · Modelo de datos

La versión Base44 tenía **55 entidades**. Bien modeladas caben en unas 35 tablas. Este documento dice qué existe ya,
qué se construirá y qué patrón siguen todas. El detalle de cómo se llega desde Base44 está en `docs/mapeo-base44.md`.

## Patrón común de toda tabla de negocio

- `id uuid` (clave primaria), `organizacion_id uuid not null`, `created_at`, `updated_at`.
- `unique (organizacion_id, id)` para permitir **claves foráneas compuestas**: `(organizacion_id, vehiculo_id) → vehiculo`.
  Así es imposible enlazar un registro de una organización con uno de otra.
- RLS activada; políticas escritas con `tiene_rol()` / `mis_organizaciones()`; `revoke all ... from anon`.
- Trigger `auditar()` en tablas con datos de negocio; `set_updated_at()` en las que tienen `updated_at`.
- Dinero en `bigint` (pesos). Estados como `text` con `CHECK` o catálogos; nada de texto libre donde se filtra.

## Módulo 1 · Base (HECHO: migraciones en `supabase/migrations/`, probadas)

| Tabla | Para qué | Reglas que impone la base de datos |
|---|---|---|
| `organizacion` | El tenant. Hoy una (el cliente) | zona horaria, moneda, `modulos_activos` |
| `perfil` | Datos del usuario (se crea solo al registrarse) | uno por usuario de Auth |
| `membresia` | Usuario + organización + rol (`propietario`, `administrador`, `conductor`) | única por (organización, usuario) |
| `auditoria` | Registro de cambios, solo inserción | no se puede actualizar, borrar ni vaciar |
| `vehiculo` | Un bus | placa canónica y única por organización; inactivo exige motivo |
| `conductor` | Persona que maneja | cédula canónica y única; `usuario_id` opcional para iniciar sesión |
| `asignacion` | Quién maneja qué bus, con salario y comisión | sin traslape de principales por vehículo; fechas válidas; dinero ≥ 0; FK compuesta |
| `invitacion` | Alta de usuarios por correo (2026-12-09) | solo el propietario; una pendiente por correo; se anula, no se borra; rol propietario/administrador |

Vista `asignacion_detalle` (`security_invoker`): asignación + placa, móvil y conductor leídos por id, y `estado`
(vigente / programada / terminada) **calculado** con `hoy(org)`; no se guarda.

Funciones: `mis_organizaciones()`, `tiene_rol()`, `hoy(org)`, `crear_organizacion()`, `mis_vehiculos_asignados()`,
`normalizar_placa()`, `auditar()`, `aceptar_invitaciones()`, `renovar_invitacion()`, `miembros_organizacion()`
(paginada, lee el correo de `auth.users` sin copiarlo), `invitacion_vigencia()`.

## Módulo 2, etapa A · Configuración (HECHO: `20261221120000_transportadora_configuracion.sql`)

| Tabla | Para qué | Reglas que impone la base de datos |
|---|---|---|
| `transportadora` | Catálogo de la plataforma, sin `organizacion_id` | solo lectura; se amplía con migraciones |
| `afiliacion` | A qué empresa pertenece cada bus | sin traslape por bus; FK compuesta; se termina, no se borra |
| `parametro_operativo` | Pasaje, alistada y tolerancia de cuadre | una fila por fecha de inicio; rige hasta el siguiente cambio |
| `concepto` | Qué puede traer un recibo | nombre único; el `codigo` solo lo asigna el sistema; se inactiva, no se borra |

`asignacion.valor_por_viaje`: pago del conductor por viaje. Funciones: `transportadora_vigente(vehículo, fecha)` y
`parametro_vigente(org, transportadora, clave, fecha)`. Vistas: `afiliacion_detalle` y `parametro_detalle`, con estado calculado.
Una organización nueva nace con 9 conceptos y su tolerancia (trigger `organizacion_configuracion_inicial`).

## Módulo 2, etapa B · Registro diario (HECHO: `20261222120000_registro_diario.sql`)

| Tabla | Para qué | Reglas que impone la base de datos |
|---|---|---|
| `registro_diario` | El recibo de un bus en un día; total y neto **como los trae el papel** | uno por bus y fecha (sin contar anulados); datos completos si trabajó, vacío si no |
| `registro_diario_linea` | Un concepto del recibo por fila, con sentido | valor > 0; FK compuestas |
| `carga_combustible` | Un tanqueo por fila, de un bus y un día | `pagado_con`: `producido` baja el neto; `otro_medio` (chip) no |

**No hay escritura directa** en estas tablas: solo `guardar_registro_diario(jsonb)`, `aceptar_diferencia()` y
`anular_registro_diario()`. El cálculo vive solo en `cuadre_registro()`, que usan la vista previa
(`calcular_registro_diario`), la vista `registro_diario_detalle` y el mes (`mes_operacion`, `resumen_mes_operacion`).
`mes_de(fecha)` es la única función que deriva el mes.

## Módulo 2, etapa D · Recogidas (HECHO: `20261222180000_recolecciones.sql`)

| Tabla o vista | Para qué | Reglas que impone la base de datos |
|---|---|---|
| `recoleccion_inicio` | Desde qué día se cuenta y cuánto había por recoger, por bus | uno por bus; saldo ≥ 0 |
| `recoleccion` | Una recogida: bus, `fecha_caja`, valor | valor > 0; no se edita, se anula |
| `saldo_por_recoger` (vista) | Saldo inicial + netos de los recibos − recogidas, por bus | sin punto de partida, el saldo es null |

Se escribe solo por `fijar_inicio_recoleccion()`, `registrar_recoleccion()` y `anular_recoleccion()`.
No se guarda quién recibe ni quién recoge el neto (P-20).

## Módulo 3, etapa A · Gastos (HECHO: `20261223120000_gastos.sql`)

| Tabla o vista | Para qué | Reglas que impone la base de datos |
|---|---|---|
| `categoria_gasto` | Cómo se agrupan los gastos | nombre único; `codigo` solo del sistema; ACPM y Otros no se inactivan |
| `proveedor` | A quién se le compra; `es_taller` marca los talleres | nombre y NIT únicos; NIT solo números, sin dígito de verificación |
| `gasto` | Lo que **no** viene en el recibo ni es ACPM | valor > 0; `vehiculo_id` null = gasto general; `fecha_caja` null = se debe, y exige proveedor; se anula |
| `gasto_detalle` (vista) | Une gastos, descuentos de los recibos y tanqueos, sin copiarlos | no incluye anulados |

`concepto.categoria_id` dice en qué categoría cae cada concepto del recibo; cambiarla reclasifica también los meses anteriores.
Un gasto se escribe solo por `guardar_gasto(jsonb)` y `anular_gasto()`. Los totales salen solo de `gastos_mes()`; `gastos_parecidos()`
avisa de posibles repetidos según el parámetro `dias_gasto_repetido`. Una organización nueva nace con 8 categorías.

## Módulo 3, etapa B · Facturas y abonos (HECHO: `20261223180000_facturas.sql`)

| Tabla o vista | Para qué | Reglas que impone la base de datos |
|---|---|---|
| `factura` | Agrupa gastos de un proveedor; **no tiene valor propio** | número único por proveedor (sin contar anuladas); puede no tener número |
| `gasto.factura_id` y `registro_diario_linea.factura_id` | A qué factura pertenece cada gasto o línea del recibo | una sola factura; el proveedor del gasto es el de su factura |
| `pago` | Un pago en una fecha; su total es la suma de sus aplicaciones | se anula, no se borra |
| `aplicacion_pago` | Cuánto de un pago va a cada factura | valor > 0; una vez por pago y factura |
| `factura_detalle` (vista) | Total, pagado, saldo y estado | todo calculado; no incluye anuladas |
| `pago_detalle` (vista) | Abonos de una factura, y si el pago cubrió otras | incluye anulados |

`gasto_detalle.pendiente` dice cuánto falta por pagar de cada gasto. Los abonos cubren primero el gasto más antiguo de la factura, así
lo que debe cada bus suma exactamente el saldo. Lo que venía en el recibo entra a la factura como ya pagado.
Se escribe por `guardar_factura()`, `enlazar_a_factura()`, `quitar_de_factura()`, `anular_factura()`, `registrar_pago()` y `anular_pago()`.
`verificar_factura()`, llamada por triggers, impide que los abonos pasen de lo que se debe, sin importar desde qué pantalla se cambie el gasto.
`resumen_deudas()` da todo lo que se debe, con y sin factura.

## Módulo 3, etapa C · Talleres (HECHO: `20261224120000_talleres.sql`)

| Tabla o vista | Qué guarda | Reglas clave |
|---|---|---|
| `tipo_mantenimiento` | Aceite, frenos, llantas... y cada cuántos km o días toca | nombre único; se inactiva, no se borra |
| `lectura_km` | Kilometraje de un bus en una fecha | una por bus y día; repetirla la corrige |
| `servicio_taller` | Un trabajo: bus, tipo, taller, fecha, km y cuándo toca el próximo | **no guarda el costo**: apunta a un `gasto` o a una línea del recibo del mismo bus |
| `km_vehiculo` (vista) | Kilometraje más reciente de cada bus | sale de lecturas, servicios y tanqueos |
| `servicio_detalle` (vista) | Servicios vigentes con su costo | `costo_compartido` avisa si el gasto pagó también otro trabajo |
| `mantenimiento_proximo` (vista) | Qué toca: vencido, cerca, al día o falta el km | uno por bus activo y tipo, según su último servicio |

Se escribe por `registrar_km()`, `guardar_servicio()` (puede crear el gasto y el taller) y `anular_servicio()`.
La anticipación del aviso está en `parametro_operativo`: `dias_aviso_mantenimiento` y `km_aviso_mantenimiento`.

## Módulo 3, etapa D · Gastos fijos (HECHO: `20261224180000_gastos_fijos.sql`)

| Tabla o vista | Qué guarda | Reglas clave |
|---|---|---|
| `gasto_fijo` | Nombre, bus (vacío = general), categoría, proveedor, valor, día y en qué meses aplica | no suma nada por sí solo; no cambia de bus; se borra solo si nunca se usó |
| `gasto.gasto_fijo_id` | Qué gasto fijo confirmó ese gasto | uno por gasto fijo y mes (sin contar anulados) |
| `gasto_fijo_omitido` | Meses en que no se cobró | uno por gasto fijo y mes |
| `gasto_fijo_mes` (vista) | Una fila por gasto fijo y mes, hasta el actual | estado calculado: pendiente, por venir, confirmado u omitido |

Se escribe por `guardar_gasto_fijo()`, `confirmar_gasto_fijo()` (crea el gasto o enlaza uno que ya existe) y `soltar_gasto_fijo()`.

## Módulo 5, etapa B · Préstamos (HECHO: `20261226180000_prestamos.sql`)

| Tabla | Para qué | Reglas |
|---|---|---|
| `prestamo` | A quién se le prestó y el detalle | un solo deudor: conductor, bus propio o tercero (texto) |
| `movimiento_prestamo` | Cada entrega y cada abono, con `fecha_caja` | valor > 0; se anula; `linea_id` = la línea del recibo de donde salió la plata, una sola vez |
| `prestamo_detalle` (vista) | Entregado, abonado, saldo y estado | único lugar donde se calcula el saldo |
| `movimiento_prestamo_detalle` (vista) | Movimientos con el recibo de donde salieron | incluye anulados |

Se escribe por `registrar_movimiento_prestamo()` (sin `prestamo_id` crea el préstamo), `guardar_prestamo()` y `anular_movimiento_prestamo()`.
`gasto_detalle` descuenta de cada línea del recibo lo que fue préstamo. Mientras una línea esté marcada no se puede cambiar su valor, anular,
poner en una factura ni usar como costo de un trabajo de taller.

## Anticipo y fondo (HECHO: `20261229120000_anticipos_fondo.sql`)

`registro_diario.anticipo` y `registro_diario.fondo`: lo que el propietario separa del neto ese día. Se guardan, se anulan y se bloquean con el
recibo. `registro_diario_detalle.queda` es el neto menos los dos. No entran en `cuadre_registro()` ni en la liquidación.
`semana_operacion()` da la semana de un bus con su total y el del mes; `apartados_mes()`, el acumulado por bus.

## Directorio de talleres (HECHO: `20261229180000_directorio_talleres.sql`)

Un taller es un `proveedor` con `es_taller`: no hay otra tabla. Se agregaron `contacto`, `direccion`, `trabajos` (qué hace, texto) y `notas`.
`taller_detalle` (vista) da además cuántos servicios hizo, el último, lo gastado y lo que se le debe.

## Fondo de emergencias (HECHO: `20261230120000_fondo_emergencias.sql`)

`fondo_inicial`: lo que cada bus llevaba aportado antes de usar la app. `emergencia`: bus, fecha, qué pasó, costo total, cuánto puso el fondo,
cuánto el propietario y su `gasto`; se crea y se anula con él. Los saldos salen de `fondo_saldos()`. Valor configurable: `porcentaje_fondo`.

## Tarjeta integral (HECHO: `20261230180000_tarjeta_integral.sql`)

- `tarjeta_integral`: una por bus y mes, con total, lo que ya descontó la empresa, la ruta del documento y el pago. `tarjeta_linea`: sus cobros.
- `tarjeta_concepto`: catálogo de cobros de cada organización, con su categoría de gasto y si ya está en los recibos. Se llena solo.
- `gasto_detalle` suma el origen `tarjeta`, así que entra en gastos, liquidación y resumen. Subió `motor_liquidacion_version()` a 2.
- Cuánto falta por pagar y cuánto sobra: `tarjetas_mes()`.
- **Documentos:** depósito privado `tarjetas` de Supabase Storage, una carpeta por organización. Solo el propietario y el administrador; no se
  cambian ni se borran desde la app. Se abren con un enlace que vence en cinco minutos.

## Módulos siguientes (PLANEADO)

Se listan las tablas y lo esencial. Cada módulo se diseña en detalle (columnas, políticas, pruebas) cuando se construye.

### 2 · Operación diaria y combustible
Diseño aprobado en `docs/plan-modulo-2.md`.
- Los gastos de `registro_diario_linea` los sumará el Módulo 3 con una vista, sin copiarlos.
- `carga_combustible` — un tanqueo por fila: vehículo, fecha y hora, galones, valor, km, soporte (foto), origen (manual o importado),
  estado de conciliación.
- `proveedor_combustible` — catálogo (Biomax es solo el primero).
- Archivos (fotos de recibos) en Supabase Storage, con ruta guardada en la fila, comprimidos al subir.

### 3 · Gastos, proveedores, talleres, facturas
Diseño aprobado en `docs/plan-modulo-3.md`. Falta:
- Aplazado: archivos de facturas y bandeja de captura (OCR).

### 4 · Documentos y alertas
- `tipo_documento` (catálogo), `documento` (de un bus o de un conductor; **una fila por versión**, sin `es_version_actual` ni historial aparte),
  `alerta` (una por entidad+id+umbral), `entrega_alerta` (canal, estado, intentos, último error), destinatarios por organización.

### 5 · Liquidación, comisiones, préstamos, cierres
La liquidación no tiene tabla: la calcula `liquidacion_calculada()`. Las pantallas usan `liquidacion_mes()`, que devuelve la foto si el mes está cerrado.
El Resumen con gráficas tampoco tiene tabla: `resumen_meses()` y `resumen_categorias()` leen de `liquidacion_mes()` y `liquidacion_categorias()`.
- `cierre_anio` *(hecha)*: una fila por cierre de año. No guarda totales: el año es la suma de las fotos de sus meses.
- `cierre_periodo` *(hecha)*: una fila por cierre de toda la organización, con `totales_snapshot`, `motor_version`, motivo si estaba incompleto y
  reapertura. La foto guarda ids, no placas ni nombres. **Si una migración cambia `liquidacion_calculada()`, debe subir `motor_liquidacion_version()`.**
- `comision_pago`: aplazada.

### 6 · Conciliación con la transportadora (módulo activable)
- `importacion` (archivo, hash único, versión, vigente, usuario),
  `comprobante_empresa`, `estado_cuenta_cobrar`, `giro`, `movimiento_fondo`,
  `movimiento_saldo_combustible`, `historial_placa`.

## Lo que NO se modela (y por qué)

| Dato de Base44 | Decisión |
|---|---|
| `total_ingresos`, `total_gastos`, `resultado_neto`, `kilometros_recorridos` | Se calculan |
| `dias_restantes`, `estado`, `color_estado` de documentos y facturas | Se calculan |
| `mes`, `año`, `semana`, `periodo_key` almacenados | Se derivan de la fecha con una función |
| `vehiculo_nombre`, `placa`, `movil`, `empresa`, `conductor_nombre` repetidos en otras tablas | Se leen por `id` |
| `clave`, `clave_unicidad`, `clave_deduplicacion`, `import_key` | Se reemplazan por UNIQUE reales |
| `AliasVehiculo`, `alias_del_taller_id`, `no_duplicados` | Con UNIQUE no hay duplicados; solo se usa una tabla de equivalencias durante la migración |
| Banderas `alerta_30_enviada`, `alerta_15_enviada`... | Una fila por (documento, umbral) en `alerta` |
| `tienda_id`, `gerente_id`, `big_agency_*`, `plan_id`, `licencia_id`, `ia_creditos_*`, contadores de uso | No pertenecen al ERP de buses |

## "Empresa" significaba tres cosas

| Concepto | Dónde vive ahora |
|---|---|
| El cliente del ERP (con plan y licencia) | `organizacion` |
| La transportadora a la que está afiliado el bus (emite recibo diario, comprobante, tarjeta integral, giro) | `transportadora` + `afiliacion` |
| El propietario del bus | Dato del vehículo; no es un tenant |

## Mejoras de diseño ya decididas

- Combustible: un tanqueo = una fila (antes un solo valor por día; un bus que tanqueaba dos veces no cabía).
- Servicio de taller: un solo registro (antes vivía 3 veces: operación diaria, Mantenimiento e historial de taller).
- Conductor ↔ bus: solo en `asignacion` (antes en `Bus`, `ConductorERP` y `AsignacionConductorVehiculo`).
- Pagos: `pago` + `aplicacion_pago` en lugar de 4 entidades de abonos distintas.
