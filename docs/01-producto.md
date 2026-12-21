# 01 · Producto

## Qué es

Una aplicación web (instalable en el celular como PWA) para controlar la operación económica de buses:
registro diario, combustible, gastos, facturas, talleres, documentos con vencimiento y liquidación mensual.
La app nativa queda como último paso y solo si la PWA no alcanza.

## Para quién

- **Hoy:** una sola operación (el cliente), con varios vehículos, que la administra con un perfil superadmin.
  Actualmente hay 3 buses con unos 5 meses de datos.
- **Mañana:** el cliente quiere venderla a otros propietarios de buses, en gran parte afiliados a las mismas
  empresas transportadoras (los conoce de reuniones del sector). Meta: unos 200 usuarios simultáneos o más,
  cada uno con varios buses.

Consecuencia de diseño: **multi-organización desde el modelo de datos** aunque hoy exista una sola.
Agregar un propietario nuevo debe ser crear una organización y una membresía, sin cambiar código.

## Quién ingresa los datos

El **propietario o el administrador** registra todo (decisión del 2026-12-21, así trabaja hoy el cliente en Base44).
Cada día pasa a la app el recibo que emite la transportadora. Los conductores no tienen acceso.

## Cada transportadora trabaja distinto

Lo que se conoce hoy es la forma de trabajar de **Transportes Medellín**: el recibo diario descuenta del producido el
sueldo del conductor (por viaje), la alistada y los varios, y entrega el neto. **No se debe suponer que otra empresa
funciona igual.** Por eso los conceptos son un catálogo, los valores dependen de la empresa del bus y tienen vigencia,
y un bus sin empresa conocida también se puede registrar.

## Núcleo vs. módulos

| Núcleo (se vende a todos) | Módulo "Conciliación con transportadora" (se activa por organización) |
|---|---|
| Organizaciones, usuarios, roles | Importación del comprobante mensual de la empresa |
| Vehículos, conductores, asignaciones, empresa y valores de cada bus | Tarjeta integral (PDF), abonos y conciliación |
| Registro diario + combustible manual con foto | Estados de cuentas por cobrar |
| Gastos, proveedores, facturas | Giros y fondo |
| Talleres y mantenimiento | Importación de reportes de combustible (hoy Biomax) |
| Documentos y alertas | |
| Liquidación por vehículo, comisiones, préstamos, cierres | |

El módulo de conciliación probablemente también se vende: los propietarios afiliados a las mismas transportadoras
reciben los mismos formatos de documentos. Por eso **los lectores de archivos son código de la plataforma**
(un lector por tipo de documento y transportadora), no configuración de cada cliente.
Los datos siguen aislados por organización. Pendiente confirmar (P-01, P-02).

## Fuera de alcance por ahora

- Cobro y planes (`organizacion.modulos_activos` basta; facturar viene después).
- WhatsApp (se diseña como un canal más de entrega de alertas; primero in-app y correo).
- App móvil nativa.
- Todo lo de Tiendas / Big Agency y el módulo de Salud que convivían en la misma app de Base44.
- Restos de otra aplicación: `tienda_id`, `gerente_id`, `big_agency_*`, planes/licencias/créditos de IA.

## Decisiones técnicas tomadas

| Decisión | Motivo |
|---|---|
| Postgres (Supabase) y no MySQL | Restricciones de exclusión, índices parciales y RLS permiten que las reglas vivan en la base de datos |
| React + Vite como PWA estática | Sin servidor propio, hosting gratuito con uso comercial permitido (Cloudflare Pages) |
| Vercel descartado en plan gratuito | El plan Hobby es solo para uso no comercial |
| Lógica de cálculo en el servidor | La raíz del problema de las "tres cifras de liquidación" era que cada pantalla sumaba por su cuenta |
| RLS desde el primer día | Los clientes futuros compiten entre sí; una fuga entre organizaciones sería grave |

## Costos a tener presentes

Claude Code requiere plan de pago de Claude. Supabase gratuito pausa proyectos con poca actividad y no trae
respaldos automáticos; con datos reales de clientes se necesitará plan de pago y respaldos desde el primer día.
