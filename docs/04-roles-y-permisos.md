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
| Auditoría | leer | leer | sin acceso |
| Registro diario *(módulo 2)* | confirmar, corregir | confirmar, corregir | crear/editar el de **hoy** de su vehículo; queda *pendiente* |
| Combustible *(módulo 2)* | todo | todo | registrar tanqueo con foto de su vehículo |
| Gastos, facturas, pagos *(módulo 3)* | todo | todo | sin acceso |
| Documentos *(módulo 4)* | todo | todo | solo lectura de los de su vehículo |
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

## Futuro: superadmin de plataforma

Cuando se venda a terceros hará falta un nivel por encima de las organizaciones (crear organizaciones, ver uso, activar módulos).
Debe ser una tabla y un rol **separados** de `membresia`; no se mezcla con el administrador de cada organización.
No construir todavía.

## Pruebas que cubren esto

`supabase/tests/aislamiento_y_reglas.sql` (secciones 1, 2 y 5). Toda tabla nueva agrega sus casos allí.
