# Preguntas abiertas

Lo que falta confirmar. Cada una dice qué desbloquea. Las que están marcadas **[cliente]** deben preguntarse al cliente;
las demás las decide quien lidera el proyecto.

| ID | Pregunta | Desbloquea | Quién |
|---|---|---|---|
| P-01 | **Ejemplos anonimizados** de: comprobante mensual de la empresa, tarjeta integral (PDF) y reporte de combustible. Indicar de qué transportadora es cada uno | Módulo 6 (lectores de archivos) | [cliente] |
| P-02 | ¿Los otros propietarios están afiliados a las mismas transportadoras y usan el mismo proveedor de combustible (Biomax)? ¿Los formatos son iguales entre transportadoras? ¿Cómo se obtiene el reporte de combustible (portal, correo, lo envía la empresa) y en qué formato (Excel, CSV, PDF)? | Si el módulo 6 se vende a todos | [cliente] |
| P-03 | Un **mes real** que el cliente considere correctamente liquidado, con pasajeros, gastos, ACPM y el resultado esperado | Módulo 5 (caso de oro, RN-LIQ-08) | [cliente] |
| P-04 | ¿Quién ingresa los datos diarios: conductores, despachador o administrador? ¿Los conductores tienen celular con datos? **Provisional (2026-12-09): lo ingresa el propietario; los conductores son solo datos.** Confirmar con el cliente **antes del Módulo 2** | Módulo 2 y estado "pendiente" (RN-OPE-04) | [cliente] |
| P-05 | ¿Un conductor puede estar asignado a **dos vehículos a la vez**? Si no, se agrega una restricción (ver comentario en la migración de asignaciones) | RN-OPE-06 | [cliente] |
| P-06 | Acceso de conductores sin correo: ¿código por SMS/WhatsApp o cédula + PIN? **En pausa** mientras los conductores no tengan acceso (depende de P-04) | Inicio de sesión del conductor | quien lidera |
| P-07 | Lista definitiva de **categorías de gasto**. Base44 usa ACPM, Conductor, Alistadas, Varios, Mantenimiento, Otros | Módulo 3 | [cliente] |
| P-08 | Estructura exacta de las **comisiones por tramos** (`comision_tramos_conductor1/2` en Base44): ¿por número de pasajeros? ¿por viajes? ¿cómo se reparte entre dos conductores? | Módulo 5; hoy `asignacion.comision_tramos` es `jsonb` sin estructura | [cliente] |
| P-09 | ¿La cuenta de **WhatsApp Business** (Meta) está realmente activa y las plantillas aprobadas, o el código quedó sin usar? | Canal de alertas futuro | [cliente] |
| P-10 | Qué significa `fecha_corte` = 2026-10-01 y desde cuándo hay que exigir datos de fondo | RN-TIE-05 | [cliente] |
| P-11 | ¿Cuál generación de cada entidad está viva? (filas y fecha del último registro de cada una en Base44) | Estrategia de migración | quien lidera |
| P-12 | **Titularidad:** ¿de quién será la cuenta de GitHub, Supabase y el hosting? Cambiarla después es posible pero incómodo | Antes de crear los proyectos de producción | [cliente] |
| P-13 | ¿Los otros propietarios pagarán suscripción? Define cuándo se necesita plan de pago de Supabase y el módulo de cobro | Módulo 7 | [cliente] |
| P-14 | Un pago externo (hecho por la transportadora): ¿se registra un movimiento de caja o solo una aplicación contra la tarjeta? | RN-CON-05 | [cliente] |
| P-15 | Tratamiento de datos personales de conductores (cédula, salario, seguridad social): ¿hay política de privacidad y autorización de los conductores (Ley 1581 de 2012)? | Antes de usar datos reales | [cliente] |
