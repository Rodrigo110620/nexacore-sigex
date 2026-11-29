import { esCodigoDeAmbiente } from './examFormUtils'
import { primerGarabato } from './palabras'

/**
 * Motivo de la reprogramación de un examen (BUG 8 del 2.º test run de QA). Misma regla que
 * backend/.../utils/MotivoReprogramacion.java: obligatorio, de 10 a 100 caracteres; admite letras, números,
 * espacios y los signos . , : ; - ( ) ¿ ? ¡ !; no puede ser solo números, una letra repetida ni texto sin
 * sentido. Los espacios de más (y los saltos de línea) se corrigen solos. El servidor lo guarda en formato oración.
 */
export const MOTIVO_REPROGRAMACION_MIN = 10
export const MOTIVO_REPROGRAMACION_MAX = 100

const NO_PERMITIDO = /[^\p{L}0-9 .,:;()¿?¡!-]/gu
const SEPARADORES = /[\s.,:;()¿?¡!-]+/

/** Sin espacios en los extremos y con uno solo entre palabras (los saltos de línea cuentan como espacio). */
export const normalizarMotivoReprogramacion = (texto: string) => texto.replace(/\s+/g, ' ').trim()

export function validarMotivoReprogramacion(original: string): string | null {
  const texto = normalizarMotivoReprogramacion(original)
  if (!texto) return 'Indica el motivo de la reprogramación'
  const noPermitidos = [...new Set(texto.match(NO_PERMITIDO) ?? [])]
  if (noPermitidos.length > 0) return `El motivo tiene caracteres no permitidos: ${noPermitidos.join(' ')}`
  if (!/\p{L}/u.test(texto)) return 'El motivo debe tener palabras, no solo números'
  if (texto.length < MOTIVO_REPROGRAMACION_MIN) return `El motivo debe tener al menos ${MOTIVO_REPROGRAMACION_MIN} caracteres`
  if (texto.length > MOTIVO_REPROGRAMACION_MAX) return `El motivo no puede superar ${MOTIVO_REPROGRAMACION_MAX} caracteres`
  if (/^(.)\1+$/iu.test(texto.replace(/[\s.,:;()¿?¡!-]/g, ''))) return 'El motivo no puede ser una misma letra repetida'
  // Los códigos de aula ("690B", "L813") son válidos aunque tengan números.
  const palabras = texto.split(SEPARADORES).filter(Boolean)
  const sinCodigos = palabras.map((p) => (/\d/.test(p) && esCodigoDeAmbiente(p) ? 'aula' : p)).join(' ')
  const garabato = primerGarabato(sinCodigos)
  if (garabato) return `El motivo tiene una palabra que no es válida: ${garabato}`
  return null
}
