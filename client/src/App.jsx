import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './app/AppShell.jsx'
import { DashboardPage } from './features/dashboard/DashboardPage.jsx'
import { LoginPage } from './features/auth/LoginPage.jsx'
import { ProtectedRoute } from './features/auth/ProtectedRoute.jsx'
import { ProjectsPage } from './features/projects/ProjectsPage.jsx'
import { DeploymentsPage } from './features/operations/DeploymentsPage.jsx'
import { InfrastructurePage } from './features/operations/InfrastructurePage.jsx'
import { IncidentsPage } from './features/incidents/IncidentsPage.jsx'
import { UserManagementPage } from './features/auth/UserManagementPage.jsx'

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route
              path="projects"
              element={<ProjectsPage />}
            />
            <Route
              path="deployments"
              element={<DeploymentsPage />}
            />
            <Route
              path="infrastructure"
              element={<InfrastructurePage />}
            />
            <Route
              path="incidents"
              element={<IncidentsPage />}
            />
            <Route element={<ProtectedRoute roles={['Admin']} />}>
              <Route path="users" element={<UserManagementPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
