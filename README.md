# ERP de flota de buses

Paquete inicial del proyecto: documentos de diseño, migraciones SQL del Módulo 1 y pruebas.
Para entender el proyecto empieza por `CLAUDE.md` y `docs/progreso.md`.

```
erp-flota/
├── CLAUDE.md                      Memoria del proyecto para Claude Code (corta, reglas innegociables)
├── README.md                      Esta guía
├── web/                           App web (React + Vite + TypeScript, PWA)
│   ├── .env.example               Nombres de las variables (sin valores)
│   └── src/lib/datos/             Única capa que habla con Supabase
├── docs/
│   ├── 01-producto.md             Qué se construye y para quién
│   ├── 02-modelo-de-datos.md      Tablas hechas y planeadas
│   ├── 03-reglas-de-negocio.md    Reglas con ID (RN-xxx) que deben tener prueba
│   ├── 04-roles-y-permisos.md     Qué puede hacer cada rol
│   ├── 05-hoja-de-ruta.md         Módulos en orden y criterios de "terminado"
│   ├── mapeo-base44.md            De qué entidad vieja sale cada tabla nueva
│   ├── preguntas-abiertas.md      Lo que falta confirmar con el cliente
│   └── progreso.md                Estado actual (se actualiza cada sesión)
└── supabase/
    ├── migrations/                Esquema de la base de datos, en orden
    └── tests/                     Pruebas de aislamiento y reglas
```

## 1. Subir el paquete a tu repositorio

En PowerShell, dentro de la carpeta `erp-flota` que clonaste, copia aquí **el contenido** de este paquete
(incluye los archivos ocultos `.gitignore` y `.env.example`) y luego:

```
git status
git add .
git commit -m "Paquete inicial: diseño, migraciones y pruebas del módulo 1"
git push
```

Revisa que `git status` **no** muestre ningún archivo `.env`.

## 2. Crear el proyecto de PRUEBAS en Supabase

1. Crea la cuenta en supabase.com y **un proyecto** llamado, por ejemplo, `erp-flota-pruebas`.
   Guarda la contraseña de la base de datos en un gestor de contraseñas (no en un archivo).
2. En **Authentication**, desactiva el registro público de usuarios ("allow new users to sign up").
   Los usuarios se crearán por invitación. No te doy la ruta exacta del menú porque el panel cambia.
3. En **SQL Editor** crea una consulta nueva, pega el contenido de cada archivo de `supabase/migrations/`
   **en orden** (por el número del nombre) y pulsa Run. Son cinco:

   1. `20261202120000_base.sql`
   2. `20261202120100_organizaciones_usuarios.sql`
   3. `20261202120200_auditoria.sql`
   4. `20261202120300_vehiculos.sql`
   5. `20261202120400_conductores_asignaciones.sql`

   Si alguno falla, **detente** y copia el mensaje de error completo: no sigas con el siguiente.
4. Corre las pruebas: pega `supabase/tests/aislamiento_y_reglas.sql` en una consulta nueva y ejecútala.
   Termina siempre con `ROLLBACK`, así que no deja datos.
   - Sin errores: todo pasó.
   - Con error: el mensaje empieza con `FALLO:` y dice qué regla no se cumple. Pásaselo a Claude Code.
   - Si falla al insertar en `auth.users`, también es información útil: pásala tal cual.

**Nunca pegues estas pruebas en un proyecto con datos reales.** Para producción habrá un segundo proyecto de Supabase.

> Estas migraciones se validaron en un Postgres 16 local con un esquema `auth` simulado, no en Supabase real.
> Es normal que el primer intento en Supabase pida algún ajuste.

## 3. Abrir Claude Code y arrancar

Abre la carpeta `erp-flota` en la pestaña **Code** de Claude Desktop y pega este primer mensaje:

> Lee `CLAUDE.md` y `docs/progreso.md`. Luego lee el Módulo 0 de `docs/05-hoja-de-ruta.md`.
> No escribas código todavía: propón un plan paso a paso, dime qué archivos vas a crear y qué decisiones
> necesitas de mí. Cuando yo lo apruebe, empezamos.

Aprueba los permisos uno por uno al principio. Al terminar cada sesión, pídele que actualice `docs/progreso.md` y que haga commit.

## 4. Cuando necesites los datos de la clave pública

En Supabase, en la configuración del proyecto, sección de claves de API, copia la **URL del proyecto** y la clave
**pública** (anon / publishable). Ponlas en el archivo `web/.env` (copia de `web/.env.example`).
**Nunca** copies la clave `service_role` a ningún archivo del proyecto ni la pegues en un chat.

## 5. Probar la app en tu computador

1. Crea el primer usuario: en Supabase → **Authentication** → **Users** → agregar usuario, con correo y contraseña
   (marca que el correo ya está confirmado). Como el registro público está apagado, así nacen los usuarios.
2. En PowerShell, dentro de `erp-flota\web`:

   ```
   npm install
   npm run dev
   ```

3. Abre http://localhost:5173, ingresa con ese usuario y crea tu organización. Quedas como propietario.

## 6. Publicar en Cloudflare (Workers, sitio estático)

El panel de Cloudflare ya no ofrece Pages para repositorios nuevos, así que la app se publica como **Worker
de archivos estáticos** (sin código de servidor). La configuración está en `web/wrangler.jsonc`.

1. En Cloudflare → **Workers & Pages** → **Create application** → **From Git repository** → **Continue with GitHub**
   y elegir el repositorio `ERP-FLOTA` (dale acceso solo a ese repositorio).
2. Configuración:
   - Project name: `erp-flota` (debe coincidir con `name` en `web/wrangler.jsonc`)
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy`
   - Root directory / Path (opciones avanzadas): `web`
3. **Variables de compilación** (*build variables*, no las de ejecución): `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`
   (las mismas de `web/.env`). Solo la clave pública. Vite las mete en la app al compilar.
4. Desplegar. Cloudflare te da una URL `https://erp-flota.<tu-subdominio>.workers.dev`. Con las compilaciones de
   ramas que no son producción activadas, cada rama recibe su propia URL de vista previa.
5. En Supabase → **Authentication** → configuración de URLs: pon esa URL como **Site URL** y agrégala
   a las **Redirect URLs**. (Con correo y contraseña no es indispensable hoy, pero lo será para invitaciones
   y recuperación de contraseña.)
6. Desde el celular abre la URL, ingresa y revisa que veas tus vehículos. En Chrome (Android) aparece
   "Instalar app" / "Agregar a pantalla principal"; en iPhone, Safari → Compartir → "Agregar a inicio".

Las rutas como `/vehiculos/nuevo` funcionan porque `web/wrangler.jsonc` usa `"not_found_handling": "single-page-application"`.
Para revisar la configuración sin publicar: `npm run build` y luego `npx wrangler deploy --dry-run` dentro de `web/`.

## 7. Módulo 1: invitaciones (pasos en Supabase)

Hazlos **en el proyecto de pruebas** y **antes** de fusionar la rama a `main`: la app nueva llama a
`aceptar_invitaciones()` al ingresar y, sin la migración, nadie podría entrar.

1. **Migraciones nuevas**, en orden, en SQL Editor (igual que en §2):
   1. `20261209120000_asignacion_detalle.sql`
   2. `20261209120100_invitaciones.sql`
2. **Pruebas**: vuelve a pegar `supabase/tests/aislamiento_y_reglas.sql` completo. Deben pasar las 83 comprobaciones.
3. **Edge Function** `invitar-usuario` (envía el correo con la `service_role`, que nunca va al navegador). Una de dos:
   - Con la CLI, en PowerShell dentro de `erp-flota`: `npx supabase login` y luego
     `npx supabase functions deploy invitar-usuario --project-ref <id-del-proyecto>`
     (el id está en la URL del panel: `supabase.com/dashboard/project/<id>`).
   - Sin CLI: panel → **Edge Functions** → crear función escribiendo el nombre exacto `invitar-usuario` **al crearla**
     (cambiarlo después en Settings no cambia su dirección), pegar `supabase/functions/invitar-usuario/index.ts` y desplegar.
   - En **Settings** de la función, **apaga** «Verify JWT with legacy secret»: con las claves nuevas de Supabase rechaza
     sesiones válidas. La función valida al usuario por su cuenta (lee la invitación con su sesión y RLS).
4. **Authentication → URL Configuration**: Site URL = la URL pública; en Redirect URLs agrega
   `https://<tu-url-publica>/definir-contrasena` y, para probar en tu computador, `http://localhost:5173/definir-contrasena`.
5. **Authentication → Providers → Email**: sube la longitud mínima de contraseña a 8 (la app ya lo pide).
6. **Correos**: el servidor de correo incluido en Supabase solo envía a los miembros del **equipo** del proyecto en
   Supabase y muy pocos por hora. Sirve para probar con tu propio correo. Antes de invitar a personas reales hay que
   configurar un SMTP propio (por ejemplo Resend) en Authentication → SMTP.

Prueba de cierre del Módulo 1: como propietario, invita a un segundo correo tuyo como administrador → abre el enlace del
correo → elige contraseña → debe entrar directo a la organización y ver vehículos, conductores y asignaciones, pero en
Miembros no debe poder invitar ni quitar acceso.

## 8. Módulo 2, etapa A: configuración (pasos en Supabase)

En el proyecto de pruebas y **antes** de publicar esta versión: la pantalla de Asignaciones ya lee la columna nueva
`valor_por_viaje` y falla si la migración no está aplicada.

1. En SQL Editor, ejecuta `supabase/migrations/20261221120000_transportadora_configuracion.sql`.
2. Ejecuta `supabase/tests/aislamiento_y_reglas.sql` (83 comprobaciones) y `supabase/tests/configuracion.sql` (50).
3. En la app, entra a **Configuración**: afilia un bus, agrega el pasaje y la alistada, y pon el valor por viaje en la
   asignación del conductor.

## 9. Módulo 2, etapa B: registro diario (pasos en Supabase)

En el proyecto de pruebas. Esta etapa solo agrega tablas y funciones: la app publicada no cambia.

1. En SQL Editor, ejecuta `supabase/migrations/20261222120000_registro_diario.sql` una sola vez.
2. Ejecuta `supabase/tests/registro_diario.sql` (61 comprobaciones).

## 10. Módulo 2, etapa D: recogidas (pasos en Supabase)

En el proyecto de pruebas, **antes de publicar la app**: la pantalla Recogidas necesita estas tablas.

1. En SQL Editor, ejecuta `supabase/migrations/20261222180000_recolecciones.sql` una sola vez.
2. Ejecuta `supabase/tests/recolecciones.sql` (31 comprobaciones).

## 11. Módulo 3, etapa A: gastos (pasos en Supabase)

En el proyecto de pruebas, **antes de publicar la app**: Gastos y Configuración necesitan estas tablas.

1. En SQL Editor, ejecuta `supabase/migrations/20261223120000_gastos.sql` una sola vez.
2. Ejecuta `supabase/tests/gastos.sql` (47 comprobaciones).

## 12. Módulo 3, etapa B: facturas (pasos en Supabase)

En el proyecto de pruebas, **antes de publicar la app**: Facturas y Gastos necesitan estas tablas y columnas.

1. En SQL Editor, ejecuta `supabase/migrations/20261223180000_facturas.sql` una sola vez.
2. Ejecuta `supabase/tests/facturas.sql` (49 comprobaciones).

## 13. Módulo 3, etapa C: talleres (pasos en Supabase)

En el proyecto de pruebas, **antes de publicar la app**: Taller y Configuración necesitan estas tablas.

1. En SQL Editor, ejecuta `supabase/migrations/20261224120000_talleres.sql` una sola vez.
2. Ejecuta `supabase/tests/talleres.sql` (45 comprobaciones).

## 14. Módulo 3, etapa D: gastos fijos (pasos en Supabase)

En el proyecto de pruebas, **antes de publicar la app**: Gastos necesita estas tablas.

1. En SQL Editor, ejecuta `supabase/migrations/20261224180000_gastos_fijos.sql` una sola vez.
2. Ejecuta `supabase/tests/gastos_fijos.sql` (45 comprobaciones).

## 15. Documentos (módulo 4, etapa A)

1. En SQL Editor, ejecuta `supabase/migrations/20261225120000_documentos.sql` una sola vez.
2. Ejecuta `supabase/tests/documentos.sql` (30 comprobaciones).

## 16. Pendientes (módulo 4, etapa B)

Va después del §15.

1. En SQL Editor, ejecuta `supabase/migrations/20261225180000_pendientes.sql` una sola vez.
2. Ejecuta `supabase/tests/pendientes.sql` (20 comprobaciones).

## 17. Liquidación (módulo 5, etapa A)

Va después del §16.

1. En SQL Editor, ejecuta `supabase/migrations/20261226120000_liquidacion.sql` una sola vez.
2. Ejecuta `supabase/tests/liquidacion.sql` (21 comprobaciones).

## 18. Préstamos (módulo 5, etapa B)

Va después del §17, y **antes de publicar la app**: el recibo diario y Gastos necesitan estas tablas.

1. En SQL Editor, ejecuta `supabase/migrations/20261226180000_prestamos.sql` una sola vez.
2. Ejecuta `supabase/tests/prestamos.sql` (43 comprobaciones).

## 19. Cierre del mes (módulo 5, etapa C)

Va después del §18, y **antes de publicar la app**: Liquidación, Gastos y el recibo diario preguntan si el mes está cerrado.

1. En SQL Editor, ejecuta `supabase/migrations/20261227120000_cierre_periodo.sql` una sola vez.
2. Ejecuta `supabase/tests/cierre_periodo.sql` (58 comprobaciones).

## 20. Resumen con gráficas

No crea tablas ni cambia datos. También acelera Liquidación, Registro diario y Gastos.

1. En SQL Editor, ejecuta `supabase/migrations/20261227180000_resumen.sql` una sola vez.
2. Ejecuta `supabase/tests/resumen.sql` (21 comprobaciones).

## 21. Anticipo y fondo

Va después del §20, y **antes de publicar la app**: el recibo diario y Recogidas necesitan estas columnas.

1. En SQL Editor, ejecuta `supabase/migrations/20261229120000_anticipos_fondo.sql` una sola vez.
2. Ejecuta `supabase/tests/anticipos_fondo.sql` (24 comprobaciones).

## 22. Directorio de talleres

Va después del §21, y **antes de publicar la app**: Configuración y Talleres necesitan estas columnas.

1. En SQL Editor, ejecuta `supabase/migrations/20261229180000_directorio_talleres.sql` una sola vez.
2. Ejecuta `supabase/tests/directorio_talleres.sql` (12 comprobaciones).

## 23. Fondo de emergencias

Va después del §22, y **antes de publicar la app**.

1. En SQL Editor, ejecuta `supabase/migrations/20261230120000_fondo_emergencias.sql` una sola vez.
2. Ejecuta `supabase/tests/fondo_emergencias.sql` (32 comprobaciones).

## 24. Tarjeta integral

Va después del §23, y **antes de publicar la app**.

1. En SQL Editor, ejecuta `supabase/migrations/20261230180000_tarjeta_integral.sql` una sola vez. También crea el depósito privado `tarjetas` (Storage).
2. Ejecuta `supabase/tests/tarjeta_integral.sql` (42 comprobaciones) y otra vez `supabase/tests/cierre_periodo.sql` (58).

La lectura del documento ocurre en el navegador, con `pdfjs-dist` y `tesseract.js` (licencia Apache 2.0): no usa servicios externos ni claves.
Descarga unos 5 MB la primera vez que se sube una tarjeta.

## 25. Informe anual

1. En SQL Editor, ejecuta `supabase/migrations/20261231120000_informe_anual.sql` una sola vez.
2. Ejecuta `supabase/tests/informe_anual.sql` (28 comprobaciones).

## 26. Cierre del año

Va después del §25.

1. En SQL Editor, ejecuta `supabase/migrations/20261231180000_cierre_anio.sql` una sola vez.
2. Ejecuta `supabase/tests/cierre_anio.sql` (28 comprobaciones) y otra vez `supabase/tests/cierre_periodo.sql` (58).

## 27. Copiar los datos de Base44

`herramientas/base44/` copia las tablas del ERP viejo a `copia-base44/`, una carpeta fuera del repositorio. Solo lee.

1. Una sola vez, en `herramientas/base44`: `npm install`.
2. `node copiar.mjs "https://app.base44.com/apps/..."`, con el enlace que se ve al editar la app. La primera vez pide iniciar sesión en el
   navegador, con la cuenta dueña o editora.
3. Al terminar, `resumen.md` dice cuántos registros hay y cuántos se copiaron de cada tabla.

Opciones: `--sin-archivos` y `--incluir Tabla1,Tabla2`. Pruebas: `npm test`. **La copia tiene datos personales: nunca se sube ni se envía.**

## 28. Ensayar la carga de Base44

Requiere la copia del §27. Arma el ERP en la memoria del computador, carga la copia y la compara mes a mes. **No toca el ERP publicado.**

1. Una sola vez, en `herramientas/base44`: `npm install`.
2. `node ensayo.mjs "C:/ruta/copia-base44/<fecha>"`. En esa carpeta quedan `ensayo.md` (comparación, lo que no entró y lo que hay que revisar) y `cargar.sql`.
   Los apodos de talleres se pueden escribir en `palabras.json`, dentro de esa misma carpeta: `{"talleres": ["..."], "revisar": ["..."]}`.

`cargar.sql` es para la carga definitiva, en el proyecto de producción vacío y después de revisar el informe. Es todo o nada y no se deja correr dos veces.
Antes necesita `supabase/migrations/20261231210000_dias_base44.sql` (prueba: `supabase/tests/dias_base44.sql`, 13 comprobaciones).

## Hábitos que protegen el proyecto

- `git push` al terminar cada tarea: es tu respaldo real.
- Una rama por tarea; el cambio entra a `main` solo después de revisarlo.
- Los cambios de base de datos se hacen con **migraciones nuevas**, nunca editando tablas a mano en el panel
  ni modificando una migración ya aplicada.
- Si Claude Code propone algo que no entiendes, pídele que lo explique antes de aceptarlo.
