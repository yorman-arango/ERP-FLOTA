# Progreso

Actualizar al final de cada sesión: qué quedó hecho, qué quedó a medias y qué decisiones se tomaron.
Es la memoria del proyecto entre sesiones.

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
