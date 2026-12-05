import { describe, expect, it } from 'vitest'
import { ErrorDeDatos, traducirError } from './errores'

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
})
