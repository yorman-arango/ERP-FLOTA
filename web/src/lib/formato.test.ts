import { describe, expect, it } from 'vitest'
import { formatearFecha, formatearPesos, pesosDesdeTexto } from './formato'

describe('pesosDesdeTexto', () => {
  it('acepta puntos de miles, signo y espacios', () => {
    expect(pesosDesdeTexto('1.500.000')).toBe(1500000)
    expect(pesosDesdeTexto('$ 1 500 000')).toBe(1500000)
    expect(pesosDesdeTexto('120')).toBe(120)
  })

  it('vacío es null (no cero)', () => {
    expect(pesosDesdeTexto('')).toBeNull()
    expect(pesosDesdeTexto('   ')).toBeNull()
  })
})

describe('formatearPesos', () => {
  it('pesos colombianos sin decimales', () => {
    // Intl usa un espacio duro entre el signo y la cifra.
    expect(formatearPesos(1500000).replace(/\s/g, ' ')).toBe('$ 1.500.000')
  })

  it('sin valor muestra una raya', () => {
    expect(formatearPesos(null)).toBe('—')
  })
})

describe('formatearFecha', () => {
  it('día/mes/año sin mover el día por zona horaria', () => {
    expect(formatearFecha('2026-03-01')).toBe('01/03/2026')
    expect(formatearFecha('2026-12-31')).toBe('31/12/2026')
  })

  it('sin fecha muestra una raya', () => {
    expect(formatearFecha(null)).toBe('—')
  })
})
