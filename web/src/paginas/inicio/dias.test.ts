import { describe, expect, it } from 'vitest'
import { describirDias } from './dias'

const dia = (estado: 'cuadra' | 'sin_dato' | 'por_revisar', falta_acpm = false) => ({ estado, falta_acpm })

describe('describirDias', () => {
  it('dice qué falta, en singular y plural', () => {
    expect(describirDias([dia('sin_dato'), dia('sin_dato'), dia('por_revisar'), dia('cuadra')])).toBe('2 días sin dato, 1 recibo por revisar')
  })
  it('un día que cuadra también puede no tener el ACPM', () => {
    expect(describirDias([dia('cuadra', true)])).toBe('1 día sin ACPM')
  })
  it('avisa cuando no falta nada', () => {
    expect(describirDias([dia('cuadra')])).toBe('Sin nada pendiente')
  })
})
