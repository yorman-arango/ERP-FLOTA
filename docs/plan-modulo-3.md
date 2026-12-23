# Plan · Módulo 3: gastos, facturas y talleres

Estado: **aprobado el 2026-12-22**, con las cinco decisiones del final. Etapas A y B programadas; faltan C y D.

## Objetivo

Saber cuánto costó cada bus en el mes, con cada gasto contado **una sola vez**, y qué facturas se deben. Los gastos que ya
vienen en el recibo diario no se vuelven a digitar.

## La idea central: el valor vive en un solo lugar

| Dónde nace el gasto | Dónde queda su valor | ¿Se digita otra vez? |
|---|---|---|
| Recibo diario (sueldo, alistada, varios, repuestos...) | `registro_diario_linea` | No |
| ACPM | `carga_combustible` | No |
| Todo lo demás (seguro, llantas, taller, administración...) | `gasto` | Se registra aquí |

- Una **factura** no tiene valor propio: agrupa uno o varios gastos, y su total es la suma de ellos.
- Un **abono** no es un gasto: solo dice cuánto se ha pagado de la factura.
- Un **servicio de taller** tampoco repite el valor: apunta al gasto o a la línea del recibo que lo pagó.

*Ejemplo ficticio.* Un repuesto cuesta $200.000; $50.000 se pagaron con el recibo del día y el resto queda debiendo. La factura
agrupa la línea del recibo ($50.000) y un gasto nuevo ($150.000). Total $200.000, pagado $50.000, saldo $150.000. Al pagar
el resto en dos abonos, el saldo llega a cero y el gasto del bus sigue siendo $200.000.

## Qué cambia frente a la hoja de ruta

| Antes | Ahora | Motivo |
|---|---|---|
| Un gasto por factura (`gasto.factura_id` único) | Una factura puede tener varios gastos | Una sola factura puede cubrir varios buses o categorías |
| `taller` como tabla aparte | Un taller es un proveedor marcado como taller | Evita escribir dos veces nombre, NIT y teléfono |
| Reglas automáticas para alistada y varios | No hacen falta | Ya vienen en el recibo |
| Gastos recurrentes creados solos | La app los propone y una persona los confirma | Un gasto que aparece solo es difícil de detectar si está mal |
| Bandeja de captura con lectura automática (OCR) | Se aplaza, junto con las fotos | Necesita un servicio con costo y guardar archivos |

## Base de datos

Las tablas siguen el patrón de `docs/02` (RLS, claves compuestas, auditoría y prueba de aislamiento). El conductor no tiene acceso.

- **`categoria_gasto`**: catálogo editable por organización. Iniciales, las de Base44: ACPM, Conductor, Alistadas, Varios,
  Mantenimiento y Otros; se agregan Seguros e impuestos, y Administración.
- **`concepto.categoria_id`**: columna nueva que dice en qué categoría cae cada concepto del recibo.
- **`proveedor`**: nombre, NIT, teléfono, si es taller, activo. El NIT no se repite.
- **`gasto`**: bus (vacío = gasto general), categoría, proveedor opcional, valor, `fecha_servicio`, `fecha_caja` si se pagó de una vez,
  factura opcional, detalle y datos de anulación.
- **`factura`**: proveedor, número, fecha y vencimiento. Única por proveedor y número.
- **`registro_diario_linea.factura_id`**: la factura de una línea del recibo. *(Al programar reemplazó a la tabla
  `factura_linea_recibo`: con una columna, una línea no puede estar en dos facturas.)*
- **`pago`** y **`aplicacion_pago`**: un pago se puede repartir entre varias facturas; su total es la suma de lo que aplica.
- **`servicio_taller`**: bus, taller, fecha, kilometraje, trabajo realizado, próximo cambio por km o por fecha, y su gasto o línea del recibo.
- **`gasto_fijo`**: concepto, bus, categoría, valor, día del mes y vigencia.

### Cálculo (nunca en la pantalla)
- `gastos_mes(vehiculo, mes)`: total por categoría, sumando recibos, ACPM y gastos.
- Vista `gasto_detalle`: todos los gastos de cualquier origen, con un enlace a donde se registraron.
- Vista `factura_detalle`: total, pagado, saldo y estado (pendiente, abonada, pagada, vencida).

## Reglas nuevas (cada una con su prueba)

| ID | Regla |
|---|---|
| RN-GAS-02 | *(se ajusta)* Conciliar una factura es **enlazar** gastos o líneas del recibo que ya existen, nunca crear otro gasto |
| RN-GAS-10 | El ACPM no se registra como `gasto`: solo en el recibo diario |
| RN-GAS-11 | Un gasto cuenta en el mes de su `fecha_servicio`, aunque se pague después |
| RN-GAS-12 | Un gasto sin bus es general: se muestra aparte y **no se reparte** entre los buses |
| RN-GAS-13 | Si hay un gasto o línea de recibo del mismo bus, con igual valor y fecha cercana, la app avisa de un posible repetido; no lo impide |
| RN-GAS-14 | La devolución a la empresa cuenta como gasto. La reposición es un ingreso aparte, no un gasto negativo |
| RN-GAS-15 | Un gasto fijo se confirma una sola vez por mes |
| RN-FAC-05 | No se puede abonar más que el saldo de la factura |
| RN-FAC-06 | No se anula un gasto ni una línea del recibo con abonos encima sin deshacer antes esos abonos |
| RN-FAC-07 | Una factura no se repite para el mismo proveedor y número |

## Pantallas

1. **Gastos del mes.** Por bus: total por categoría y lista de gastos. Los del recibo se ven, pero se corrigen en el recibo.
2. **Registrar gasto.** Bus, categoría, valor, fecha, proveedor y «ya lo pagué» o «queda debiendo».
3. **Facturas.** Pendientes y vencidas primero; registrar un abono; enlazar un gasto que ya existe.
4. **Proveedores y talleres.** Con el historial de servicios de cada bus.
5. **Gastos fijos.** Los del mes que faltan por confirmar.

## Etapas (una rama y un PR cada una)

- [x] **A · Gastos:** categorías, proveedores, gastos y gastos del mes; pantallas 1 y 2.
- [x] **B · Facturas y abonos:** facturas, pagos, enlazar; pantalla 3.
- [ ] **C · Talleres:** servicios y próximos mantenimientos; pantalla 4.
- [ ] **D · Gastos fijos del mes:** pantalla 5.

La etapa A ya sirve sola: se puede publicar y mostrar al cliente antes de seguir.

## Terminado cuando

- Una factura pagada en dos abonos queda con saldo correcto y un solo gasto.
- Un repuesto pagado con el recibo y con factura enlazada se cuenta una vez.
- El total del mes coincide con la suma de recibos, ACPM y gastos en un mes de prueba con valores **ficticios**.
- Pasan todas las pruebas de base de datos, incluidas las de aislamiento.

## Fuera de este módulo

Foto del recibo y de facturas, lectura automática (OCR), importar las facturas viejas de Base44 (cuando se tenga la exportación),
alertas por correo (Módulo 4), préstamos y utilidad del mes (Módulo 5), tarjeta integral, giros y fondo (Módulo 6).

## Decisiones aprobadas (2026-12-22)

| # | Decisión | Respuesta |
|---|---|---|
| 1 | ¿Un gasto cuenta en el mes en que ocurrió o en el que se pagó? | En el que ocurrió; el pago lleva su propia fecha |
| 2 | ¿Los gastos generales se reparten entre los buses? | No: se muestran aparte |
| 3 | ¿Los gastos fijos se crean solos? | No: la app los propone y se confirman |
| 4 | ¿Se aplazan las fotos y la lectura automática de facturas? | Sí |
| 5 | ¿Cómo cuentan la devolución y la reposición? | Devolución como gasto; reposición como ingreso aparte |

## Preguntas al cliente (ninguna frena la etapa A)

1. ¿Qué categorías de gasto usa y cuáles faltan? (P-07; la lista se puede editar en la app)
2. ¿Qué gastos fijos paga cada mes por bus, de cuánto y a quién?
3. ¿Qué es la «rifa»? (P-19; mientras tanto va en Otros)
4. ¿Tiene facturas que cubran varios buses?
