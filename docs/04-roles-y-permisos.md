# 04 · Roles y permisos

Los roles viven en `membresia` (usuario + organización + rol). Un usuario puede pertenecer a varias organizaciones
con roles distintos. Las políticas RLS usan `tiene_rol(org, roles)`; la interfaz solo oculta lo que la base ya impide.

## Roles de organización (implementados)

| Rol | Quién es |
|---|---|
| `propietario` | Dueño de la operación. Control total sobre su organización y sus miembros. |
| `administrador` | Persona de confianza que opera el día a día. No gestiona miembros. |
| `conductor` | Quien maneja un bus. Mínimo privilegio. |

## Matriz (estado = módulo 1 ya hecho; el resto se aplica al construir cada módulo)

| Recurso | Propietario | Administrador | Conductor |
|---|---|---|---|
| Organización | ver, editar | ver, editar | ver |
| Miembros (`membresia`) | ver, crear, editar, quitar | ver | solo la suya |
| Vehículos | todo (borrar solo propietario) | crear, editar, ver | **solo el vehículo con asignación vigente** (lectura) |
| Conductores | todo | crear, editar, ver | solo su propia ficha |
| Asignaciones (salario, comisión) | todo | todo | **sin acceso** |
| Configuración (empresa del bus, valores, conceptos) | todo | todo | sin acceso |
| Auditoría | leer | leer | sin acceso |
| Registro diario y combustible *(módulo 2)* | todo | todo | sin acceso |
| Gastos, categorías, proveedores, facturas y pagos *(módulo 3, hecho)* | todo | todo | sin acceso |
| Servicios de taller, kilometraje y tipos de mantenimiento *(módulo 3, hecho)* | todo | todo | sin acceso |
| Gastos fijos *(módulo 3, hecho)* | todo | todo | sin acceso |
| Documentos y pendientes *(módulo 4)* | todo | todo | sin acceso (los conductores aún no usan la app; si entran, lectura de los de su vehículo) |
| Préstamos *(módulo 5, etapa B)* | todo | todo | sin acceso |
| Liquidaciones y cierres *(módulo 5)* | todo (reabrir cierre solo propietario) | ver, preparar | sin acceso (ve solo su propia comisión, por definir) |

## Reglas de acceso

- **RN-ACC-01** Un usuario sin membresía activa no ve ninguna fila de negocio.
- **RN-ACC-02** El conductor nunca ve salarios, comisiones, liquidaciones, gastos generales ni auditoría.
- **RN-ACC-03** Solo el propietario agrega, cambia o quita miembros.
- **RN-ACC-04** El rol anónimo no tiene permisos sobre ninguna tabla.
- **RN-ACC-05** Los conductores pueden no tener correo: el acceso será por teléfono (código por SMS o WhatsApp) o por
  cédula + PIN. Pendiente definir el mecanismo (P-06).
- **RN-ACC-06** El registro público de usuarios debe estar **desactivado** en Supabase Auth; los usuarios se crean por invitación.
  Mientras no esté desactivado, cualquiera podría crear una cuenta y llamar a `crear_organizacion`.
- **RN-ACC-07** Invitación: solo el propietario invita, renueva o anula. Una sola invitación pendiente por correo y
  organización; no se invita a quien ya es miembro activo; vence a los 7 días (`invitacion_vigencia()`); no se borra, se anula.
  Se acepta solo con `aceptar_invitaciones()`, con el **correo verificado** del usuario. ✅ probado
- **RN-ACC-08** Una organización nunca queda sin propietario activo (no se puede desactivar, quitar el rol ni borrar al último). ✅ probado
- **RN-ACC-09** Quitar acceso a un miembro es desactivar su membresía (`activa = false`), no borrarla. ✅ probado

## Decisión 2026-12-09: conductores solo como datos

Por ahora **el propietario (o el administrador) registra toda la información**. Los conductores existen como ficha
(`conductor`) y asignación (`asignacion`), pero **no reciben acceso**: la invitación solo admite los roles propietario y
administrador (`invitacion_rol_permitido`). Lo ya construido para el rol conductor (RLS de mínimo privilegio,
`mis_vehiculos_asignados()`) se queda y sigue probado, sin usarse.

**Confirmada el 2026-12-21 para el Módulo 2.** Si más adelante el cliente decide que los conductores registren la operación diaria (P-04), el cambio es pequeño: una migración que
amplía `invitacion_rol_permitido`, enlazar la invitación con la ficha del conductor (`conductor.usuario_id`) y resolver P-06
(acceso sin correo). Se activaría por organización, de modo que puedan convivir las dos formas de trabajar.

## Futuro: superadmin de plataforma

Cuando se venda a terceros hará falta un nivel por encima de las organizaciones (crear organizaciones, ver uso, activar módulos).
Debe ser una tabla y un rol **separados** de `membresia`; no se mezcla con el administrador de cada organización.
No construir todavía.

## Pruebas que cubren esto

`supabase/tests/aislamiento_y_reglas.sql` (secciones 1, 2 y 5). Toda tabla nueva agrega sus casos allí.
