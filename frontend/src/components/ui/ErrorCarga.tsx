import { useContext, useEffect, useState } from 'react'
import { Link, useInRouterContext, useLocation } from 'react-router-dom'
import { CircleAlert, CloudOff, RotateCcw, ScanLine } from 'lucide-react'
import { AuthContext } from '../../context/authContextObjeto'
import { eventoEstadoConexion, servidorSinRespuesta } from '../../services/estadoConexion'
import { registraControl } from '../../utils/permisos'

/**
 * Error al cargar datos, con el botón Reintentar. Lo usan todas las pantallas que cargan del servidor,
 * para que un corte de red no obligue a recargar la página entera.
 * Sin servidor no es una falla de la pantalla: se avisa que falta conexión y, a quien registra el control de
 * ingreso, se le ofrece ir a Control, que sigue funcionando con los exámenes guardados en el dispositivo.
 */
export default function ErrorCarga({ mensaje, onReintentar, className = '' }: { mensaje: string; onReintentar: () => void; className?: string }) {
  const sinConexion = useSinConexion()
  const enRouter = useInRouterContext()
  const sesion = useContext(AuthContext)
  const ofrecerControl = sinConexion && enRouter && !!sesion && registraControl(sesion)

  if (sinConexion) {
    return (
      <div role="alert" className={`flex flex-col gap-3 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E] sm:flex-row sm:items-center ${className}`}>
        <span className="flex flex-1 items-start gap-2">
          <CloudOff size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>
            <strong>Sin conexión con el servidor.</strong> {mensaje} Se cargará cuando vuelva la conexión.
          </span>
        </span>
        <div className="flex shrink-0 flex-wrap gap-2">
          {ofrecerControl && <IrAControl />}
          <button type="button" onClick={onReintentar}
            className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#FCD34D] bg-white px-4 text-sm font-semibold text-[#92400E] hover:bg-[#FEF3C7]">
            <RotateCcw size={15} aria-hidden="true" /> Reintentar
          </button>
        </div>
      </div>
    )
  }

  return (
    <div role="alert" className={`flex flex-col gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] sm:flex-row sm:items-center ${className}`}>
      <span className="flex flex-1 items-start gap-2">
        <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        {mensaje}
      </span>
      <button type="button" onClick={onReintentar}
        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#FCA5A5] bg-white px-4 text-sm font-semibold text-[#B91C1C] hover:bg-[#FEE2E2]">
        <RotateCcw size={15} aria-hidden="true" /> Reintentar
      </button>
    </div>
  )
}

/** Atajo a Control, salvo que ya se esté en Control. */
function IrAControl() {
  const { pathname } = useLocation()
  if (pathname.startsWith('/dashboard/control')) return null
  return (
    <Link to="/dashboard/control"
      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-[#B45309] px-4 text-sm font-semibold text-white hover:bg-[#92400E]">
      <ScanLine size={15} aria-hidden="true" /> Ir a Control
    </Link>
  )
}

/** true mientras no hay internet o el servidor no responde; se actualiza solo al cambiar. */
function useSinConexion() {
  const [sin, setSin] = useState(servidorSinRespuesta)
  useEffect(() => {
    const actualizar = () => setSin(servidorSinRespuesta())
    window.addEventListener(eventoEstadoConexion, actualizar)
    window.addEventListener('online', actualizar)
    window.addEventListener('offline', actualizar)
    return () => {
      window.removeEventListener(eventoEstadoConexion, actualizar)
      window.removeEventListener('online', actualizar)
      window.removeEventListener('offline', actualizar)
    }
  }, [])
  return sin
}
