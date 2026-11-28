import api from './api'
import { isNetworkError } from '../utils/examFormUtils'
import { ingresosSinConexion } from './vistaSinConexion'

/**
 * DASH-02: un estudiante que ingresó (sesión actual), con su ingreso, su salida (V56; salidaAlCierre = no la marcó y
 * el examen terminó: es la hora de fin), su última expulsión y su último traslado.
 */
export interface IngresoReciente {
  idEstudiante: number
  nombre: string
  apellidos: string
  codigoSis: string
  fotoUrl: string | null
  fechaHoraIngreso: string
  aula: string | null
  fechaHoraSalida: string | null
  salidaAlCierre: boolean
  fechaHoraExpulsion: string | null
  motivoExpulsion: string | null
  expulsionAnulada: boolean
  fechaHoraTraslado: string | null
  traslado: string | null
  /** Registrado en este dispositivo sin conexión; aún no llegó al servidor. */
  pendienteSincronizacion?: boolean
}

export async function ingresosRecientes(idExamen: number, cantidad = 6, pagina = 0): Promise<{ total: number; ingresos: IngresoReciente[]; sinConexionDesde?: number }> {
  try {
    const { data } = await api.get<{ total: number; ingresos: IngresoReciente[] }>(`/examenes/${idExamen}/estudiantes/recientes`, { params: { cantidad, pagina } })
    return data
  } catch (error) {
    const guardado = isNetworkError(error) ? ingresosSinConexion(idExamen, cantidad, pagina) : null
    if (guardado) return guardado
    throw error
  }
}
