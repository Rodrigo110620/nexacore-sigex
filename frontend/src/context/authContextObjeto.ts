import { createContext } from 'react'

/**
 * El objeto del contexto de sesión, en un archivo aparte que casi nunca cambia: al editar AuthContext.tsx en
 * desarrollo, Vite lo recarga en caliente y, si el contexto viviera ahí, se crearía otro y las páginas que se cargan
 * después (lazy) quedarían con uno distinto al del proveedor («useAuth debe usarse dentro de <AuthProvider>»).
 */
export interface AuthContextType {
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

export const AuthContext = createContext<AuthContextType | null>(null)
