import { describe, expect, it } from 'vitest'
import { barras, destacados, enMillones, mesCorto } from './grafica'

describe('enMillones', () => {
  it('una cifra decimal, con el signo adelante', () => {
    expect(enMillones(3_400_000)).toBe('3,4')
    expect(enMillones(2_000_000)).toBe('2,0')
    expect(enMillones(-300_000)).toBe('−0,3')
    expect(enMillones(0)).toBe('0,0')
  })
  it('una cifra pequeña no se muestra como cero', () => {
    expect(enMillones(49_999)).toBe('< 0,1')
    expect(enMillones(50_000)).toBe('0,1')
    expect(enMillones(-20_000)).toBe('−< 0,1')
  })
})

describe('mesCorto', () => {
  it('no se corre de mes por la zona horaria', () => {
    expect(mesCorto('2026-10-01')).toBe('oct')
    expect(mesCorto('2026-01-01')).toBe('ene')
    expect(mesCorto('2026-09-01')).toBe('sep')
  })
})

describe('barras', () => {
  it('la mayor ocupa todo el espacio', () => {
    expect(barras([100, 50, 0])).toEqual({ cero: 0, barras: [{ desde: 0, largo: 100 }, { desde: 0, largo: 50 }, { desde: 0, largo: 0 }] })
  })
  it('las negativas quedan al otro lado del cero, en la misma escala', () => {
    expect(barras([300, -100])).toEqual({ cero: 25, barras: [{ desde: 25, largo: 75 }, { desde: 0, largo: 25 }] })
  })
  it('sin datos o todo en cero no divide por cero', () => {
    expect(barras([])).toEqual({ cero: 0, barras: [] })
    expect(barras([0]).barras).toEqual([{ desde: 0, largo: 0 }])
  })
})

describe('destacados', () => {
  const de = (...v: number[]) => v.map((utilidad) => ({ utilidad }))
  it('los que más dejaron y todos los que perdieron', () => {
    expect(destacados(de(1, 5, -2, 4, 3, -1), 2)).toEqual(de(5, 4, -1, -2))
  })
  it('no esconde uno solo', () => {
    expect(destacados(de(1, 2, 3), 2)).toEqual(de(3, 2, 1))
  })
})
