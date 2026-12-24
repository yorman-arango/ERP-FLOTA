import { describe, expect, it } from 'vitest'
import { GRUPOS, grupoDe } from './secciones'

describe('grupoDe', () => {
  it('ubica las pantallas internas en el grupo de su sección', () => {
    expect(grupoDe('/gastos')?.nombre).toBe('Dinero')
    expect(grupoDe('/gastos/fijos')?.nombre).toBe('Dinero')
    expect(grupoDe('/operacion/abc/2026-10-01')?.nombre).toBe('Operación')
  })

  it('no confunde rutas que empiezan parecido', () => {
    expect(grupoDe('/gastosotros')).toBeUndefined()
    expect(grupoDe('/')).toBeUndefined()
  })

  it('no repite secciones', () => {
    const rutas = GRUPOS.flatMap((g) => g.secciones.map((s) => s.ruta))
    expect(new Set(rutas).size).toBe(rutas.length)
  })
})
