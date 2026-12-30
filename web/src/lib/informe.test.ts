import { describe, expect, it } from 'vitest'
import type { FilaInforme } from './datos'
import { mejorYPeor, mesSolo, nombrarMeses } from './informe'

const fechas = (...n: number[]) => n.map((m) => `2026-${String(m).padStart(2, '0')}-01`)
const mes = (n: number, utilidad: number, estado: FilaInforme['estado']) => ({ mes: fechas(n)[0], utilidad, estado }) as FilaInforme

describe('nombrarMeses', () => {
  it('junta los seguidos y nombra los sueltos', () => {
    expect(nombrarMeses(fechas(1, 2, 3, 4))).toBe('enero a abril')
    expect(nombrarMeses(fechas(1, 2, 3, 7))).toBe('enero a marzo y julio')
    expect(nombrarMeses(fechas(12, 2, 5, 6))).toBe('febrero, mayo, junio y diciembre')
    expect(nombrarMeses([])).toBe('')
  })
  it('no se corre de mes por la zona horaria', () => {
    expect(mesSolo('2026-10-01')).toBe('octubre')
  })
})

describe('mejorYPeor', () => {
  it('ignora los meses sin datos, el que va en curso y los que no han llegado', () => {
    const r = mejorYPeor([mes(1, 0, 'sin_datos'), mes(2, 5, 'cerrado'), mes(3, 9, 'incompleto'), mes(4, 7, 'completo'), mes(5, 99, 'en_curso'), mes(6, -1, 'futuro')])
    expect([r?.mejor.utilidad, r?.peor.utilidad]).toEqual([9, 5])
  })
  it('con un solo mes no hay qué comparar', () => {
    expect(mejorYPeor([mes(1, 5, 'cerrado'), mes(2, 0, 'sin_datos')])).toBeNull()
    expect(mejorYPeor([mes(1, 5, 'cerrado'), mes(2, 5, 'cerrado')])).toBeNull()
  })
})
