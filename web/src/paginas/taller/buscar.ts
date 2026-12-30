import type { TallerDetalle } from '../../lib/datos'

const llano = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Busca sin distinguir tildes ni mayúsculas. Todas las palabras deben aparecer. */
export function coincide(t: Pick<TallerDetalle, 'nombre' | 'trabajos' | 'contacto' | 'telefono' | 'direccion'>, texto: string): boolean {
  const donde = llano([t.nombre, t.trabajos, t.contacto, t.telefono, t.direccion].filter(Boolean).join(' '))
  return llano(texto)
    .split(/\s+/)
    .every((p) => donde.includes(p))
}
