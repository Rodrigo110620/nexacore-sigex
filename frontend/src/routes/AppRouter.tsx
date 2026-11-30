import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { lazy, Suspense, useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { setNavigate } from '../utils/navigate'
import LoginPage from '../pages/Login/LoginPage'
import PortalEstudianteRoute from './PortalEstudianteRoute'
import ProtectedRoute from './ProtectedRoute'
import AdminRoute from './AdminRoute'
import ControlRoute from './ControlRoute'
import IdentificacionRoute from './IdentificacionRoute'
import EstudianteRoute from './EstudianteRoute'
import InicioEnDesarrollo from '../components/control/InicioEnDesarrollo'
import { tienePermiso, type Permiso } from '../utils/permisos'

// Cada página se descarga al abrirla (el JS inicial pesaba 1 MB); el service worker guarda todas para el modo sin conexión.
const ControlHoyPage = lazy(() => import('../pages/Control/ControlHoyPage'))
const ForgotPasswordPage = lazy(() => import('../pages/Login/ForgotPasswordPage'))
const ResetPasswordPage = lazy(() => import('../pages/Login/ResetPasswordPage'))
const ActivarCuentaPage = lazy(() => import('../pages/Login/ActivarCuentaPage'))
const InicioEstudiantePage = lazy(() => import('../pages/PortalEstudiante/InicioEstudiantePage'))
const RegistrarFotoPage = lazy(() => import('../pages/PortalEstudiante/RegistrarFotoPage'))
const MiPerfilPage = lazy(() => import('../pages/PortalEstudiante/MiPerfilPage'))
const MiQrPage = lazy(() => import('../pages/PortalEstudiante/MiQrPage'))
const CambiarFotoPage = lazy(() => import('../pages/PortalEstudiante/CambiarFotoPage'))
const DashboardPage = lazy(() => import('../pages/Dashboard/DashboardPage'))
const InicioDocentePage = lazy(() => import('../pages/Dashboard/InicioDocentePage'))
const InicioAdminPage = lazy(() => import('../pages/Dashboard/InicioAdminPage'))
const PerfilPage = lazy(() => import('../pages/Dashboard/PerfilPage'))
const UsuariosPage = lazy(() => import('../pages/panel_admin/UsuariosPage'))
const ReportesPage = lazy(() => import('../pages/panel_admin/ReportesPage'))
const ConfiguracionPage = lazy(() => import('../pages/panel_admin/ConfiguracionPage'))
const ExamenesPage = lazy(() => import('../pages/Examenes/ExamenesPage'))
const ExamenDetallePage = lazy(() => import('../pages/Examenes/ExamenDetallePage'))
const IdentificacionPage = lazy(() => import('../pages/Control/IdentificacionPage'))
const ControlExamenPage = lazy(() => import('../pages/Control/ControlExamenPage'))
const ControlInicioPage = lazy(() => import('../pages/Control/ControlInicioPage'))
const ControlIngresoPage = lazy(() => import('../pages/Control/ControlIngresoPage'))
const EstudiantesPage = lazy(() => import('../pages/panel_admin/EstudiantesPage'))
const RevisionFotosPage = lazy(() => import('../pages/panel_admin/RevisionFotosPage'))
const MesaAyudaPage = lazy(() => import('../pages/panel_admin/MesaAyudaPage'))
const InformacionIngresoPage = lazy(() => import('../pages/Control/InformacionIngresoPage'))

function CargandoPagina() {
  return <div role="status" aria-label="Cargando" className="grid min-h-screen place-items-center text-sm text-[#627A9B]">Cargando…</div>
}

function LoginRoute() {
  const { isAuthenticated } = useAuth()
  return isAuthenticated ? <Navigate to="/dashboard" replace /> : <LoginPage />
}

/** Registra el navigate de React Router para que api.ts pueda usarlo. */
function NavigateRegistrar() {
  const navigate = useNavigate()
  useEffect(() => {
    setNavigate((path) => navigate(path, { replace: true }))
  }, [navigate])
  return null
}

/** Cada rol tiene un inicio adaptado a su tarea principal. */
function InicioRoute() {
  const auth = useAuth()
  const { roles } = auth
  if (roles.includes('ADMIN')) return <InicioAdminPage />
  if (roles.includes('CONTROL')) return <ControlInicioPage />
  if (roles.includes('DOCENTE')) return <InicioDocentePage />
  // Rol extra: según su tarea principal (controlar todos los exámenes o los propios como docente).
  if (tienePermiso(auth, 'CONTROL_INGRESO_TODOS')) return <ControlInicioPage />
  if (tienePermiso(auth, 'EXAMENES_GESTIONAR_PROPIOS', 'CONTROL_INGRESO_PROPIOS')) return <InicioDocentePage />
  return <InicioEnDesarrollo />
}

// Los mismos permisos con los que la API deja ver exámenes (GET /examenes).
const PERMISOS_EXAMENES: Permiso[] = ['EXAMENES_VER_TODOS', 'EXAMENES_VER_PROPIOS', 'EXAMENES_GESTIONAR_TODOS', 'EXAMENES_GESTIONAR_PROPIOS']

export default function AppRouter() {
  return (
    <BrowserRouter>
      <NavigateRegistrar />
      <Suspense fallback={<CargandoPagina />}>
      <Routes>
        {/* El formulario de acceso está disponible tanto en "/" como en "/login". */}
        <Route element={<LoginRoute />}>
          <Route path="/" element={null} />
          <Route path="/login" element={null} />
        </Route>
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        {/* CTA-01: el estudiante activa su cuenta antes de su primer inicio de sesión. */}
        <Route path="/activar-cuenta" element={<ActivarCuentaPage />} />

        {/* Portal del estudiante (rol ESTUDIANTE). */}
        <Route
          path="/estudiante"
          element={
            <PortalEstudianteRoute>
              <InicioEstudiantePage />
            </PortalEstudianteRoute>
          }
        />
        {/* CTA-02: la foto es obligatoria antes de usar el portal. */}
        <Route
          path="/estudiante/foto"
          element={
            <PortalEstudianteRoute>
              <RegistrarFotoPage />
            </PortalEstudianteRoute>
          }
        />
        <Route
          path="/estudiante/qr"
          element={
            <PortalEstudianteRoute>
              <MiQrPage />
            </PortalEstudianteRoute>
          }
        />
        <Route
          path="/estudiante/perfil"
          element={
            <PortalEstudianteRoute>
              <MiPerfilPage />
            </PortalEstudianteRoute>
          }
        />
        <Route
          path="/estudiante/foto/cambiar"
          element={
            <PortalEstudianteRoute>
              <CambiarFotoPage />
            </PortalEstudianteRoute>
          }
        />

        {/* Dashboard general (cualquier usuario logueado) */}
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          }
        />

        {/* Perfil del usuario autenticado */}
        <Route
          path="/dashboard/perfil"
          element={
            <ProtectedRoute>
              <PerfilPage />
            </ProtectedRoute>
          }
        />

        {/* Reportes: intentos incorrectos, expulsiones y excepciones (Épica 5). El ADMIN, de todos los
            exámenes; el DOCENTE, de los suyos. El CONTROL no: lo suyo está en su inicio y en el control del examen. */}
        <Route
          path="/dashboard/reportes"
          element={
            <AdminRoute permisos={['REPORTES_VER', 'CONTROL_INGRESO_PROPIOS']}>
              <ReportesPage />
            </AdminRoute>
          }
        />

        {/* Configuración: roles y permisos (ROLES_GESTIONAR, solo el ADMIN) */}
        <Route
          path="/dashboard/configuracion"
          element={
            <AdminRoute permiso="ROLES_GESTIONAR">
              <ConfiguracionPage />
            </AdminRoute>
          }
        />

        {/* Gestión de usuarios (SOLO ADMIN) */}
        <Route
          path="/dashboard/usuarios"
          element={
            <AdminRoute>
              <UsuariosPage />
            </AdminRoute>
          }
        />
        {/* Gestión de estudiantes (por el momento solo admin)*/}
        <Route
          path="/dashboard/estudiantes"
          element={
            <EstudianteRoute>
              <EstudiantesPage />
            </EstudianteRoute>
          }
        />
        {/* Mesa de ayuda: bandeja de consultas (SOLO ADMIN) */}
        <Route
          path="/dashboard/mesa-ayuda"
          element={
            <AdminRoute permiso="USUARIOS_GESTIONAR">
              <MesaAyudaPage />
            </AdminRoute>
          }
        />
        {/* Revisión de fotos: cambios y reportes (SOLO ADMIN) */}
        <Route
          path="/dashboard/estudiantes/fotos"
          element={
            <AdminRoute permisos={['FOTOS_REVISAR', 'FOTOS_REPORTAR']}>
              <RevisionFotosPage />
            </AdminRoute>
          }
        />
        {/* Exámenes: quien puede verlos (como en la API). Un rol extra sin esos permisos vuelve al inicio. */}
        <Route
          path="/dashboard/examenes/:idExamen/:idParalelo"
          element={
            <AdminRoute permisos={PERMISOS_EXAMENES}>
              <ExamenDetallePage />
            </AdminRoute>
          }
        />
        <Route
          path="/dashboard/examenes"
          element={
            <AdminRoute permisos={PERMISOS_EXAMENES}>
              <ExamenesPage />
            </AdminRoute>
          }
        />
        <Route
          path="/dashboard/control"
          element={
            <ControlRoute>
              <ControlHoyPage />
            </ControlRoute>
          }
        />

        {/* Inicio general: ADMIN ve el resumen del día, CONTROL su panel operativo y DOCENTE sus grupos. */}
        <Route
          path="/dashboard/inicio"
          element={
            <ProtectedRoute>
              <InicioRoute />
            </ProtectedRoute>
          }
        />
        {/* Control del examen ACCS-01: estudiantes asignados; disponible para ADMIN y CONTROL. */}
        <Route
          path="/dashboard/control/:idExamen"
          element={
            <IdentificacionRoute>
              <ControlExamenPage />
            </IdentificacionRoute>
          }
        />
        {/* Identificación ACCS-01: disponible para ADMIN y CONTROL. */}
        <Route
          path="/dashboard/control/:idExamen/identificar"
          element={
            <IdentificacionRoute registrar>
              <IdentificacionPage />
            </IdentificacionRoute>
          }
        />
        <Route path="/dashboard/control/:idExamen/informacion" element={<IdentificacionRoute><InformacionIngresoPage /></IdentificacionRoute>} />
        <Route path="/dashboard/control/:idExamen/intentos" element={<IdentificacionRoute><InformacionIngresoPage /></IdentificacionRoute>} />
        {/* ACCS-02: registrar el control y autorizar o denegar el ingreso. */}
        <Route
          path="/dashboard/control-ingresos/:idEstudiante/:idExamen"
          element={
            <ControlRoute registrar>
              <ControlIngresoPage />
            </ControlRoute>
          }
        />
      </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
