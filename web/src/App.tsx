import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProveedorSesion } from './sesion/ContextoSesion'
import { RutaProtegida } from './componentes/RutaProtegida'
import { Marco } from './componentes/Marco'
import { Ingresar } from './paginas/Ingresar'
import { CrearOrganizacion } from './paginas/CrearOrganizacion'
import { RecuperarContrasena } from './paginas/cuenta/RecuperarContrasena'
import { DefinirContrasena } from './paginas/cuenta/DefinirContrasena'
import { ListaVehiculos } from './paginas/vehiculos/ListaVehiculos'
import { FormularioVehiculo } from './paginas/vehiculos/FormularioVehiculo'
import { ListaConductores } from './paginas/conductores/ListaConductores'
import { FormularioConductor } from './paginas/conductores/FormularioConductor'
import { ListaAsignaciones } from './paginas/asignaciones/ListaAsignaciones'
import { FormularioAsignacion } from './paginas/asignaciones/FormularioAsignacion'
import { Configuracion } from './paginas/configuracion/Configuracion'
import { MesOperacion } from './paginas/operacion/MesOperacion'
import { ReciboDiario } from './paginas/operacion/ReciboDiario'
import { GastosMes } from './paginas/gastos/GastosMes'
import { GastosFijos } from './paginas/gastos/GastosFijos'
import { FormularioGasto } from './paginas/gastos/FormularioGasto'
import { Facturas } from './paginas/facturas/Facturas'
import { DetalleFactura } from './paginas/facturas/DetalleFactura'
import { FormularioFactura } from './paginas/facturas/FormularioFactura'
import { Taller } from './paginas/taller/Taller'
import { Talleres } from './paginas/taller/Talleres'
import { FichaTaller } from './paginas/taller/FichaTaller'
import { FormularioServicio } from './paginas/taller/FormularioServicio'
import { Liquidacion } from './paginas/liquidacion/Liquidacion'
import { Prestamos } from './paginas/prestamos/Prestamos'
import { NuevoPrestamo } from './paginas/prestamos/NuevoPrestamo'
import { DetallePrestamo } from './paginas/prestamos/DetallePrestamo'
import { Anticipos } from './paginas/anticipos/Anticipos'
import { Fondo } from './paginas/fondo/Fondo'
import { NuevaEmergencia } from './paginas/fondo/NuevaEmergencia'
import { DetalleEmergencia } from './paginas/fondo/DetalleEmergencia'
import { Tarjetas } from './paginas/tarjetas/Tarjetas'
import { NuevaTarjeta } from './paginas/tarjetas/NuevaTarjeta'
import { DetalleTarjeta } from './paginas/tarjetas/DetalleTarjeta'
import { Informe } from './paginas/informe/Informe'
import { Resumen } from './paginas/resumen/Resumen'
import { Inicio } from './paginas/inicio/Inicio'
import { Pendientes } from './paginas/pendientes/Pendientes'
import { Documentos } from './paginas/documentos/Documentos'
import { DetalleDocumento } from './paginas/documentos/DetalleDocumento'
import { Recogidas } from './paginas/recogidas/Recogidas'
import { RecogidasBus } from './paginas/recogidas/RecogidasBus'
import { Miembros } from './paginas/miembros/Miembros'

export function App() {
  return (
    <ProveedorSesion>
      <BrowserRouter>
        <Routes>
          <Route path="/ingresar" element={<Ingresar />} />
          <Route path="/recuperar-contrasena" element={<RecuperarContrasena />} />
          {/* Destino de los enlaces de invitación y recuperación: maneja la sesión por su cuenta. */}
          <Route path="/definir-contrasena" element={<DefinirContrasena />} />

          <Route element={<RutaProtegida exigirOrganizacion={false} />}>
            <Route path="/crear-organizacion" element={<CrearOrganizacion />} />
          </Route>

          <Route element={<RutaProtegida />}>
            <Route element={<Marco />}>
              <Route index element={<Navigate to="/inicio" replace />} />
              <Route path="/inicio" element={<Inicio />} />
              <Route path="/pendientes" element={<Pendientes />} />
              <Route path="/resumen" element={<Resumen />} />
              <Route path="/informe" element={<Informe />} />
              <Route path="/anticipos" element={<Anticipos />} />
              <Route path="/tarjetas" element={<Tarjetas />} />
              <Route path="/tarjetas/nueva" element={<NuevaTarjeta />} />
              <Route path="/tarjetas/:id" element={<DetalleTarjeta />} />
              <Route path="/fondo" element={<Fondo />} />
              <Route path="/fondo/nueva" element={<NuevaEmergencia />} />
              <Route path="/fondo/:id" element={<DetalleEmergencia />} />
              <Route path="/gastos" element={<GastosMes />} />
              <Route path="/gastos/fijos" element={<GastosFijos />} />
              <Route path="/gastos/nuevo" element={<FormularioGasto />} />
              <Route path="/gastos/:id" element={<FormularioGasto />} />
              <Route path="/facturas" element={<Facturas />} />
              <Route path="/facturas/nueva" element={<FormularioFactura />} />
              <Route path="/facturas/:id" element={<DetalleFactura />} />
              <Route path="/facturas/:id/editar" element={<FormularioFactura />} />
              <Route path="/taller" element={<Taller />} />
              <Route path="/taller/nuevo" element={<FormularioServicio />} />
              <Route path="/talleres" element={<Talleres />} />
              <Route path="/talleres/:id" element={<FichaTaller />} />
              <Route path="/taller/:id" element={<FormularioServicio />} />
              <Route path="/documentos" element={<Documentos />} />
              <Route path="/documentos/:clase/:titularId/:tipoId" element={<DetalleDocumento />} />
              <Route path="/liquidacion" element={<Liquidacion />} />
              <Route path="/prestamos" element={<Prestamos />} />
              <Route path="/prestamos/nuevo" element={<NuevoPrestamo />} />
              <Route path="/prestamos/:id" element={<DetallePrestamo />} />
              <Route path="/recogidas" element={<Recogidas />} />
              <Route path="/recogidas/:vehiculoId" element={<RecogidasBus />} />
              <Route path="/operacion" element={<MesOperacion />} />
              <Route path="/operacion/:vehiculoId/:fecha" element={<ReciboDiario />} />
              <Route path="/vehiculos" element={<ListaVehiculos />} />
              <Route path="/vehiculos/nuevo" element={<FormularioVehiculo />} />
              <Route path="/vehiculos/:id" element={<FormularioVehiculo />} />
              <Route path="/conductores" element={<ListaConductores />} />
              <Route path="/conductores/nuevo" element={<FormularioConductor />} />
              <Route path="/conductores/:id" element={<FormularioConductor />} />
              <Route path="/asignaciones" element={<ListaAsignaciones />} />
              <Route path="/asignaciones/nueva" element={<FormularioAsignacion />} />
              <Route path="/asignaciones/:id" element={<FormularioAsignacion />} />
              <Route path="/configuracion" element={<Configuracion />} />
              <Route path="/miembros" element={<Miembros />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ProveedorSesion>
  )
}
