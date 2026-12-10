import api from './api'

export const SOLICITUD_HABILITACION = 'Se solicitó habilitación excepcional por certificado de Rectorado.'

/** INCI-04: excepción de no habilitado en el reporte del examen (sesión actual). */
export interface ExcepcionNoHabilitado {
  idExcepcion: number
  idEstudiante: number
  estudiante: string | null
  codigoSis: string | null
  motivoInhabilitacion: string
  accionTomada: string
  observaciones: string | null
  ambiente: string | null
  registradoPor: string | null
  /** Hora del servidor (Bolivia), "2026-10-27T08:05:00". */
  fechaHora: string
  /** El examen (en «Todos los exámenes» cada fila dice de cuál es). */
  idExamen?: number | null
  habilitadaEn?: string | null
}

export async function habilitarPorExcepcion(idExamen: number, idExcepcion: number): Promise<void> {
  await api.post(`/control-ingresos/examen/${idExamen}/excepciones-no-habilitado/${idExcepcion}/habilitar`)
}

/** BUG-G03: las excepciones de todos los exámenes que el usuario puede ver. */
export async function listarExcepcionesTodas(): Promise<ExcepcionNoHabilitado[]> {
  const { data } = await api.get<ExcepcionNoHabilitado[]>('/control-ingresos/excepciones-no-habilitado')
  return data
}

export async function listarExcepcionesNoHabilitado(idExamen: number): Promise<ExcepcionNoHabilitado[]> {
  const { data } = await api.get<ExcepcionNoHabilitado[]>(`/control-ingresos/examen/${idExamen}/excepciones-no-habilitado`)
  return Array.isArray(data) ? data : []
}
