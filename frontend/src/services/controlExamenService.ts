import api from './api'
import type { PageResponse } from '../types/userApi'
import { listarExpulsionesExamen, type ExpulsionResponse } from './expulsionService'
import { encolarOperacionControl, guardarEstudianteControl } from './controlOfflineService'
import { isNetworkError } from '../utils/examFormUtils'
import { horaLocalDelDispositivo } from '../utils/horaDispositivo'
import { paginaSinConexion, resumenSinConexion, type DatosSinConexion } from './vistaSinConexion'

export type FiltroEstado = 'TODOS' | 'HABILITADOS' | 'NO_HABILITADOS' | 'AUSENTES'

export interface EstudianteAsignado {
  idEstudiante: number
  nombre: string
  apellidos: string
  codigoSis: string
  ci: string
  carrera: string | null
  estado: 'HABILITADO' | 'DESHABILITADO'
  motivoInhabilitacion: string | null
  ingresado: boolean
  /** Ruta de la foto; null si no tiene (no se podrá autorizar su ingreso). */
  fotoUrl?: string | null
  /** ID del aula donde está asignado el estudiante (para saber el aula actual al reasignar). */
  idAmbienteIngreso?: number | null
  /** INCI-03: aula original si lo trasladaron en la sesión actual ("Trasladado desde ..."). */
  trasladadoDesde?: string | null
  /** Aula actual tras el traslado. */
  trasladadoA?: string | null
  /** Nombre del aula donde ingresó («608»); null si aún no ingresó. */
  aulaIngreso?: string | null
  /** Hora en que salió del examen (V56); null si no salió. */
  fechaHoraSalida?: string | null
  /** Estado derivado exclusivamente de la consulta de expulsiones de la sesión actual. */
  expulsado?: boolean
  expulsion?: ExpulsionResponse
}

export interface ResumenEstudiantes {
  total: number
  habilitados: number
  noHabilitados: number
  ingresados: number
  /** DASH-01: incidencias de la sesión actual (expulsiones, intentos, excepciones, manuales, traslados, QR duplicados). */
  incidencias?: number
  /** DASH-01: expulsados de la sesión; siguen contando como ingresados (con su propia marca). */
  expulsados?: number
  /** DASH-01: trasladados de aula en la sesión; cuentan una sola vez, en su aula nueva. */
  trasladados?: number
  /** DASH-03 (alerta de aforo): ocupación de cada aula del examen. */
  aulas?: OcupacionAula[]
}

/** Estudiantes dentro de un aula frente a su capacidad; el expulsado ya salió y no cuenta. */
export interface OcupacionAula {
  idAmbiente: number
  nombre: string
  capacidad: number | null
  ocupados: number
  estado: 'LIBRE' | 'CASI_LLENA' | 'LLENA' | 'SIN_AFORO'
}

/** Estudiantes asignados al examen, ordenados por apellidos y nombre. */
export async function listarEstudiantesExamen(
  idExamen: number,
  estado: FiltroEstado,
  page: number,
  size = 5,
): Promise<PageResponse<EstudianteAsignado> & DatosSinConexion> {
  try {
    return await listarEstudiantesDelServidor(idExamen, estado, page, size)
  } catch (error) {
    // Sin servidor: la lista guardada en la última preparación, con lo marcado aquí sin conexión.
    const guardada = isNetworkError(error) ? paginaSinConexion(idExamen, estado, page, size) : null
    if (guardada) return guardada
    throw error
  }
}

async function listarEstudiantesDelServidor(
  idExamen: number,
  estado: FiltroEstado,
  page: number,
  size: number,
): Promise<PageResponse<EstudianteAsignado>> {
  const consulta = api.get<PageResponse<EstudianteAsignado>>(`/examenes/${idExamen}/estudiantes`, { params: { estado, page, size } })
  // El filtro de ausentes solo necesita la página y su total.
  if (estado === 'AUSENTES') return (await consulta).data

  const [{ data }, expulsiones] = await Promise.all([
    consulta,
    listarExpulsionesExamen(idExamen),
  ])
  // Una expulsión anulada (por error) no cuenta: el estudiante sigue con su examen.
  const porEstudiante = new Map([...expulsiones].filter((r) => !r.anuladaEn).reverse().map((registro) => [registro.idEstudiante, registro]))
  const contenido = data.contenido.map((estudiante) => ({
    ...estudiante, expulsado: porEstudiante.has(estudiante.idEstudiante), expulsion: porEstudiante.get(estudiante.idEstudiante),
  }))
  contenido.forEach((estudiante) => guardarEstudianteControl(idExamen, {
    idEstudiante: estudiante.idEstudiante, nombre: estudiante.nombre, apellidos: estudiante.apellidos,
    codigoSis: estudiante.codigoSis, ci: estudiante.ci, carrera: estudiante.carrera, fotoUrl: estudiante.fotoUrl ?? null,
    estado: estudiante.estado, motivoInhabilitacion: estudiante.motivoInhabilitacion,
  }))
  return { ...data, contenido }
}

export async function obtenerResumenExamen(idExamen: number): Promise<ResumenEstudiantes & DatosSinConexion> {
  try {
    const { data } = await api.get<ResumenEstudiantes>(`/examenes/${idExamen}/estudiantes/resumen`)
    return data
  } catch (error) {
    const guardado = isNetworkError(error) ? resumenSinConexion(idExamen) : null
    if (guardado) return guardado
    throw error
  }
}
export interface ReasignarAmbienteRequest {
  idAmbienteDestino: number
  motivo: string
  observacion?: string
}

/** Reasigna un estudiante a otro ambiente por contingencia. */
export async function reasignarAmbiente(
  idExamen: number,
  idEstudiante: number,
  request: ReasignarAmbienteRequest,
): Promise<{ pendienteSincronizacion?: boolean }> {
  try {
    await api.post(`/control-ingresos/${idExamen}/${idEstudiante}/reasignar`, request)
    return {}
  } catch (error) {
    if (!isNetworkError(error)) throw error
    encolarOperacionControl('REASIGNAR', { idExamen, idEstudiante, ...request, fechaHoraDispositivo: horaLocalDelDispositivo() })
    return { pendienteSincronizacion: true }
  }
}
