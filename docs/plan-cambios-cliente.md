# Plan · Cambios pedidos por el cliente (2026-12-29)

Quien lidera el proyecto los pidió y autorizó empezar de inmediato. Una rama y un PR por etapa.

| Etapa | Qué | Qué había antes | Estado |
|---|---|---|---|
| A | Anticipo y fondo por día en el recibo, la semana a la vista y el acumulado del mes | Nada: estaban planeados para el Módulo 6 | Hecha |
| B | Directorio de talleres: datos de contacto, qué hizo cada uno y cuánto se le ha pagado | `proveedor.es_taller`, con nombre, NIT y teléfono, escondido en Configuración | Hecha |
| C1 | Fondo de emergencias: lo aportado y usado por cada bus y el valor global | Solo el aporte diario y el total del mes | Hecha |
| C2 | Tarjeta integral: subir el documento, leerlo, compararlo con los anticipos, saber cuánto falta por pagar y contarla como gasto | Nada | Hecha |
| E | Cierre de año y reporte anual interactivo, general y por bus | Cierre de cada mes y Resumen de seis meses | Pendiente |

## Decisiones

- **El anticipo y el fondo no son gastos** (RN-GAS-03). El gasto es la tarjeta integral. Contar los dos restaría la misma plata dos veces.
- **No entran en el cuadre del recibo:** en los recibos reales no aparecen; el propietario los separa después del neto.
- **Sí bajan lo que falta por recoger** del bus, porque salen del producido del día.
- El acumulado es por mes de servicio: los anticipos de octubre son para la tarjeta de octubre, que se paga en noviembre (RN-TIE-03).
- **El fondo es uno solo para la flota.** Se guarda aparte lo que cada bus aportó y lo que usó; un bus puede usar más de lo que puso mientras alcance el global.
- **Emergencia pagada con el fondo:** es gasto del bus lo que puso el fondo más lo que puso el propietario; lo que cubre la empresa, no. Se propone sacar el 50 %,
  configurable en Valores.
- **Lectura de la tarjeta sin servicio de IA:** el documento es una imagen; un lector gratuito que corre en el navegador acertó los 14 cobros de una tarjeta real.
  Reemplaza la etapa D. La tarjeta trae datos personales y así no se envía a terceros.
- Etapa C2: una persona siempre confirma el valor leído antes de guardarlo (RN-COM-06).
- Etapa E (plan aprobado el 2026-12-30, en dos partes):
  1. Informe anual: se puede abrir en cualquier momento; si faltan meses dice «parcial». La tarjeta integral y el fondo se muestran aparte.
  2. Cierre de año: cierra los meses que falten y luego el año; lee sus fotos, para que el reporte no cambie después.
     Un año con meses sin datos se puede cerrar con un motivo (antes se había pensado exigir los doce).
