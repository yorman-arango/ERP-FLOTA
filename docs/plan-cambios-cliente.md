# Plan · Cambios pedidos por el cliente (2026-12-29)

Quien lidera el proyecto los pidió y autorizó empezar de inmediato. Una rama y un PR por etapa.

| Etapa | Qué | Qué había antes | Estado |
|---|---|---|---|
| A | Anticipo y fondo por día en el recibo, la semana a la vista y el acumulado del mes | Nada: estaban planeados para el Módulo 6 | Hecha |
| B | Directorio de talleres: datos de contacto, qué hizo cada uno y cuánto se le ha pagado | `proveedor.es_taller`, con nombre, NIT y teléfono, escondido en Configuración | Pendiente |
| C | Tarjeta integral: valor, foto y comparación con los anticipos para saber cuánto falta por pagar | Nada | Espera un recibo real y P-28 a P-30 |
| D | Leer el valor de la foto automáticamente | Nada | Después de C. Necesita elegir y pagar un servicio de lectura |
| E | Cierre de año y reporte anual interactivo, general y por bus | Cierre de cada mes y Resumen de seis meses | Pendiente |

## Decisiones

- **El anticipo y el fondo no son gastos** (RN-GAS-03). El gasto es la tarjeta integral. Contar los dos restaría la misma plata dos veces.
- **No entran en el cuadre del recibo:** en los recibos reales no aparecen; el propietario los separa después del neto.
- **Sí bajan lo que falta por recoger** del bus, porque salen del producido del día.
- El acumulado es por mes de servicio: los anticipos de octubre son para la tarjeta de octubre, que se paga en noviembre (RN-TIE-03).
- Etapa D: una persona siempre confirma el valor leído antes de guardarlo (RN-COM-06).
- Etapa E: el cierre de año exige los doce meses cerrados y lee sus fotos, para que el reporte no cambie después.
