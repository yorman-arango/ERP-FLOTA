import { describe, expect, it } from 'vitest'
import {
  diaDeLaSemana,
  esFecha,
  formatearFecha,
  formatearPesos,
  pesosConSigno,
  pesosDesdeTexto,
  sumarDias,
  sumarMeses,
} from './formato'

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

describe('pesosConSigno', () => {
  it('conserva el signo menos', () => {
    expect(pesosConSigno('-1.000')).toBe(-1000)
    expect(pesosConSigno('$ -1.000')).toBe(-1000)
    expect(pesosConSigno('1.000')).toBe(1000)
    expect(pesosConSigno('-')).toBeNull()
  })
})

describe('fechas de calendario', () => {
  it('suma días y meses cambiando de mes y de año', () => {
    expect(sumarDias('2026-02-28', 1)).toBe('2026-03-01')
    expect(sumarDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(sumarMeses('2026-12', 1)).toBe('2027-01')
    expect(sumarMeses('2026-01', -1)).toBe('2025-12')
  })
  it('la semana empieza el lunes', () => {
    expect(diaDeLaSemana('2026-10-05')).toBe(1)
    expect(diaDeLaSemana('2026-10-04')).toBe(7)
  })
  it('rechaza fechas que no existen', () => {
    expect(esFecha('2026-02-28')).toBe(true)
    expect(esFecha('2026-02-30')).toBe(false)
    expect(esFecha('hoy')).toBe(false)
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
