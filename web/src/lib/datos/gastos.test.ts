import { describe, expect, it, vi } from 'vitest'

vi.mock('../supabase', () => ({ supabase: {} }))
const { nitCanonico } = await import('./gastos')

describe('nitCanonico', () => {
  it('quita puntos, espacios y dígito de verificación', () => {
    expect(nitCanonico('900.111.222-3')).toBe('900111222')
    expect(nitCanonico(' 900 111 222 ')).toBe('900111222')
  })
  it('vacío es null', () => {
    expect(nitCanonico('  ')).toBeNull()
  })
  it('no arregla letras: la base las rechaza', () => {
    expect(nitCanonico('90A')).toBe('90A')
  })
})
