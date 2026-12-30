// Ensayo de la carga: arma el ERP completo en la memoria de este computador, carga la copia y la compara mes a mes.
// No se conecta a internet ni toca el ERP publicado. Uso: node ensayo.mjs <carpeta de la copia>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PGlite } from '@electric-sql/pglite'
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist'
import { convertir } from './convertir.mjs'
import { comparar } from './comparar.mjs'

const aqui = fileURLToPath(new URL('.', import.meta.url))
export const DUENO = 'a0000000-0000-0000-0000-000000000001'

/** Lo mínimo de Supabase que necesitan las migraciones. */
const SUPABASE = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb, email_confirmed_at timestamptz default now(), created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $f$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $f$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create schema storage;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text);
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;`

export async function erpVacio() {
  const db = await PGlite.create({ extensions: { btree_gist } })
  await db.exec(SUPABASE)
  const carpeta = join(aqui, '..', '..', 'supabase', 'migrations')
  for (const f of readdirSync(carpeta).sort()) await db.exec(readFileSync(join(carpeta, f), 'utf8'))
  await db.exec(`insert into auth.users (id, email) values ('${DUENO}', 'ensayo@prueba.local');
    insert into public.organizacion (nombre) values ('Ensayo');
    insert into public.membresia (organizacion_id, usuario_id, rol) select id, '${DUENO}', 'propietario' from public.organizacion;`)
  return db
}

export const armar = (datos) => {
  const texto = JSON.stringify(datos)
  if (texto.includes('$datos$') || texto.includes('$carga$')) throw new Error('La copia tiene un texto que rompe la carga')
  return readFileSync(join(aqui, 'cargar.sql'), 'utf8').replace('__DATOS__', () => texto)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const copia = process.argv[2]
  if (!copia) {
    console.error('Falta la carpeta de la copia. Uso: node ensayo.mjs <carpeta>')
    process.exit(1)
  }
  const convertido = convertir(copia)
  const sql = armar(convertido.datos)
  const db = await erpVacio()
  console.log('ERP de ensayo listo. Cargando…')
  await db.exec(sql)
  const { informe, iguales, meses } = await comparar(db, copia, convertido)
  writeFileSync(join(copia, 'cargar.sql'), sql)
  writeFileSync(join(copia, 'ensayo.md'), informe)
  console.log(`${meses} meses comparados: ${iguales ? 'todo cuadra' : 'HAY DIFERENCIAS'}. Informe en ${join(copia, 'ensayo.md')}`)
  process.exitCode = iguales ? 0 : 1
}
