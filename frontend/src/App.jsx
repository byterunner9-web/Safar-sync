import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { useAuth } from './lib/auth'
import { LiveProvider } from './lib/live'
import Login from './pages/Login'
import DriverDashboard from './pages/DriverDashboard'
import DriverRoute from './pages/DriverRoute'
import DriverFacilities from './pages/DriverFacilities'
import DriverCommunity from './pages/DriverCommunity'
import DriverTrips from './pages/DriverTrips'
import FleetOverview from './pages/FleetOverview'
import FleetVehicles from './pages/FleetVehicles'
import FleetDrivers from './pages/FleetDrivers'
import FleetTrips from './pages/FleetTrips'
import FleetAnalytics from './pages/FleetAnalytics'
import PipelineMonitor from './pages/PipelineMonitor'
import Moderation from './pages/Moderation'
import { Loading } from './components/ui'

const HOME = { driver: '/driver', fleet_owner: '/fleet', admin: '/admin/pipeline' }

function RequireRole({ roles, children }) {
  const { user, loading } = useAuth()
  if (loading) return <Loading label="Restoring session" />
  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.role)) return <Navigate to={HOME[user.role] || '/login'} replace />
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        element={
          <RequireRole>
            <LiveProvider>
              <Layout />
            </LiveProvider>
          </RequireRole>
        }
      >
        <Route
          path="/driver"
          element={
            <RequireRole roles={['driver', 'admin']}>
              <DriverDashboard />
            </RequireRole>
          }
        />
        <Route
          path="/driver/route"
          element={
            <RequireRole roles={['driver', 'admin']}>
              <DriverRoute />
            </RequireRole>
          }
        />
        <Route
          path="/driver/facilities"
          element={
            <RequireRole roles={['driver', 'admin']}>
              <DriverFacilities />
            </RequireRole>
          }
        />
        <Route
          path="/driver/community"
          element={
            <RequireRole roles={['driver', 'admin']}>
              <DriverCommunity />
            </RequireRole>
          }
        />
        <Route
          path="/driver/trips"
          element={
            <RequireRole roles={['driver', 'admin']}>
              <DriverTrips />
            </RequireRole>
          }
        />
        <Route
          path="/fleet"
          element={
            <RequireRole roles={['fleet_owner']}>
              <FleetOverview />
            </RequireRole>
          }
        />
        <Route
          path="/fleet/vehicles"
          element={
            <RequireRole roles={['fleet_owner']}>
              <FleetVehicles />
            </RequireRole>
          }
        />
        <Route
          path="/fleet/drivers"
          element={
            <RequireRole roles={['fleet_owner']}>
              <FleetDrivers />
            </RequireRole>
          }
        />
        <Route
          path="/fleet/trips"
          element={
            <RequireRole roles={['fleet_owner']}>
              <FleetTrips />
            </RequireRole>
          }
        />
        <Route
          path="/fleet/analytics"
          element={
            <RequireRole roles={['fleet_owner']}>
              <FleetAnalytics />
            </RequireRole>
          }
        />
        <Route path="/fleet/pipeline" element={<PipelineMonitor />} />
        <Route
          path="/admin/pipeline"
          element={
            <RequireRole roles={['admin', 'fleet_owner']}>
              <PipelineMonitor />
            </RequireRole>
          }
        />
        <Route
          path="/admin/moderation"
          element={
            <RequireRole roles={['admin']}>
              <Moderation />
            </RequireRole>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}
