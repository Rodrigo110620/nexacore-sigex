import { useEffect, useState } from 'react'

/**
 * Si la pantalla está a la vista. Con `esperaOcultaMs`, al ocultarse sigue contando como visible ese tiempo: un cambio
 * corto de pestaña no corta la conexión en vivo, pero una pestaña olvidada o el celular bloqueado sí la liberan.
 */
export default function usePantallaVisible(esperaOcultaMs = 0): boolean {
  const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden')
  useEffect(() => {
    let temporizador: ReturnType<typeof setTimeout> | undefined
    const cambio = () => {
      clearTimeout(temporizador)
      if (document.visibilityState !== 'hidden') setVisible(true)
      else if (esperaOcultaMs <= 0) setVisible(false)
      else temporizador = setTimeout(() => setVisible(false), esperaOcultaMs)
    }
    document.addEventListener('visibilitychange', cambio)
    return () => { clearTimeout(temporizador); document.removeEventListener('visibilitychange', cambio) }
  }, [esperaOcultaMs])
  return visible
}
