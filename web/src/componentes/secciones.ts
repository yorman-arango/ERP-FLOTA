import type { NombreIcono } from './Icono'

export type Seccion = { ruta: string; nombre: string }
export type Grupo = { nombre: string; icono: NombreIcono; secciones: Seccion[] }

/** Menú del propietario y el administrador. Cada grupo abre en su primera sección. */
export const GRUPOS: Grupo[] = [
  {
    nombre: 'Inicio',
    icono: 'inicio',
    secciones: [
      { ruta: '/inicio', nombre: 'Hoy' },
      { ruta: '/pendientes', nombre: 'Pendientes' },
      { ruta: '/resumen', nombre: 'Resumen' },
      { ruta: '/informe', nombre: 'Informe anual' },
    ],
  },
  {
    nombre: 'Operación',
    icono: 'operacion',
    secciones: [
      { ruta: '/operacion', nombre: 'Registro diario' },
      { ruta: '/recogidas', nombre: 'Recogidas' },
    ],
  },
  {
    nombre: 'Dinero',
    icono: 'dinero',
    secciones: [
      { ruta: '/liquidacion', nombre: 'Liquidación' },
      { ruta: '/gastos', nombre: 'Gastos' },
      { ruta: '/anticipos', nombre: 'Anticipos' },
      { ruta: '/tarjetas', nombre: 'Tarjeta integral' },
      { ruta: '/fondo', nombre: 'Fondo' },
      { ruta: '/facturas', nombre: 'Facturas' },
      { ruta: '/prestamos', nombre: 'Préstamos' },
    ],
  },
  {
    nombre: 'Flota',
    icono: 'flota',
    secciones: [
      { ruta: '/vehiculos', nombre: 'Vehículos' },
      { ruta: '/conductores', nombre: 'Conductores' },
      { ruta: '/asignaciones', nombre: 'Asignaciones' },
      { ruta: '/documentos', nombre: 'Documentos' },
      { ruta: '/taller', nombre: 'Mantenimiento' },
      { ruta: '/talleres', nombre: 'Talleres' },
    ],
  },
  {
    nombre: 'Ajustes',
    icono: 'ajustes',
    secciones: [
      { ruta: '/configuracion', nombre: 'Configuración' },
      { ruta: '/miembros', nombre: 'Miembros' },
    ],
  },
]

/** El grupo al que pertenece una ruta, contando sus pantallas internas ("/gastos/fijos" → Dinero). */
export function grupoDe(ruta: string): Grupo | undefined {
  return GRUPOS.find((g) => g.secciones.some((s) => ruta === s.ruta || ruta.startsWith(`${s.ruta}/`)))
}
