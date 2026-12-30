import { expect, it } from 'vitest'
import { partePropuesta } from './reparto'

it('propone el porcentaje del costo, sin pasar de lo que hay en el fondo', () => {
  expect(partePropuesta(2_000_000, 50, 11_000_000)).toBe(1_000_000)
  expect(partePropuesta(333, 50, 1_000)).toBe(167)
  expect(partePropuesta(2_000_000, 50, 300_000)).toBe(300_000)
  expect(partePropuesta(2_000_000, 50, -5)).toBe(0)
})
