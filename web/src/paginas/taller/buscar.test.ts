import { expect, it } from 'vitest'
import { coincide } from './buscar'

const TALLER = { nombre: 'Frenos El Día', trabajos: 'Suspensión', contacto: null, telefono: '300 000', direccion: null }

it('busca sin tildes ni mayúsculas, en cualquier dato y en cualquier orden', () => {
  expect(coincide(TALLER, 'suspension DIA')).toBe(true)
  expect(coincide(TALLER, ' 300')).toBe(true)
  expect(coincide(TALLER, '')).toBe(true)
  expect(coincide(TALLER, 'frenos llantas')).toBe(false)
})
