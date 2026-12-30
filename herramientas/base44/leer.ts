// Lo ejecuta "base44 exec" con la sesión del usuario. SOLO usa lecturas: list y count.
// Nunca imprimir un error completo: puede llevar la llave de acceso.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'

type Fila = Record<string, unknown>
// deno-lint-ignore no-explicit-any
const entidades = (globalThis as any).base44.entities
const plan = JSON.parse(readFileSync(process.env.COPIA_PLAN!, 'utf8'))
const POR_PAGINA = 500
const MAX_ARCHIVO = 60 * 1024 * 1024
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const estadoDe = (e: unknown) => {
  const x = e as { status?: number; response?: { status?: number } }
  return x?.status ?? x?.response?.status
}

async function conReintentos<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f()
    } catch (e) {
      const s = estadoDe(e)
      if (i >= 5 || (s !== undefined && s !== 429 && s < 500)) throw e
      await espera(500 * 2 ** i)
    }
  }
}

// Las claves guardadas en la app vieja (WhatsApp, etc.) no se copian.
const SECRETO = /token|secret|password|contrase|api_?key|access_?key|private_?key|credencial|credential/i
const quitadas = new Set<string>()
function limpiar(v: unknown, tabla: string): unknown {
  if (Array.isArray(v)) return v.map((x) => limpiar(x, tabla))
  if (!v || typeof v !== 'object') return v
  return Object.fromEntries(
    Object.entries(v).map(([k, x]) => {
      if (SECRETO.test(k) && x !== null && x !== '' && typeof x !== 'boolean') {
        quitadas.add(`${tabla}.${k}`)
        return [k, '(no se copia)']
      }
      return [k, limpiar(x, tabla)]
    }),
  )
}

// Solo se descargan archivos que están guardados en Base44, y sin enviar la sesión.
function esDeBase44(u: string) {
  try {
    const { protocol, hostname, pathname } = new URL(u)
    if (protocol !== 'https:') return false
    return /(^|\.)base44\.(com|app)$/.test(hostname) || (hostname.endsWith('.supabase.co') && /\/base44-\w+\//.test(pathname))
  } catch {
    return false
  }
}
const archivos = new Map<string, string>()
const enlacesDeOtros = new Set<string>()
function buscarArchivos(v: unknown, donde: string): void {
  if (typeof v === 'string') {
    for (const u of v.match(/https?:\/\/[^\s"'<>]+/g) ?? []) {
      if (!esDeBase44(u)) enlacesDeOtros.add(u)
      else if (!archivos.has(u)) archivos.set(u, donde)
    }
  } else if (Array.isArray(v)) v.forEach((x) => buscarArchivos(x, donde))
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) buscarArchivos(x, `${donde.split('.')[0]}.${k}`)
}

async function leerTabla(nombre: string) {
  const filas = new Map<string, Fila>()
  let cursor: string | undefined
  let vueltas = 0
  do {
    const p = await conReintentos(() => entidades[nombre].list({ limit: POR_PAGINA, ...(cursor ? { cursor } : {}) })) as {
      items: Fila[]; next_cursor?: string; has_more: boolean
    }
    if (!Array.isArray(p?.items)) throw new Error('respuesta inesperada')
    for (const f of p.items) filas.set(String(f.id), f)
    if (p.has_more && (!p.next_cursor || p.next_cursor === cursor)) throw new Error('la lista quedó a medias')
    cursor = p.has_more ? p.next_cursor : undefined
    if (++vueltas > 5000) throw new Error('demasiadas páginas')
  } while (cursor)
  const esperadas = await conReintentos(() => entidades[nombre].count()) as number
  return { filas: [...filas.values()], esperadas }
}

const renglones: { tabla: string; esperadas?: number; copiadas: number; primero: string; ultimo: string; nota: string }[] = []
for (const tabla of plan.tablas as string[]) {
  try {
    const { filas, esperadas } = await leerTabla(tabla)
    const limpias = filas.map((f) => limpiar(f, tabla)) as Fila[]
    limpias.forEach((f) => buscarArchivos(f, tabla))
    writeFileSync(join(plan.destino, 'tablas', tabla + '.json'), JSON.stringify(limpias, null, 1))
    const fechas = filas.map((f) => String(f.created_date ?? '').slice(0, 10)).filter(Boolean).sort()
    const nota = filas.length === esperadas ? '' : 'NO COINCIDE'
    renglones.push({ tabla, esperadas, copiadas: filas.length, primero: fechas[0] ?? '', ultimo: fechas.at(-1) ?? '', nota })
    console.log(`${nota ? '!' : 'ok'} ${tabla}: ${filas.length}${nota ? ` de ${esperadas}` : ''}`)
  } catch (e) {
    const s = estadoDe(e)
    const nota = 'NO SE PUDO COPIAR' + (s ? ` (código ${s})` : '')
    renglones.push({ tabla, copiadas: 0, primero: '', ultimo: '', nota })
    console.log(`!  ${tabla}: ${nota}`)
  }
}

const TIPOS: Record<string, string> = {
  'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'text/csv': '.csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx', 'application/vnd.ms-excel': '.xls',
}
async function bajar(url: string) {
  return await conReintentos(async () => {
    const r = await fetch(url, { signal: AbortSignal.timeout(60000) })
    if (!r.ok) {
      await r.body?.cancel()
      throw Object.assign(new Error(), { status: r.status })
    }
    const tipo = (r.headers.get('content-type') ?? '').split(';')[0].trim()
    if (tipo === 'text/html' || Number(r.headers.get('content-length') ?? 0) > MAX_ARCHIVO) {
      await r.body?.cancel()
      throw Object.assign(new Error(), { status: tipo === 'text/html' ? 415 : 413 })
    }
    const datos = new Uint8Array(await r.arrayBuffer())
    if (!datos.length) throw Object.assign(new Error(), { status: 415 })
    const ext = new URL(url).pathname.match(/\.[a-z0-9]{2,5}$/i)?.[0].toLowerCase() ?? TIPOS[tipo] ?? '.bin'
    const nombre = createHash('sha256').update(url).digest('hex').slice(0, 16) + ext
    writeFileSync(join(plan.destino, 'archivos', nombre), datos)
    return nombre
  })
}
const indice: { url: string; donde: string; archivo?: string; error?: string }[] = []
if (plan.archivos && archivos.size) {
  mkdirSync(join(plan.destino, 'archivos'), { recursive: true })
  console.log(`\nDescargando ${archivos.size} archivos (documentos y fotos)...`)
  const cola = [...archivos]
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let x = cola.shift(); x; x = cola.shift()) {
      const [url, donde] = x
      try {
        indice.push({ url, donde, archivo: await bajar(url) })
      } catch (e) {
        indice.push({ url, donde, error: String(estadoDe(e) ?? 'sin conexión') })
      }
    }
  }))
}
writeFileSync(join(plan.destino, 'archivos.json'), JSON.stringify({ descargas: indice, enlacesDeOtros: [...enlacesDeOtros] }, null, 1))

const malas = renglones.filter((r) => r.nota)
const sinBajar = indice.filter((a) => a.error)
const total = renglones.reduce((s, r) => s + r.copiadas, 0)
// El resumen no lleva datos personales: solo nombres de tablas, cantidades y fechas.
writeFileSync(join(plan.destino, 'resumen.md'), [
  '# Copia de Base44', '',
  `Fecha: ${new Date().toISOString()}`, '',
  '| Tabla | En Base44 | Copiadas | Primer registro | Último registro | Nota |', '|---|---|---|---|---|---|',
  ...renglones.map((r) => `| ${r.tabla} | ${r.esperadas ?? '?'} | ${r.copiadas} | ${r.primero} | ${r.ultimo} | ${r.nota} |`), '',
  `Total de registros copiados: ${total}`,
  `Archivos: ${plan.archivos ? `${indice.length - sinBajar.length} descargados, ${sinBajar.length} sin descargar` : `${archivos.size} encontrados, no se pidió descargarlos`}`,
  `Enlaces a otros sitios (no se descargan): ${enlacesDeOtros.size}`,
  `Claves que no se copiaron: ${[...quitadas].join(', ') || 'ninguna'}`,
  `Tablas de la lista que no existen en la app: ${plan.noExisten.join(', ') || 'ninguna'}`,
  `Tablas de la app que no se copiaron: ${plan.otras.join(', ') || 'ninguna'}`, '',
].join('\n'))

console.log(`\n${total} registros de ${renglones.length} tablas. Archivos descargados: ${indice.length - sinBajar.length} de ${plan.archivos ? archivos.size : 0}.`)
if (malas.length) console.log(`Por revisar: ${malas.map((r) => r.tabla).join(', ')}`)
if (sinBajar.length) console.log(`${sinBajar.length} archivos no se pudieron bajar; quedaron anotados en archivos.json.`)
if (plan.otras.length) console.log(`Otras ${plan.otras.length} tablas de la app no se copiaron; están nombradas en resumen.md.`)
if (malas.length) process.exitCode = 2
