import { useEffect, useRef, useState } from 'react'
import { EVENTO_NOTIFICACION, emitirCambioLocal, escucharEventos } from '../../services/notificacionService'
import { obtenerMisExamenes } from '../../services/panelEstudianteService'

/** Sin examen hoy, el portal se actualiza así de seguido mientras está a la vista (en vez de una conexión abierta). */
export const ACTUALIZAR_SIN_EXAMEN_MS = 2 * 60 * 1000
/** Cada tanto se vuelve a mirar si hoy tiene examen (por si le asocian uno durante el día). */
const REVISAR_EXAMEN_HOY_MS = 30 * 60 * 1000

const hoyLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const recargarTodo = () => emitirCambioLocal({ tipo: 'RECONECTADO', idExamen: null, idEstudiante: null })

function usePantallaVisible() {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden')
  useEffect(() => {
    const cambio = () => setVisible(document.visibilityState !== 'hidden')
    document.addEventListener('visibilitychange', cambio)
    return () => document.removeEventListener('visibilitychange', cambio)
  }, [])
  return visible
}

/**
 * Conexión en vivo del estudiante (GET /mi/eventos): avisa a su panel cuando cambia algo suyo
 * (p. ej. el personal registra su ingreso) para que se actualice sin recargar la página.
 *
 * Solo se abre el día de su examen y con la pantalla a la vista: en época de exámenes cientos de estudiantes con el
 * portal abierto (o el celular bloqueado) dejaban cientos de conexiones abiertas en el servidor. Sin examen hoy, el
 * portal se actualiza cada 2 minutos mientras se ve; al volver a la pantalla, siempre recarga lo que cambió.
 */
export default function EnVivoEstudiante() {
  const visible = usePantallaVisible()
  // null: aún no se sabe; ante la duda (sin poder consultar), en vivo como antes.
  const [examenHoy, setExamenHoy] = useState<boolean | null>(null)

  useEffect(() => {
    let vigente = true
    const revisar = () => {
      obtenerMisExamenes()
        .then((lista) => { if (vigente) setExamenHoy(lista.some((e) => e.fecha?.slice(0, 10) === hoyLocal())) })
        .catch(() => { if (vigente) setExamenHoy(true) })
    }
    revisar()
    const id = window.setInterval(revisar, REVISAR_EXAMEN_HOY_MS)
    return () => { vigente = false; window.clearInterval(id) }
  }, [])

  useEffect(() => {
    if (!visible || examenHoy === null) return
    if (!examenHoy) {
      const id = window.setInterval(recargarTodo, ACTUALIZAR_SIN_EXAMEN_MS)
      return () => window.clearInterval(id)
    }
    return escucharEventos('/mi/eventos', {
      onCambio: emitirCambioLocal,
      // Avisos solo para él (p. ej. la mesa de ayuda respondió): su portal los muestra en pantalla.
      onNotificacion: (n) => window.dispatchEvent(new CustomEvent(EVENTO_NOTIFICACION, { detail: n })),
      onReconectado: recargarTodo,
    })
  }, [visible, examenHoy])

  // Al volver a la pantalla (desbloqueó el celular o volvió a la pestaña) se recarga lo que cambió mientras tanto.
  const vioAntes = useRef(visible)
  useEffect(() => {
    if (visible && !vioAntes.current) recargarTodo()
    vioAntes.current = visible
  }, [visible])

  return null
}
