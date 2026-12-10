import api from './api'

/** ALFABETICO: cada uno sabe su aula antes. LLEGADA: se llena la primera aula con los que van llegando. */
export type ModoReparto = 'ALFABETICO' | 'LLEGADA'

/** Tipo de examen como en la UMSS (V69). Los exámenes de antes no tienen tipo (null = «Sin especificar»). */
export type TipoExamen = 'PRIMER_PARCIAL' | 'SEGUNDO_PARCIAL' | 'TERCER_PARCIAL' | 'FINAL' | 'SEGUNDA_INSTANCIA' | 'MESA'

export interface NormaParticularDto {
  estudiante: string
  texto: string
  idEstudiante?: number | null
}

export interface CrearExamenPayload {
  asignatura: string
  docente: string
  fecha: string
  horaInicio: string
  duracionMinutos: number
  idAmbiente: number
  normasGenerales: string[]
  normasParticulares: NormaParticularDto[]
  idMateria?: number | null
  idDocente?: number | null
  /** El grupo (G1, G2…) del examen; obligatorio si el docente tiene varios en la materia. */
  idParalelo?: number | null
  /** Aulas que se suman a la principal cuando los estudiantes no caben; se llenan en este orden. */
  idAmbientesAdicionales?: number[]
  modoReparto?: ModoReparto
  /** Personal de control asignado junto con el examen (opcional). */
  idsPersonalControl?: number[]
  tipo: TipoExamen
}

/** Aula de un examen en el orden en que se llena (0 = principal). capacidad null: aforo sin registrar. */
export interface AulaExamenDto {
  idAmbiente: number
  nombre: string
  capacidad?: number | null
  orden: number
}

export interface ExamenDto {
  idExamen: number
  idParalelo: number
  asignatura: string
  /** Nombre del grupo (G1, G2…) del examen. */
  grupo?: string | null
  sigla?: string
  docente: string
  fecha: string
  horaInicio: string
  duracionMinutos: number
  idAmbiente: number
  ambienteNombre: string
  ambienteUbicacion?: string | null
  estado: string
  normasGenerales: string[]
  normasParticulares: NormaParticularDto[]
  idMateria?: number | null
  idDocente?: number | null
  /** Aula principal y adicionales; puede faltar en respuestas antiguas. */
  aulas?: AulaExamenDto[]
  modoReparto?: ModoReparto
  /** null o ausente: examen registrado antes de que existiera el tipo. */
  tipo?: TipoExamen | null
}

/** Sin periodo: los del periodo activo; con TODOS_LOS_PERIODOS (periodoService), de todos. */
export async function listarExamenes(idPeriodo?: number): Promise<ExamenDto[]> {
  const { data } = await api.get<ExamenDto[]>('/examenes', idPeriodo === undefined ? undefined : { params: { idPeriodo } })
  return data
}

/** Exámenes para Reportes: el ADMIN, todos; el DOCENTE, los suyos; el CONTROL, en los que está asignado. */
export async function listarMisExamenes(idPeriodo?: number): Promise<ExamenDto[]> {
  const { data } = await api.get<ExamenDto[]>('/examenes/mios', idPeriodo === undefined ? undefined : { params: { idPeriodo } })
  return data
}

/** Estudiante del grupo que ya tiene otro examen que se cruza con el horario elegido (solo aviso). */
export async function validarHorarioRegistro(params: {
  idMateria: number
  idDocente: number | null
  idParalelo: number | null
  fecha: string
  horaInicio: string
  duracionMinutos: number
}, signal: AbortSignal): Promise<void> {
  await api.get('/examenes/validar-horario-registro', { params, signal })
}

export interface CruceEstudianteDto {
  idEstudiante: number
  codigoSis: string | null
  nombre: string
  otrosExamenes: string
}

export async function crucesDeEstudiantes(params: {
  idParalelo?: number | null
  fecha: string
  horaInicio: string
  duracionMinutos: number
  idExamen?: number | null
}): Promise<CruceEstudianteDto[]> {
  const { data } = await api.get<CruceEstudianteDto[]>('/examenes/cruces-estudiantes', {
    params: {
      idParalelo: params.idParalelo ?? undefined,
      fecha: params.fecha,
      horaInicio: params.horaInicio.length === 5 ? `${params.horaInicio}:00` : params.horaInicio,
      duracionMinutos: params.duracionMinutos,
      idExamen: params.idExamen ?? undefined,
    },
  })
  return data
}

export async function crearExamen(payload: CrearExamenPayload): Promise<ExamenDto> {
  const { data } = await api.post<ExamenDto>('/examenes', payload)
  return data
}

export interface ActualizarExamenPayload {
  asignatura: string
  docente: string
  fecha: string
  horaInicio: string
  duracionMinutos: number
  idAmbiente: number
  normasGenerales: string[]
  normasParticulares: NormaParticularDto[]
  idMateria?: number | null
  idDocente?: number | null
  normasGeneralesEliminadas?: string[]
  normasParticularesEliminadas?: NormaParticularDto[]
  /** Sin enviar, el examen conserva sus aulas adicionales. */
  idAmbientesAdicionales?: number[]
  /** Sin enviar, el examen conserva su modo. */
  modoReparto?: ModoReparto
  /** Sin enviar, el examen conserva su tipo. */
  tipo?: TipoExamen
}

export async function actualizarExamen(
  idExamen: number,
  idParalelo: number,
  payload: ActualizarExamenPayload,
): Promise<ExamenDto> {
  const { data } = await api.put<ExamenDto>(`/examenes/${idExamen}/${idParalelo}`, payload)
  return data
}

/** Solo el tipo de examen; también en un examen ya finalizado (los de antes del tipo quedan «Sin especificar»). */
export async function cambiarTipoExamen(idExamen: number, idParalelo: number, tipo: TipoExamen): Promise<ExamenDto> {
  const { data } = await api.put<ExamenDto>(`/examenes/${idExamen}/${idParalelo}/tipo`, { tipo })
  return data
}

export async function cancelarExamen(idExamen: number, idParalelo: number): Promise<void> {
  await api.delete(`/examenes/${idExamen}/${idParalelo}`)
}

/** Repite un examen ya finalizado: la sesión anterior queda en el historial (ADMIN o su DOCENTE). */
export async function reprogramarExamen(
  idExamen: number,
  idParalelo: number,
  payload: { fecha: string; horaInicio: string; duracionMinutos: number; motivo: string },
): Promise<ExamenDto> {
  const { data } = await api.post<ExamenDto>(`/examenes/${idExamen}/${idParalelo}/reprogramar`, payload)
  return data
}

/** Sesión anterior de un examen reprogramado (GET /examenes/{id}/{paralelo}/sesiones). */
export interface SesionExamen {
  numero: number
  fecha: string
  horaInicio: string
  duracionMinutos: number
  ambiente: string | null
  asociados: number
  ingresaron: number
  motivoReprogramacion: string
  reprogramadoPor: string | null
  cerradaEn: string
  estudiantes: {
    idEstudiante: number
    codigoSis: string
    nombre: string
    habilitado: boolean | null
    motivoInhabilitacion: string | null
    fechaHoraIngreso: string | null
    aulaIngreso: string | null
  }[]
}

export async function listarSesionesExamen(idExamen: number, idParalelo: number): Promise<SesionExamen[]> {
  const { data } = await api.get<SesionExamen[]>(`/examenes/${idExamen}/${idParalelo}/sesiones`)
  return data
}
