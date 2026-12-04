// Tipos de la base de datos para el cliente de Supabase.
//
// Escritos a mano a partir de supabase/migrations/ (solo las tablas que usa la web hoy).
// Cuando haya acceso a la CLI de Supabase, reemplazar por los generados con:
//   npx supabase gen types typescript --project-id <id> > src/lib/datos/tipos-bd.ts
// Si una migración cambia una de estas tablas, este archivo debe cambiar en el mismo commit.

export type RolMembresia = 'propietario' | 'administrador' | 'conductor'

type Marcas = { created_at: string; updated_at: string }

export type Database = {
  public: {
    Tables: {
      organizacion: {
        Row: {
          id: string
          nombre: string
          nombre_legal: string | null
          nit: string | null
          zona_horaria: string
          moneda: string
          modulos_activos: string[]
          activa: boolean
        } & Marcas
        // No hay INSERT directo: se crea con crear_organizacion().
        Insert: never
        Update: {
          nombre?: string
          nombre_legal?: string | null
          nit?: string | null
          zona_horaria?: string
        }
        Relationships: []
      }
      membresia: {
        Row: {
          id: string
          organizacion_id: string
          usuario_id: string
          rol: RolMembresia
          activa: boolean
        } & Marcas
        Insert: {
          organizacion_id: string
          usuario_id: string
          rol: RolMembresia
          activa?: boolean
        }
        Update: { rol?: RolMembresia; activa?: boolean }
        Relationships: []
      }
      vehiculo: {
        Row: {
          id: string
          organizacion_id: string
          placa: string
          movil: string | null
          nombre: string | null
          numero_ruta: string | null
          color: string | null
          imagen_path: string | null
          tipo_control_operativo: string | null
          activo: boolean
          motivo_inactivacion: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          placa: string
          movil?: string | null
          nombre?: string | null
          numero_ruta?: string | null
          color?: string | null
          activo?: boolean
          motivo_inactivacion?: string | null
        }
        Update: {
          placa?: string
          movil?: string | null
          nombre?: string | null
          numero_ruta?: string | null
          color?: string | null
          activo?: boolean
          motivo_inactivacion?: string | null
        }
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      crear_organizacion: { Args: { p_nombre: string }; Returns: string }
    }
    Enums: { rol_membresia: RolMembresia }
    CompositeTypes: Record<string, never>
  }
}

export type FilaVehiculo = Database['public']['Tables']['vehiculo']['Row']
