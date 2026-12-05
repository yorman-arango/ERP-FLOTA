# Progreso

Actualizar al final de cada sesión: qué quedó hecho, qué quedó a medias y qué decisiones se tomaron.
Es la memoria del proyecto entre sesiones.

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
