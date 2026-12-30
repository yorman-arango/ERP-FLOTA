// Ensayo completo con una copia ficticia: convierte, carga en un ERP de verdad (en memoria) y compara.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { clasificar, convertir } from './convertir.mjs'
import { comparar } from './comparar.mjs'
import { armar, erpVacio } from './ensayo.mjs'

const gasto = (descripcion, valor) => ({ descripcion, valor })
const clic = (nombre_snapshot, valor_snapshot) => ({ nombre_snapshot, valor_snapshot, activado: true })
const dia = (fecha, x = {}) => ({ fecha, ingreso: 200000, pasajeros: 100, acpm: 40000, conductor: 30000, gastos_varios: [], ...x })
const mes = (nombre, dias, bus_id = 'b1') => ({ bus_id, mes: nombre, 'año': 2026, semanas: [{ dias }], gasto_administracion: 0 })

function copia() {
  const tablas = {
    Bus: [{ id: 'b1', movil: 1, placa: 'AAA111', empresa: 'Uno' }, { id: 'b2', movil: 2, placa: 'AAA222', empresa: 'Hato Viejo' }],
    BusLiquidacionMensual: [
      mes('SEPTIEMBRE', [
        dia('2026-09-01', { gastos_varios: [gasto('Aceite', 50000), gasto('administración', 7000), gasto('fondo', 5000)], gastos_fijos_activados: [clic('Fondo', 5000), clic('Alistada', 2000)] }),
        dia('2026-09-02', { ingreso: 0, pasajeros: 0, acpm: 0, conductor: 0, gastos_varios: [gasto('Clutch', 90000)] }),
        dia('2026-09-03', { ingreso: 150000 }),
        dia('2026-09-04', { ingreso: 0, acpm: 0, conductor: 0, motivo_ausencia: 'Descanso' }),
        dia('2026-09-05'),
        dia('2026-10-01', { ingreso: 0, acpm: 0, conductor: 0 }),
      ]),
      mes('OCTUBRE', [
        dia('2026-10-01', { gastos_varios: [gasto('Abono administración', 10000), gasto('Reposición al promedio', 8000), gasto('mal', 0)] }),
        dia('2026-10-02', { ingreso: 200000, gastos_varios: [gasto('acpm', 6000)] }),
        dia('2026-10-03', { ingreso: 0, acpm: 9000, conductor: 0 }),
      ]),
      mes('OCTUBRE', [dia('2026-10-01', { ingreso: 999 })], 'b2'),
    ],
    Taller: [
      { id: 't1', nombre: 'Taller Uno', activo: true },
      { id: 't2', nombre: 'taller 1', alias_del_taller_id: 't1' },
    ],
    BusHistorialTaller: [{ vehiculo_id: 'b1', fecha_servicio: '2026-09-01', valor: 50000, taller_id: 't2', categoria: 'Lubricación', descripcion_servicio: 'Cambio' }],
    FacturaPendiente: [
      { id: 'f1', bus_id: 'b1', valor: 90000, fecha_emision: '2026-09-02', fecha_pago: '2026-10-02', numero_factura: 'A1', taller_id: 't1', descripcion: 'clutch' },
      { id: 'f2', bus_id: 'b1', valor: 60000, fecha_emision: '2026-09-10', fecha_pago: '2026-10-02', taller_id: 't1', descripcion: 'frenos' },
      { id: 'f3', bus_id: 'b2', valor: 60000, fecha_emision: '2026-09-10', taller_id: 't1' },
    ],
    BusPagosFactura: [{ factura_id: 'f2', fecha_pago: '2026-09-20', valor_pago: 25000 }],
    TarjetaIntegralImportacion: [1, 2].map((n) => ({ id: 'i' + n, vehiculo_id: 'b1', periodo_key: '2026-10', valor_total: 70000, vigente: true })),
    TarjetaIntegral: [1, 2].flatMap((n) => [['SEGUROS', 80000], ['ABONO', -10000]].map(([descripcion, valor]) => ({ importacion_id: 'i' + n, bus_id: 'b1', descripcion, valor }))),
    BusAbonosAdministracion: [
      { vehiculo_id: 'b1', fecha: '2026-10-15', valor: 70000, estado_registro: 'activo', origen: 'manual' },
      { vehiculo_id: 'b1', fecha: '2026-10-01', valor: 1000000, estado_registro: 'activo', origen: 'dia' },
    ],
    DocumentoVehiculo: [{ bus_id: 'b1', tipo_documento: 'SOAT', fecha_vencimiento: '2027-01-01', es_version_actual: true }],
    BusAbonosTarjetaIntegral: [], CombustibleBiomax: [], OperacionDiariaVehiculo: [], ConductorERP: [], PrestamoBus: [], PrestamoConductor: [], BusGastos: [],
  }
  const carpeta = mkdtempSync(join(tmpdir(), 'ensayo-'))
  mkdirSync(join(carpeta, 'tablas'))
  for (const [t, filas] of Object.entries(tablas)) writeFileSync(join(carpeta, 'tablas', t + '.json'), JSON.stringify(filas))
  return carpeta
}

test('clasifica cada gasto por su descripción', () => {
  for (const [texto, fecha, esperado] of [
    ['Abono administración', '2026-10-01', 'anticipo'], ['Adm', '2026-11-03', 'anticipo'], ['administración', '2026-09-30', 'otro'],
    ['fondo  sep', '2026-09-01', 'fondo'], ['Reposición al promedio', '2026-10-01', 'devolucion'], ['devolución y alistada', '2026-01-01', 'devolucion'],
    ['alistada', '2026-01-01', 'alistada'], ['varios y alistada', '2026-01-01', 'varios'], ['cambio de aceite', '2026-01-01', 'repuestos'], ['acpt', '2026-01-01', 'acpm'],
    ['almuerzo', '2026-01-01', 'otro'],
  ]) assert.equal(clasificar(texto, fecha), esperado, texto)
})

test('carga la copia completa, cuadra al peso y no se puede repetir', async () => {
  const carpeta = copia()
  const convertido = convertir(carpeta)
  const db = await erpVacio()
  await db.exec(armar(convertido.datos))
  const r = await comparar(db, carpeta, convertido)
  assert.ok(r.iguales, r.informe)
  const uno = async (sql) => Object.values((await db.query(sql)).rows[0])[0]

  assert.equal(await uno("select count(*)::int from public.registro_diario where estado_dia = 'trabajo'"), 5)
  assert.equal(await uno('select count(*)::int from public.registro_diario where conductor_id is not null or viajes is not null or neto_recibo is not null'), 0)
  assert.equal(await uno("select string_agg(anticipo || '/' || fondo, ' ' order by fecha_servicio) from public.registro_diario where estado_dia = 'trabajo'"), '0/5000 0/0 0/0 10000/0 0/0')
  assert.equal(await uno("select count(*)::int from public.registro_diario_detalle where estado = 'por_revisar'"), 0)
  assert.equal(await uno('select sum(valor)::int from public.carga_combustible'), 40000 * 5 + 6000)
  // La factura del clutch se enlaza a su gasto; la de frenos crea uno. El gasto del día no se cuenta dos veces.
  assert.equal(await uno("select string_agg(valor::text, ' ' order by valor) from public.gasto"), '60000 90000')
  assert.equal(await uno('select sum(valor)::int from public.aplicacion_pago'), 25000)
  assert.equal(await uno('select count(*)::int from public.servicio_taller where linea_id is not null'), 1)
  assert.equal(await uno('select count(*)::int from public.proveedor'), 1)
  assert.equal(await uno("select mes || ' ' || total || ' ' || pago_valor from public.tarjeta_integral"), '2026-09-01 70000 70000')

  const temas = (xs) => xs.map((x) => x.tema)
  assert.deepEqual(['Repetidos', 'Combustible', 'Facturas', 'Anticipos', 'Bus 2'].filter((t) => !temas(convertido.noCargado).includes(t)), [])
  assert.ok(convertido.porRevisar.some((x) => x.tema === 'Ingresos' && x.texto.includes('2026-09-03')), 'avisa si pasajeros × pasaje no da el ingreso')

  await assert.rejects(db.exec(armar(convertido.datos)), /empezar de cero/)
  // La comparación tiene que notar un solo peso de más.
  await db.exec("reset role; update public.registro_diario set total_recibo = total_recibo + 1 where fecha_servicio = '2026-10-02'")
  assert.equal((await comparar(db, carpeta, convertido)).iguales, false)
})
