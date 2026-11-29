import type { ExamenDto, TipoExamen } from '../services/examenService'

/**
 * Tipos de examen en el orden en que se toman en la UMSS: los parciales (dos o tres, según la materia), el final y la
 * segunda instancia (para quien reprobó). El examen de mesa va aparte.
 */
export const TIPOS_EXAMEN: { valor: TipoExamen; texto: string; ayuda: string }[] = [
  { valor: 'PRIMER_PARCIAL', texto: 'Primer parcial', ayuda: 'Primera evaluación parcial del grupo.' },
  { valor: 'SEGUNDO_PARCIAL', texto: 'Segundo parcial', ayuda: 'Después del primer parcial.' },
  { valor: 'TERCER_PARCIAL', texto: 'Tercer parcial', ayuda: 'Solo en las materias que tienen tres parciales; después del segundo.' },
  { valor: 'FINAL', texto: 'Examen final', ayuda: 'Después de los parciales.' },
  { valor: 'SEGUNDA_INSTANCIA', texto: 'Segunda instancia', ayuda: 'Después del final, para quienes reprobaron: asocia solo a esos estudiantes.' },
  { valor: 'MESA', texto: 'Examen de mesa', ayuda: 'Para quienes rinden la materia sin cursarla de nuevo: asocia solo a los inscritos a la mesa.' },
]

/** «Primer parcial», «Examen final»…; null si el examen no tiene tipo. */
export function textoTipoExamen(tipo?: TipoExamen | string | null): string | null {
  return TIPOS_EXAMEN.find((t) => t.valor === tipo)?.texto ?? null
}

export function formatFecha(iso: string): string {
  const [year, month, day] = (iso ?? '').split('-')
  if (!year || !month || !day) return iso || '—'
  return `${day}/${month}/${year}`
}

/**
 * Fecha y hora en dd/mm/aaaa HH:MM (o HH:MM:SS). Las horas del servidor llegan sin zona
 * ("2026-10-28T08:05:00", hora de Bolivia) y se muestran tal cual; las que traen zona se pasan a Bolivia.
 */
export function fechaHoraNumerica(valor?: string | null, segundos = false): string {
  if (!valor) return '—'
  const partes = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?/.exec(valor)
  if (partes && !/(Z|[+-]\d{2}:?\d{2})$/i.test(valor)) {
    const [, a, m, d, h, mi, s] = partes
    return `${d}/${m}/${a} ${h}:${mi}${segundos ? `:${s ?? '00'}` : ''}`
  }
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return valor
  const p = new Intl.DateTimeFormat('es-BO', {
    timeZone: 'America/La_Paz', day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: segundos ? '2-digit' : undefined, hour12: false,
  }).formatToParts(fecha)
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? ''
  return `${v('day')}/${v('month')}/${v('year')} ${v('hour')}:${v('minute')}${segundos ? `:${v('second')}` : ''}`
}

export function addMinutes(horaInicio: string, duracionMinutos: number): string {
  const [hours, minutes] = (horaInicio ?? '00:00').slice(0, 5).split(':').map(Number)
  const total = (hours || 0) * 60 + (minutes || 0) + duracionMinutos
  const hh = String(Math.floor((((total % 1440) + 1440) % 1440) / 60)).padStart(2, '0')
  const mm = String(((total % 60) + 60) % 60).padStart(2, '0')
  return `${hh}:${mm}`
}

/** YYYY-MM-DD en hora local (toISOString da la fecha UTC: en Bolivia, después de las 20:00 ya es mañana). */
export function fechaLocal(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  return `${fecha.getFullYear()}-${mes}-${String(fecha.getDate()).padStart(2, '0')}`
}

export type FaseExamen = 'en-curso' | 'proximo' | 'finalizado'

type HorarioExamen = Pick<ExamenDto, 'fecha' | 'horaInicio' | 'duracionMinutos'>

/**
 * Fase del examen respecto a `ahora` y su texto en el panel de CONTROL: "Comienza en N min" (menos de 60),
 * "Comienza en N horas" (horas completas), "En curso", "Finalizado" o "Programado" si es de otro día futuro.
 */
export function estadoDelExamen(examen: HorarioExamen, ahora: Date): { fase: FaseExamen; texto: string } {
  const hoy = fechaLocal(ahora)
  if (examen.fecha > hoy) return { fase: 'proximo', texto: 'Programado' }
  const [horas, minutos] = horaCorta(examen.horaInicio).split(':').map(Number)
  const faltan = horas * 60 + minutos - (ahora.getHours() * 60 + ahora.getMinutes())
  if (examen.fecha < hoy || faltan + examen.duracionMinutos <= 0) return { fase: 'finalizado', texto: 'Finalizado' }
  if (faltan <= 0) return { fase: 'en-curso', texto: 'En curso' }
  if (faltan < 60) return { fase: 'proximo', texto: `Comienza en ${faltan} min` }
  const enHoras = Math.floor(faltan / 60)
  return { fase: 'proximo', texto: `Comienza en ${enHoras} ${enHoras === 1 ? 'hora' : 'horas'}` }
}

/** El examen es de la fecha de `ahora` y la hora actual está entre su inicio y su fin. */
export function estaEnCurso(examen: HorarioExamen, ahora: Date): boolean {
  return estadoDelExamen(examen, ahora).fase === 'en-curso'
}

export function horaCorta(horaInicio: string): string {
  return (horaInicio ?? '').slice(0, 5) || '—'
}

export function estadoLabel(estado: string): string {
  if (!estado) return 'Programado'
  return estado.charAt(0).toUpperCase() + estado.slice(1)
}

export function codigoExamen(examen: Pick<ExamenDto, 'idExamen' | 'fecha'>): string {
  const year = (examen.fecha ?? '').slice(0, 4) || '----'
  return `EX-${year}-${String(examen.idExamen).padStart(2, '0')}`
}

export function semanaDelAnio(iso: string): number | null {
  const [year, month, day] = (iso ?? '').split('-').map(Number)
  if (!year || !month || !day) return null
  const date = new Date(Date.UTC(year, month - 1, day))
  const dayNum = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

export function initialsOfName(nombre: string): string {
  const words = (nombre ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '—'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0].charAt(0)}${words[1].charAt(0)}`.toUpperCase()
}

/**
 * Aulas del examen para mostrar: un ambiente que se llama solo con su número ("607") se muestra como
 * "Aula 607"; con varios, "Aulas 607 y 608". Los demás nombres (p. ej. "Laboratorio 1") quedan igual.
 */
export function etiquetaAulas(examen: Pick<ExamenDto, 'aulas' | 'ambienteNombre'>): string {
  const nombres = (examen.aulas?.length ? examen.aulas.map((a) => a.nombre) : [examen.ambienteNombre]).filter(Boolean)
  if (nombres.length === 0) return 'Sin aula asignada'
  const numericos = nombres.every((n) => /^\d/.test(n.trim()))
  const lista = nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
  if (numericos) return `${nombres.length === 1 ? 'Aula' : 'Aulas'} ${lista}`
  return nombres.map((n) => (/^\d/.test(n.trim()) ? `Aula ${n}` : n)).join(', ')
}

/** "Doc. Diego Pardo": antepone "Doc." si el nombre no trae ya un título (Lic., Ing., Dr., MSc., Mgr., Doc.). */
export function etiquetaDocente(nombre?: string | null): string {
  const limpio = (nombre ?? '').trim()
  if (!limpio) return 'Sin docente asignado'
  return /^(doc|lic|ing|dr|dra|msc|mgr|mg|ph\.?d|prof)\.?\s/i.test(limpio) ? limpio : `Doc. ${limpio}`
}

/**
 * La materia con su grupo y el tipo de examen (Base de Datos I · G2 · Primer parcial), para distinguir los exámenes
 * de la misma materia. Sin tipo (exámenes de antes), solo materia y grupo.
 */
export function materiaYGrupo(examen: { asignatura: string; grupo?: string | null; tipo?: TipoExamen | null }): string {
  return [examen.asignatura, examen.grupo, textoTipoExamen(examen.tipo)].filter(Boolean).join(' · ')
}
