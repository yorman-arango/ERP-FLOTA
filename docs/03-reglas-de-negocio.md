# 03 · Reglas de negocio

Salen del análisis de los 18 flujos de la versión Base44 y de sus "puntos de inflexión" (los errores que ya ocurren).
Cada regla tiene un ID. **Una regla no está terminada hasta que tiene una prueba** en `supabase/tests/`.

Estado: ✅ implementada y probada · ⏳ pendiente (módulo indicado) · ❓ depende de una pregunta abierta.

## Datos (RN-DAT)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-DAT-01 | Cada dato vive en un solo lugar; lo demás lo referencia por `id` | Diseño de tablas; revisión en cada PR | ✅ módulo 1 |
| RN-DAT-02 | No se guardan valores calculados (totales, saldos, estados derivados, días restantes) | Vistas/funciones SQL; foto de totales solo al cerrar periodo | ⏳ (✅ estado de asignación en `asignacion_detalle`) |
| RN-DAT-03 | La placa es única por organización y siempre canónica (mayúsculas, sin espacios ni guiones) | UNIQUE + CHECK + trigger | ✅ |
| RN-DAT-04 | La cédula del conductor es única por organización y canónica | UNIQUE + CHECK + trigger | ✅ |
| RN-DAT-05 | Proveedor/taller: NIT único por organización. Factura: único (proveedor, número normalizado) | UNIQUE sobre valores normalizados | ⏳ módulo 3 |
| RN-DAT-06 | Dinero en pesos enteros, nunca negativo donde no corresponde | `bigint` + CHECK | ✅ en `asignacion` |
| RN-DAT-07 | Es imposible enlazar registros de organizaciones distintas | Claves foráneas compuestas `(organizacion_id, id)` | ✅ |
| RN-DAT-08 | Los registros financieros no se borran, se anulan (estado, fecha, usuario, motivo) | Sin política DELETE en tablas financieras | ⏳ |
| RN-DAT-09 | Todo cambio queda en una auditoría de solo inserción | Trigger `auditar()` | ✅ |

## Tiempo y periodos (RN-TIE)

Hay hoy dos convenciones opuestas en Base44; en el sistema nuevo hay una sola y está probada.

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-TIE-01 | Todo registro financiero guarda `fecha_servicio` (día que se origina) y `fecha_caja` (día que sale/entra el dinero) | Columnas con nombre fijo | ⏳ |
| RN-TIE-02 | El periodo se deriva con **una sola función**; ninguna pantalla lo recalcula | `mes_de(fecha)` | ✅ |
| RN-TIE-03 | Tarjeta integral: el documento trae el mes siguiente al del servicio. Se guardan `periodo_documento` (lo que dice) y `mes` = ese mes − 1 | `guardar_tarjeta()` + CHECK `tarjeta_mes_anterior` | ✅ |
| RN-TIE-04 | Comprobante de empresa: su periodo **es** el mes de servicio (al contrario de la tarjeta) | Prueba específica | ⏳ módulo 6 |
| RN-TIE-05 | `fecha_corte` (hoy 2026-10-01) es configuración visible por organización. Antes de ella, los huecos se muestran como "sin dato", no como "todo bien" | Tabla de configuración | ⏳ |
| RN-TIE-06 | "Hoy" se calcula con la zona horaria de la organización, no la del servidor | Función `hoy(org)` | ✅ |

## Configuración (RN-CFG)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-CFG-01 | Un bus pertenece a una sola transportadora en cada fecha; puede no tener ninguna | Restricción de exclusión | ✅ |
| RN-CFG-02 | Un valor rige desde su fecha hasta el siguiente cambio. Sin valor vigente el resultado es «no hay», nunca cero | UNIQUE por fecha de inicio + `parametro_vigente()` | ✅ |
| RN-CFG-03 | El pasaje y la alistada son de una transportadora; nunca se aplican a buses de otra | CHECK + función | ✅ |
| RN-CFG-04 | Los conceptos son un catálogo sin repetidos; los que usa el sistema no se pueden suplantar | Índice único + permisos por columna | ✅ |

## Operación diaria (RN-OPE)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-OPE-01 | Un vehículo tiene un solo registro diario por fecha | Índice único parcial (los anulados no cuentan) | ✅ |
| RN-OPE-02 | Un vehículo no puede tener dos conductores principales con fechas traslapadas | Restricción de exclusión; la pantalla dice con qué asignación choca | ✅ |
| RN-OPE-03 | Un periodo cerrado no admite escrituras (validado en la base, no en la pantalla). Se bloquea lo que cambia su resultado: recibos, tanqueos, gastos, gastos fijos y marcas de préstamo en un recibo. Pagar, facturar, abonar y recoger sí se puede | Triggers `*_mes_abierto` | ✅ |
| RN-OPE-04 | Lo que registra un conductor queda *pendiente* hasta que propietario/administrador lo confirma; los totales financieros solo cuentan lo confirmado o lo marcan como provisional | Columna de estado + vistas | En pausa: los conductores no tienen acceso |
| RN-OPE-05 | El ACPM del día es **la suma de las cargas de combustible**; nada lo sobrescribe. Si hay un valor digitado y otro importado que difieren, se marca *conflicto* para revisar | `registro_diario_detalle` | ✅ suma · ⏳ conflicto con importados, módulo 6 |
| RN-OPE-06 | Un conductor no puede estar asignado a dos vehículos a la vez | Restricción de exclusión | ❓ P-05 |
| RN-OPE-07 | Neto calculado = total − descuentos + adiciones − ACPM pagado con el producido; se compara con el neto del recibo | `cuadre_registro()` | ✅ |
| RN-OPE-08 | Total esperado = pasajeros × pasaje vigente. Sin pasaje vigente no se comprueba | `cuadre_registro()` | ✅ |
| RN-OPE-09 | Sueldo esperado = viajes × valor por viaje vigente, exacto. Sin valor no se comprueba | `cuadre_registro()` | ✅ |
| RN-OPE-10 | Una diferencia dentro de la tolerancia cuadra; si la supera, el recibo se guarda «por revisar» | Parámetro `tolerancia_cuadre` | ✅ |
| RN-OPE-11 | Una diferencia se acepta con motivo; si el recibo cambia, la aceptación se pierde | `aceptar_diferencia()` | ✅ |
| RN-OPE-12 | Un día «no trabajó» no lleva pasajeros, dinero, conceptos ni combustible | CHECK + función | ✅ |
| RN-OPE-13 | «Sin dato» no es «no trabajó»; un mes con días sin dato, por revisar o sin ACPM es provisional | `mes_operacion()`, `resumen_mes_operacion()` | ✅ |
| RN-OPE-14 | No se registran fechas futuras | `guardar_registro_diario()` | ✅ |
| RN-OPE-15 | Los valores prellenados son sugerencias; manda el recibo | Pantalla del recibo (`recibo.test.ts`) | ✅ |
| RN-OPE-16 | Un día trabajado sin ACPM se avisa como incompleto, aunque cuadre, hasta registrarlo o confirmar que no tanqueó | `falta_acpm` | ✅ |
| RN-OPE-17 | Un día traído de Base44 puede no tener conductor, pasajeros, viajes ni neto: quedan vacíos, no se inventan. El total sí se exige. Un recibo nuevo los exige todos | `registro_diario_trabajo_completo`, `dias_base44.sql` | ✅ |

## Recogidas (RN-REC)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-REC-01 | Sin punto de partida (fecha y saldo) un bus no tiene saldo ni admite recogidas | `registrar_recoleccion()` + vista | ✅ |
| RN-REC-02 | Por recoger = saldo inicial + netos **según los recibos** desde esa fecha − lo separado para anticipos y fondo − recogidas desde esa fecha, sin anulados | Vista `saldo_por_recoger` | ✅ |
| RN-REC-03 | No hay recogidas ni puntos de partida futuros, ni recogidas anteriores al punto de partida | Funciones | ✅ |
| RN-REC-04 | Recoger más de lo registrado se permite (puede faltar un recibo): el saldo queda negativo y se avisa | Vista + pantalla | ✅ |

## Gastos y fondo (RN-GAS)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-GAS-01 | Las categorías de gasto son un catálogo por organización, no texto libre. Iniciales: ACPM, Conductor, Alistadas, Varios, Mantenimiento, Seguros e impuestos, Administración y Otros. ACPM y Otros no se inactivan | Tabla `categoria_gasto` | ✅ · ❓ P-07 (lista) |
| RN-GAS-02 | Cada gasto cuenta una sola vez: lo del recibo, el ACPM y los demás gastos se unen sin copiarse. Conciliar una factura es **enlazar** gastos o líneas del recibo que ya existen, nunca crear otro | Vista `gasto_detalle`; `enlazar_a_factura()` | ✅ |
| RN-GAS-03 | El **fondo no es gasto**: reduce la caja pero no la utilidad. Utilidad = ingresos − gastos; caja = ingresos − gastos − movimientos de fondo | Columnas aparte en el recibo; `liquidacion_mes()` no las usa | ✅ |
| RN-GAS-04 | Ningún gasto se crea solo: la app propone los gastos fijos y una persona los confirma (reemplaza los gastos automáticos de Base44) | `gasto_fijo_mes`; `confirmar_gasto_fijo()` | ✅ |
| RN-GAS-05 | Clasificar un concepto por texto **sugiere** una categoría; nunca cambia la de un gasto existente sin avisar | Lógica en revisión | ⏳ |
| RN-GAS-06 | Parámetros con vigencia (modo de fondo, fondo diario, anticipo): se resuelve "el vigente a la fecha del cálculo" con `parametro_vigente()`. Prohibido tomar "el último registro" | Función (RN-CFG-02) | ✅ mecanismo · ⏳ fondo, módulo 6 |
| RN-GAS-08 | **Un préstamo no es un gasto**: mueve la caja, no la utilidad (en Base44 se anota como «varios») | `prestamo`; `gasto_detalle` descuenta lo marcado en el recibo | ✅ |
| RN-GAS-09 | «Varios» son los viáticos diarios del conductor, no un cajón para lo que no se sabe clasificar | Catálogo `concepto` | ⏳ módulo 2 |
| RN-GAS-07 | No se cobra el fondo dos veces al cambiar de modo (diario ↔ por giro) a mitad de mes | Un solo modo vigente por fecha | ⏳ módulo 6 |
| RN-GAS-10 | El ACPM no se registra como `gasto`: solo en el recibo diario | `guardar_gasto()` | ✅ |
| RN-GAS-11 | Un gasto cuenta en el mes de su `fecha_servicio`, aunque se pague después | `gasto_detalle` con `mes_de()` | ✅ |
| RN-GAS-12 | Un gasto sin bus es general: se muestra aparte y no se reparte entre los buses | `gastos_mes()` | ✅ |
| RN-GAS-13 | Si ya hay un gasto del mismo bus y valor en fechas cercanas, incluido lo del recibo, la app **avisa** pero no impide. Los días son configurables (3 al inicio). El ACPM no se compara | `gastos_parecidos()` | ✅ |
| RN-GAS-14 | La devolución a la empresa es un gasto; la reposición es un ingreso aparte y no baja los gastos | `gastos_mes()` | ✅ |
| RN-GAS-15 | Un gasto fijo se confirma una sola vez por mes, según la `fecha_servicio` del gasto. Si se anula, el mes vuelve a estar pendiente | Índice único `gasto_fijo_una_vez_por_mes` | ✅ |

## Anticipos y fondo (RN-APA)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-APA-01 | Cada día se puede separar un anticipo para la tarjeta integral y un valor para el fondo; pueden ser cero, nunca negativos. No cambian si el recibo cuadra: queda = neto del recibo − anticipo − fondo | Columnas de `registro_diario` + CHECK; `registro_diario_detalle` | ✅ |
| RN-APA-02 | Lo que se separa ya no está por recoger | Vista `saldo_por_recoger` | ✅ |
| RN-APA-03 | El acumulado de anticipos es la suma de los recibos vigentes del mes de servicio; no se guarda | `apartados_mes()` | ✅ |
| RN-APA-04 | Falta por pagar = tarjeta − lo que ya descontó la empresa − anticipos de ese mes − lo que sobró del mes anterior, por bus. No se guarda | `tarjetas_mes()` | ✅ |
| RN-APA-05 | Lo que sobra pasa al mes siguiente del mismo bus, hasta gastarse. Si falta la tarjeta de un mes, no se arrastra nada: no se sabe cuánto sobró | `tarjetas_mes()` | ✅ |

## Tarjeta integral (RN-TAR)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-TAR-01 | La tarjeta es gasto del mes del servicio, por su valor completo. Los anticipos solo son una forma de pagarla | Vista `gasto_detalle` | ✅ |
| RN-TAR-02 | Un cobro que ya se descuenta en los recibos diarios se marca: se sigue pagando, pero no se cuenta otra vez como gasto | `tarjeta_concepto.en_recibos` | ✅ · ❓ P-33 |
| RN-TAR-03 | Los cobros deben sumar el total del documento; si no, no se guarda | `guardar_tarjeta()` | ✅ |
| RN-TAR-04 | Una tarjeta vigente por bus y mes, y un número no se repite. Para corregirla se anula y se registra otra vez | Índices únicos | ✅ |
| RN-TAR-05 | Lo que lee la app lo confirma una persona; lo que no se entiende queda vacío, nunca supuesto | Pantalla de revisión | ✅ |

## Fondo de emergencias (RN-FON)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-FON-01 | Lo aportado por un bus es su saldo inicial más el fondo de todos sus recibos vigentes. El global es la suma de los buses | `fondo_saldos()` | ✅ |
| RN-FON-02 | Lo usado se cuenta aparte: baja lo que queda, no lo aportado | `fondo_saldos()` | ✅ |
| RN-FON-03 | El gasto del bus en una emergencia es lo que pusieron el fondo y el propietario; el resto lo cubrió la empresa | `registrar_emergencia()` | ✅ |
| RN-FON-04 | No se saca más de lo que hay en el fondo global; un bus sí puede usar más de lo que aportó | `registrar_emergencia()` | ✅ · ❓ P-31 |
| RN-FON-05 | El gasto de una emergencia solo se cambia o anula desde la emergencia | Trigger en `gasto` | ✅ |

## Facturas y pagos (RN-FAC)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-FAC-01 | El OCR **solo llena la bandeja de revisión**; una persona confirma antes de crear la factura | Flujo de captura | ⏳ aplazado |
| RN-FAC-02 | Total, pagado, saldo y estado de una factura se calculan desde sus gastos y pagos; lo que ya se pagó en el recibo cuenta como pagado | Vista `factura_detalle` | ✅ |
| RN-FAC-03 | Un pago puede cubrir varias facturas del mismo proveedor | `pago` + `aplicacion_pago`; `registrar_pago()` | ✅ |
| RN-FAC-04 | Anular un pago o una tarjeta revierte sus aplicaciones; no deja abonos huérfanos | `anular_pago()`; `abonado_factura()` | ✅ pagos · ⏳ tarjeta, módulo 6 |
| RN-FAC-05 | Los abonos nunca pasan de lo que se debe en la factura, tampoco al corregir después el valor de un gasto | Trigger con `verificar_factura()` | ✅ |
| RN-FAC-06 | Si una factura tiene abonos, primero se anulan: antes no se anula la factura, ni se anula o saca un gasto o una línea de recibo de ella | Trigger con `verificar_factura()` | ✅ |
| RN-FAC-07 | Una factura no se repite para el mismo proveedor y número | Índice único | ✅ |

## Mantenimiento (RN-MAN)

| ID | Regla | Dónde se cumple | Estado |
|---|---|---|---|
| RN-MAN-01 | Un servicio de taller no guarda su costo: sale del gasto o de la línea del recibo que lo pagó, y no se suma otra vez | `servicio_detalle`; `guardar_servicio()` | ✅ |
| RN-MAN-02 | El gasto o la línea del recibo debe ser del mismo bus y estar vigente al enlazarlo | `guardar_servicio()`; clave foránea con el bus | ✅ |
| RN-MAN-03 | El kilometraje de un bus es el dato más reciente entre lecturas, servicios y tanqueos | `km_vehiculo` | ✅ |
| RN-MAN-04 | Un mantenimiento vence por fecha o por kilometraje, lo que llegue primero; se avisa antes según lo configurado (15 días y 500 km al inicio) | `mantenimiento_proximo` | ✅ |
| RN-MAN-05 | Solo cuenta el último servicio de cada tipo; al anularlo vuelve el aviso del anterior | `mantenimiento_proximo` | ✅ |
| RN-MAN-06 | Lo gastado con un taller cuenta cada gasto una sola vez, aunque pague varios trabajos, y un mismo gasto no se cuenta en dos talleres | `taller_detalle` | ✅ |

## Documentos y alertas (RN-ALE)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-ALE-01 | Existe **una** alerta por (entidad, id, umbral): documentos a 30/15/7/3/1/0 días y vencido; facturas a 7/3/1/0 y vencida | UNIQUE | ⏳ módulo 4 |
| RN-ALE-02 | Si el job falla un día, al siguiente genera las alertas de umbrales ya vencidos que falten (catch-up) | Lógica del job + prueba | ⏳ |
| RN-ALE-03 | El job recorre **todo** lo que vence dentro de la ventana, no "los 500 más próximos" | Consulta por rango de fechas | ⏳ |
| RN-ALE-04 | Generar y entregar son cosas distintas (`alerta` / `entrega_alerta`). Una alerta se marca enviada solo si el canal confirmó | Tabla de entregas con estado e intentos | ⏳ |
| RN-ALE-05 | Destinatarios por organización y rol, no un número global | Tabla de destinatarios | ⏳ |
| RN-ALE-06 | Sin credenciales o destinatario: la entrega queda "pendiente de configuración" y **no** repite notificaciones cada día | Estado de entrega | ⏳ |
| RN-ALE-07 | `estado` y `dias_restantes` de un documento se calculan al consultar | Vista `documento_vigente` | ✅ |
| RN-ALE-08 | El job corre dentro de la base (pg_cron), en la zona horaria de la organización | pg_cron | ⏳ |
| RN-ALE-09 | Renovar un documento agrega una versión; la anterior queda en el historial y deja de avisar | Una fila por versión; la vista toma la que vence más tarde | ✅ |
| RN-ALE-10 | Un documento obligatorio sin registrar aparece como «falta», no como «al día» | Vista `documento_vigente` | ✅ |
| RN-ALE-11 | Un bus o un conductor inactivo no genera avisos de documentos | Vista `documento_vigente` | ✅ |

## Combustible e importaciones (RN-COM)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-COM-01 | Cada tanqueo es una fila (un bus puede tanquear varias veces al día) | Tabla `carga_combustible` | ✅ |
| RN-COM-02 | Tanqueo importado: único por (organización, código de factura) | UNIQUE | ⏳ módulo 6 |
| RN-COM-03 | Placa sin mapear → cola "sin asignar" visible; nunca consumo huérfano | Estado + pantalla | ⏳ |
| RN-COM-04 | Se guarda el historial de placas de cada vehículo (cambios de placa o de bus) | Tabla de historial | ⏳ |
| RN-COM-05 | Toda importación de archivo tiene `hash` único; reimportar marca la anterior como reemplazada, sin borrarla | Tabla `importacion` | ⏳ módulo 6 |
| RN-COM-06 | Sobre las importaciones: se muestra siempre la confianza de la extracción y una persona revisa antes de guardar | Flujo de revisión | ⏳ |

## Liquidación y cierres (RN-LIQ)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-LIQ-01 | **Un solo motor de cálculo en el servidor** (vistas/funciones SQL). Las pantallas lo consultan y nunca suman por su cuenta | `liquidacion_mes()`; el Resumen usa esa misma función | ✅ |
| RN-LIQ-02 | Al cerrar un mes se guarda una foto de totales y la **versión del motor** con la que se calculó | `cierre_periodo.totales_snapshot`, `motor_version` | ✅ |
| RN-LIQ-03 | Un mes cerrado no cambia aunque se edite un dato viejo | Triggers + `liquidacion_mes()` lee la foto | ✅ |
| RN-LIQ-04 | Reabrir un cierre exige motivo, solo el propietario, y queda auditado. La foto anterior se conserva: cada cierre es una fila nueva | `reabrir_mes()` + auditoría | ✅ |
| RN-LIQ-05 | En Transportes Medellín el conductor gana por viaje (RN-OPE-09), y se le paga cada día. La comisión por pasajeros o por tramos queda para otras empresas, si existe | Función | ✅ por viaje |
| RN-LIQ-06 | El préstamo se entrega y se abona con movimientos explícitos; ninguno cambia la utilidad. Los abonos nunca pasan de lo que se debe | `registrar_movimiento_prestamo()` | ✅ · ❓ P-27 |
| RN-LIQ-07 | El reintegro lleva signo explícito (en Base44 suma en vez de restar y es fácil invertirlo) | Columna de signo/tipo | ⏳ |
| RN-LIQ-08 | Caso de oro: un mes real que el cliente considere correcto debe dar exactamente su resultado | Prueba automática | ⏳ · ❓ P-03 |
| RN-LIQ-09 | Utilidad = producido + reposiciones − gastos con `fecha_servicio` en el mes, pagados o no. La diferencia entre el neto del recibo y el calculado se muestra aparte | `liquidacion_mes()` | ✅ · ❓ P-26 |
| RN-LIQ-10 | La suma de los buses más los gastos generales da exactamente el total de la flota | `liquidacion_mes()` | ✅ |
| RN-LIQ-11 | Los gastos generales se muestran aparte; no se reparten entre los buses | `liquidacion_mes()` | ✅ |
| RN-LIQ-12 | Un mes incompleto es provisional y dice qué falta. Cerrarlo así exige un motivo | `liquidacion_mes()`, `cerrar_mes()` | ✅ |
| RN-LIQ-13 | No se cierra el mes actual ni uno futuro | `cerrar_mes()` | ✅ |
| RN-LIQ-14 | Si el motor cambia, un mes cerrado sigue mostrando su foto | `liquidacion_mes()` | ✅ |
| RN-LIQ-15 | El año es la suma de sus meses. Un mes sin datos no es un mes en cero: no entra en el promedio ni en la comparación con el año anterior, y el informe dice que es parcial | `informe_anual()` | ✅ |
| RN-LIQ-16 | Solo el propietario cierra un año, y cuando ya terminó. Cierra los meses que falten, todos o ninguno. Con el año cerrado ningún mes se reabre: primero se reabre el año, con motivo y auditado | `cerrar_anio()`, `reabrir_anio()`, `reabrir_mes()` | ✅ |

## Conciliación con la transportadora (RN-CON)

| ID | Regla | Cómo se garantiza | Estado |
|---|---|---|---|
| RN-CON-01 | `estado_conciliacion` es **calculado**; `estado_administrativo` es **manual**. Nunca se mezclan ni se guarda el calculado | Vista + columna aparte | ⏳ módulo 6 |
| RN-CON-02 | La tolerancia (hoy $1.000) es configuración. Una diferencia dentro de tolerancia se muestra "conciliado con diferencia de $X", no como cuadrado | Configuración + vista | ⏳ |
| RN-CON-03 | Un giro por vehículo y mes de servicio | UNIQUE (vehículo, mes_servicio) | ⏳ |
| RN-CON-04 | Lo que informa la transportadora (neto, saldo, giro) se guarda tal cual como evidencia; lo que se calcula es la comparación contra nuestro registro | Separar dato informado y dato calculado | ⏳ |
| RN-CON-05 | Un pago externo se registra explícitamente; no se asume movimiento de caja | Tipo de pago | ⏳ · ❓ |
