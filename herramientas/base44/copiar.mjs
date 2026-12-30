// Copia de SOLO LECTURA de los datos de Base44 a una carpeta fuera del repositorio.
// Uso: node copiar.mjs <enlace o ID de la app> [--incluir Tabla1,Tabla2] [--sin-archivos] [--destino carpeta]
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { delimiter, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { EXCLUIDAS, TABLAS } from './tablas.mjs'

const aqui = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const valor = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined)
const parar = (texto) => {
  console.error('\nNo se pudo continuar: ' + texto)
  process.exit(1)
}

const app = (args[0] ?? '').match(/(?:^|\/apps\/)([0-9a-f]{24})(?:[/?#]|$)/i)?.[1]
if (!app) parar('escribe entre comillas el enlace de tu app, el que se ve al editarla: https://app.base44.com/apps/...')

const req = createRequire(import.meta.url)
let cli
let carpetaDeno
try {
  cli = join(aqui, 'node_modules', 'base44', 'bin', 'run.js')
  if (!existsSync(cli)) throw new Error()
  const paquete = `@deno/${process.platform}-${process.arch}` + (process.platform === 'linux' ? '-glibc' : '')
  carpetaDeno = dirname(req.resolve(paquete + '/package.json', { paths: [dirname(req.resolve('deno/package.json'))] }))
} catch {
  parar('faltan los programas. Ejecuta primero "npm install" en la carpeta herramientas/base44.')
}
const clavePath = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') ?? 'PATH'
const env = { ...process.env, [clavePath]: carpetaDeno + delimiter + (process.env[clavePath] ?? '') }
const base44 = (a, opciones = {}) => spawnSync(process.execPath, [cli, ...a], { env, encoding: 'utf8', ...opciones })

// El destino nunca puede quedar dentro de un repositorio: son datos personales.
const sello = new Date().toLocaleString('sv').replace(' ', '_').replaceAll(':', '')
const destino = resolve(valor('--destino') ?? join(aqui, '..', '..', '..', 'copia-base44'), sello)
for (let c = destino; ; c = dirname(c)) {
  if (existsSync(join(c, '.git'))) parar('la carpeta de destino está dentro de un repositorio de Git.')
  if (dirname(c) === c) break
}

if (base44(['whoami']).status !== 0) {
  console.log('Primero inicia sesión en Base44, con la cuenta dueña o editora de la app. Se abre en tu navegador.')
  if (base44(['login'], { stdio: 'inherit' }).status !== 0) parar('no se inició la sesión en Base44.')
}

mkdirSync(join(destino, 'tablas'), { recursive: true })
console.log('Leyendo la lista de tablas...')
const archivoEsquemas = join(destino, 'esquemas.json')
const r = base44(['api', 'fetch', 'GET', '/api/apps/{app_id}/entity-schemas', '--app-id', app, '--output', archivoEsquemas])
let existentes
try {
  existentes = JSON.parse(readFileSync(archivoEsquemas, 'utf8')).schemas.map((e) => e.entity_name)
} catch {
  parar('Base44 no entregó la lista de tablas. Revisa el enlace y que tu cuenta sea dueña o editora de la app.\n' + (r.stderr ?? '').trim().slice(-600))
}

const incluir = (valor('--incluir') ?? '').split(',').map((t) => t.trim()).filter(Boolean)
const raras = incluir.filter((t) => !existentes.includes(t))
if (raras.length) parar('en la app no existe: ' + raras.join(', '))
const pedidas = new Set([...TABLAS, ...incluir])
const plan = {
  destino,
  archivos: !args.includes('--sin-archivos'),
  tablas: existentes.filter((t) => pedidas.has(t)),
  otras: existentes.filter((t) => !pedidas.has(t)).map((t) => (EXCLUIDAS[t] ? `${t} (${EXCLUIDAS[t]})` : t)),
  noExisten: TABLAS.filter((t) => !existentes.includes(t)),
}
if (!plan.tablas.length) parar('esa app no tiene ninguna tabla del ERP de buses. ¿Es el enlace correcto?')
const archivoPlan = join(destino, 'plan.json')
writeFileSync(archivoPlan, JSON.stringify(plan, null, 2))

console.log(`Copiando ${plan.tablas.length} tablas. La primera vez tarda un poco en empezar.\n`)
const hijo = spawn(process.execPath, [cli, 'exec', '--app-id', app, '--privileged'], {
  env: { ...env, COPIA_PLAN: archivoPlan },
  stdio: ['pipe', 'inherit', 'inherit'],
})
hijo.stdin.end(readFileSync(join(aqui, 'leer.ts'), 'utf8'))
hijo.on('close', (codigo) => {
  if (!existsSync(join(destino, 'resumen.md'))) parar('la copia no terminó. Copia el mensaje de arriba y pásalo por el chat.')
  console.log(`\nCopia guardada en: ${destino}`)
  console.log('Tiene datos personales: no la subas a GitHub ni la envíes por chat o correo.')
  process.exitCode = codigo ?? 1
})
