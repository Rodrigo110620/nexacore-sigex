import api from './api'
import { fotoOffline, guardarFotoOffline } from './fotosOffline'
import { isNetworkError } from '../utils/examFormUtils'
import type {
  ActualizarEstudiantePayload,
  CarreraOption,
  EstudianteFilterParams,
  EstudianteListPage,
  FacultadOption,
  EstudianteListItem,
  RegistrarEstudiantePayload,
} from '../types/estudiante'

export interface GetEstudiantesParams extends EstudianteFilterParams {
  page: number
  size: number
  /** Al buscar a quién asociar a un examen: el docente busca entre todos, no solo entre los suyos. */
  idExamen?: number
}

export async function getEstudiantes(
  params: GetEstudiantesParams,
  signal?: AbortSignal,
): Promise<EstudianteListPage> {
  const { data } = await api.get<EstudianteListPage>('/estudiantes', {
    params: {
      page: params.page,
      size: params.size,
      search: params.search || undefined,
      idFacultad: params.idFacultad || undefined,
      idCarrera: params.idCarrera || undefined,
      idExamen: params.idExamen,
      idMateria: params.idMateria || undefined,
      idParalelo: params.idParalelo || undefined,
      cuenta: params.cuenta || undefined,
    },
    signal,
  })
  return data
}

export async function getCarreras(
  idFacultad?: string,
  signal?: AbortSignal,
): Promise<CarreraOption[]> {
  const { data } = await api.get<CarreraOption[]>('/estudiantes/carreras', {
    params: {
      idFacultad: idFacultad || undefined,
    },
    signal,
  })
  return data
}

export async function getFacultades(signal?: AbortSignal): Promise<FacultadOption[]> {
  const { data } = await api.get<FacultadOption[]>('/facultades', { signal })
  return data
}

export async function registrarEstudiante(
  payload: RegistrarEstudiantePayload,
): Promise<EstudianteListItem> {
  const { data } = await api.post<EstudianteListItem>('/estudiantes', payload)
  return data
}

export interface ImportarEstudiantesResponse {
  insertados: number
  ignorados: number
  /** Una línea por fila no importada, p. ej. "Fila 3: El CI debe tener 7 u 8 digitos." */
  errores: string[]
}

export async function importarEstudiantes(file: File): Promise<ImportarEstudiantesResponse> {
  const formData = new FormData()
  formData.append('file', file)
  // api usa application/json por defecto; sin esto axios convertiría el FormData a JSON.
  const { data } = await api.post<ImportarEstudiantesResponse>('/estudiantes/importar', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    // Cada fila se guarda en su propia transacción; con una BD remota (Supabase)
    // la importación tarda bastante más que los 12 s por defecto de api.
    timeout: 5 * 60 * 1000,
  })
  return data
}

/** Descarga la planilla con los estudiantes registrados (CSV para importar, PDF para imprimir). */
/** Sección 22, paso «Revisar»: lo que pasaría al importar, sin guardar nada. */
export interface RevisionImportacion {
  archivo: string
  tipo: 'CSV' | 'Excel'
  filas: number
  listas: number
  conErrores: number
  yaRegistradas: number
  errores: { fila: number; columna: string | null; mensaje: string }[]
}

/** Sección 22, pasos «Importando» y «Listo». */
export interface ProgresoImportacion {
  id: string
  estado: 'EN_CURSO' | 'LISTA' | 'FALLIDA'
  procesadas: number
  total: number
  resultado: ImportarEstudiantesResponse | null
  segundos: number | null
  error: string | null
}

const conArchivo = (file: File) => {
  const formData = new FormData()
  formData.append('file', file)
  return formData
}
const multipart = { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 2 * 60 * 1000 }

export async function revisarImportacion(file: File): Promise<RevisionImportacion> {
  const { data } = await api.post<RevisionImportacion>('/estudiantes/importar/revisar', conArchivo(file), multipart)
  return data
}

export async function iniciarImportacion(file: File): Promise<ProgresoImportacion> {
  const { data } = await api.post<ProgresoImportacion>('/estudiantes/importar/iniciar', conArchivo(file), multipart)
  return data
}

export async function progresoImportacion(id: string): Promise<ProgresoImportacion> {
  const { data } = await api.get<ProgresoImportacion>(`/estudiantes/importar/${id}`)
  return data
}


export async function getEstudianteById(
  id: number,
  signal?: AbortSignal,
): Promise<EstudianteListItem> {
  const { data } = await api.get<EstudianteListItem>(`/estudiantes/${id}`, { signal })
  return data
}

export async function actualizarEstudiante(
  id: number,
  payload: ActualizarEstudiantePayload,
): Promise<EstudianteListItem> {
  const { data } = await api.put<EstudianteListItem>(`/estudiantes/${id}`, payload)
  return data
}
/** Sube o reemplaza la fotografía del estudiante (JPG, PNG o WEBP de hasta 150 KB). */
export async function subirFotoEstudiante(id: number, foto: Blob): Promise<void> {
  const formData = new FormData()
  formData.append('file', foto, 'foto.jpg')
  await api.put(`/estudiantes/${id}/foto`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}

export async function quitarFotoEstudiante(id: number): Promise<void> {
  await api.delete(`/estudiantes/${id}/foto`)
}

/**
 * La foto se pide con el token (un <img src> no lo enviaría). Se guarda en el dispositivo y, si el servidor no
 * responde, se muestra la guardada: así el control reconoce al estudiante aunque el servidor esté caído.
 */
export async function descargarFotoEstudiante(fotoUrl: string, signal?: AbortSignal): Promise<Blob> {
  try {
    const respuesta = await api.get<Blob>(fotoUrl, { responseType: 'blob', signal })
    const { data } = respuesta
    // 204 (o imagen vacía): no tiene foto. Quien llama muestra las iniciales; no hay nada que guardar sin conexión.
    if (respuesta.status === 204 || (data instanceof Blob && data.size === 0)) throw new Error('Sin foto')
    void guardarFotoOffline(fotoUrl, data)
    return data
  } catch (err) {
    if (!isNetworkError(err)) throw err
    const guardada = await fotoOffline(fotoUrl)
    if (guardada) return guardada
    throw err
  }
}

export async function getMateriasDocente(signal?: AbortSignal) {
  const { data } = await api.get<import('../types/estudiante').MateriaDocenteInfo[]>('/estudiantes/materias-docente', { signal })
  return data
}
