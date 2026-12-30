import { describe, expect, it } from 'vitest'
import { claveCobro, diferenciaConTotal, interpretar, mismaPlaca, parecido } from './interpretar'

// Texto ficticio con los errores que comete el lector: códigos con letras, signos sueltos y una base antes del valor.
const CUERPO = `EMPRESA: EMPRESA FICTICIA S.A  NOTA CONTABLE
NIT:   900000000   TELEFONO: 000 0000   TARJETA INTEGRAL
CLIENTE: PERSONA FICTICIA   PLACA:   AAA1O1   RUTA: — 1
NIT:   1000000000   VEH:   VEH 0001   PERIODO: 2026-07
AGRO06   REPOSICION   $60.000,00
AGROII   TECNOLOGÍA   $1.540.000,00
— ¡ SER147   SINIESTRO S. G.   $160.000,00
SER028   DOTACION   CONDUCTOR FICTICIO   $39.000,00
SER038   FACTOR DE CORRECCION   CONDUCTOR FICTICIO   0,00   $2.000.000,00   $110.000,00
SERI61 [NOMINA CONDUCTOR   CONDUCTOR FICTICIO   $2.000.000,00
SER200   AJUSTE   -$9.000,00
CUALQUIER EVENTUALIDAD, COMUNICARSE AL TELEFONO: 000 00 00
SERVICIO LA 24 HORAS, PARA LOS FINES DE SEMANA Y FESTIVOS.
¡AGROOS |PRESTACIONESSOCIALES |] 183%   (ANT. COMBUSTIBLE: | ————...8,00`
const PIE = `SERVICIO LA 24 HORAS.   TOTAL:   $3.900.000,00
   ANTICIPOS:
   ANT COMBUSTIBLE:   00
NETO:   $3.800.000,00`

describe('interpretar', () => {
  const t = interpretar(CUERPO, PIE)

  it('lee la placa, el periodo y los totales', () => {
    expect(t).toMatchObject({ placa: 'AAA1O1', periodo: '2026-07', numero: null, total: 3900000, anticipos: 100000 })
  })

  it('lee cada cobro con su último valor y sin el nombre del conductor', () => {
    expect(t.cobros).toEqual([
      { nombre: 'REPOSICION', valor: 60000 },
      { nombre: 'TECNOLOGÍA', valor: 1540000 },
      { nombre: 'SINIESTRO S. G.', valor: 160000 },
      { nombre: 'DOTACION', valor: 39000 },
      { nombre: 'FACTOR DE CORRECCION', valor: 110000 },
      { nombre: 'NOMINA CONDUCTOR', valor: 2000000 },
      { nombre: 'AJUSTE', valor: -9000 },
    ])
    expect(diferenciaConTotal(t.total!, t.cobros.map((c) => c.valor))).toBe(0)
  })

  it('deja vacío lo que no entiende', () => {
    expect(interpretar('una foto borrosa', 'TOTAL: ???')).toEqual({ placa: null, periodo: null, numero: null, total: null, anticipos: null, cobros: [] })
    expect(interpretar('', 'TOTAL: $100.000,00\nNETO: ???')).toMatchObject({ total: 100000, anticipos: null })
  })
})

describe('comparaciones', () => {
  it('reconoce la placa aunque el lector cambie una letra por un número', () => {
    expect(mismaPlaca('AAA1O1', 'AAA101')).toBe(true)
    expect(mismaPlaca('AAA101', 'AAA102')).toBe(false)
  })

  it('compara los cobros sin tildes ni signos', () => {
    expect(claveCobro('Tecnología S. A.')).toBe('TECNOLOGIASA')
  })

  it('propone un cobro casi igual, pero no uno que ya existe ni uno distinto', () => {
    const conocidos = ['NOMINA CONDUCTOR', 'DOTACION']
    expect(parecido('NOMlNA CONDUCTOR', conocidos)).toBe('NOMINA CONDUCTOR')
    expect(parecido('Dotación', conocidos)).toBeNull()
    expect(parecido('REPOSICION', conocidos)).toBeNull()
  })

  it('dice cuánto falta para el total', () => {
    expect(diferenciaConTotal(1000, [700, null, -50])).toBe(350)
  })
})
