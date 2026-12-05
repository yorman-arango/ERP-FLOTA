import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProveedorSesion } from './sesion/ContextoSesion'
import { RutaProtegida } from './componentes/RutaProtegida'
import { Marco } from './componentes/Marco'
import { Ingresar } from './paginas/Ingresar'
import { CrearOrganizacion } from './paginas/CrearOrganizacion'
import { ListaVehiculos } from './paginas/vehiculos/ListaVehiculos'
import { FormularioVehiculo } from './paginas/vehiculos/FormularioVehiculo'

export function App() {
  return (
    <ProveedorSesion>
      <BrowserRouter>
        <Routes>
          <Route path="/ingresar" element={<Ingresar />} />

          <Route element={<RutaProtegida exigirOrganizacion={false} />}>
            <Route path="/crear-organizacion" element={<CrearOrganizacion />} />
          </Route>

          <Route element={<RutaProtegida />}>
            <Route element={<Marco />}>
              <Route index element={<Navigate to="/vehiculos" replace />} />
              <Route path="/vehiculos" element={<ListaVehiculos />} />
              <Route path="/vehiculos/nuevo" element={<FormularioVehiculo />} />
              <Route path="/vehiculos/:id" element={<FormularioVehiculo />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ProveedorSesion>
  )
}
