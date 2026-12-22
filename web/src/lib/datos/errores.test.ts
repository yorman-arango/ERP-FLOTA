import { describe, expect, it } from 'vitest'
import { ErrorDeDatos, restriccionDe, traducirError } from './errores'

// Mensajes reales de Postgres/PostgREST, copiados con su forma exacta.
describe('traducirError', () => {
  it('placa repetida: nombra la placa (RN-DAT-03)', () => {
    const e = traducirError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "vehiculo_placa_unica"',
      details: 'Key (organizacion_id, placa)=(6f1c2b0e-0000-4000-8000-000000000001, ABC123) already exists.',
    })
    expect(e.message).toBe('Ya existe un vehículo con la placa ABC123.')
    expect(e.codigo).toBe('23505')
  })

  it('placa repetida sin detalle: mensaje genérico de placa', () => {
    const e = traducirError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "vehiculo_placa_unica"',
    })
    expect(e.message).toBe('Ya existe un vehículo con esa placa.')
  })

  it('placa demasiado corta', () => {
    const e = traducirError({
      code: '23514',
      message: 'new row for relation "vehiculo" violates check constraint "vehiculo_placa_canonica"',
    })
    expect(e.message).toBe('La placa debe tener al menos 5 letras o números.')
  })

  it('inactivar sin motivo', () => {
    const e = traducirError({
      code: '23514',
      message: 'new row for relation "vehiculo" violates check constraint "vehiculo_inactivo_requiere_motivo"',
    })
    expect(e.message).toBe('Indica por qué se inactiva el vehículo.')
  })

  it('RLS: sin permiso', () => {
    const e = traducirError({ code: '42501', message: 'new row violates row-level security policy for table "vehiculo"' })
    expect(e.message).toBe('No tienes permiso para esta acción.')
  })

  it('credenciales de Supabase Auth', () => {
    expect(traducirError({ code: 'invalid_credentials', message: 'Invalid login credentials' }).message).toBe(
      'Correo o contraseña incorrectos.',
    )
  })

  it('sin conexión', () => {
    expect(traducirError(new TypeError('Failed to fetch')).codigo).toBe('sin_conexion')
  })

  it('restricción desconocida: mensaje por código, nunca el texto técnico', () => {
    const e = traducirError({ code: '23505', message: 'duplicate key value violates unique constraint "otra_cosa"' })
    expect(e.message).toBe('Ese registro ya existe.')
  })

  it('cualquier otra cosa: mensaje genérico', () => {
    expect(traducirError('raro').message).toBe('Ocurrió un error inesperado. Intenta de nuevo.')
    expect(traducirError(null)).toBeInstanceOf(ErrorDeDatos)
  })

  it('un ErrorDeDatos pasa sin cambios', () => {
    const original = new ErrorDeDatos('ya traducido', 'x')
    expect(traducirError(original)).toBe(original)
  })

  it('cédula repetida: nombra la cédula (RN-DAT-04)', () => {
    const e = traducirError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "conductor_cedula_unica"',
      details: 'Key (organizacion_id, cedula)=(6f1c2b0e-0000-4000-8000-000000000001, 1001) already exists.',
    })
    expect(e.message).toBe('Ya existe un conductor con la cédula 1001.')
  })

  it('conductor inactivo sin motivo', () => {
    const e = traducirError({
      code: '23514',
      message: 'new row for relation "conductor" violates check constraint "conductor_inactivo_requiere_motivo"',
    })
    expect(e.message).toBe('Indica por qué se inactiva el conductor.')
  })

  it('traslape de asignaciones (RN-OPE-02)', () => {
    const e = traducirError({
      code: '23P01',
      message: 'conflicting key value violates exclusion constraint "asignacion_sin_traslape_vehiculo"',
    })
    expect(e.message).toMatch(/^Ese vehículo ya tiene un conductor con ese rol en esas fechas/)
    expect(e.codigo).toBe('23P01')
  })

  it('fecha de fin anterior a la de inicio', () => {
    const e = traducirError({
      code: '23514',
      message: 'new row for relation "asignacion" violates check constraint "asignacion_fechas_validas"',
    })
    expect(e.message).toBe('La fecha de fin no puede ser anterior a la fecha de inicio.')
  })

  it('invitación pendiente repetida', () => {
    const e = traducirError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "invitacion_pendiente_unica"',
    })
    expect(e.message).toMatch(/^Ya hay una invitación pendiente para ese correo/)
  })

  it('reglas lanzadas por la base con P0001', () => {
    expect(traducirError({ code: 'P0001', message: 'invitacion_ya_es_miembro' }).message).toBe(
      'Esa persona ya es miembro activo de la organización.',
    )
    expect(traducirError({ code: 'P0001', message: 'membresia_ultimo_propietario' }).message).toBe(
      'La organización debe tener al menos un propietario activo.',
    )
  })

  it('P0001 desconocido: mensaje genérico, nunca el texto técnico', () => {
    expect(traducirError({ code: 'P0001', message: 'algo_interno' }).message).toBe(
      'Ocurrió un error inesperado. Intenta de nuevo.',
    )
  })

  it('configuración: traslape de afiliación y valor repetido', () => {
    expect(
      traducirError({
        code: '23P01',
        message: 'conflicting key value violates exclusion constraint "afiliacion_sin_traslape"',
      }).message,
    ).toMatch(/^Ese bus ya está afiliado a una empresa/)
    expect(
      traducirError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "parametro_fecha_unica"',
      }).message,
    ).toMatch(/^Ya hay un valor que empieza en esa fecha/)
  })

  it('contraseña débil (Supabase Auth)', () => {
    expect(traducirError({ code: 'weak_password', message: 'Password should be at least 6 characters' }).message).toMatch(
      /^La contraseña es muy débil/,
    )
  })
})

describe('restriccionDe', () => {
  it('extrae el nombre de la restricción', () => {
    expect(
      restriccionDe({ message: 'conflicting key value violates exclusion constraint "asignacion_sin_traslape_vehiculo"' }),
    ).toBe('asignacion_sin_traslape_vehiculo')
    expect(restriccionDe(null)).toBeUndefined()
  })
})
