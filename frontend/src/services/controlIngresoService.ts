import api from './api'
import { horaLocalDelDispositivo } from '../utils/horaDispositivo'
import { esExpulsionConfirmada, normalizarMotivoExpulsion, validarMotivoExpulsion, type ExpulsionResponse } from './expulsionService'
import { emitirCambioLocal } from './notificacionService'
import type { AutorizarIngresoPayload, AutorizarIngresoResultado, ContextoControlIngreso, ExpulsarEstudiantePayload, RegistroControlIngreso, TipoIncidencia } from '../types/controlIngreso'
import { contextoControlGuardado, encolarOperacionControl, guardarContextoControl, guardarTiposIncidencia, tiposIncidenciaGuardados } from './controlOfflineService'
import { isNetworkError } from '../utils/examFormUtils'

export interface OperacionControlOfflineResultado {
  pendienteSincronizacion: true
  fechaHoraDispositivo: string
}

/** null significa que hubo respuesta HTTP, pero no un registro verificable. */
export async function expulsarEstudiante(payload: ExpulsarEstudiantePayload): Promise<ExpulsionResponse | OperacionControlOfflineResultado | null> {
  const motivo = normalizarMotivoExpulsion(payload.motivo)
  const errorMotivo = validarMotivoExpulsion(motivo)
  if (errorMotivo) throw new Error(errorMotivo)
  if (![payload.idEstudiante, payload.idExamen].every((id) => Number.isSafeInteger(id) && id > 0)) {
    throw new Error('El estudiante y el examen deben tener identificadores válidos.')
  }
  // Lista explícita: tampoco se transmiten campos extra presentes en tiempo de ejecución.
  const solicitud = { idEstudiante: payload.idEstudiante, idExamen: payload.idExamen, motivo }
  let data: unknown
  try {
    data = (await api.post<unknown>('/control-ingresos/expulsar', solicitud)).data
  } catch (error) {
    if (!isNetworkError(error)) throw error
    encolarOperacionControl('EXPULSAR', solicitud)
    return { pendienteSincronizacion: true, fechaHoraDispositivo: new Date().toISOString() }
  }
  if (!esExpulsionConfirmada(data) || data.idEstudiante !== payload.idEstudiante
    || data.idExamen !== payload.idExamen || data.motivo !== motivo) return null
  emitirCambioLocal({ tipo: 'INGRESO', idExamen: data.idExamen, idEstudiante: data.idEstudiante })
  return data
}

export async function obtenerContextoControl(idEstudiante: number, idExamen: number) {
  try {
    const { data } = await api.get<ContextoControlIngreso>(`/control-ingresos/${idEstudiante}/${idExamen}/contexto`)
    guardarContextoControl(data)
    return data
  } catch (error) {
    const guardado = contextoControlGuardado(idEstudiante, idExamen)
    if (guardado && isNetworkError(error)) return guardado
    throw error
  }
}

export async function autorizarIngreso(payload: AutorizarIngresoPayload) {
  try {
    const { data } = await api.post<AutorizarIngresoResultado>('/control-ingresos/autorizar', payload)
    return data
  } catch (error: unknown) {
    const response = (error as { response?: { data?: AutorizarIngresoResultado } }).response
    if (response?.data?.resultado) return response.data
    throw error
  }
}

export async function obtenerTiposIncidencia() {
  try {
    const { data } = await api.get<TipoIncidencia[]>('/control-ingresos/tipos-incidencia')
    guardarTiposIncidencia(data)
    return data
  } catch (error) {
    const guardados = tiposIncidenciaGuardados()
    if (guardados.length && isNetworkError(error)) return guardados
    throw error
  }
}

export async function denegarIngreso(payload: AutorizarIngresoPayload) {
  const { data } = await api.post<AutorizarIngresoResultado>('/control-ingresos/denegar', payload)
  return data
}

export async function obtenerHistorialControl(idEstudiante: number, idExamen: number) {
  const { data } = await api.get<RegistroControlIngreso[]>(`/control-ingresos/${idEstudiante}/${idExamen}`)
  return data
}

export interface RegistroControlIngresoExamen extends RegistroControlIngreso {
  estudiante: string
  codigoSis: string | null
  /** Aula donde está el estudiante ahora (puede haber cambiado por reasignación). */
  ambienteIngreso?: string | null
  /** true si el estudiante fue reasignado a otro ambiente durante el examen. */
  reasignado?: boolean
  /** INCI-03: aula original si lo trasladaron (observación del reporte final). */
  trasladadoDesde?: string | null
  /** INCI-03: motivo del traslado de ambiente (si hubo reasignación). */
  motivoTraslado?: string | null
  /** INCI-03: observación opcional del traslado de ambiente. */
  observacionTraslado?: string | null
  /** V53: lo registró un CONTROL no asignado al examen (un reemplazo). */
  reemplazo?: boolean
}

export async function listarRegistrosControlExamen(idExamen: number): Promise<RegistroControlIngresoExamen[]> {
  const { data } = await api.get<RegistroControlIngresoExamen[]>(`/control-ingresos/examen/${idExamen}/registros`)
  return data
}

/** V56: registra la salida del estudiante (entregó y se retiró). Solo quien ingresó, no fue expulsado y aún no salió. */
export async function registrarSalida(idEstudiante: number, idExamen: number): Promise<{ fechaHoraSalida: string; pendienteSincronizacion?: boolean }> {
  const payload = { idEstudiante, idExamen }
  let data: { fechaHoraSalida: string; pendienteSincronizacion?: boolean }
  try {
    data = (await api.post<{ fechaHoraSalida: string }>('/control-ingresos/salida', payload)).data
  } catch (error) {
    if (!isNetworkError(error)) throw error
    // Con la hora del dispositivo: al sincronizar tarde se guarda cuándo salió de verdad, no cuándo volvió la red.
    const fechaHoraDispositivo = horaLocalDelDispositivo()
    encolarOperacionControl('SALIDA', { ...payload, fechaHoraDispositivo })
    data = { fechaHoraSalida: fechaHoraDispositivo, pendienteSincronizacion: true }
  }
  emitirCambioLocal({ tipo: 'INGRESO', idExamen, idEstudiante })
  return data
}
