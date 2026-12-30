import { describe, expect, it } from 'vitest'
import type { Concepto, CuadreRecibo, Recibo } from '../../lib/datos'
import { aDatos, aFormulario, explicarCuadre } from './recibo'

// Datos ficticios.
const concepto = (id: string, codigo: string | null, sentido: Concepto['sentido'] = 'descuento'): Concepto => ({
  id,
  codigo,
  nombre: id,
  sentido,
  activo: true,
  categoria_id: 'cat',
})
const CONCEPTOS = [
  concepto('c-sueldo', 'sueldo'),
  concepto('c-alistada', 'alistada'),
  concepto('c-varios', 'varios'),
  concepto('c-rifa', 'rifa'),
]
const SUGERENCIAS = { conductorId: 'cond-1', alistada: 5000 }

const RECIBO = {
  registro: {
    id: 'r1',
    estado_dia: 'trabajo',
    conductor_id: 'cond-2',
    pasajeros: 100,
    viajes: 5,
    total_recibo: 200000,
    neto_recibo: -1000,
    origen: 'base44',
    sin_tanqueo: false,
    observaciones: null,
  },
  lineas: [
    { id: 'l1', concepto_id: 'c-sueldo', sentido: 'descuento', valor: 50000, detalle: null },
    { id: 'l2', concepto_id: 'c-rifa', sentido: 'descuento', valor: 9000, detalle: 'navidad' },
    { id: 'l3', concepto_id: 'c-sueldo', sentido: 'descuento', valor: 1000, detalle: null },
  ],
  cargas: [{ id: 'g1', fecha_caja: '2026-02-20', valor: 40000, galones: 3.5, km: 900, pagado_con: 'otro_medio' }],
} as unknown as Recibo

describe('aFormulario', () => {
  it('recibo nuevo: propone conductor y alistada', () => {
    const f = aFormulario(null, CONCEPTOS, SUGERENCIAS)
    expect(f.conductor_id).toBe('cond-1')
    expect(f.fijos.map((l) => [l.concepto_id, l.valor])).toEqual([
      ['c-alistada', '5000'],
      ['c-varios', ''],
      ['c-sueldo', ''],
    ])
  })

  it('recibo guardado: no propone nada que el papel no traiga', () => {
    const f = aFormulario(RECIBO, CONCEPTOS, SUGERENCIAS)
    expect(f.conductor_id).toBe('cond-2')
    expect(f.fijos.find((l) => l.concepto_id === 'c-alistada')?.valor).toBe('')
  })
})

describe('día traído de Base44', () => {
  it('sin conductor, viajes ni neto: no los inventa al abrirlo ni al guardarlo', () => {
    const viejo = { ...RECIBO, registro: { ...RECIBO.registro, conductor_id: null, viajes: null, neto_recibo: null } } as Recibo
    const f = aFormulario(viejo, CONCEPTOS, SUGERENCIAS)
    expect(f.conductor_id).toBe('')
    const d = aDatos(f, 'bus', '2026-02-10', 'r1')
    expect([d.conductor_id, d.viajes, d.neto_recibo]).toEqual([null, null, null])
  })
})

describe('aDatos', () => {
  it('ida y vuelta: conserva ids, conceptos repetidos, neto negativo y datos del tanqueo', () => {
    const d = aDatos(aFormulario(RECIBO, CONCEPTOS, SUGERENCIAS), 'bus', '2026-02-10', 'r1')
    expect(d.lineas.map((l) => l.id).sort()).toEqual(['l1', 'l2', 'l3'])
    expect(d.neto_recibo).toBe(-1000)
    expect(d.origen).toBe('base44')
    expect(d.cargas).toEqual([
      { id: 'g1', fecha_caja: '2026-02-20', valor: 40000, galones: 3.5, km: 900, pagado_con: 'otro_medio' },
    ])
  })

  it('no envía valores vacíos ni en cero', () => {
    const f = aFormulario(null, CONCEPTOS, { conductorId: null, alistada: 0 })
    const d = aDatos({ ...f, total: '10.000', neto: '10.000' }, 'bus', '2026-02-10')
    expect(d.lineas).toEqual([])
    expect(d.cargas).toEqual([])
    expect(d.pasajeros).toBeNull()
    expect(d.total_recibo).toBe(10000)
  })

  it('"no tanqueó" se ignora si hay un tanqueo', () => {
    const f = aFormulario(RECIBO, CONCEPTOS, SUGERENCIAS)
    expect(aDatos({ ...f, sin_tanqueo: true }, 'bus', '2026-02-10').sin_tanqueo).toBe(false)
    expect(aDatos({ ...f, sin_tanqueo: true, cargas: [] }, 'bus', '2026-02-10').sin_tanqueo).toBe(true)
  })

  it('un día sin trabajar va vacío', () => {
    const d = aDatos({ ...aFormulario(RECIBO, CONCEPTOS, SUGERENCIAS), trabajo: false }, 'bus', '2026-02-10', 'r1')
    expect(d).toMatchObject({ estado_dia: 'no_trabajo', conductor_id: null, total_recibo: null, lineas: [], cargas: [] })
  })
})

describe('anticipo y fondo', () => {
  it('cero se muestra vacío; vacío se guarda como cero', () => {
    const f = aFormulario({ ...RECIBO, registro: { ...RECIBO.registro, anticipo: 100000, fondo: 0 } }, CONCEPTOS, SUGERENCIAS)
    expect([f.anticipo, f.fondo]).toEqual(['100000', ''])
    const d = aDatos(f, 'bus', '2026-02-10', 'r1')
    expect([d.anticipo, d.fondo]).toEqual([100000, 0])
  })

  it('un día sin trabajar no lleva nada', () => {
    const f = { ...aFormulario(null, CONCEPTOS, SUGERENCIAS), trabajo: false, anticipo: '5000', fondo: '1000' }
    const d = aDatos(f, 'bus', '2026-02-10')
    expect([d.anticipo, d.fondo]).toEqual([0, 0])
  })
})

describe('explicarCuadre', () => {
  const bien: CuadreRecibo = {
    neto_calculado: 100000,
    diferencia_neto: 0,
    total_esperado: null,
    diferencia_total: null,
    sueldo_esperado: null,
    diferencia_sueldo: null,
    neto_cuadra: true,
    total_cuadra: null,
    sueldo_cuadra: null,
    cuadra: true,
    falta_acpm: false,
  }
  const limpio = (c: CuadreRecibo) => explicarCuadre(c).map((t) => t.replace(/\s/g, ' '))

  it('lo que no se puede comprobar no genera avisos', () => {
    expect(explicarCuadre(bien)).toEqual([])
  })

  it('distingue si falta o sobra plata', () => {
    expect(limpio({ ...bien, neto_cuadra: false, diferencia_neto: 25000 })[0]).toMatch(/^Faltan \$ 25\.000 por explicar/)
    expect(limpio({ ...bien, neto_cuadra: false, diferencia_neto: -25000 })[0]).toMatch(/^Sobran \$ 25\.000/)
  })
})
