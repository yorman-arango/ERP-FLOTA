# Plan · Módulo 4: documentos y alertas

Estado: **aprobado para las etapas A y B** (2026-12-23), con las recomendaciones de las decisiones 1 a 3 y 5. C y D esperan el dominio y que el
cliente quiera el correo.

## Objetivo

Que ningún documento se venza sin que alguien lo sepa a tiempo, y que lo pendiente de toda la flota se vea en un solo lugar.

## La idea central: ver y avisar son cosas distintas

| | Pantalla «Pendientes» | Correo |
|---|---|---|
| Cuándo | Cada vez que alguien entra | Una vez al día, aunque nadie entre |
| De dónde sale | Se calcula al consultar; no guarda nada | Guarda qué se avisó, para no repetirlo |
| Si algo falla | No depende de ningún proceso | Al día siguiente se pone al día |
| Qué necesita | Nada externo | Un servicio de correo y un dominio propio |

Por eso la pantalla va primero: sirve sola y no tiene costo.

*Ejemplo ficticio.* El SOAT de un bus vence el 30 de marzo. Desde el 28 de febrero aparece en Pendientes. El correo lo menciona
a los 30, 15, 7, 3 y 1 días, el mismo día y al vencerse: siete veces, no todos los días. Si el proceso no corre el 15 de marzo,
el aviso de 15 días sale el 16. Al registrar el SOAT nuevo, deja de avisar por el anterior.

## Qué cambia frente a la hoja de ruta

| Antes | Ahora | Motivo |
|---|---|---|
| La app muestra las alertas guardadas | La app calcula lo pendiente al consultar; las alertas guardadas son solo para el correo | Un aviso guardado puede quedar viejo; lo calculado siempre es cierto |
| Alertas de documentos y facturas | También mantenimientos y gastos fijos | Ya se calculan en el Módulo 3; solo falta reunirlos |
| Un correo por alerta | Un correo al día con todo lo nuevo | Con varios buses serían muchos correos y se dejarían de leer |
| Umbrales fijos en la regla | Los mismos, como valores iniciales de cada organización | Regla 10: nada configurable fijo en el código |

## Base de datos

Las tablas siguen el patrón de `docs/02` (RLS, claves compuestas, auditoría y prueba de aislamiento).

### Documentos
- **`tipo_documento`**: nombre, si es de un bus o de un conductor, si es obligatorio y activo. Se puede editar.
  Iniciales para buses: SOAT, revisión técnico-mecánica, tarjeta de operación, y pólizas de responsabilidad civil contractual y
  extracontractual. Para conductores: licencia de conducción. **La lista la confirma el cliente (P-24).**
- **`documento`**: tipo, bus o conductor (uno de los dos), número opcional, quién lo expide, desde cuándo, hasta cuándo y datos de anulación.
  **Una fila por versión**: renovar agrega una, no cambia la anterior. *(Reemplaza a `documento_vehiculo` del diseño inicial, para que
  quepan los conductores.)*
- **`documento_vigente`** (vista): la versión que vence más tarde de cada tipo, con sus días restantes y su estado: al día, por vencer, vencido o
  **falta** (obligatorio que nunca se registró).

### Avisos
- **`umbral_alerta`**: por organización y clase de aviso, cuántos días antes.
- **`alerta`**: una por documento o factura y umbral (única). Nunca se repite.
- **`destinatario_alerta`**: qué miembros de la organización reciben el correo. Solo propietarios y administradores activos.
- **`entrega_alerta`**: a quién, por qué canal, estado, intentos y último error. WhatsApp sería otro canal, sin cambiar lo demás.

### Cálculo y proceso diario
- Vista **`pendiente`**: reúne documentos, facturas por vencer, mantenimientos y gastos fijos, sin copiarlos.
- **`generar_alertas(organización, fecha)`**: crea las que falten hasta esa fecha. Correrla dos veces no duplica.
- `pg_cron` la llama cada hora; para cada organización actúa una vez al día, después de la hora configurada en **su** zona horaria.
- Una función de Supabase (Edge Function) toma las entregas pendientes y envía el correo.

## Reglas (cada una con su prueba)

| ID | Regla |
|---|---|
| RN-ALE-01 | *(se ajusta)* Una sola alerta por documento o factura y umbral. Los umbrales se configuran; iniciales: documentos 30, 15, 7, 3, 1 y 0 días, y vencido; facturas 7, 3, 1 y 0, y vencida |
| RN-ALE-02 | *(se ajusta)* Si el proceso falla uno o varios días, al volver crea las que faltaron. El correo menciona cada documento una vez, con su estado de hoy |
| RN-ALE-03 a 08 | Como están en `docs/03` |
| RN-ALE-09 | Renovar un documento agrega una versión; la anterior queda en el historial y deja de avisar |
| RN-ALE-10 | Un documento obligatorio sin registrar aparece como «falta», no como «al día» |
| RN-ALE-11 | Un bus o un conductor inactivo no genera avisos |
| RN-ALE-12 | Al registrar un documento con el vencimiento ya cercano, se crea solo el aviso de su estado actual, no los anteriores |
| RN-ALE-13 | Quien pierde el acceso a la organización deja de recibir correos |

## Pantallas

1. **Documentos.** Por bus y por conductor: qué tiene, cuándo vence y qué falta. Registrar, renovar, anular e historial.
2. **Pendientes.** Lo vencido primero, luego lo próximo; cada fila lleva a donde se resuelve. Sería la pantalla inicial.
3. **Configuración.** Tipos de documento, días de aviso, hora del correo y quién lo recibe.

## Etapas (una rama y un PR cada una)

- [x] **A · Documentos:** tipos, documentos, renovación e historial; pantalla 1.
- [ ] **B · Pendientes:** la vista que reúne todo; pantalla 2.
- [ ] **C · Alertas diarias:** umbrales, generación sin repetir y puesta al día. Todavía sin enviar nada.
- [ ] **D · Correo:** destinatarios, envío, reintentos y pantalla 3 completa.

A y B sirven solas y no necesitan nada externo. **C y D solo valen la pena si se quiere el correo**: se puede parar en B y mostrarle al cliente.

## Lo que necesita la etapa D (verificado el 2026-12-23; repetir la revisión al empezarla)

- **Un dominio propio** (tiene costo anual). También hace falta para invitar a personas reales (`README.md` §7).
- **Un servicio de correo.** Resend tiene un plan gratis de 100 correos al día y 3.000 al mes, con un dominio. Hay que crear la cuenta.
- **La clave del correo se guarda en Supabase**, nunca en el repositorio ni en la app.
- **Supabase gratis pausa el proyecto** cuando tiene poca actividad durante 7 días. En pausa no se debe contar con los avisos. Para un cliente que
  dependa del correo se necesita el plan de pago.

## Terminado cuando

- Un documento por vencer aparece en Pendientes sin que nadie haga nada, y desaparece al renovarlo.
- Simular la caída del proceso uno o varios días no pierde ninguna alerta, y correrlo dos veces no repite ninguna.
- Sin clave de correo o sin destinatario, la entrega queda «pendiente de configuración» y no insiste cada día.
- Pasan todas las pruebas de base de datos, incluidas las de aislamiento.

## Fuera de este módulo

WhatsApp (P-09), foto o PDF del documento, lectura automática, acceso de conductores (P-06), consulta al RUNT e importar los documentos de Base44
(cuando se tenga la exportación; son pocos y se pueden digitar).

## Decisiones por aprobar

| # | Decisión | Recomendación |
|---|---|---|
| 1 | ¿Se incluyen documentos de conductores, como la licencia? | **Sí**, solo tipo, número y vencimiento. Es dato personal: lo ven propietario y administrador (P-15) |
| 2 | ¿Se guarda la foto o el PDF? | **No por ahora**, igual que la foto del recibo. Se agrega después sin rehacer nada |
| 3 | ¿Pendientes es la pantalla inicial, en vez de Registro diario? | **Sí** |
| 4 | ¿El correo es uno al día con todo lo nuevo? | **Sí**, a las 7:00 a. m. y solo si hay algo nuevo |
| 5 | ¿Se hacen ya las etapas C y D? | **Primero A y B**; C y D cuando haya dominio y el cliente confirme que quiere el correo |

## Preguntas al cliente (ninguna frena la etapa A)

1. ¿Qué documentos controla de cada bus y de cada conductor, y cuáles son obligatorios? (P-24)
2. ¿Con cuántos días de anticipación quiere enterarse? (P-24)
3. ¿Quiere el aviso por correo, y quién lo debe recibir? (P-25)
4. ¿Qué documentos renueva la transportadora y cuáles él? (P-24)
