/**
 * Si el servidor responde o no, según las peticiones reales (no solo navigator.onLine: con el servidor caído el
 * celular sigue «con internet»). Lo alimenta el interceptor de api.ts y lo muestra AvisoSinConexion.
 */
const EVENTO = 'sigex-estado-conexion'
let sinServidor = false

export function servidorSinRespuesta(): boolean {
  return sinServidor || (typeof navigator !== 'undefined' && navigator.onLine === false)
}

export function marcarServidor(responde: boolean) {
  if (sinServidor === !responde) return
  sinServidor = !responde
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENTO))
}

export const eventoEstadoConexion = EVENTO
