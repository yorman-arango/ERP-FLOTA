# ERP de flota de buses

Web (PWA) para que propietarios de buses y sus conductores controlen combustible, gastos, facturas,
documentos y liquidaciones. Reemplaza una versión armada en Base44 que tenía datos duplicados,
sin normalizar e inconsistentes. **La versión vieja es una especificación, no una base de código.**

Estado actual y siguiente paso: `docs/progreso.md` (léelo primero en cada sesión).

## Stack

- Frontend: React + Vite + TypeScript, como PWA. Publicación en Cloudflare Workers como sitio estático
  (`web/wrangler.jsonc`; el panel ya no ofrece Pages para repositorios nuevos).
- Backend: Supabase (Postgres, Auth, Storage, Edge Functions, pg_cron).
- Sin servidor propio. Sin Next.js. No agregar librerías grandes sin preguntar.

## Reglas innegociables

1. **Una sola fuente de verdad.** Cada dato vive en una tabla. Las demás lo referencian por `id`.
   Nunca copiar nombre, placa, móvil ni empresa en otra tabla (nada de `vehiculo_nombre`).
2. **No se guardan valores calculados** (totales, saldos, estados derivados, días restantes).
   Se calculan en el servidor (vistas o funciones SQL). Excepción: foto de totales al cerrar un periodo.
3. **Toda tabla de negocio lleva `organizacion_id`**, RLS activada y una prueba de aislamiento.
   Políticas siempre con `tiene_rol()` y `mis_organizaciones()`. Nunca desactivar RLS "para probar".
4. **Las reglas viven en la base de datos**, no en la pantalla: UNIQUE, CHECK, claves foráneas
   compuestas `(organizacion_id, id)`, restricciones de exclusión. La interfaz solo las muestra.
5. **Dinero en pesos enteros (`bigint`)**, nunca decimales flotantes.
6. **Dos fechas con nombre fijo**: `fecha_servicio` y `fecha_caja`. El periodo se deriva con una sola función
   probada. Nunca recalcular periodos en las pantallas.
7. **Los registros financieros no se borran: se anulan** (estado, fecha, usuario, motivo).
8. **Ninguna pantalla suma por su cuenta.** Los totales salen de una sola función de servidor.
9. **Paginar todo listado.** Prohibido cortar silenciosamente en 500/1.000 filas.
10. **Nada fijo en el código** que sea configuración (tolerancias, fecha de corte, umbrales): va en tablas por organización.

## Cómo trabajar

- Pide un **plan antes de codificar** y espera aprobación. Un módulo por sesión.
- **Cambios de base de datos solo con migraciones nuevas** en `supabase/migrations/`. Nunca editar una migración ya aplicada.
- Cada regla de `docs/03-reglas-de-negocio.md` que implementes debe quedar **cubierta por una prueba**
  (`supabase/tests/`). Si una prueba falla, no se acepta el cambio.
- Commits pequeños con mensaje claro. Una rama por tarea.
- Al cerrar la sesión, actualiza `docs/progreso.md`: qué quedó hecho, qué a medias, decisiones tomadas.
- Si descubres que un documento contradice la realidad, **pregunta** antes de elegir una versión.

## Seguridad

- Nunca escribir claves, tokens ni datos reales en el repositorio. Solo `.env.example` con nombres.
- En el frontend solo va la clave pública de Supabase. La `service_role` jamás sale del servidor.
- Los datos de conductores (cédula, salario, seguridad social) son personales: tratarlos con cuidado (Ley 1581 de 2012).
- Datos de prueba siempre ficticios. Nunca desarrollar contra producción.

## Convenciones

- Términos del negocio en español y sin traducir: `acpm`, `giro`, `tarjeta integral`, `liquidación`.
- Tablas y columnas en español, `snake_case`, singular (`vehiculo`, `fecha_servicio`).
- Textos de la interfaz en español de Colombia; zona horaria de cada organización (por defecto America/Bogota).

## Índice de documentos (léelos solo cuando la tarea lo requiera)

| Documento | Para qué |
|---|---|
| `docs/01-producto.md` | Qué se construye, para quién, núcleo vs. módulos |
| `docs/02-modelo-de-datos.md` | Tablas hechas y planeadas, y por qué |
| `docs/03-reglas-de-negocio.md` | Reglas con ID (RN-xxx) que deben tener prueba |
| `docs/04-roles-y-permisos.md` | Qué puede hacer cada rol |
| `docs/05-hoja-de-ruta.md` | Módulos en orden y criterios de "terminado" |
| `docs/mapeo-base44.md` | De qué entidad vieja sale cada tabla nueva |
| `docs/preguntas-abiertas.md` | Lo que falta confirmar con el cliente |
| `docs/progreso.md` | Estado actual |
| `docs/plan-modulo-2.md` | Plan aprobado del Módulo 2 (etapas A a D hechas) |
| `docs/plan-modulo-3.md` | Plan aprobado del Módulo 3 (hecho: etapas A a D) |
| `docs/plan-modulo-4.md` | Plan del Módulo 4 (aprobadas las etapas A y B) |
| `docs/plan-modulo-5.md` | Plan aprobado del Módulo 5 (hechas: etapas A, B y C) |
| `docs/plan-cambios-cliente.md` | Cambios que pidió el cliente el 2026-12-29: anticipos, talleres, tarjeta integral y cierre de año |

## Comandos

Todos se corren dentro de `web/` (requiere `web/.env`, copia de `web/.env.example`):

| Comando | Qué hace |
|---|---|
| `npm install` | Instala dependencias |
| `npm run dev` | Servidor local en http://localhost:5173 |
| `npm run lint` | ESLint; incluye la regla que impide llamar a Supabase fuera de `src/lib/datos/` |
| `npm test` | Pruebas unitarias (Vitest) |
| `npm run build` | Revisa tipos y compila a `web/dist/` (lo que publica Cloudflare) |
| `npm run iconos` | Regenera los íconos PNG de la PWA |

Pruebas de base de datos: `supabase/tests/` (ver `README.md`).

## Estructura de `web/src/`

- `lib/datos/`: **única** puerta a Supabase (sesión, organizaciones, vehículos, conductores, asignaciones, configuración, operación diaria, recogidas, gastos, gastos fijos, facturas, talleres, documentos, pendientes, liquidación, préstamos, cierre del mes, resumen, informe anual y cierre del año, miembros e
  invitaciones, traducción de errores, tipos de la BD; `comun.ts` con la paginación compartida).
  `tipos-bd.ts` está escrito a mano a partir de las migraciones: si una migración cambia una tabla usada, actualízalo en el mismo commit.
- `sesion/`: contexto con usuario, organizaciones y organización activa.
- `estilos.css`: único archivo de estilos; los colores van en las variables de `:root`. `componentes/secciones.ts`: el menú.
- `componentes/`, `paginas/`: pantallas. Nunca importan `@supabase/*` (ESLint lo bloquea).
