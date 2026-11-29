import { useEffect, useState } from 'react'
import { CloudOff } from 'lucide-react'
import { eventoEstadoConexion, servidorSinRespuesta } from '../../services/estadoConexion'
import { useAuth } from '../../context/AuthContext'
import { registraControl } from '../../utils/permisos'
import api from '../../services/api'

export const PING_MS = 20_000

/**
 * Franja fija arriba en todas las pantallas cuando no hay internet o el servidor no responde. A quien registra el
 * control le recuerda que sigue trabajando con lo guardado; a los demás, que los datos pueden no estar al día.
 */
export default function AvisoSinConexion() {
  const [sinConexion, setSinConexion] = useState(servidorSinRespuesta)
  const auth = useAuth()
  useEffect(() => {
    const actualizar = () => setSinConexion(servidorSinRespuesta())
    window.addEventListener(eventoEstadoConexion, actualizar)
    window.addEventListener('online', actualizar)
    window.addEventListener('offline', actualizar)
    return () => {
      window.removeEventListener(eventoEstadoConexion, actualizar)
      window.removeEventListener('online', actualizar)
      window.removeEventListener('offline', actualizar)
    }
  }, [])
  // Mientras dura el aviso se pregunta al servidor cada tanto: si nadie hace peticiones, igual se quita al volver.
  useEffect(() => {
    if (!sinConexion) return
    const id = window.setInterval(() => { void api.get('/health').catch(() => undefined) }, PING_MS)
    return () => window.clearInterval(id)
  }, [sinConexion])
  if (!sinConexion || !auth.isAuthenticated) return null
  const control = registraControl(auth)
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-[80] flex items-center justify-center gap-2 bg-amber-100 px-3 py-1.5 text-center text-xs font-semibold text-amber-900 shadow">
      <CloudOff size={14} aria-hidden="true" className="shrink-0" />
      <span>
        {control
          ? 'Sin conexión con el servidor: sigues trabajando con lo guardado en este dispositivo y se envía solo al volver.'
          : 'Sin conexión con el servidor: lo que ves puede no estar actualizado.'}
      </span>
    </div>
  )
}
