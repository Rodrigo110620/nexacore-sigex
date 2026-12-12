import { useEffect, useRef } from 'react'

/** Mantiene las opciones dentro del área desplazable del modal, incluso al abrir el teclado móvil. */
export default function useListaVisible(abierta: boolean) {
  const ref = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (!abierta) return
    const mostrar = () => ref.current?.scrollIntoView?.({ block: 'nearest' })
    const frame = requestAnimationFrame(mostrar)
    window.visualViewport?.addEventListener('resize', mostrar)
    return () => {
      cancelAnimationFrame(frame)
      window.visualViewport?.removeEventListener('resize', mostrar)
    }
  }, [abierta])
  return ref
}
