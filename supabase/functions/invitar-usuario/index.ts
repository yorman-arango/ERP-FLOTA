// Edge Function: invitar-usuario
//
// Envía el correo de invitación de Supabase Auth para una fila de `invitacion` ya creada.
// Necesita la service_role (para auth.admin.inviteUserByEmail), por eso vive aquí y no en el navegador.
//
// Seguridad:
//   - La invitación se lee con el token DEL USUARIO que llama (RLS): si no es propietario de esa
//     organización, no la ve y no se envía nada.
//   - La service_role solo se usa para enviar el correo; nunca para leer o escribir tablas.
//   - redirigir_a solo se acepta si Supabase lo tiene en Auth → URL Configuration → Redirect URLs.
//
// Variables: SUPABASE_URL, SUPABASE_ANON_KEY y SUPABASE_SERVICE_ROLE_KEY las pone Supabase solo.
//
// Publicar:  npx supabase functions deploy invitar-usuario --project-ref <id-del-proyecto>
// (o pegar este archivo en el panel: Edge Functions → Deploy a new function → nombre «invitar-usuario»).

import { createClient } from 'npm:@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function responder(estado: number, cuerpo: Record<string, unknown>): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return responder(405, { mensaje: 'Método no permitido.' })

  const autorizacion = req.headers.get('Authorization')
  if (!autorizacion) return responder(401, { mensaje: 'Inicia sesión de nuevo.' })

  let invitacionId: string | undefined
  let redirigirA: string | undefined
  try {
    const cuerpo = await req.json()
    invitacionId = typeof cuerpo.invitacion_id === 'string' ? cuerpo.invitacion_id : undefined
    redirigirA = typeof cuerpo.redirigir_a === 'string' ? cuerpo.redirigir_a : undefined
  } catch {
    // cuerpo inválido: se responde abajo
  }
  if (!invitacionId) return responder(400, { mensaje: 'Falta la invitación.' })

  const url = Deno.env.get('SUPABASE_URL')!
  const comoUsuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: autorizacion } },
    auth: { persistSession: false },
  })

  // RLS: solo el propietario de la organización ve la invitación.
  const { data: invitacion, error } = await comoUsuario
    .from('invitacion')
    .select('id, correo, aceptada_en, anulada_en, vence_en')
    .eq('id', invitacionId)
    .maybeSingle()

  if (error) return responder(500, { mensaje: 'No se pudo leer la invitación.' })
  if (!invitacion) return responder(403, { mensaje: 'No tienes permiso para enviar esta invitación.' })
  if (invitacion.aceptada_en || invitacion.anulada_en) {
    return responder(409, { mensaje: 'Esa invitación ya fue aceptada o anulada.' })
  }
  if (new Date(invitacion.vence_en) <= new Date()) {
    return responder(409, { mensaje: 'La invitación venció.' })
  }

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error: errorEnvio } = await admin.auth.admin.inviteUserByEmail(invitacion.correo, {
    redirectTo: redirigirA,
  })

  if (errorEnvio) {
    // Ya tiene cuenta: no hace falta correo; la membresía se crea la próxima vez que ingrese.
    if (errorEnvio.code === 'email_exists' || /already been registered/i.test(errorEnvio.message)) {
      return responder(200, { estado: 'ya_tiene_cuenta' })
    }
    if (errorEnvio.code === 'over_email_send_rate_limit') {
      return responder(429, { mensaje: 'Se enviaron demasiados correos. Espera unos minutos.' })
    }
    console.error('inviteUserByEmail', errorEnvio.code, errorEnvio.message)
    return responder(502, { mensaje: 'Supabase no pudo enviar el correo.' })
  }

  return responder(200, { estado: 'enviada' })
})
