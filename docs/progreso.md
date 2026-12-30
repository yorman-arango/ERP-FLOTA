# Progreso

Actualizar al final de cada sesión: qué quedó hecho, qué quedó a medias y qué decisiones se tomaron.
Es la memoria del proyecto entre sesiones.

## Estado al 2026-12-30 (ensayo): Carga de Base44 (rama `carga-base44`)

Sale de `copia-base44`. **Ensayo hecho en el computador; no se cargó nada en el ERP publicado.** Falta aplicar una migración (`README.md` §28).

### Hecho
- La copia real ya se corrió y cuadró en cantidades. `convertir.mjs` la traduce al ERP, `cargar.sql` la carga y `comparar.mjs` la compara.
- 24 meses de los buses 301 y 318 cuadran al peso. El informe queda junto a la copia, fuera del repositorio.
- Los días de Base44 pueden no tener conductor, viajes ni neto (RN-OPE-17); el formulario del recibo tampoco los exige.
- **783 comprobaciones** de base de datos pasan en local (13 nuevas) y 71 unitarias. Los 7 errores puestos a propósito se detectan.

### Decisiones
- Manda el recibo del día. Los anticipos salen de «abono administración» desde octubre de 2026; antes, esas palabras se cargan como gasto.
- «Reposición al promedio» se carga como devolución (gasto): así aparece descontada en los recibos reales de octubre.
- Una factura cuyo gasto ya está en un día se enlaza a él; no se cuenta dos veces. Un pago de tarjeta entra solo si coincide exacto.
- No se cargan: el bus de giro neto, conductores (no tienen cédula), préstamos y pagos sin explicación. Todo queda en la lista del informe.

### Siguiente paso
Revisar el informe con el cliente (P-34 a P-36), conseguir las tarjetas que faltan y crear el proyecto de producción.

## Estado al 2026-12-30 (noche): Copia de Base44 (rama `copia-base44`)

La etapa E quedó fusionada y publicada (PR 26 y 27). Empieza la migración de los datos viejos.

### Hecho
- `herramientas/base44/`: copia de solo lectura de las tablas del ERP viejo, con sus archivos, y un resumen que compara cantidades.
  No copia Tiendas, Salud ni claves guardadas. Probada con la herramienta real de Base44 contra un servidor simulado.

### Siguiente paso
Correrla con la app real, revisar `resumen.md` (responde P-11: cuál generación está viva) y presentar el plan de carga por partes.
Antes de la carga definitiva: crear el proyecto de Supabase de producción.

## Estado al 2026-12-30 (después): Cierre del año (rama `cierre-anio`)

**Fase:** etapa E de `docs/plan-cambios-cliente.md`, parte 2, lista y probada en local. Sale de `informe-anual`: se fusiona después de ella.
**Faltan aplicar las dos migraciones** (`README.md` §25 y §26). Con esto queda construido todo lo que pidió el cliente el 2026-12-29.

### Hecho
- «Cierre del año», al final del Informe anual: dice qué meses están cerrados, listos o incompletos, y con un clic cierra los que falten y el año.
- Con el año cerrado ningún mes se reabre sin reabrir antes el año. La historia conserva cada cierre.
- **770 comprobaciones** de base de datos pasan en local (28 nuevas), más 70 pruebas unitarias. Las 15 reglas rotas a propósito se detectan.

### Siguiente paso
Probar con la cuenta real. Respuestas del cliente a P-31, P-32 y P-33: la nómina de la tarjeta se debe resolver antes de cerrar un año real.

## Estado al 2026-12-30: Informe anual (rama `informe-anual`)

**Fase:** etapa E de `docs/plan-cambios-cliente.md`, parte 1, lista y probada en local. El fondo y la tarjeta integral ya están en `main`, publicados y con
sus migraciones aplicadas. **Falta aplicar la migración del informe** (`README.md` §25).

### Hecho
- Pantalla Informe anual (`/informe`, en Inicio): el año de la flota o de un bus. Al tocar un mes o un bus, todo el informe se enfoca en él.
- Dice qué meses no tienen datos o están por completar, y se guarda en PDF con la opción de imprimir del equipo.
- 28 comprobaciones nuevas de base de datos y 4 pruebas unitarias. Las 15 reglas rotas a propósito se detectan.

### Decisiones
- Un mes sin datos no es un mes en cero (RN-LIQ-15). El mes en curso suma, pero no se promedia ni se compara.
- Antes de cerrar un año real hay que resolver la nómina de la tarjeta integral (preguntas abiertas): cambia la utilidad.

## Estado al 2026-12-29 (final del día): Tarjeta integral (rama `tarjeta-integral`)

**Fase:** etapa C2 de `docs/plan-cambios-cliente.md`, lista y probada en local. Sale de `fondo-emergencias`: se fusiona después de ella.
**Falta aplicar su migración** (`README.md` §24).

### Hecho
- Pantalla Tarjeta integral (`/tarjetas`, en Dinero): cuánto falta por pagar en total y por bus, y a qué bus le falta la tarjeta.
- Subir el PDF o la foto: la app lee placa, periodo, cobros y total en el mismo equipo; se revisa al lado del documento y solo se guarda si suma.
- Registrar el pago, y marcar qué cobros ya están en los recibos.
- **714 comprobaciones** de base de datos pasan en local (42 nuevas), más 66 pruebas unitarias. Las 20 reglas rotas a propósito se detectan.
- Lectura probada con la tarjeta real (14 cobros, suma exacta), una ficticia y una «foto» simulada. **No se ha probado con una foto real de celular.**

### Decisiones
- Lo que sobra solo se arrastra si está la tarjeta del mes anterior: sin ella no se sabe cuánto sobró.
- El número de la tarjeta no siempre se lee; es opcional.

### Siguiente paso
Respuestas del cliente a P-31, P-32 y P-33. Después, etapa E: cierre de año e informe anual.

## Estado al 2026-12-29 (noche): Fondo de emergencias (rama `fondo-emergencias`)

**Fase:** anticipos y talleres están en `main`, publicados y con sus migraciones aplicadas. El fondo está listo y probado en local.
**Falta aplicar su migración** (`README.md` §23).

### Hecho
- Pantalla Fondo (`/fondo`, en Dinero): cuánto hay, cuánto aportó, usó y le queda a cada bus, saldo inicial y emergencias.
- **672 comprobaciones** de base de datos pasan en local (32 nuevas), más 59 pruebas unitarias. De 14 reglas rotas a propósito se detectan 11; en las otras 3
  (revisión del rol en tres funciones) otra protección impide igual el acceso.

### Siguiente paso
Tarjeta integral (etapa C2 de `docs/plan-cambios-cliente.md`).

## Estado al 2026-12-29 (después): Directorio de talleres (rama `directorio-talleres`)

**Fase:** etapa B de `docs/plan-cambios-cliente.md`, lista y probada en local. Sale de la rama `anticipos-y-fondo`: se fusiona después de ella.
**Falta aplicar su migración** (`README.md` §22).

### Hecho
- Pantalla Talleres (`/talleres`, en Flota): directorio con buscador, botón para llamar, lo gastado, lo que se debe y los servicios de cada uno.
- La pantalla que se llamaba Taller ahora es Mantenimiento; su ruta `/taller` no cambió.
- **640 comprobaciones** de base de datos pasan en local (12 nuevas, que detectan 7 reglas rotas a propósito), más 58 pruebas unitarias.

### Decisiones
- No se creó otra tabla: un taller es un proveedor. Los que ya se crearon al registrar servicios aparecen solos.
- Lo que hace cada taller es texto, no un catálogo.

## Estado al 2026-12-29: Anticipo y fondo (rama `anticipos-y-fondo`)

**Fase:** el Resumen y el estilo Grafito están en `main`, publicados y con sus migraciones aplicadas. Empezaron los cambios que pidió el
cliente (`docs/plan-cambios-cliente.md`). La etapa A está lista y probada en local. **Falta aplicar su migración** (`README.md` §21) antes de fusionar.

### Hecho
- Recibo diario: campos «Anticipo tarjeta integral» y «Fondo», y arriba la semana del bus con lo de los días anteriores.
- Pantalla Anticipos (`/anticipos`, en Dinero): acumulado del mes, total y por bus.
- Recogidas descuenta lo que se separó.
- **628 comprobaciones** de base de datos pasan en local (24 nuevas, que detectan 18 reglas rotas a propósito), más 57 pruebas unitarias.

### Decisiones
- Ver «Decisiones» en el plan. La versión del motor de liquidación no sube: el resultado del mes no cambia.
- Lo que separa un recibo de un mes cerrado no se puede cambiar: hay que reabrir el mes.

### Siguiente paso
1. Aplicar README §21 y fusionar.
2. Conseguir la foto de una tarjeta integral (P-28) para la etapa C.
3. Pendiente menor: Inicio no muestra las reposiciones, así que producido − gastos puede no dar lo que dejó la flota.

## Estado al 2026-12-24: Estilo «Grafito» en toda la app (rama `estilo-b-grafito`)

**Fase:** rediseño visual listo y probado en local contra una imitación de Supabase, con datos ficticios. **No cambia la base de datos**: no hay
migraciones ni reglas nuevas. Falta recorrerlo en la app publicada con un usuario real.

### Hecho
- Estilo elegido por el dueño del proyecto (opción B): menú grafito, contenido claro y naranja solo para señalar. Colores como variables en `estilos.css`.
- Menú en cinco grupos (`componentes/secciones.ts`): lateral en computador; inferior y con pestañas en celular. Las rutas no cambiaron.
- Pantalla nueva Inicio (`/inicio`): resultado del mes, tira de días por bus y pendientes principales.
- Componentes nuevos: `Cifras`, `Icono`, `Marca`. Los íconos reemplazan los emojis.
- Listas alineadas en columnas en pantallas anchas. «Vencido» va en rojo, distinto de «Por vencer» y «Falta».
- Fuente IBM Plex Sans dentro del proyecto (`src/fuentes/`, licencia OFL), sin librerías nuevas. Ícono de la app nuevo.

### Decisiones
- La pantalla inicial pasó de Pendientes a Inicio. Pendientes sigue en el menú.
- Inicio no calcula dinero: usa `liquidacion_mes()`, `saldo_por_recoger` y `mes_operacion()`. Los días se piden solo para los seis buses a la vista.
- El nombre «Flota» y el símbolo son provisionales.

### Siguiente paso
1. Recorrer la app con el cliente y fusionar.
2. Pendiente de la revisión de UX: avisar antes de salir sin guardar, confirmar lo guardado y pasar al siguiente bus desde el recibo.

## Estado al 2026-12-23 (antes): Resumen con gráficas (rama `resumen-graficas`)

**Fase:** el Módulo 5 (A, B y C) está en `main`, publicado y con sus migraciones aplicadas. El Resumen, que pidió el dueño del proyecto como
adicional, está listo y probado en local, con la pantalla recorrida contra una imitación de Supabase. **Falta aplicar su migración en el
Supabase de pruebas** (`README.md` §20) antes de fusionar.

### Hecho
- Pantalla Resumen (`/resumen`), segunda en el menú: resultado del mes, últimos seis meses, lo que dejó cada bus y en qué se gastó.
- Migración `20261227180000_resumen.sql`: `resumen_meses()` y `resumen_categorias()`. No crea tablas ni cambia datos.
- La misma migración **acelera las cuentas del mes**. Con 30 buses y seis meses de recibos, en la base local: Liquidación pasó de 7 segundos a
  cerca de 1, y la consulta de los seis meses de 45 a entre 4 y 7. No se ha medido en Supabase.
- **604 comprobaciones** de base de datos pasan en local (21 nuevas, que detectan 24 reglas rotas a propósito), más 49 pruebas unitarias,
  lint y compilación.

### Decisiones
- El Resumen no calcula: usa `liquidacion_mes()` y `liquidacion_categorias()`. Un mes cerrado sale con su foto.
- Abre en el último mes terminado. La pantalla inicial sigue siendo Pendientes.
- Con muchos buses salen los cinco que más dejaron y todos los que perdieron.
- Barras hechas con CSS, sin librería de gráficas.
- `mes_de()` y `cuadre_registro()` quedaron sin `set search_path` a propósito, por velocidad. No son `security definer`.
- La versión del motor no sube: las cuentas dan lo mismo.
- Para filtrar un mes en SQL, usar un rango de `fecha_servicio`; `mes_de(fecha_servicio) = …` recorre todos los años.

### Siguiente paso
1. Aplicar README §20 y fusionar.
2. Plan para salir a producción (entorno, respaldos y datos de Base44).
3. Etapa D del Módulo 5: necesita el mes real completo del cliente (P-03).

## Estado al 2026-12-23 (antes): Módulo 5, etapa C · Cierre del mes (rama `modulo-5c-cierre`)

**Fase:** en `main`, publicada y con su migración aplicada.

### Hecho
- Migración `20261227120000_cierre_periodo.sql`: cierre, foto, reapertura y bloqueo de los meses cerrados.
- Liquidación: «Cierre del mes» (cerrar, reabrir con motivo, cierres anteriores). Registro diario, recibo, Gastos y Gastos fijos avisan
  cuando el mes está cerrado.
- **583 comprobaciones** de base de datos pasan en local (58 nuevas, que detectan las 38 reglas rotas a propósito), más 41 pruebas unitarias,
  lint y compilación.

### Decisiones
- `liquidacion_mes()` pasó a llamarse `liquidacion_calculada()` sin cambios; la nueva `liquidacion_mes()` devuelve la foto o el cálculo.
- De un gasto de un mes cerrado se puede cambiar el pago, la factura, el proveedor y el detalle. Del recibo, nada.
- Un gasto fijo que quedó sin confirmar deja de salir en Pendientes al cerrar, y vuelve a salir si se reabre.
- Si se cambia la categoría de un concepto, Liquidación conserva la división por categorías del mes cerrado, pero Gastos la muestra con la
  categoría nueva. Los totales no cambian.
- Quien escribe y quien cierra se esperan con un bloqueo por mes. Dos personas a la vez **no se probó**: la base local solo admite una conexión.

### Siguiente paso
1. Aplicar README §19 y fusionar.
2. Etapa D (caso de oro): necesita el mes real completo del cliente (P-03).
3. Recorrer las pantallas nuevas en la app publicada con un usuario real.

## Estado al 2026-12-23 (antes): Módulo 5, etapa B · Préstamos (rama `modulo-5b-prestamos`)

**Fase:** Módulo 4 (A y B) y Módulo 5 (A) están en `main` y publicados, con sus migraciones aplicadas. La etapa B está lista y probada en
local, con las pantallas recorridas contra una imitación de Supabase. **Falta aplicar su migración en el Supabase de pruebas**
(`README.md` §18) antes de fusionar.

### Hecho
- Migración `20261226180000_prestamos.sql`: préstamos, entregas, abonos y marca de una línea del recibo como préstamo.
- Pantalla Préstamos (`/prestamos`) y, dentro del recibo, «Una parte de este recibo fue un préstamo».
- **525 comprobaciones** de base de datos pasan en local (43 nuevas, que detectan 25 reglas rotas a propósito), más 41 pruebas unitarias,
  lint y compilación.

### Decisiones
- Se puede marcar solo una parte del «varios»: el resto sigue siendo gasto.
- Lo marcado no cambia por otro lado: para corregir el recibo, primero se anula la entrega en el préstamo.
- Un abono no se enlaza a un recibo. Falta saber si el cliente lo anota ahí (P-27).
- Quitar `security_invoker` solo a `movimiento_prestamo_detalle` no deja ver datos ajenos: la vista de la que lee también lo tiene.

### Siguiente paso
1. Aplicar README §18 y fusionar.
2. Etapa C: cierre del mes. La D espera el mes real del cliente (P-03).
3. Recorrer las pantallas nuevas en la app publicada con un usuario real.

## Estado al 2026-12-23 (antes): Módulo 5, etapa A · Utilidad del mes (rama `modulo-5a-liquidacion`)

**Fase:** plan del Módulo 5 aprobado. La etapa A está lista y probada en local, con la pantalla recorrida contra una imitación de Supabase.
**Faltan por aplicar tres migraciones en el Supabase de pruebas** (`README.md` §15, §16 y §17) antes de fusionar.
Las ramas van en cadena: 4A → 4B → plan del 5 → 5A.

### Hecho
- Migración `20261226120000_liquidacion.sql`: función `liquidacion_mes()`, el único lugar donde se calcula la utilidad. No crea tablas.
- Pantalla Liquidación (`/liquidacion`): toda la flota y cada bus, en qué se gastó, el mes anterior y qué falta para que la cifra sea definitiva.
- **482 comprobaciones** de base de datos pasan en local (21 nuevas, que detectan 12 reglas rotas a propósito), más 41 pruebas unitarias,
  lint y compilación.

### Decisiones
- El motor usa `resumen_mes_operacion()` y `gasto_detalle`: las pruebas comparan sus cifras con Registro diario y Gastos.
- El mes en curso siempre es provisional, aunque no falte nada.
- Un bus inactivo aparece solo en los meses en que tuvo movimiento.

### Siguiente paso
1. Aplicar las tres migraciones y fusionar en orden.
2. Etapa B: préstamos. Etapa C: cierre del mes. La D espera el mes real del cliente (P-03).
3. Preguntar al cliente si resta algo más, como la cuota del crédito (P-26).

## Estado al 2026-12-23 (antes): Módulo 4, etapas A y B (ramas `modulo-4a-documentos` y `modulo-4b-pendientes`)

**Fase:** las dos etapas están listas y probadas en local, con las pantallas recorridas contra una imitación de Supabase.
**Falta aplicar sus dos migraciones en el Supabase de pruebas** (`README.md` §15 y §16) antes de fusionar. La rama B sale de la A.

### Hecho
- A · `20261225120000_documentos.sql`: tipos de documento, documentos por versión y vista `documento_vigente`. Pantallas Documentos
  (`/documentos`) y tipos de documento en Configuración.
- B · `20261225180000_pendientes.sql`: vista `pendiente`. Pantalla Pendientes (`/pendientes`), que ahora es la inicial.
- **461 comprobaciones** de base de datos pasan en local (las 411 anteriores, 30 y 20). Las nuevas detectan 21 reglas rotas a propósito (15 y 6).
  También pasan 41 pruebas unitarias, lint y compilación.

### Decisiones
- Un documento sirve hasta el día en que vence, inclusive; igual que las facturas.
- Desde cuántos días antes se avisa es un valor de Configuración: 30 para documentos y 7 para facturas.
- Un documento opcional solo aparece cuando se registra.
- Una factura sin fecha de vencimiento no sale en Pendientes: se sigue viendo en Facturas.
- Quitar `security_invoker` solo a `pendiente` no deja ver datos ajenos: las vistas de las que lee también lo tienen.

### Siguiente paso
1. Aplicar README §15 y §16, y fusionar primero A y luego B.
2. Aprobar el plan del Módulo 5 (`docs/plan-modulo-5.md`).
3. Etapas C y D del Módulo 4 cuando haya dominio y el cliente quiera el correo.

## Estado al 2026-12-23 (antes): Módulo 3 publicado; Módulo 4 en plan

**Fase:** las cuatro etapas del Módulo 3 están en `main` y publicadas, con sus migraciones aplicadas; quien lidera informó que las pruebas
pasaron en Supabase. El plan del Módulo 4 (`docs/plan-modulo-4.md`) está **pendiente de aprobación**.

### Siguiente paso
1. Aprobar o corregir el plan del Módulo 4 y empezar su etapa A.
2. Recorrer con usuario real las pantallas del Módulo 3, digitar octubre y mostrar la app al cliente (pendiente del Módulo 2).

## Estado al 2026-12-23 (antes): Módulo 3, etapa D · Gastos fijos (rama `modulo-3d-gastos-fijos`)

**Fase:** las etapas A, B y C están en `main` y publicadas, con sus migraciones aplicadas. La etapa D, la última del Módulo 3, está lista y
probada en local, con las pantallas recorridas contra una imitación de Supabase. **Falta aplicar su migración en el Supabase de pruebas**
(`README.md` §14) antes de fusionar.

### Hecho
- Migración `20261224180000_gastos_fijos.sql`: gastos fijos, meses sin cobro, propuesta de cada mes y confirmación.
- Pantalla Gastos fijos (`/gastos/fijos`, desde Gastos): confirmar, enlazar uno ya registrado, marcar «no se cobró» y editar los que se repiten.
  Gastos avisa cuántos faltan por confirmar en el mes.
- **411 comprobaciones** de base de datos (83 + 50 + 49 + 47 + 45 + 31 + 61 + 45) pasan en local; las nuevas detectan 16 reglas rotas a propósito.
  También pasan 41 pruebas unitarias, lint y compilación.

### Decisiones
- El gasto recuerda de qué gasto fijo salió; el mes es el de su `fecha_servicio`, no se guarda aparte.
- Si ya se había registrado a mano o en una factura, se enlaza en vez de crear otro.
- Se agregó «Este mes no se cobró»: sin eso, el mes quedaría pendiente para siempre.
- Cambiar el valor de un gasto fijo no toca los meses confirmados. Solo se borra si nunca se usó; si no, se le pone un último mes.
- Solo hay frecuencia mensual. Lo que se paga una vez al año se registra como un gasto normal.

### Siguiente paso
1. Aplicar README §14 y fusionar. Con eso termina el Módulo 3.
2. Digitar octubre en la app y mostrarla al cliente (sigue pendiente del Módulo 2).
3. Plan del Módulo 4.

## Estado al 2026-12-23 (antes): Módulo 3, etapa C · Talleres (rama `modulo-3c-talleres`)

**Fase:** las etapas A y B están en `main` y publicadas, con sus migraciones aplicadas. La etapa C está lista y probada en local, con las
pantallas recorridas contra una imitación de Supabase. **Falta aplicar su migración en el Supabase de pruebas** (`README.md` §13) antes de fusionar.

### Hecho
- Migración `20261224120000_talleres.sql`: tipos de mantenimiento, lecturas de kilometraje, servicios y próximos mantenimientos.
- Pantallas: Taller (`/taller`), registrar, corregir y anular un servicio; en Configuración, tipos de mantenimiento y los dos avisos.
- **366 comprobaciones** de base de datos (83 + 50 + 49 + 47 + 31 + 61 + 45) pasan en local; las nuevas detectan 12 reglas rotas a propósito.
  También pasan 41 pruebas unitarias, lint y compilación.

### Decisiones
- El servicio no guarda su costo: apunta al gasto o a la línea del recibo. Dos trabajos pueden compartir un gasto y la pantalla lo dice.
- El kilometraje se escribe en Taller cuando se quiera; no se pide en el recibo diario. Manda el dato más reciente, no el mayor.
- Solo avisa el último servicio de cada tipo. Se avisa 15 días o 500 km antes; es un valor inicial, se cambia en Configuración.
- Los tipos nacen sin frecuencia: falta que el cliente diga cada cuánto toca cada uno (P-23).
- El catálogo de especialidades por taller de Base44 no se hizo: no está en el plan aprobado.

### Siguiente paso
1. Aplicar README §13 y fusionar.
2. Etapa D: gastos fijos del mes.
3. Digitar octubre en la app y mostrarla al cliente (sigue pendiente del Módulo 2).

## Estado al 2026-12-22 (antes): Módulo 3, etapa B · Facturas y abonos (rama `modulo-3b-facturas`)

**Fase:** la etapa A está en `main` y publicada, con su migración aplicada. La etapa B está lista y probada en local, con las pantallas
recorridas contra una imitación de Supabase. **Falta aplicar su migración en el Supabase de pruebas** (`README.md` §12) antes de fusionar.

### Hecho
- Migración `20261223180000_facturas.sql`: facturas, pagos, abonos, enlaces y lo que se debe.
- Pantallas: Facturas (`/facturas`), registrar y corregir, abonar (también varias a la vez), enlazar, sacar y anular.
- **321 comprobaciones** de base de datos (83 + 50 + 49 + 47 + 31 + 61) pasan en local; las nuevas detectan 17 reglas rotas a propósito.
  También pasan 41 pruebas unitarias, lint y compilación.

### Decisiones
- El enlace con el recibo es una columna de la línea, no una tabla aparte. El pago no guarda su total: es la suma de lo que aplica.
- Si una factura cubre varios buses y se abona una parte, el abono cubre primero el gasto más antiguo.
- Con abonos vigentes no se anula ni se saca nada de la factura: primero se anulan los abonos.
- Al anular una factura se elige qué pasa con sus gastos: anularlos también o dejarlos sin factura.
- Un gasto se puede deber sin factura; se ve en Facturas, «Gastos que se deben sin factura».

### Siguiente paso
1. Aplicar README §12 y fusionar.
2. Etapa C: talleres y servicios.
3. Digitar octubre en la app y mostrarla al cliente (sigue pendiente del Módulo 2).

## Estado al 2026-12-22 (antes): Módulo 3, etapa A · Gastos (rama `modulo-3a-gastos`)

**Fase:** plan del Módulo 3 aprobado. La etapa A está lista y probada en local, con las pantallas recorridas contra una imitación de
Supabase. **Falta aplicar su migración en el Supabase de pruebas** (`README.md` §11) antes de fusionar.

### Hecho
- Migración `20261223120000_gastos.sql`: categorías, proveedores, gastos, vista de todos los gastos y totales del mes.
- Pantallas: Gastos (`/gastos`), registrar, corregir y anular; en Configuración, categorías, proveedores y la categoría de cada concepto.
- **272 comprobaciones** de base de datos (83 + 50 + 47 + 31 + 61) pasan en local; las nuevas detectan 12 reglas rotas a propósito.
  También pasan 41 pruebas unitarias, lint y compilación.

### Decisiones
- Las cinco del plan. Además: si un gasto se debe, hay que decir a quién.
- Lo que viene en el recibo se corrige en el recibo; en Gastos solo se ve.
- Cambiar la categoría de un concepto reclasifica también los meses anteriores.
- Lavado empieza en Mantenimiento; devolución y rifa, en Otros. Todo se cambia en Configuración.

### Siguiente paso
1. Aplicar README §11 y fusionar.
2. Etapa B: facturas y abonos.
3. Digitar octubre en la app y mostrarla al cliente (sigue pendiente del Módulo 2).

## Estado al 2026-12-22 (antes): Módulo 2 publicado; Módulo 3 en plan

**Fase:** las etapas A a D del Módulo 2 están en `main` y publicadas; quien lidera aplicó la migración de la etapa D e informó que sus
pruebas pasaron. La etapa E (foto del recibo) se aplazó: no es prioridad. El plan del Módulo 3 (`docs/plan-modulo-3.md`) está **pendiente de aprobación**.

### Siguiente paso
1. Aprobar o corregir el plan del Módulo 3 y empezar su etapa A.
2. Digitar octubre en la app y mostrarla al cliente (sigue pendiente del Módulo 2).

## Estado al 2026-12-22 (antes): Módulo 2, etapa D (rama `modulo-2d-recogidas`)

**Fase:** las etapas A, B y C están en `main` y publicadas. La etapa D está lista y probada en local.
**Falta aplicar su migración en el Supabase de pruebas** (`README.md` §10) antes de fusionar.

### Hecho
- Migración `20261222180000_recolecciones.sql` y pantalla Recogidas: punto de partida, saldo por bus, registrar, anular e historial.
- **225 comprobaciones** de base de datos (83 + 50 + 61 + 31) pasan en local; las nuevas detectan 12 reglas rotas a propósito.

### Decisiones
- No se registra quién recibe ni quién recoge el neto. El chip y las reposiciones se anotan como los informan;
  automatizarlos queda como función futura (P-17, P-18 y P-20).
- El saldo usa el neto que dice el recibo, porque es la plata que se entregó.
- Cada bus empieza a contar desde una fecha con un saldo inicial.

### Siguiente paso
1. Aplicar README §10 y fusionar.
2. Digitar octubre y mostrar la app al cliente.
3. Decidir si se hace la etapa E (foto del recibo) o se pasa al Módulo 3.

## Estado al 2026-12-22 (antes): etapa C, pantallas (rama `modulo-2c-pantallas-registro`)

**Fase:** la migración de la etapa B ya está aplicada en el Supabase de pruebas. Las pantallas del registro diario están listas y
recorridas en local contra una imitación de Supabase. **Falta probarlas con el Supabase real** y mostrarlas al cliente.

### Hecho
- Registro diario (`/operacion`, ahora la pantalla de inicio): calendario del mes por bus, lista «Para revisar» y totales.
- Recibo (`/operacion/:bus/:fecha`): crear, corregir, aceptar una diferencia y anular; dice si cuadra mientras se digita.
- 38 pruebas unitarias, lint y compilación pasan. No hay migraciones nuevas.

### Decisiones
- El cuadre en vivo lo calcula la base de datos, no la pantalla.
- Solo propietario y administrador ven el registro diario; al conductor se le lleva a Vehículos.
- «Tomado de Base44» se marca en cada recibo.

### Siguiente paso
1. Fusionar los PR de las etapas B y C, en ese orden.
2. Digitar octubre en la app y mostrarla al cliente.
3. Etapa D: recolecciones del neto (falta la respuesta a P-20).

## Estado al 2026-12-22 (antes): etapa B, base de datos (rama `modulo-2b-registro-diario`)

**Fase:** base de datos del registro diario lista y probada en local. **Falta aplicar la migración en el Supabase de pruebas**
(`README.md` §9). Módulo 1 y etapa A ya están en `main` y publicados.

### Hecho
- Migración `20261222120000_registro_diario.sql`: recibo, conceptos, tanqueos, cuadre, aceptar diferencia, anular y mes del bus.
- **194 comprobaciones** de base de datos (83 + 50 + 61) pasan en un Postgres local. Las nuevas detectan 12 reglas rotas a propósito.
- Los recibos reales de octubre, guardados fuera del repositorio, dan lo que pedía el plan: 21 días cuadran, 7 por revisar
  y 3 sin trabajar. Además, 14 días trabajados quedan avisados por falta de ACPM.

### Decisiones
- Un conductor por bus y día (P-16).
- Un recibo sin ACPM puede cuadrar, pero se avisa que falta (RN-OPE-16). Lo pagado con el chip cuenta como gasto y no baja el neto.
- Los recibos solo se escriben por funciones: o se guarda todo, o nada.
- El bus y la fecha de un recibo no se editan: se anula y se crea otro.

### Siguiente paso
1. Aplicar README §9.
2. Etapa C: pantallas del mes y del recibo.
3. Preguntar al cliente cómo se recarga el chip (P-17).

## Estado al 2026-12-22 (antes): Módulo 2, **etapa A probada** ✅ (rama `modulo-2a-configuracion`)

**Fase:** migración aplicada en el Supabase de pruebas y recorrido probado por el usuario. La rama parte de la del
Módulo 1: se fusiona después del PR #3.

### Hecho
- Plan del Módulo 2 aprobado (`docs/plan-modulo-2.md`), a partir de los recibos diarios reales del cliente.
- Migración `20261221120000_transportadora_configuracion.sql`: `transportadora`, `afiliacion`, `parametro_operativo`,
  `concepto`, `asignacion.valor_por_viaje` y las funciones que resuelven el valor vigente en una fecha.
- Pantalla **Configuración** (empresa de cada bus, valores y conceptos) y campo «Valor por viaje» en asignaciones.
- **133 comprobaciones** de base de datos (83 + 50) pasan en un Postgres local (PGlite); las nuevas fallan al romper a
  propósito 8 reglas. Lint, 26 pruebas unitarias y compilación pasan.
- Pantalla recorrida en el navegador, en escritorio y tamaño celular, contra ese Postgres local con una API **imitada**.

### Decisiones
- Registran solo el propietario y el administrador. Un conductor por bus y día, por ahora (P-16).
- Un recibo que no cuadra se guarda «por revisar».
- Lo de Transportes Medellín es configuración: no se supone que otra empresa funcione igual.
- Un préstamo a otro bus no es un gasto (RN-GAS-08).
- Los valores llevan solo `vigente_desde`, en lugar del rango de fechas que decía el plan.
- Los recibos reales están **fuera del repositorio**; las pruebas usan valores ficticios.

### Siguiente paso
1. Fusionar el PR #3 y después el de la etapa A.
2. Preguntar al cliente **P-16** (dos conductores el mismo día) y **P-17** (ACPM que no sale en el recibo).
3. Con esas respuestas, etapa B: base de datos del registro diario.

## Estado al 2026-12-10: **Módulo 1 probado** ✅ (falta fusionar el PR #3)

**Fase:** Módulo 1 aplicado y probado en el Supabase de pruebas. Al fusionar el PR #3 queda cerrado.

### Hecho hoy
- Migraciones `20261209120000` y `20261209120100` aplicadas en el proyecto de pruebas; Edge Function `invitar-usuario`
  publicada; URLs de redirección configuradas.
- Recorrido completo probado por el usuario contra Supabase real: conductores, asignaciones, aviso de traslape,
  terminar asignación, invitación por correo y entrada del invitado.
- Ajustes tras las pruebas:
  - La app dice por qué falló el envío de una invitación (función no publicada, sesión rechazada o código HTTP).
  - La Edge Function acepta las claves antiguas (anon/service_role) y las nuevas (publishable/secret) de Supabase.

### Decisiones
- **«Verify JWT with legacy secret» va APAGADO** en `invitar-usuario`: el proyecto usa las claves nuevas y esa
  verificación rechaza sesiones válidas. La función valida al usuario por su cuenta (lee la invitación con su sesión y RLS).
- El nombre de una Edge Function se escribe **al crearla**: cambiarlo después en Settings no cambia su dirección.

### Siguiente paso
1. Fusionar el PR #3. Cloudflare publica `main` solo; probar la invitación también desde la URL pública.
2. Antes de invitar a personas reales: SMTP propio (p. ej. Resend) en Authentication → SMTP.
3. Preguntar al cliente **P-04** (quién registra la operación diaria) y **P-05** (conductor en dos buses a la vez).
4. Con esas respuestas, pedir el plan del **Módulo 2** (registro diario y combustible).

## Estado al 2026-12-09: Módulo 1 con el código terminado (rama `modulo-1-conductores-asignaciones`)

**Fase:** código, pruebas de BD y documentos listos; falta aplicarlo en el Supabase de pruebas y probarlo de punta a punta.

### Hecho
- **Decisión del día:** los conductores son **solo datos**; el propietario ingresa toda la información.
  Se confirma con el cliente antes del Módulo 2 (P-04). Detalle y cómo revertirlo: `docs/04-roles-y-permisos.md`.
- Migraciones nuevas (sin tocar las aplicadas):
  - `20261209120000_asignacion_detalle.sql`: vista con placa, conductor y estado calculado (vigente/programada/terminada).
  - `20261209120100_invitaciones.sql`: tabla `invitacion`, `aceptar_invitaciones()`, `renovar_invitacion()`,
    `miembros_organizacion()` paginada y la regla «siempre un propietario activo».
- Pruebas de BD: **83 comprobaciones** (37 + 46 nuevas). Pasan en un Postgres local (PGlite, con `auth` simulado) y
  fallan cuando se rompe a propósito una regla (vista sin `security_invoker`, política abierta, trigger quitado, CHECK quitado).
- Edge Function `supabase/functions/invitar-usuario` (envía el correo con la `service_role`; lee la invitación con el
  token del usuario, así que solo el propietario puede enviarla).
- Pantallas: Conductores (lista, ficha, inactivar con motivo), Asignaciones (lista general y secciones dentro del
  vehículo y del conductor; al traslapar dice con qué conductor y fechas choca), Miembros (invitar, reenviar, anular,
  cambiar rol, quitar acceso), Recuperar contraseña y Definir contraseña (destino de los enlaces). Menú por rol.
- `npm run lint`, `npm test` (25 pruebas) y `npm run build` pasan. Las pantallas públicas se revisaron en el navegador;
  las que requieren sesión **no** se han probado contra Supabase.

### A medias / sin verificar
- Nada aplicado aún en Supabase. Pasos en `README.md` §7 (migraciones, pruebas, Edge Function, URLs, longitud de contraseña).
- **No fusionar a `main` antes de aplicar las migraciones**: la app llama a `aceptar_invitaciones()` al ingresar.
- El correo incluido en Supabase solo envía al equipo del proyecto: para invitar a personas reales hace falta SMTP propio.

### Siguiente paso
1. Aplicar README §7 en el Supabase de pruebas y correr las pruebas de BD allí.
2. Recorrido: crear 2 conductores y 2 vehículos → asignar → forzar un traslape (debe nombrar al otro conductor) →
   terminar una asignación con fecha de fin → invitar un segundo correo tuyo como administrador → entrar por el enlace.
3. Si todo va bien: PR, vista previa en Cloudflare, fusionar y marcar el Módulo 1 terminado.
4. Preguntar al cliente P-04 (quién registra la operación diaria) y P-05 antes del Módulo 2.

### Decisiones
- Solo se invita como propietario o administrador (`invitacion_rol_permitido`); ampliar a conductor es una migración nueva.
- Las invitaciones vencen a los 7 días (`invitacion_vigencia()`), se anulan en lugar de borrarse y se aceptan solo
  con correo verificado. Si la persona ya tenía cuenta, no se envía correo: queda vinculada al ingresar.
- Quitar acceso = `membresia.activa = false`. La base impide dejar la organización sin propietario.
- El estado de una asignación no se guarda: lo calcula la vista con `hoy(org)` (RN-DAT-02, RN-TIE-06).
- Terminar una asignación es ponerle fecha de fin (y motivo opcional); no hay borrado desde la app.
- **P-05 no se implementó** (un conductor en dos buses a la vez): sigue abierta para el cliente. Además, las pruebas
  actuales tienen a un conductor como principal en un bus y relevo en otro, que podría ser un caso real.
- No se agregaron librerías. El Postgres local de prueba (PGlite) se usó fuera del repositorio.

## Estado al 2026-12-05: **Módulo 0 terminado** ✅

**Fase:** Módulo 0 cerrado. Siguiente: Módulo 1 (pantallas de conductores y asignaciones, alta por invitación).

### Hecho hoy
- Las 5 migraciones se aplicaron sin errores en el proyecto **de pruebas** de Supabase.
- `web/.env` apunta a ese proyecto (clave publicable). Recorrido probado en local contra Supabase real, todo correcto:
  ingresar → crear organización → crear vehículo → placa repetida rechazada → placa corta rechazada →
  inactivar sin motivo rechazado.
- PR #1 (https://github.com/yorman-arango/ERP-FLOTA/pull/1) fusionado a `main`. `gh` instalado y con sesión iniciada.
- Publicado en **https://erp-flota.yormanjob40k.workers.dev** (Cloudflare Workers, se publica solo al cambiar `main`).
  Variables `VITE_*` configuradas en Cloudflare como variables de compilación.
- Probado desde un celular Android: ingreso, organización «Transportes carrito» y su vehículo visibles;
  la app se instaló desde el menú de Chrome y abre bien desde el ícono.

### Siguiente paso
1. Confirmar en Supabase → Authentication → URL Configuration que la URL pública está como Site URL y en Redirect URLs
   (no bloquea hoy; sí las invitaciones y la recuperación de contraseña del Módulo 1).
2. Módulo 1: pedir un plan para pantallas de conductores y asignaciones y para el alta por invitación.
   Decidir antes P-06 (acceso de conductores sin correo) y, si se puede, P-05 (conductor en dos buses a la vez).
3. Opcional: botón «Instalar app» dentro de la app; en Android hoy solo se instala desde el menú ⋮ de Chrome.

### Decisiones
- **Decisión:** se publica como **Cloudflare Worker de archivos estáticos** en lugar de Cloudflare Pages, porque el
  panel ya no ofrece Pages al conectar un repositorio nuevo. Mismo costo (gratis), mismo resultado.
  Configuración en `web/wrangler.jsonc` (verificada con `wrangler deploy --dry-run`).
- `supabase/tests/aislamiento_y_reglas.sql` pasó sin errores en Supabase. Registro público desactivado.
  Con esto el Módulo 1 cumple "Aplicado y probado en el proyecto de pruebas de Supabase".

## Estado al 2026-12-04 (Módulo 0, rama `modulo-0-esqueleto`)

**Fase:** Módulo 0 con el código terminado; falta probarlo contra Supabase real y publicarlo.

### Hecho
- Proyecto `web/` (React 19 + Vite 8 + TypeScript, PWA con `vite-plugin-pwa`). Rutas: `/ingresar`,
  `/crear-organizacion`, `/vehiculos`, `/vehiculos/nuevo` y `/vehiculos/:id`.
- Capa de datos `web/src/lib/datos/`: sesión, organizaciones, vehículos y traducción de errores de Postgres a español.
  ESLint (`no-restricted-imports`) impide importar Supabase fuera de ella.
- Ingreso con correo y contraseña. Si el usuario no tiene organización, la app le pide crearla (pantalla
  dirigida a dueños de flota; los conductores llegarán por invitación en el Módulo 1).
- Vehículos: lista paginada de 25 en 25 con el total, crear y editar. Inactivar exige motivo y no hay borrado.
  Solo propietario y administrador ven los botones; la base de datos lo impone igual con RLS.
- Íconos provisionales (bus generado por `npm run iconos`), manifiesto y service worker.
- Verificado: `tsc`, `eslint` y 10 pruebas unitarias de traducción de errores pasan; `npm run build` compila;
  la pantalla de ingreso y la redirección sin sesión funcionan en el navegador (con un Supabase ficticio).

### A medias / sin verificar
- **No se ha probado contra un Supabase real** (ingreso, crear organización, crear o editar vehículos, mensajes
  de placa repetida). Sigue pendiente aplicar las migraciones en el proyecto de pruebas (pasos del 2026-12-02).
- El service worker no se pudo registrar en el navegador integrado de Claude (limitación de ese navegador;
  el archivo se sirve bien). Hay que confirmar la instalación en el celular.
- Cloudflare Pages: pasos escritos en `README.md` §6; falta hacerlos.

### Siguiente paso
1. Aplicar migraciones y pruebas en el Supabase de pruebas; desactivar registro público.
2. Crear un usuario en el panel, llenar `web/.env`, `npm run dev` y recorrer: ingresar → crear organización →
   crear vehículo → repetir placa (debe decir «Ya existe un vehículo con la placa …») → editar → inactivar sin motivo.
3. Publicar en Cloudflare Pages (README §6) y probar desde el celular. Con eso se cierra el Módulo 0.

### Decisiones tomadas
- Ingreso con correo y contraseña; los usuarios se crean en el panel de Supabase (sin registro público).
- Librerías: `@supabase/supabase-js`, `react-router-dom`, `vite-plugin-pwa`; en desarrollo `vitest` y ESLint.
  Sin librería de componentes ni TanStack Query; CSS propio.
- `tipos-bd.ts` escrito a mano (no había acceso a la CLI de Supabase). Reemplazar por `supabase gen types` cuando se pueda.
- `.env.example` se movió a `web/` (Vite lo busca ahí).
- Los vehículos no se borran desde la app: se inactivan con motivo.
- La organización activa se recuerda en el dispositivo y se olvida al salir. Solo hay selector si el usuario tiene más de una.
- `npm audit` marca 4 alertas moderadas solo en herramientas de compilación (glob/minimatch); en producción, 0.

## Estado al 2026-12-02

**Fase:** diseño terminado; construcción por empezar (Módulo 0).

### Hecho
- Diseño del modelo de datos a partir de las 55 entidades de Base44 (`docs/02`, `docs/mapeo-base44.md`).
- Reglas de negocio extraídas de los 18 flujos, con ID (`docs/03`).
- Migraciones del Módulo 1 (`supabase/migrations/`): organizaciones, membresía, auditoría, vehículos, conductores, asignaciones, RLS.
- Pruebas de aislamiento y reglas (`supabase/tests/aislamiento_y_reglas.sql`): 37 comprobaciones.

### Cómo se validó (importante)
Las migraciones y las pruebas se ejecutaron en un **Postgres 16 local con un esquema `auth` simulado**
(roles `anon` y `authenticated`, `auth.users` y `auth.uid()` mínimos). Pasaron las 37 comprobaciones desde una base limpia,
y se confirmó que las pruebas fallan cuando se rompe a propósito una regla (RLS apagada, restricción eliminada, etc.).

**Todavía NO se han aplicado en un proyecto real de Supabase.** Pueden aparecer diferencias (por ejemplo,
permisos por defecto de Supabase). Es el primer pendiente.

### A medias
- Nada.

### Siguiente paso
1. Crear el proyecto de **pruebas** en Supabase y aplicar las migraciones en orden.
2. Correr `supabase/tests/aislamiento_y_reglas.sql` en ese proyecto de pruebas y corregir lo que difiera.
3. Desactivar el registro público de usuarios en Supabase Auth.
4. Empezar el Módulo 0 (`docs/05-hoja-de-ruta.md`): pedir primero un **plan** a Claude Code y aprobarlo.

### Decisiones tomadas
- Stack: React + Vite + TypeScript (PWA), Supabase, Cloudflare Pages. No Next.js, no Vercel en plan gratuito (uso no comercial).
- Multi-organización y RLS desde el día uno, aunque hoy haya una sola organización.
- Reglas en la base de datos (UNIQUE, CHECK, FK compuestas, exclusión), no en las pantallas.
- Dinero en pesos enteros. Totales calculados en el servidor.
- Conductor con mínimo privilegio: ve solo su vehículo vigente; no ve asignaciones, salarios ni auditoría.

### Preguntas abiertas
Ver `docs/preguntas-abiertas.md`. Las que bloquean: P-01 y P-02 (Módulo 6), P-03 y P-08 (Módulo 5).
