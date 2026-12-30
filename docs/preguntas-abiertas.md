# Preguntas abiertas

Lo que falta confirmar. Cada una dice qué desbloquea. Las que están marcadas **[cliente]** deben preguntarse al cliente;
las demás las decide quien lidera el proyecto.

| ID | Pregunta | Desbloquea | Quién |
|---|---|---|---|
| P-01 | **Ejemplos anonimizados** de: comprobante mensual de la empresa, tarjeta integral (PDF) y reporte de combustible. Indicar de qué transportadora es cada uno | Módulo 6 (lectores de archivos) | [cliente] |
| P-02 | ¿Los otros propietarios están afiliados a las mismas transportadoras y usan el mismo proveedor de combustible (Biomax)? ¿Los formatos son iguales entre transportadoras? ¿Cómo se obtiene el reporte de combustible (portal, correo, lo envía la empresa) y en qué formato (Excel, CSV, PDF)? | Si el módulo 6 se vende a todos | [cliente] |
| P-03 | Un **mes real** que el cliente considere correctamente liquidado, con pasajeros, gastos, ACPM y el resultado esperado | Módulo 5 (caso de oro, RN-LIQ-08). *2026-12-21: octubre no sirve (recibos incompletos); se necesita un mes con todos los recibos en papel, los cargos mensuales y lo que le quedó al propietario* | [cliente] |
| P-04 | ¿Quién ingresa los datos diarios? **RESUELTA (2026-12-21): el propietario o el administrador.** | Módulo 2 | — |
| P-05 | ¿Un conductor puede estar asignado a **dos vehículos a la vez**? Si no, se agrega una restricción (ver comentario en la migración de asignaciones) | RN-OPE-06 | [cliente] |
| P-06 | Acceso de conductores sin correo: ¿código por SMS/WhatsApp o cédula + PIN? **En pausa** mientras los conductores no tengan acceso (depende de P-04) | Inicio de sesión del conductor | quien lidera |
| P-07 | Lista definitiva de **categorías de gasto**. Base44 usa ACPM, Conductor, Alistadas, Varios, Mantenimiento, Otros | Módulo 3 | [cliente] |
| P-08 | Comisión del conductor. **RESUELTA para Transportes Medellín (2026-12-21): un valor fijo por viaje, pagado cada día.** Falta saber si `comision_tramos` de Base44 se usa en otra empresa | Módulo 5 | [cliente] |
| P-09 | ¿La cuenta de **WhatsApp Business** (Meta) está realmente activa y las plantillas aprobadas, o el código quedó sin usar? | Canal de alertas futuro | [cliente] |
| P-10 | Qué significa `fecha_corte` = 2026-10-01 y desde cuándo hay que exigir datos de fondo | RN-TIE-05 | [cliente] |
| P-11 | ¿Cuál generación de cada entidad está viva? (filas y fecha del último registro de cada una en Base44) **RESUELTA (2026-12-30): ver «Qué está vivo» en `mapeo-base44.md`.** | Estrategia de migración | quien lidera |
| P-12 | **Titularidad:** ¿de quién será la cuenta de GitHub, Supabase y el hosting? Cambiarla después es posible pero incómodo | Antes de crear los proyectos de producción | [cliente] |
| P-13 | ¿Los otros propietarios pagarán suscripción? Define cuándo se necesita plan de pago de Supabase y el módulo de cobro | Módulo 7 | [cliente] |
| P-14 | Un pago externo (hecho por la transportadora): ¿se registra un movimiento de caja o solo una aplicación contra la tarjeta? | RN-CON-05 | [cliente] |
| P-15 | Tratamiento de datos personales de conductores (cédula, salario, seguridad social): ¿hay política de privacidad y autorización de los conductores (Ley 1581 de 2012)? | Antes de usar datos reales | [cliente] |
| P-16 | ¿Dos conductores el mismo día en el mismo bus? **RESUELTA (2026-12-22): en Transportes Medellín, uno por día.** | — | — |
| P-17 | **No bloquea (2026-12-22): el dato se registra como lo informan; el detalle del chip es una función futura.** El ACPM se compra con **el chip**, un saldo que se recarga; debería anotarse siempre en el recibo (según quien lidera, 2026-12-22). **Falta confirmar:** ¿con qué plata se recarga el chip, y el valor del recibo es la recarga o lo tanqueado? ¿Hay un reporte de consumos del chip? Los recibos sin ACPM cuadran sin él: ese día no salió del producido | Completar el ACPM que falta; saldo del chip (Módulo 6) | [cliente] |
| P-18 | **No bloquea (2026-12-22): el valor se lo informan al cliente y solo se registra; calcularlo es una función futura.** **Devolución y reposición** por pasajeros: ¿cómo se calculan, cada cuánto y quién las asume? Los recibos vistos no muestran un umbral diario fijo. Mientras tanto se digitan | Automatizarlas | [cliente] |
| P-19 | ¿Qué es la **rifa**? ¿Cuándo no se cobra la **alistada**? | Módulo 3 | [cliente] |
| P-20 | ¿Quién recibe el **neto** cada día? **APLAZADA (2026-12-22): no se registra; tampoco se registraba en Base44.** Posible función futura | — | — |
| P-21 | ¿Cómo se llama la **otra transportadora** donde el cliente tiene buses y cómo es su recibo? | Registrar esos buses con sus comprobaciones | [cliente] |
| P-22 | ¿Qué «varios» de Base44 son en realidad **préstamos**, a quién y cuáles se devolvieron? | Módulo 5 y migración | [cliente] |
| P-23 | ¿Qué mantenimientos controla y **cada cuánto** toca cada uno, en kilómetros o en tiempo (aceite, frenos, llantas)? Mientras tanto se escribe a mano al registrar cada servicio | Módulo 3, etapa C (no la frena) | [cliente] |
| P-24 | ¿Qué **documentos** controla de cada bus y de cada conductor, cuáles son obligatorios, quién los renueva (él o la transportadora) y con cuántos días de anticipación quiere enterarse? | Módulo 4, etapa A (no la frena: la lista se edita) | [cliente] |
| P-25 | ¿Quiere avisos por **correo** y quién los recibe? Necesita un dominio propio | Módulo 4, etapas C y D | [cliente] |
| P-26 | Para decir «el bus me dejó esto», ¿resta algo más que los gastos: **cuota del crédito** del bus, un ahorro para reparaciones, su propio sueldo? | Módulo 5 (no frena la etapa A, pero puede cambiar el resultado) | [cliente] |
| P-27 | Cuando alguien **devuelve un préstamo**, ¿esa plata se anota en el recibo como algo que suma, o llega aparte? Hoy el abono se registra aparte; si además se anotara en el recibo, contaría como ingreso del bus | Módulo 5 (no frena la etapa B) | [cliente] |
| P-28 | **RESUELTA (2026-12-29): una por bus; hay un ejemplo real, fuera del repositorio.** **Foto de una tarjeta integral real** (con los datos personales tapados). ¿Llega una por bus o una por toda la flota, y qué cobros trae? | Cambios del cliente, etapas C y D | [cliente] |
| P-29 | **RESUELTA (2026-12-29): pasa al mes siguiente.** Si los anticipos de un mes **superan** el valor de la tarjeta, ¿lo que sobra pasa al mes siguiente o se devuelve? | Etapa C (RN-APA-04) | [cliente] |
| P-30 | **RESUELTA (2026-12-29): es un gasto variable, no fijo. El fondo es para emergencias y paga cerca de la mitad.** Lo que cobra la tarjeta (administración, seguros...), ¿ya lo registra como gasto o gasto fijo? Si es así, la tarjeta no debe crear otro. Y el **fondo**, ¿para qué se usa y cómo se anota cuando se gasta? | Etapa C y retiros del fondo | [cliente] |
| P-31 | ¿Un bus puede **usar más del fondo** de lo que ha aportado? Hoy se permite mientras alcance el fondo global | Fondo (RN-FON-04) | [cliente] |
| P-32 | ¿Quién paga el **otro 50 %** de una emergencia, la empresa o el propietario? Hoy se indica en cada una | Fondo (RN-FON-03) | [cliente] |
| P-33 | La tarjeta cobra **«Nómina conductor»** y los recibos ya descuentan el sueldo diario. ¿Es un pago aparte o el mismo? Si es el mismo, contar los dos baja la utilidad | Tarjeta integral, utilidad del mes | [cliente] |
| P-34 | «**Reposición al promedio**»: ¿es plata que se **devolvió** (gasto) o que se **recibió**? Los recibos de octubre dicen que se devolvió; Base44 la marca al revés | Carga definitiva de Base44 | [cliente] |
| P-35 | ¿Los **préstamos** de Base44 son de los buses, de los conductores o personales? | Carga definitiva de Base44 | [cliente] |
| P-36 | ¿Para qué fueron los **traslados de julio** del 301 y los **abonos de octubre** que no están en los recibos? El detalle está en el informe del ensayo | Carga definitiva de Base44 | [cliente] |
