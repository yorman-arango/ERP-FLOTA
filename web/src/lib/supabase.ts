// Cliente único de Supabase. Solo lo importa la capa de datos (src/lib/datos/);
// ESLint impide importarlo desde las pantallas.
// Aquí solo va la clave PÚBLICA (anon / publishable). La service_role jamás llega al navegador.
import { createClient } from '@supabase/supabase-js'
import type { Database } from './datos/tipos-bd'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const clavePublica = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!url || !clavePublica) {
  throw new Error(
    'Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY. Copia web/.env.example como web/.env y llena los valores.',
  )
}

export const supabase = createClient<Database>(url, clavePublica, {
  auth: { persistSession: true, autoRefreshToken: true },
})
