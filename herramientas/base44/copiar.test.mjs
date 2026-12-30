// Prueba completa: el programa real, con la herramienta real de Base44, contra un Base44 simulado. Datos ficticios.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'

const APP = '0123456789abcdef01234567'
const fecha = (i) => new Date(Date.UTC(2026, 0, 1 + (i % 150))).toISOString()
const jwt = (o) => [{ alg: 'none' }, o].map((x) => Buffer.from(JSON.stringify(x)).toString('base64url')).join('.') + '.x'
const LLAVE = jwt({ sub: 'prueba@prueba.local', exp: 4102444800 })

function base44Falso(tablas, { contar = {}, fallar = {}, mudas = [] } = {}) {
  const vistos = []
  const servidor = createServer((q, s) => {
    const u = new URL(q.url, 'http://x')
    vistos.push({ metodo: q.method, ruta: u.pathname, rls: q.headers['x-bypass-rls'] })
    const json = (c, o) => { s.writeHead(c, { 'content-type': 'application/json' }); s.end(JSON.stringify(o)) }
    if (u.pathname.endsWith('/published-url')) return json(200, { url: `http://localhost:${servidor.address().port}` })
    if (/userinfo|\/me$/.test(u.pathname)) return json(200, { email: 'prueba@prueba.local', name: 'Prueba', id: 'u' })
    if (u.pathname.endsWith('/auth/token')) return json(200, { token: LLAVE })
    if (u.pathname.endsWith('/entity-schemas')) return json(200, { schemas: Object.keys(tablas).map((n) => ({ entity_name: n, entity_schema: {} })) })
    const m = u.pathname.match(/\/entities\/(\w+)(\/v2\/list|\/count)$/)
    if (!m) return json(404, {})
    const [, n, que] = m
    if (mudas.includes(n)) return json(403, { message: 'no' })
    if (fallar[n]-- > 0) return json(503, {})
    if (que === '/count') return json(200, { count: contar[n] ?? tablas[n].length })
    const desde = Number(u.searchParams.get('cursor') ?? 0)
    const hasta = desde + Number(u.searchParams.get('limit'))
    json(200, { items: tablas[n].slice(desde, hasta), has_more: hasta < tablas[n].length, next_cursor: hasta < tablas[n].length ? String(hasta) : null })
  })
  return new Promise((r) => servidor.listen(0, () => r({ servidor, vistos, url: `http://localhost:${servidor.address().port}` })))
}
const correr = (args, env = {}) => new Promise((r) => {
  const h = spawn(process.execPath, ['copiar.mjs', ...args], { cwd: import.meta.dirname, env: { ...process.env, ...env } })
  let texto = ''
  h.stdout.on('data', (d) => (texto += d)); h.stderr.on('data', (d) => (texto += d))
  h.on('close', (codigo) => r({ codigo, texto }))
})
const nueva = () => mkdtempSync(join(tmpdir(), 'copia-'))
const leer = (d, ...r) => readFileSync(join(d, readdirSync(d)[0], ...r), 'utf8')

test('copia todo, solo lee y avisa lo que no cuadra', { timeout: 120000 }, async () => {
  const gastos = Array.from({ length: 1203 }, (_, i) => ({ id: 'g' + i, created_date: fecha(i), valor: i, nota: 'Reparación ñ' }))
  const { servidor, vistos, url } = await base44Falso({
    Gasto: gastos, Bus: [{ id: 'b1', created_date: fecha(0), placa: 'AAA111' }], Taller: [], Giro: [{ id: 'x' }], Empresa: [{ id: 'e' }],
    ConfiguracionERP: [{ id: 'c', whatsapp_token: 'SECRETO-1', otros: { api_key: 'SECRETO-2' } }], ProductoTienda: [{ id: 't' }], HistorialCambio: [{ id: 'h' }],
  }, { contar: { Giro: 2 }, fallar: { Bus: 1 }, mudas: ['Empresa'] })
  const d = nueva()
  const { codigo, texto } = await correr([`https://app.base44.com/apps/${APP}/editor/preview`, '--destino', d], { BASE44_API_URL: url, BASE44_ACCESS_TOKEN: LLAVE })
  servidor.close()
  assert.equal(codigo, 2, texto)
  const copia = JSON.parse(leer(d, 'tablas', 'Gasto.json'))
  assert.equal(copia.length, 1203)
  assert.equal(copia[0].nota, 'Reparación ñ')
  assert.equal(JSON.parse(leer(d, 'tablas', 'Bus.json')).length, 1)
  assert.deepEqual(JSON.parse(leer(d, 'tablas', 'Taller.json')), [])
  const resumen = leer(d, 'resumen.md')
  assert.match(resumen, /\| Gasto \| 1203 \| 1203 \| 2026-01-01 \| 2026-05-30 \|  \|/)
  assert.match(resumen, /\| Giro \| 2 \| 1 \|.*NO COINCIDE/)
  assert.match(resumen, /\| Empresa \| \? \| 0 \|.*NO SE PUDO COPIAR \(código 403\)/)
  assert.match(resumen, /no se copiaron: ProductoTienda, HistorialCambio/)
  assert.doesNotMatch(leer(d, 'tablas', 'ConfiguracionERP.json'), /SECRETO/)
  assert.ok(!texto.includes(LLAVE) && !resumen.includes(LLAVE))
  assert.ok(vistos.every((v) => v.metodo === 'GET'), 'solo lecturas')
  assert.ok(vistos.filter((v) => v.ruta.includes('/entities/')).every((v) => v.rls === 'true'), 'lee sin filtros por usuario')
  assert.ok(!vistos.some((v) => /ProductoTienda|HistorialCambio/.test(v.ruta)))
})

test('descarga solo los archivos de Base44 y anota los que fallan', async () => {
  const d = nueva()
  mkdirSync(join(d, 'tablas'))
  const url = 'https://media.base44.com/files/a/ti junio.pdf'.replace(' ', '%20')
  const filas = [
    { id: '1', foto: url, lista: [url, 'https://base44.app/api/no-esta.png'], pagina: 'https://base44.app/api/pagina' },
    { id: '2', externo: 'https://otro.example/base44-prod/x.png', falso: 'https://base44.com.malo.example/x', plano: 'http://base44.app/x' },
  ]
  writeFileSync(join(d, 'plan.json'), JSON.stringify({ destino: d, archivos: true, tablas: ['Bus'], otras: [], noExisten: [] }))
  const pedidos = []
  globalThis.base44 = { entities: { Bus: { list: async () => ({ items: filas, has_more: false }), count: async () => 2 } } }
  globalThis.fetch = async (u, o) => {
    pedidos.push(u)
    assert.equal(o.headers, undefined)
    if (u === url) return new Response('%PDF', { headers: { 'content-type': 'application/pdf' } })
    if (u.includes('pagina')) return new Response('<html>', { headers: { 'content-type': 'text/html' } })
    return new Response('', { status: 404 })
  }
  process.env.COPIA_PLAN = join(d, 'plan.json')
  await import(pathToFileURL(join(import.meta.dirname, 'leer.ts')))
  assert.equal(pedidos.length, 3)
  const { descargas, enlacesDeOtros } = JSON.parse(readFileSync(join(d, 'archivos.json'), 'utf8'))
  assert.equal(enlacesDeOtros.length, 3)
  const ok = descargas.filter((a) => a.archivo)
  assert.equal(ok.length, 1)
  assert.equal(ok[0].donde, 'Bus.foto')
  assert.equal(readFileSync(join(d, 'archivos', ok[0].archivo), 'utf8'), '%PDF')
  assert.deepEqual(descargas.filter((a) => a.error).map((a) => a.error).sort(), ['404', '415'])
})

test('no escribe dentro de un repositorio ni acepta un enlace malo', async () => {
  const dentro = await correr([APP, '--destino', join(import.meta.dirname, 'x')])
  assert.equal(dentro.codigo, 1)
  assert.match(dentro.texto, /dentro de un repositorio/)
  assert.ok(!existsSync(join(import.meta.dirname, 'x')))
  assert.match((await correr(['https://app.base44.com/'])).texto, /enlace de tu app/)
})
