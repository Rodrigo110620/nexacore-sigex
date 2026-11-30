import api from './api'
import type { AutorizarIngresoPayload, ContextoControlIngreso, ExpulsarEstudiantePayload, TipoIncidencia } from '../types/controlIngreso'
import type { EstudianteIdentificado, TipoIdentificacion } from './identificacionService'
import type { ExamenDto } from './examenService'
import type { EstudianteAsignado, ResumenEstudiantes } from './controlExamenService'
import type { IngresoReciente } from './ingresosRecientesService'
import { isNetworkError } from '../utils/examFormUtils'
import { horaLocalDelDispositivo } from '../utils/horaDispositivo'
import { sha256Hex } from '../utils/sha256'

const VERSION = 1
const EVENTO = 'sigex-control-offline-change'
const prefijo = 'sigex:control-offline'

export type TipoOperacionControl = 'AUTORIZAR' | 'DENEGAR' | 'EXPULSAR' | 'REASIGNAR' | 'SALIDA'
interface ReasignarOfflinePayload {
  idEstudiante: number
  idExamen: number
  idAmbienteDestino: number
  motivo: string
  observacion?: string
  fechaHoraDispositivo?: string
}

/** Lo que se ve del examen sin servidor: la lista completa, los ingresos con su hora y el resumen. */
export interface ExamenSinConexion {
  estudiantes: EstudianteAsignado[]
  ingresos: IngresoReciente[]
  resumen: ResumenEstudiantes | null
  guardadoEn: number
}
export type PayloadOperacionControl = AutorizarIngresoPayload | ExpulsarEstudiantePayload | ReasignarOfflinePayload | { idEstudiante: number; idExamen: number }
export interface OperacionControlPendiente {
  id: string
  tipo: TipoOperacionControl
  payload: PayloadOperacionControl
  creadaEn: string
  intentos: number
  error?: string
  statusError?: number
}

interface AlmacenControl {
  version: number
  operaciones: OperacionControlPendiente[]
  contextos: Record<string, ContextoControlIngreso>
  estudiantes: Record<string, EstudianteIdentificado>
  tiposIncidencia: TipoIncidencia[]
  examenes: ExamenDto[]
  /** Opcional: los almacenes guardados antes de existir no lo traen (no se sube VERSION para no perder pendientes). */
  vistas?: Record<string, ExamenSinConexion>
  /** Por examen: hash del QR fijo (el del correo) → idEstudiante (V67). */
  qrs?: Record<string, Record<string, number>>
  /** Lista de la pantalla Exámenes por periodo, para consultarla sin conexión (sin datos de estudiantes). */
  agendas?: Record<string, AgendaGuardada>
}

/** La lista de Exámenes tal como se cargó con conexión. */
export interface AgendaGuardada {
  examenes: ExamenDto[]
  guardadoEn: number
}
/** Cuántos periodos de la lista de Exámenes se guardan como máximo (el activo y los últimos consultados). */
const AGENDAS_MAXIMAS = 3

const vacio = (): AlmacenControl => ({ version: VERSION, operaciones: [], contextos: {}, estudiantes: {}, tiposIncidencia: [], examenes: [], vistas: {}, qrs: {} })

function cuentaActual(): string {
  const token = localStorage.getItem('token')
  if (!token) return 'anonimo'
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { sub?: string; email?: string }
    return encodeURIComponent(payload.sub ?? payload.email ?? 'usuario')
  } catch { return 'usuario' }
}

function clave() { return `${prefijo}:${cuentaActual()}` }
function leer(): AlmacenControl {
  try {
    const dato = JSON.parse(localStorage.getItem(clave()) ?? 'null') as AlmacenControl | null
    return dato?.version === VERSION ? dato : vacio()
  } catch { return vacio() }
}
/** No cupo en el almacenamiento del navegador ni liberando lo preparado (las marcaciones pendientes nunca se borran). */
export class AlmacenLlenoError extends Error {
  constructor() { super('El dispositivo no tiene espacio para guardar el examen sin conexión.'); this.name = 'AlmacenLlenoError' }
}

/**
 * Libera lo del examen preparado hace más tiempo (lista, fichas, búsquedas y QR). Devuelve false si ya no queda nada
 * que se pueda borrar.
 */
function liberarEspacio(dato: AlmacenControl): boolean {
  const vistas = Object.entries(dato.vistas ?? {}).sort(([, a], [, b]) => a.guardadoEn - b.guardadoEn)
  const sinVista = (id: string) => !dato.vistas?.[id]
  const delExamen = (k: string) => k.split(':')[0]
  const idsConDatos = [...new Set([...Object.keys(dato.contextos), ...Object.keys(dato.estudiantes)].map(delExamen))]
  // Primero el examen preparado hace más tiempo; al final, lo que quedó a medias (puede ser el que se prepara ahora).
  const id = vistas[0]?.[0] ?? idsConDatos.find(sinVista)
  if (id == null) return false
  if (dato.vistas) delete dato.vistas[id]
  if (dato.qrs) delete dato.qrs[id]
  for (const k of Object.keys(dato.contextos)) if (delExamen(k) === id) delete dato.contextos[k]
  for (const k of Object.keys(dato.estudiantes)) if (delExamen(k) === id) delete dato.estudiantes[k]
  return true
}

function guardar(dato: AlmacenControl) {
  for (;;) {
    try {
      localStorage.setItem(clave(), JSON.stringify(dato))
      break
    } catch {
      if (!liberarEspacio(dato)) throw new AlmacenLlenoError()
    }
  }
  window.dispatchEvent(new CustomEvent(EVENTO))
}
const llaveContexto = (idEstudiante: number, idExamen: number) => `${idExamen}:${idEstudiante}`
const llaveEstudiante = (idExamen: number, tipo: TipoIdentificacion, valor: string) => `${idExamen}:${tipo}:${valor.trim().toLocaleLowerCase('es')}`

export function guardarContextoControl(contexto: ContextoControlIngreso) {
  const dato = leer(); dato.contextos[llaveContexto(contexto.idEstudiante, contexto.idExamen)] = contexto; guardar(dato)
}
export function contextoControlGuardado(idEstudiante: number, idExamen: number) {
  return leer().contextos[llaveContexto(idEstudiante, idExamen)] ?? null
}
export function guardarTiposIncidencia(tipos: TipoIncidencia[]) { const dato = leer(); dato.tiposIncidencia = tipos; guardar(dato) }
export function tiposIncidenciaGuardados() { return leer().tiposIncidencia }

export function guardarEstudianteControl(idExamen: number, estudiante: EstudianteIdentificado) {
  const dato = leer()
  dato.estudiantes[llaveEstudiante(idExamen, 'codigo', estudiante.codigoSis)] = estudiante
  if (estudiante.ci) dato.estudiantes[llaveEstudiante(idExamen, 'ci', estudiante.ci)] = estudiante
  guardar(dato)
}
export function estudianteControlGuardado(idExamen: number, tipo: TipoIdentificacion, valor: string) {
  return leer().estudiantes[llaveEstudiante(idExamen, tipo, valor)] ?? null
}
export function guardarExamenesControl(examenes: ExamenDto[]) { const dato = leer(); dato.examenes = examenes; guardar(dato) }
export function examenesControlGuardados() { return leer().examenes }

const llaveAgenda = (idPeriodo?: number) => (idPeriodo == null ? 'activo' : String(idPeriodo))
/** Guarda la lista de Exámenes de un periodo. Si no cabe en el dispositivo no pasa nada: solo no habrá copia sin conexión. */
export function guardarAgendaExamenes(idPeriodo: number | undefined, examenes: ExamenDto[], ahora = Date.now()) {
  try {
    const dato = leer()
    const agendas = { ...(dato.agendas ?? {}), [llaveAgenda(idPeriodo)]: { examenes, guardadoEn: ahora } }
    const sobrantes = Object.entries(agendas).sort(([, a], [, b]) => b.guardadoEn - a.guardadoEn).slice(AGENDAS_MAXIMAS)
    for (const [k] of sobrantes) delete agendas[k]
    dato.agendas = agendas
    guardar(dato)
  } catch { /* sin espacio: la pantalla sigue funcionando con conexión */ }
}
export function agendaExamenesGuardada(idPeriodo?: number): AgendaGuardada | null {
  return leer().agendas?.[llaveAgenda(idPeriodo)] ?? null
}

export function guardarExamenSinConexion(idExamen: number, vista: ExamenSinConexion) {
  const dato = leer(); dato.vistas = { ...(dato.vistas ?? {}), [String(idExamen)]: vista }; guardar(dato)
}
export function examenSinConexion(idExamen: number): ExamenSinConexion | null {
  return leer().vistas?.[String(idExamen)] ?? null
}

export function guardarQrsSinConexion(idExamen: number, qrs: { idEstudiante: number; hash: string }[]) {
  const dato = leer()
  dato.qrs = { ...(dato.qrs ?? {}), [String(idExamen)]: Object.fromEntries(qrs.map((q) => [q.hash.toLowerCase(), q.idEstudiante])) }
  guardar(dato)
}

/** Prefijos del contenido de los QR de SIGEX (QrEstudianteService). */
export const PREFIJO_QR_FIJO = 'SIGEX2.'
export const PREFIJO_QR_TEMPORAL = 'SIGEX3.'

/**
 * Reconoce sin servidor el QR fijo (el del correo): compara su hash con los guardados al preparar el examen y devuelve
 * la ficha guardada del estudiante. 'temporal' si es el QR de 60 s del panel (ese solo lo valida el servidor).
 */
export async function estudiantePorQrSinConexion(idExamen: number, contenido: string): Promise<EstudianteIdentificado | 'temporal' | null> {
  const texto = contenido.trim()
  if (texto.startsWith(PREFIJO_QR_TEMPORAL)) return 'temporal'
  if (!texto.startsWith(PREFIJO_QR_FIJO)) return null
  const idEstudiante = leer().qrs?.[String(idExamen)]?.[await sha256Hex(texto)]
  if (idEstudiante == null) return null
  const codigoSis = examenSinConexion(idExamen)?.estudiantes.find((e) => e.idEstudiante === idEstudiante)?.codigoSis
  return codigoSis ? estudianteControlGuardado(idExamen, 'codigo', codigoSis) : null
}

/**
 * Al cerrar sesión: borra del dispositivo los datos de los estudiantes (fichas, listas, exámenes) de todas las cuentas,
 * pero conserva las marcaciones que aún no llegaron al servidor: se envían cuando esa cuenta vuelva a entrar.
 */
export function borrarDatosSinConexion() {
  try {
    const claves: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(`${prefijo}:`)) claves.push(k)
    }
    for (const k of claves) {
      let operaciones: OperacionControlPendiente[] = []
      try { operaciones = (JSON.parse(localStorage.getItem(k) ?? 'null') as AlmacenControl | null)?.operaciones ?? [] } catch { /* dañado: se borra */ }
      if (operaciones.length) localStorage.setItem(k, JSON.stringify({ ...vacio(), operaciones }))
      else localStorage.removeItem(k)
    }
  } catch { /* sin acceso a localStorage: no hay nada que borrar */ }
  window.dispatchEvent(new CustomEvent(EVENTO))
}

export function encolarOperacionControl(tipo: TipoOperacionControl, payload: PayloadOperacionControl) {
  const dato = leer()
  const repetida = dato.operaciones.find((o) => !o.error && o.tipo === tipo && o.payload.idExamen === payload.idExamen && o.payload.idEstudiante === payload.idEstudiante)
  if (repetida) return repetida
  const operacion: OperacionControlPendiente = {
    id: globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    tipo, payload, creadaEn: new Date().toISOString(), intentos: 0,
  }
  dato.operaciones.push(operacion); guardar(dato); return operacion
}
export function operacionesControlPendientes() { return leer().operaciones }
export const eventoControlOffline = EVENTO

let sincronizando: Promise<void> | null = null
function solicitudOperacion(operacion: OperacionControlPendiente) {
  const { tipo, payload } = operacion
  switch (tipo) {
    case 'AUTORIZAR': return api.post('/control-ingresos/autorizar', payload)
    case 'DENEGAR': return api.post('/control-ingresos/denegar', payload)
    case 'EXPULSAR': return api.post('/control-ingresos/expulsar', payload)
    // Las salidas pendientes de antes de este cambio no traen la hora: sirve la hora en que se guardaron.
    case 'SALIDA': return api.post('/control-ingresos/salida', {
      ...payload,
      fechaHoraDispositivo: (payload as { fechaHoraDispositivo?: string }).fechaHoraDispositivo ?? horaLocalDelDispositivo(new Date(operacion.creadaEn)),
    })
    case 'REASIGNAR': {
      const reasignacion = payload as ReasignarOfflinePayload
      return api.post(`/control-ingresos/${reasignacion.idExamen}/${reasignacion.idEstudiante}/reasignar`, {
        idAmbienteDestino: reasignacion.idAmbienteDestino,
        motivo: reasignacion.motivo,
        observacion: reasignacion.observacion,
        // Las pendientes de antes de este cambio no la traen: sirve la hora en que se guardaron.
        fechaHoraDispositivo: reasignacion.fechaHoraDispositivo ?? horaLocalDelDispositivo(new Date(operacion.creadaEn)),
      })
    }
  }
}
export function sincronizarOperacionesControl(): Promise<void> {
  if (sincronizando) return sincronizando
  if (typeof navigator !== 'undefined' && !navigator.onLine) return Promise.resolve()
  sincronizando = (async () => {
    const dato = leer()
    for (const operacion of [...dato.operaciones]) {
      // Los rechazos 4xx requieren revisión humana. Los errores antiguos sin estado se vuelven a
      // intentar una vez para recuperar marcaciones que Vite etiquetó como 500 al perder el backend.
      if (operacion.error && operacion.statusError != null && operacion.statusError < 500) continue
      try {
        await solicitudOperacion(operacion)
        const actual = leer(); actual.operaciones = actual.operaciones.filter((o) => o.id !== operacion.id); guardar(actual)
      } catch (e) {
        const error = e as { response?: { status?: number; data?: { resultado?: string; mensaje?: string } } }
        // Si la autorización llegó pero se perdió la respuesta, el reintento devuelve duplicado: ya quedó sincronizada.
        if (operacion.tipo === 'AUTORIZAR' && error.response?.status === 409 && error.response.data?.resultado === 'DENEGADO_DUPLICADO') {
          const actual = leer(); actual.operaciones = actual.operaciones.filter((o) => o.id !== operacion.id); guardar(actual); continue
        }
        const status = error.response?.status
        if (isNetworkError(e) || (status != null && status >= 500)) {
          // Sigue sin red o el servidor está temporalmente indisponible: no necesita revisión.
          const actual = leer()
          const pendiente = actual.operaciones.find((o) => o.id === operacion.id)
          if (pendiente?.error) {
            pendiente.error = undefined
            pendiente.statusError = undefined
            guardar(actual)
          }
          break
        }
        const actual = leer()
        const pendiente = actual.operaciones.find((o) => o.id === operacion.id)
        if (pendiente) {
          pendiente.intentos += 1
          pendiente.error = error.response?.data?.mensaje ?? 'El servidor rechazó esta marcación.'
          pendiente.statusError = status
          guardar(actual)
        }
      }
    }
  })().finally(() => { sincronizando = null })
  return sincronizando
}
