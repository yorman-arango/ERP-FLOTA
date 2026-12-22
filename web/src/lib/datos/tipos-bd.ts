// Tipos de la base de datos para el cliente de Supabase.
//
// Escritos a mano a partir de supabase/migrations/ (solo las tablas que usa la web hoy).
// Cuando haya acceso a la CLI de Supabase, reemplazar por los generados con:
//   npx supabase gen types typescript --project-id <id> > src/lib/datos/tipos-bd.ts
// Si una migración cambia una de estas tablas, este archivo debe cambiar en el mismo commit.

export type RolMembresia = 'propietario' | 'administrador' | 'conductor'
export type RolAsignacion = 'principal' | 'secundario'
export type EstadoAsignacion = 'vigente' | 'programada' | 'terminada'
export type ClaveParametro = 'pasaje' | 'alistada' | 'tolerancia_cuadre'
export type EstadoParametro = 'vigente' | 'programado' | 'anterior'
export type SentidoConcepto = 'descuento' | 'adicion'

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
      conductor: {
        Row: {
          id: string
          organizacion_id: string
          usuario_id: string | null
          nombre: string
          cedula: string
          telefono: string | null
          fecha_ingreso: string | null
          eps: string | null
          arl: string | null
          caja_compensacion: string | null
          activo: boolean
          motivo_inactivacion: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          nombre: string
          cedula: string
          telefono?: string | null
          fecha_ingreso?: string | null
          eps?: string | null
          arl?: string | null
          caja_compensacion?: string | null
          activo?: boolean
          motivo_inactivacion?: string | null
        }
        Update: {
          nombre?: string
          cedula?: string
          telefono?: string | null
          fecha_ingreso?: string | null
          eps?: string | null
          arl?: string | null
          caja_compensacion?: string | null
          activo?: boolean
          motivo_inactivacion?: string | null
        }
        Relationships: []
      }
      asignacion: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          conductor_id: string
          rol: RolAsignacion
          fecha_inicio: string
          fecha_fin: string | null
          motivo_fin: string | null
          salario_mensual: number | null
          comision_por_pasajero: number | null
          comision_tramos: unknown
          valor_por_viaje: number | null
          observaciones: string | null
          soporte_path: string | null
          creado_por: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          vehiculo_id: string
          conductor_id: string
          rol?: RolAsignacion
          fecha_inicio: string
          fecha_fin?: string | null
          motivo_fin?: string | null
          salario_mensual?: number | null
          comision_por_pasajero?: number | null
          valor_por_viaje?: number | null
          observaciones?: string | null
        }
        Update: {
          vehiculo_id?: string
          conductor_id?: string
          rol?: RolAsignacion
          fecha_inicio?: string
          fecha_fin?: string | null
          motivo_fin?: string | null
          salario_mensual?: number | null
          comision_por_pasajero?: number | null
          valor_por_viaje?: number | null
          observaciones?: string | null
        }
        Relationships: []
      }
      invitacion: {
        Row: {
          id: string
          organizacion_id: string
          correo: string
          rol: RolMembresia
          invitado_por: string | null
          vence_en: string
          aceptada_en: string | null
          usuario_id: string | null
          anulada_en: string | null
          anulada_por: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          correo: string
          rol: RolMembresia
        }
        // anulada_en: la base pone la hora del servidor; basta con enviar un valor no nulo.
        Update: { anulada_en?: string }
        Relationships: []
      }
      transportadora: {
        Row: { id: string; nombre: string; created_at: string }
        // Catálogo de la plataforma: se amplía con migraciones.
        Insert: never
        Update: never
        Relationships: []
      }
      afiliacion: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          transportadora_id: string
          fecha_inicio: string
          fecha_fin: string | null
        } & Marcas
        Insert: {
          organizacion_id: string
          vehiculo_id: string
          transportadora_id: string
          fecha_inicio: string
          fecha_fin?: string | null
        }
        Update: { vehiculo_id?: string; transportadora_id?: string; fecha_inicio?: string; fecha_fin?: string | null }
        Relationships: []
      }
      parametro_operativo: {
        Row: {
          id: string
          organizacion_id: string
          transportadora_id: string | null
          clave: ClaveParametro
          valor: number
          vigente_desde: string
        } & Marcas
        Insert: {
          organizacion_id: string
          transportadora_id?: string | null
          clave: ClaveParametro
          valor: number
          vigente_desde: string
        }
        Update: { transportadora_id?: string | null; clave?: ClaveParametro; valor?: number; vigente_desde?: string }
        Relationships: []
      }
      concepto: {
        Row: {
          id: string
          organizacion_id: string
          codigo: string | null
          nombre: string
          sentido: SentidoConcepto
          activo: boolean
        } & Marcas
        // codigo no se puede escribir: lo asigna el sistema.
        Insert: { organizacion_id: string; nombre: string; sentido?: SentidoConcepto }
        Update: { nombre?: string; sentido?: SentidoConcepto; activo?: boolean }
        Relationships: []
      }
    }
    Views: {
      asignacion_detalle: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          conductor_id: string
          rol: RolAsignacion
          fecha_inicio: string
          fecha_fin: string | null
          motivo_fin: string | null
          salario_mensual: number | null
          comision_por_pasajero: number | null
          observaciones: string | null
          placa: string
          movil: string | null
          conductor_nombre: string
          conductor_cedula: string
          estado: EstadoAsignacion
          valor_por_viaje: number | null
        }
        Relationships: []
      }
      afiliacion_detalle: {
        Row: {
          id: string
          organizacion_id: string
          vehiculo_id: string
          transportadora_id: string
          fecha_inicio: string
          fecha_fin: string | null
          placa: string
          movil: string | null
          transportadora_nombre: string
          estado: EstadoAsignacion
        }
        Relationships: []
      }
      parametro_detalle: {
        Row: {
          id: string
          organizacion_id: string
          transportadora_id: string | null
          clave: ClaveParametro
          valor: number
          vigente_desde: string
          transportadora_nombre: string | null
          estado: EstadoParametro
        }
        Relationships: []
      }
    }
    Functions: {
      crear_organizacion: { Args: { p_nombre: string }; Returns: string }
      aceptar_invitaciones: { Args: Record<string, never>; Returns: string[] }
      renovar_invitacion: { Args: { p_id: string }; Returns: string | null }
      miembros_organizacion: {
        Args: { p_org: string; p_desde?: number; p_limite?: number }
        Returns: {
          membresia_id: string
          usuario_id: string
          nombre: string | null
          correo: string
          rol: RolMembresia
          activa: boolean
          desde: string
          total: number
        }[]
      }
    }
    Enums: { rol_membresia: RolMembresia }
    CompositeTypes: Record<string, never>
  }
}

export type FilaVehiculo = Database['public']['Tables']['vehiculo']['Row']
export type FilaConductor = Database['public']['Tables']['conductor']['Row']
export type FilaAsignacionDetalle = Database['public']['Views']['asignacion_detalle']['Row']
export type FilaAfiliacionDetalle = Database['public']['Views']['afiliacion_detalle']['Row']
export type FilaParametroDetalle = Database['public']['Views']['parametro_detalle']['Row']
export type FilaConcepto = Database['public']['Tables']['concepto']['Row']
export type FilaInvitacion = Database['public']['Tables']['invitacion']['Row']
