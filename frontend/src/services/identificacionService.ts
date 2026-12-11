
import api from './api'
import { guardarEstudianteControl } from './controlOfflineService'

export type TipoIdentificacion = 'codigo' | 'ci'

export interface EstudianteIdentificado {
  idEstudiante: number
  nombre: string
  apellidos: string
  codigoSis: string
  ci: string
  carrera: string | null
  fotoUrl: string | null
  estado: 'HABILITADO' | 'DESHABILITADO' | 'NO_VINCULADO'
  motivoInhabilitacion?: string | null
  ingresoRegistrado?: boolean
  qrVencido?: boolean
  /** REGULAR o POSTULANTE. */
  condicion?: string | null
}

/** 200 con el estado del estudiante en el examen; 404 si el estudiante no existe. */
export async function identificarEstudiante(
  idExamen: number,
  tipo: TipoIdentificacion,
  valor: string,
): Promise<EstudianteIdentificado> {
  const { data } = await api.get<EstudianteIdentificado>(
    `/examenes/${idExamen}/estudiantes/identificar`,
    { params: { tipo, valor } },
  )
  guardarEstudianteControl(idExamen, data)
  return data
}

/** Valida la credencial firmada del QR en el servidor; el cliente nunca extrae ni confía en el SIS. */
export async function identificarQr(idExamen: number, contenido: string): Promise<EstudianteIdentificado> {
  const { data } = await api.post<EstudianteIdentificado>(
    `/examenes/${idExamen}/estudiantes/identificar-qr`, { contenido },
  )
  if (!data.qrVencido) guardarEstudianteControl(idExamen, data)
  return data
}
