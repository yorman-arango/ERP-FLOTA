# Plan · Módulo 5: liquidación mensual

Estado: **pendiente de aprobación** (2026-12-23). Hay seis decisiones al final, cada una con una recomendación.

## Objetivo

Responder **cuánto dejó cada bus en el mes**, con una sola cifra que salga igual en todas las pantallas, y poder cerrar el mes para que
esa cifra no cambie después.

## La idea central: lo que dejó el bus no es la plata que se recogió

| | Utilidad (lo que dejó) | Plata recogida |
|---|---|---|
| Un repuesto fiado | Resta en el mes en que se hizo | Resta cuando se paga |
| Un préstamo al conductor | **No** resta: lo debe devolver | Resta al entregarlo |
| El neto que aún no se recoge | Ya cuenta | Todavía no |

La liquidación muestra la **utilidad**. La plata por recoger y las deudas ya tienen su pantalla (Recogidas y Facturas).

*Ejemplo ficticio.* En el mes, un bus produce 10.000.000 y recibe 200.000 de reposición. Los gastos suman 7.000.000: conductor, ACPM, alistadas y
otros del recibo, más el seguro y un repuesto fiado. Utilidad: 10.000.000 + 200.000 − 7.000.000 = **3.200.000**. Si dentro de «varios» había un
préstamo de 300.000 al conductor, no era gasto: la utilidad es 3.500.000 y el conductor debe 300.000.

## Qué cambia frente a la hoja de ruta

| Antes | Ahora | Motivo |
|---|---|---|
| Tabla `liquidacion_mensual` | No existe: la liquidación se calcula al consultarla. Solo se guarda la foto al cerrar | Regla 2: no se guardan valores calculados |
| Pago de comisiones | No se hace por ahora | En Transportes Medellín se paga por viaje, cada día, y ya sale del recibo (P-08) |
| El caso de oro va primero | Va al final | Falta el mes completo (P-03). El motor se prueba antes con datos ficticios calculados a mano |

## Base de datos

### Motor
- **`liquidacion_mes(organización, mes)`**: una fila por bus y una de gastos generales, con producido, reposiciones, gastos por categoría y utilidad.
  Usa `gasto_detalle` y el registro diario; no vuelve a sumar nada por otro camino. Es el único lugar donde se calcula la utilidad.
- Dice si el mes está completo y qué falta: días sin dato, recibos por revisar, días sin ACPM y gastos fijos sin confirmar.
- La **diferencia entre el neto del recibo y el calculado** se muestra aparte, para que se vea y no se esconda en la utilidad.

### Préstamos
- **`prestamo`**: a quién (un conductor, un bus propio o un tercero) y detalle.
- **`movimiento_prestamo`**: entrega o abono, valor, `fecha_caja` y anulación. El saldo se calcula; un abono no puede superar lo que se debe.
- Un movimiento puede **enlazar una línea del recibo**: ese «varios» deja de contar como gasto y pasa a ser préstamo, sin borrar el recibo.

### Cierre
- **`cierre_periodo`**: mes de toda la organización, foto de los totales por bus, versión del motor, quién y cuándo; y al reabrir, quién y por qué.
  Cada cierre es una fila nueva: la foto anterior se conserva.
- Un mes cerrado no admite crear, corregir ni anular nada que cambie su utilidad: recibos, tanqueos, gastos y enlaces a préstamos.
  Pagar una factura vieja o recoger el neto sí se puede, porque no la cambian.

## Reglas (cada una con su prueba)

| ID | Regla |
|---|---|
| RN-LIQ-01 a 04 y 08 | Como están en `docs/03` |
| RN-OPE-03 | Un periodo cerrado no admite escrituras |
| RN-GAS-08 | Un préstamo no es un gasto |
| RN-LIQ-06 | *(se ajusta)* El préstamo se entrega y se abona con movimientos explícitos; ninguno cambia la utilidad |
| RN-LIQ-09 | Utilidad = producido + reposiciones − gastos con `fecha_servicio` en el mes, pagados o no |
| RN-LIQ-10 | La suma de los buses más los gastos generales da exactamente el total de la flota |
| RN-LIQ-11 | Los gastos generales se muestran aparte; no se reparten entre los buses (RN-GAS-12) |
| RN-LIQ-12 | Un mes incompleto se muestra como provisional y dice qué falta; cerrarlo así exige un motivo |
| RN-LIQ-13 | No se cierra el mes actual ni uno futuro |
| RN-LIQ-14 | Si el motor cambia, un mes cerrado sigue mostrando su foto |

## Pantallas

1. **Liquidación.** Por mes: total de la flota y utilidad de cada bus. Al abrir un bus: producido, gastos por categoría y utilidad; cada cifra
   lleva a sus registros. Al lado, el mes anterior.
2. **Préstamos.** Quién debe y cuánto, entregas, abonos e historial. Desde el recibo, «esto fue un préstamo».
3. **Cerrar mes**, dentro de Liquidación: qué falta, confirmar, y reabrir con motivo.

## Etapas (una rama y un PR cada una)

- [ ] **A · Utilidad del mes:** el motor y la pantalla 1.
- [ ] **B · Préstamos:** pantalla 2 y enlace desde el recibo.
- [ ] **C · Cierre del mes:** foto, bloqueo y reapertura.
- [ ] **D · Caso de oro:** el mes real del cliente como prueba. **Necesita P-03**; las otras tres no.

El caso de oro se guarda en el repositorio **sin datos reales**: valores cambiados con la misma forma. El mes verdadero se comprueba fuera del repositorio.

## Terminado cuando

- El mes de referencia da exactamente el resultado del cliente.
- Un mes cerrado no se mueve al intentar editar un dato viejo.
- Gastos, Registro diario y Liquidación muestran las mismas cifras para el mismo mes.
- Pasan todas las pruebas de base de datos, incluidas las de aislamiento.

## Fuera de este módulo

Comparación con lo que reporta la transportadora, tarjeta integral, giros y fondo (Módulo 6); comisiones por pasajeros o tramos; reparto de
utilidades entre socios; impuestos; intereses de préstamos; envío del resultado por correo o WhatsApp; y traer los cierres de Base44.

## Decisiones por aprobar

| # | Decisión | Recomendación |
|---|---|---|
| 1 | ¿Un gasto fiado resta en el mes en que se hizo o cuando se paga? | **En el mes en que se hizo**, como ya funciona Gastos |
| 2 | ¿Los gastos generales se reparten entre los buses? | **No**: aparte. Repartirlos exige una regla que el cliente no ha dado |
| 3 | ¿Se cierra bus por bus o toda la flota junta? | **Toda la flota**: más simple, y los gastos generales no son de ningún bus |
| 4 | ¿Se puede cerrar un mes incompleto? | **Sí, con motivo**; si no, un solo recibo perdido impediría cerrar |
| 5 | ¿Quién cierra y reabre? | **Solo el propietario**. El administrador ve la liquidación y prepara los datos |
| 6 | ¿El enlace de un «varios» a un préstamo se hace a mano? | **Sí**: la app no puede adivinar cuál era préstamo (P-22) |

## Preguntas al cliente

1. El mes real bien liquidado, con todos los recibos, los cargos mensuales y lo que le quedó (P-03). **Frena solo la etapa D.**
2. ¿Qué «varios» fueron préstamos, a quién y cuáles se devolvieron? (P-22). No frena.
3. Para decir «el bus me dejó esto», ¿resta algo más, como la **cuota del crédito** del bus, un ahorro para reparaciones o su propio sueldo? (P-26).
   No frena la etapa A, pero puede cambiar el resultado: conviene preguntarlo ya.
