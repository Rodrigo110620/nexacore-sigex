import { createContext, useContext, useState, useEffect, ReactNode } from 'react'
import { setLogoutCallback } from '../utils/navigate'
import { avisarCierreDeSesion } from '../services/sesionService'
import { borrarCredencialesSinConexion, CLAVE_SESION_RECUPERADA } from '../services/sesionSinConexion'
import { borrarDatosSinConexion, operacionesControlPendientes } from '../services/controlOfflineService'
import { olvidarPreparados } from '../services/controlOfflinePreparationService'
import { borrarFotosOffline } from '../services/fotosOffline'
import { borrarPortalGuardado } from '../services/panelEstudianteService'

interface AuthContextType {
  token: string | null
  nombre: string | null
  roles: string[]
  /** Permisos que mandó el servidor al iniciar sesión (null en una sesión vieja: se calculan con los roles). */
  permisos: string[] | null
  isAuthenticated: boolean
  isAdmin: boolean
  /** sinConexion: sesión recuperada en el dispositivo sin servidor (sesionSinConexion). */
  login: (token: string, nombre: string, roles: string[], permisos?: string[], sinConexion?: boolean) => void
  logout: () => void
}

const AuthContext = createContext<AuthContextType | null>(null)

/**
 * Verifica si un JWT está expirado leyendo el claim `exp` del payload.
 * No valida la firma — eso lo hace el backend.
 * Devuelve false si el token no tiene formato JWT (3 partes separadas por '.')
 * para no romper tokens de prueba ni sesiones antiguas: el backend
 * devolverá 401 y el interceptor de api.ts limpiará la sesión.
 */
function isTokenExpired(token: string): boolean {
  try {
    const parts = token.split('.')
    if (parts.length !== 3) return false // no es JWT, dejar que el backend decida
    const payload = JSON.parse(atob(parts[1]))
    return typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()
  } catch {
    return false // no se puede determinar, dejar que el backend decida
  }
}

/**
 * Lee un token de localStorage y lo devuelve solo si no ha expirado. Una sesión recuperada sin conexión se conserva
 * aunque el token haya vencido: sin servidor se trabaja con lo preparado, y al volver el servidor responde 401 y se
 * pide entrar de nuevo.
 */
function leerTokenValido(): string | null {
  const token = localStorage.getItem('token')
  const recuperada = localStorage.getItem(CLAVE_SESION_RECUPERADA) === '1'
  if (!token || (isTokenExpired(token) && !recuperada)) {
    localStorage.removeItem('token')
    localStorage.removeItem('nombre')
    localStorage.removeItem('roles')
    localStorage.removeItem('permisos')
    return null
  }
  return token
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => leerTokenValido())
  const [nombre, setNombre] = useState<string | null>(() => localStorage.getItem('nombre'))
  const [roles, setRoles] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem('roles')
      if (!stored) return []
      const parsed = JSON.parse(stored)
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  })

  const [permisos, setPermisos] = useState<string[] | null>(() => {
    try {
      const guardados = JSON.parse(localStorage.getItem('permisos') ?? 'null')
      return Array.isArray(guardados) ? guardados : null
    } catch {
      return null
    }
  })

  const login = (newToken: string, newNombre: string, newRoles: string[], newPermisos?: string[], sinConexion = false) => {
    if (sinConexion) localStorage.setItem(CLAVE_SESION_RECUPERADA, '1')
    else localStorage.removeItem(CLAVE_SESION_RECUPERADA)
    localStorage.setItem('token', newToken)
    localStorage.setItem('nombre', newNombre)
    localStorage.setItem('roles', JSON.stringify(newRoles))
    if (newPermisos) localStorage.setItem('permisos', JSON.stringify(newPermisos))
    else localStorage.removeItem('permisos')
    setToken(newToken)
    setNombre(newNombre)
    setRoles(newRoles)
    setPermisos(newPermisos ?? null)
  }

  const logout = () => {
    avisarCierreDeSesion(localStorage.getItem('token'))
    // Con conexión no quedan datos de estudiantes ni credenciales en el dispositivo (las marcaciones pendientes sí).
    // Sin conexión se conservan: en plena caída, otra persona que ya entró aquí puede tomar el turno.
    // Con marcaciones pendientes el servidor no responde aunque el navegador diga que hay red: también se conservan.
    const conConexion = (typeof navigator === 'undefined' || navigator.onLine !== false) && operacionesControlPendientes().length === 0
    if (conConexion) {
      borrarDatosSinConexion()
      olvidarPreparados()
      void borrarFotosOffline()
      borrarCredencialesSinConexion()
      borrarPortalGuardado()
    }
    localStorage.removeItem(CLAVE_SESION_RECUPERADA)
    localStorage.removeItem('token')
    localStorage.removeItem('nombre')
    localStorage.removeItem('roles')
    localStorage.removeItem('permisos')
    setToken(null)
    setNombre(null)
    setRoles([])
    setPermisos(null)
  }

  // Registra logout en el módulo navigate para que api.ts pueda llamarlo
  // desde el interceptor sin acceso al contexto React.
  useEffect(() => {
    setLogoutCallback(logout)
  }, [])

  const isAuthenticated = !!token
  const isAdmin = roles.includes('ADMIN')

  return (
    <AuthContext.Provider
      value={{ token, nombre, roles, permisos, isAuthenticated, isAdmin, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return ctx
}