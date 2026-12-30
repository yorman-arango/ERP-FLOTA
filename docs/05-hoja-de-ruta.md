# 05 · Hoja de ruta

Un módulo está **terminado** cuando cumple su lista de verificación y sus pruebas pasan, no cuando "se ve bien".
Cada módulo cierra con una demostración al cliente. Migrar los datos reales de cada módulo **al terminarlo**,
no todo al final: así cada esquema se prueba con datos reales.

## Módulo 0 · Esqueleto (primera semana)

Objetivo: validar herramientas y flujo de trabajo de punta a punta con lo mínimo.

- [x] Proyecto web React + Vite + TypeScript (`web/`) como PWA, con rutas y conexión a Supabase.
- [x] Inicio de sesión; el usuario crea su organización con `crear_organizacion()`. *(probado contra Supabase de pruebas, 2026-12-05)*
- [x] Crear, listar y editar un **vehículo** (con su placa única y mensajes de error claros). *(probado contra Supabase de pruebas, 2026-12-05)*
- [x] Publicado en Cloudflare (Workers, sitio estático) y probado desde el celular. *(2026-12-05, instalada como app en Android)*
- [x] Capa de acceso a datos única (`web/src/lib/datos/`): las pantallas no llaman a Supabase directamente. *(ESLint lo impide)*

**Terminado cuando:** abres la URL pública desde tu celular, entras y ves un vehículo. ✅ *Terminado el 2026-12-05.*

## Módulo 1 · Base

- [x] Migraciones: organizaciones, membresía, auditoría, vehículos, conductores, asignaciones, RLS. *(hecho, probado en Postgres local)*
- [x] Pruebas de aislamiento y reglas. *(37 comprobaciones)*
- [x] Aplicado y probado **en el proyecto de pruebas de Supabase** (no solo en Postgres local). *(2026-12-05)*
- [x] Pantallas de conductores y asignaciones (con aviso claro cuando hay traslape). *(probado contra Supabase de pruebas, 2026-12-10)*
- [x] Alta de usuarios por invitación; registro público desactivado. *(probado contra Supabase de pruebas, 2026-12-10)*

**Decisión 2026-12-09:** por ahora los conductores son **solo datos**; el propietario ingresa toda la información
(ver `docs/04-roles-y-permisos.md`). Confirmada el 2026-12-21.

**Terminado cuando:** el propietario administra conductores y asignaciones (el traslape se explica con nombre y fechas),
y un administrador invitado entra por el enlace del correo, ve la operación y no puede gestionar miembros.

## Módulo 2 · Registro diario y combustible

Plan aprobado el 2026-12-21: `docs/plan-modulo-2.md`.

- [x] A · Configuración: empresa de cada bus, valores con vigencia, conceptos y pago por viaje. *(probado contra Supabase de pruebas, 2026-12-22)*
- [x] B · Registro diario, base de datos.
- [x] C · Registro diario, pantallas. *(publicada; falta la demostración al cliente)*
- [x] D · Recolecciones y saldo por recoger. *(publicada, 2026-12-22)*
- [ ] E · Foto del recibo (opcional). **Aplazada el 2026-12-22: no es prioridad.**

**Terminado cuando:** el cliente registra una semana real de recibos sin ayuda y la app señala los que no cuadran.

## Módulo 3 · Gastos, proveedores, talleres, facturas

Plan aprobado el 2026-12-22: `docs/plan-modulo-3.md`. Una rama y un PR por etapa:

- [x] A · Categorías, proveedores, gastos y gastos del mes. *(publicada, 2026-12-22)*
- [x] B · Facturas, pagos y abonos; conciliar es enlazar (RN-GAS-02). *(publicada, 2026-12-22)*
- [x] C · Talleres, servicios (un solo registro por servicio) y próximos mantenimientos. *(publicada, 2026-12-23)*
- [x] D · Gastos fijos del mes, sin repetición. *(publicada, 2026-12-23)*
- Aplazado: captura de facturas con foto u OCR, e importación de las facturas de Base44.

**Terminado cuando:** una factura pagada en dos abonos queda con saldo correcto y un solo gasto.

## Módulo 4 · Documentos y alertas

Plan: `docs/plan-modulo-4.md` (aprobadas las etapas A y B).

- [x] Tipos de documento, versiones, vencimientos calculados.
- [ ] Job diario (pg_cron) con catch-up y sin límite de 500 (RN-ALE-01..08).
- [x] Pendientes: todo lo vencido, lo que falta y lo próximo, dentro de la app.
- [ ] Alertas por correo. WhatsApp queda como canal futuro sobre `entrega_alerta`.

**Terminado cuando:** simular una caída del job un día no pierde ninguna alerta, y no hay alertas repetidas.

## Módulo 5 · Liquidación mensual, comisiones, préstamos y cierres

Plan aprobado: `docs/plan-modulo-5.md`.

- [x] Motor de cálculo en el servidor (una sola fuente de totales).
- [ ] **Caso de oro**: un mes real que el cliente considere correcto como prueba automática (necesita P-03).
- [x] Cierre con foto de totales y versión del motor; reapertura con motivo.
- [x] Resumen con gráficas (adicional, no lo pidió el cliente).
- [x] Préstamos: entregas, abonos y saldo, sin contarlos como gasto.
- [ ] Comisiones: aplazadas (en Transportes Medellín se paga por viaje, cada día).

**Terminado cuando:** el mes de referencia da exactamente el resultado del cliente y un mes cerrado no se mueve al editar datos viejos.

## Cambios pedidos por el cliente (2026-12-29)

Plan: `docs/plan-cambios-cliente.md`.

- [x] A · Anticipo y fondo diarios, la semana en el recibo y el acumulado del mes.
- [x] B · Directorio de talleres.
- [x] C1 · Fondo de emergencias: aportado, usado y saldo por bus y global.
- [ ] C2 · Tarjeta integral: leerla, compararla con los anticipos y saber cuánto falta por pagar.
- [ ] E · Cierre de año y reporte anual interactivo.

## Módulo 6 · Conciliación con la transportadora (módulo activable)

Bloqueado hasta recibir los ejemplos de documentos (P-01, P-02).

- [ ] Tabla `importacion` con hash único; lectores por tipo de documento con revisión humana.
- [ ] Comprobante, tarjeta integral (desfase de un mes), estado de cuentas, giros, fondo.
- [ ] Reporte de conciliación: diario vs. liquidación vs. transportadora.

## Módulo 7 · Crecimiento

- [ ] Superadmin de plataforma, planes y cobro.
- [ ] WhatsApp (cuenta de Meta aprobada, plantillas, multi-organización).
- [ ] App móvil nativa solo si la PWA no alcanza.
- [ ] Plan de pago de Supabase, respaldos automáticos y pruebas de carga para ~200 usuarios simultáneos.

## Rutina de trabajo con Claude Code

1. Elegir una tarea de este documento y crear una rama.
2. Pedir un **plan** y corregirlo antes de aprobarlo.
3. Mientras se construye, probar el flujo como lo haría un conductor y como lo haría un propietario.
4. Correr las pruebas, revisar el cambio (si toca muchos archivos para una tarea pequeña, es señal de alerta).
5. Commit, Pull Request, revisar la vista previa y aceptar.
6. Actualizar `docs/progreso.md`.
