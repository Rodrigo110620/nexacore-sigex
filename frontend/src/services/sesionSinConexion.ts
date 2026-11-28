/**
 * Volver a entrar sin servidor, solo en un dispositivo donde la persona ya inició sesión con conexión.
 *
 * Al entrar con conexión, quien registra el control de ingreso (CONTROL o DOCENTE) deja guardado en este dispositivo
 * un hash de su contraseña (PBKDF2-SHA-256 con sal aleatoria, nunca la contraseña) y su sesión. Sin servidor, con la
 * misma contraseña recupera esa sesión durante VIGENCIA_MS desde su último ingreso con conexión. Con la sesión
 * recuperada solo trabaja con lo preparado; al volver la conexión el servidor revisa el token y, si venció o la
 * cuenta ya no está activa, pide entrar de nuevo. Las marcaciones pendientes se conservan y se envían después.
 * No sirve para el ADMIN ni para el estudiante. Cerrar sesión con conexión lo borra; sin conexión se conserva, para
 * que en plena caída otra persona que ya entró en este dispositivo pueda tomar el turno.
 */
const PREFIJO = 'sigex:sesion-sin-conexion:'
/** Marca la sesión actual como recuperada sin servidor (AuthContext no la descarta aunque el token haya vencido). */
export const CLAVE_SESION_RECUPERADA = 'sigex:sesion-recuperada'
export const VIGENCIA_MS = 12 * 60 * 60 * 1000
const ITERACIONES = 150_000
const PERMISOS_DE_CONTROL = ['CONTROL_INGRESO_TODOS', 'CONTROL_INGRESO_PROPIOS']

export interface SesionGuardada {
  token: string
  nombre: string
  roles: string[]
  permisos?: string[]
}

interface Credencial extends SesionGuardada {
  sal: string
  hash: string
  guardadaEn: number
}

const clave = (email: string) => PREFIJO + email.trim().toLowerCase()
const aBase64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)))
const deBase64 = (texto: string) => Uint8Array.from(atob(texto), (c) => c.charCodeAt(0))

/** Web Crypto solo existe en HTTPS o localhost: sin ella no se guarda nada (el login con servidor sigue igual). */
function cripto(): SubtleCrypto | null {
  return globalThis.crypto?.subtle ?? null
}

async function derivar(password: string, sal: Uint8Array, subtle: SubtleCrypto): Promise<string> {
  const base = await subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: sal as BufferSource, iterations: ITERACIONES }, base, 256)
  return aBase64(bits)
}

export function puedeRecuperarseSinConexion(sesion: SesionGuardada): boolean {
  if (sesion.roles.includes('ADMIN') || sesion.roles.includes('ESTUDIANTE')) return false
  return (sesion.permisos ?? []).some((p) => PERMISOS_DE_CONTROL.includes(p))
    || sesion.roles.includes('CONTROL') || sesion.roles.includes('DOCENTE')
}

/** Tras un login con conexión. No falla nunca: si no se puede guardar, simplemente no habrá ingreso sin conexión. */
export async function guardarCredencialSinConexion(email: string, password: string, sesion: SesionGuardada): Promise<void> {
  try {
    const subtle = cripto()
    if (!subtle || !puedeRecuperarseSinConexion(sesion)) { localStorage.removeItem(clave(email)); return }
    const sal = globalThis.crypto.getRandomValues(new Uint8Array(16))
    const credencial: Credencial = { ...sesion, sal: aBase64(sal), hash: await derivar(password, sal, subtle), guardadaEn: Date.now() }
    localStorage.setItem(clave(email), JSON.stringify(credencial))
  } catch { /* sin espacio o sin Web Crypto */ }
}

/** La sesión guardada si la contraseña coincide y no pasó la vigencia; null en cualquier otro caso. */
export async function recuperarSesionSinConexion(email: string, password: string, ahora = Date.now()): Promise<SesionGuardada | null> {
  try {
    const subtle = cripto()
    const guardada = JSON.parse(localStorage.getItem(clave(email)) ?? 'null') as Credencial | null
    if (!subtle || !guardada) return null
    if (ahora - guardada.guardadaEn > VIGENCIA_MS) { localStorage.removeItem(clave(email)); return null }
    const hash = await derivar(password, deBase64(guardada.sal), subtle)
    if (hash !== guardada.hash) return null
    const { token, nombre, roles, permisos } = guardada
    return { token, nombre, roles, permisos }
  } catch {
    return null
  }
}

/** Al cerrar sesión: no queda ninguna credencial ni la marca de sesión recuperada. */
export function borrarCredencialesSinConexion() {
  try {
    const claves: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(PREFIJO)) claves.push(k)
    }
    claves.forEach((k) => localStorage.removeItem(k))
    localStorage.removeItem(CLAVE_SESION_RECUPERADA)
  } catch { /* nada que borrar */ }
}
