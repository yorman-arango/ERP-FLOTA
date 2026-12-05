// Traduce los errores de Supabase/Postgres a mensajes claros en español.
// La base de datos es la que impone las reglas (UNIQUE, CHECK, RLS); aquí solo se explican.

export class ErrorDeDatos extends Error {
  readonly codigo: string | undefined

  constructor(mensaje: string, codigo?: string) {
    super(mensaje)
    this.name = 'ErrorDeDatos'
    this.codigo = codigo
  }
}

// Forma mínima de los errores de PostgREST (PostgrestError) y de Supabase Auth (AuthError).
export type ErrorCrudo = {
  code?: string
  message?: string
  details?: string | null
  hint?: string | null
}

// Mensaje por nombre de restricción de la base de datos.
const MENSAJES_RESTRICCION: Record<string, (detalle: string | undefined) => string> = {
  vehiculo_placa_unica: (detalle) => {
    const placa = detalle?.match(/\(organizacion_id, placa\)=\([^,]+, ([^)]+)\)/)?.[1]
    return placa
      ? `Ya existe un vehículo con la placa ${placa}.`
      : 'Ya existe un vehículo con esa placa.'
  },
  vehiculo_placa_canonica: () => 'La placa debe tener al menos 5 letras o números.',
  vehiculo_inactivo_requiere_motivo: () => 'Indica por qué se inactiva el vehículo.',
  organizacion_nombre_check: () => 'Escribe el nombre de la organización.',
}

const MENSAJES_AUTH: Record<string, string> = {
  invalid_credentials: 'Correo o contraseña incorrectos.',
  email_not_confirmed: 'Tu correo todavía no está confirmado. Revisa tu bandeja de entrada.',
  user_banned: 'Tu usuario está bloqueado. Habla con el propietario de la organización.',
  over_request_rate_limit: 'Demasiados intentos. Espera unos minutos y vuelve a intentar.',
}

function restriccionDe(error: ErrorCrudo): string | undefined {
  return error.message?.match(/constraint "([^"]+)"/)?.[1]
}

export function traducirError(error: unknown): ErrorDeDatos {
  if (error instanceof ErrorDeDatos) return error

  if (error instanceof TypeError && /fetch/i.test(error.message)) {
    return new ErrorDeDatos('No hay conexión. Revisa tu internet e intenta de nuevo.', 'sin_conexion')
  }

  const e = (typeof error === 'object' && error !== null ? error : {}) as ErrorCrudo
  const codigo = e.code

  if (codigo && MENSAJES_AUTH[codigo]) return new ErrorDeDatos(MENSAJES_AUTH[codigo], codigo)

  const restriccion = restriccionDe(e)
  if (restriccion && MENSAJES_RESTRICCION[restriccion]) {
    return new ErrorDeDatos(MENSAJES_RESTRICCION[restriccion](e.details ?? undefined), codigo)
  }

  switch (codigo) {
    case '23505':
      return new ErrorDeDatos('Ese registro ya existe.', codigo)
    case '23514':
      return new ErrorDeDatos('Algún dato no cumple las reglas. Revisa el formulario.', codigo)
    case '42501':
      return new ErrorDeDatos('No tienes permiso para esta acción.', codigo)
    case '28000':
    case 'PGRST301':
      return new ErrorDeDatos('Tu sesión terminó. Vuelve a iniciar sesión.', codigo)
    case 'PGRST116':
      return new ErrorDeDatos('No se encontró el registro o no tienes permiso para verlo.', codigo)
  }

  return new ErrorDeDatos('Ocurrió un error inesperado. Intenta de nuevo.', codigo)
}
