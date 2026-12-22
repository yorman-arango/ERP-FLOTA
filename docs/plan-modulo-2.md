# Plan · Módulo 2: registro diario y combustible

Estado: **aprobado el 2026-12-21.** Etapas A a D publicadas el 2026-12-22; la E se aplazó.

## Objetivo

El propietario o el administrador pasa el recibo diario de cada bus a la app en menos de un minuto. La app dice al
instante si el recibo cuadra y muestra, por mes, qué días están bien, cuáles hay que revisar y cuáles no tienen datos.

**Requisito previo:** fusionar el PR del Módulo 1.

## Qué cambia frente a la hoja de ruta

| Antes | Ahora | Motivo |
|---|---|---|
| El conductor registra desde su celular | Registra el propietario o el administrador | Así trabaja hoy el cliente en Base44 |
| Todo queda «pendiente» hasta confirmarlo | Se guarda, y queda «por revisar» solo si no cuadra | Quien digita es quien confirmaría |
| La transportadora aparece en el Módulo 6 | Aparece aquí | Alistada, varios y pago por viaje dependen de la empresa |
| Tanqueo con foto obligatoria | Foto del recibo, opcional | El dato sale del recibo de la empresa |

## Base de datos

Todas las tablas siguen el patrón de `docs/02` (RLS, claves compuestas, auditoría). El rol conductor no tiene acceso.

### Configuración
- **`transportadora`**: catálogo global de solo lectura. Empieza con Transportes Medellín.
- **`afiliacion`**: vehículo + transportadora + fechas, sin traslapes por vehículo. Un bus puede cambiar de empresa.
- **`parametro_operativo`**: organización + transportadora + clave + valor + `vigente_desde`. Cada valor rige hasta el
  siguiente cambio (más simple que un rango: no puede haber traslapes ni huecos).
  Claves iniciales: `pasaje`, `alistada`, `tolerancia_cuadre`.
- **`asignacion.valor_por_viaje`**: columna nueva. Si cambia el valor, se termina la asignación y se crea otra.
- **`concepto`**: catálogo por organización (ACPM no va aquí). Iniciales: sueldo, alistada, varios, repuestos y
  reparaciones, lavado, rifa, devolución, reposición, otro. El Módulo 3 lo usa como base de `categoria_gasto`.

Un bus sin afiliación también se puede registrar: solo se comprueba el neto, no el pasaje. Así no se supone cómo
trabajan las demás empresas.

### Operación
- **`registro_diario`**: una fila por bus y `fecha_servicio`. Estado (`trabajo` / `no_trabajo`), conductor, pasajeros, viajes,
  **total y neto tal como los trae el recibo**, origen (`recibo` / `base44`), foto opcional, observaciones, datos de
  anulación y de diferencia aceptada.
- **`registro_diario_linea`**: concepto, valor, sentido (`descuento` / `adicion`) y detalle. Sin límite de líneas.
  La devolución es un descuento; la reposición, una adición.
- **`carga_combustible`**: valor, galones y km opcionales, y **`pagado_con`** (`producido` / `otro_medio`). Solo lo pagado con el
  producido baja el neto del recibo, pero todo cuenta como gasto del bus.
- **`recoleccion`**: bus, `fecha_caja` y valor recogido.

Los gastos del recibo viven **solo** en `registro_diario_linea`. El Módulo 3 los sumará a los demás con una vista, sin copiarlos.

### Cálculo (nunca en la pantalla)
- `calcular_registro_diario(...)`: única función que calcula el neto y las comprobaciones. La usan la vista previa del formulario y las consultas.
- `guardar_registro_diario(...)`: guarda recibo, líneas y combustible en una sola transacción.
- `mes_operacion(vehiculo, mes)`: un renglón por día del calendario, con su estado.
- `saldo_por_recoger(vehiculo)`: netos entregados menos recolecciones.

## Reglas nuevas (cada una con su prueba)

| ID | Regla |
|---|---|
| RN-OPE-07 | Neto calculado = total − descuentos + adiciones − ACPM pagado con el producido. Se compara con el neto del recibo |
| RN-OPE-08 | Total esperado = pasajeros × pasaje vigente. Se compara con el total del recibo |
| RN-OPE-09 | Sueldo esperado = viajes × valor por viaje vigente. Debe coincidir exacto |
| RN-OPE-10 | Una diferencia dentro de la tolerancia (inicial: $999, por los redondeos a miles) cuadra. Si la supera, el recibo se guarda «por revisar» |
| RN-OPE-11 | Se puede aceptar una diferencia con motivo. Si después cambia el recibo, la aceptación se pierde |
| RN-OPE-12 | Un día «no trabajó» no admite pasajeros, viajes, dinero, líneas ni combustible |
| RN-OPE-13 | «Sin dato» es distinto de «no trabajó»: un día sin registro se muestra como faltante |
| RN-OPE-14 | No se registran fechas futuras |
| RN-OPE-15 | Los valores prellenados (alistada, conductor) son sugerencias; manda el recibo |
| RN-OPE-16 | Un día trabajado sin ACPM se avisa como incompleto, aunque cuadre *(agregada en la etapa B)* |

Ajustes a reglas existentes: RN-OPE-01 pasa a contar solo registros no anulados; RN-OPE-04 queda en pausa mientras los
conductores no tengan acceso; RN-OPE-05 se mantiene.

## Pantallas

1. **Mes del bus.** Calendario con cada día en cuadra / por revisar / no trabajó / sin dato, y los totales del mes.
   Si hay días sin dato o por revisar, el total dice «provisional».
2. **Recibo del día.** Campos en el mismo orden del recibo; conductor y alistada prellenados; «agregar concepto»; botón
   «No trabajó». Mientras se digita muestra «Cuadra» o «Faltan $25.000 por explicar». Al guardar pasa al día siguiente.
3. **Empresa y valores.** Afiliación del bus y valores vigentes con su historial.
4. **Recolecciones.** Registrar lo recogido y ver el saldo por recoger.

## Etapas (una rama y un PR cada una)

- [x] **A · Configuración:** actualizar `docs/`; transportadora, afiliación, parámetros, conceptos, valor por viaje; pantalla 3.
- [x] **B · Registro diario, base de datos:** tablas, funciones, RLS y pruebas.
- [x] **C · Registro diario, pantallas:** pantallas 1 y 2. **Demostración al cliente.**
- [x] **D · Recolecciones:** tabla, saldo y pantalla 4.
- [ ] **E · Foto del recibo (aplazada, no es prioridad):** bucket privado, compresión en el celular.

## Terminado cuando

- Pasan las pruebas de base de datos, incluidas las de aislamiento, con valores **ficticios** (no van datos reales al repositorio).
- El mes de octubre anonimizado, guardado fuera del repositorio, da: 21 días que cuadran, 7 por revisar
  (2, 7, 9, 13, 14, 15 y 16) y 3 sin trabajar.
- Digitar un recibo normal desde el celular toma menos de un minuto.
- El cliente registra una semana real sin ayuda.

## Fuera de este módulo

Lectura automática de la foto (OCR), acceso de conductores, importación de Biomax, préstamos, regla automática de
devoluciones, liquidación y cierre del mes, y funcionamiento sin conexión.

## Decisiones aprobadas

| # | Decisión | Se aprobó |
|---|---|---|
| 1 | ¿Quién registra? | Solo propietario y administrador |
| 2 | ¿Dos conductores el mismo día? | Uno por día por ahora. Si el cliente dice que pasa, se resuelve **antes de la etapa B** |
| 3 | ¿Un recibo que no cuadra se puede guardar? | Sí, marcado «por revisar» |
| 4 | ¿Incluir recolecciones y foto en este módulo? | Sí, al final; se pueden aplazar sin afectar lo demás |

## Preguntas al cliente

Respondidas el 2026-12-22 (ver P-16 y P-17):
1. Un solo conductor por bus y día.
2. El ACPM se compra con el chip y debería anotarse siempre. Falta confirmar cómo se recarga.

No bloquean:
3. ¿Cómo se calculan la devolución y la reposición, y quién las asume?
4. ¿Qué es la «rifa»? ¿Cuándo no se cobra la alistada?
5. ¿Quién recibe el neto cada día? ¿Descuenta algo?
6. ¿Cómo se llama la otra transportadora y cómo es su recibo?
