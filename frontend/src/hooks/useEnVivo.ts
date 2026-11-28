import { useEffect, useRef } from 'react'
import { alRecibirCambio, type CambioEnVivo } from '../services/notificacionService'

/** Espera breve para juntar varios cambios seguidos (p. ej. una asociación en lote) en una recarga. */
const ESPERA_MS = 400
/**
 * Como máximo una recarga cada tanto: en un examen con varias puertas llegan ingresos casi seguidos y cada pantalla
 * abierta recargaba lista, resumen e ingresos con cada uno (y si llegaban más rápido que ESPERA_MS, la recarga se
 * postergaba sin fin). Lo que llega mientras espera entra en la misma recarga.
 */
export const MINIMO_ENTRE_RECARGAS_MS = 2_500

/**
 * Recarga los datos de la pantalla cuando llega en vivo un cambio que le afecta. Al reconectar
 * (tras un corte de red) siempre recarga, por si se perdió algún cambio.
 */
export default function useEnVivo(afecta: (c: CambioEnVivo) => boolean, recargar: () => void) {
  const afectaRef = useRef(afecta)
  const recargarRef = useRef(recargar)
  useEffect(() => {
    afectaRef.current = afecta
    recargarRef.current = recargar
  })

  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined
    let ultima = -Infinity
    const dejar = alRecibirCambio((c) => {
      if (c.tipo !== 'RECONECTADO' && !afectaRef.current(c)) return
      if (temporizador !== undefined) return // ya hay una recarga en camino: este cambio entra en ella
      const espera = Math.max(ESPERA_MS, ultima + MINIMO_ENTRE_RECARGAS_MS - Date.now())
      temporizador = setTimeout(() => {
        temporizador = undefined
        ultima = Date.now()
        recargarRef.current()
      }, espera)
    })
    return () => {
      clearTimeout(temporizador)
      dejar()
    }
  }, [])
}
