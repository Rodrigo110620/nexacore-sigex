import type { FormErrors, RegisterUserFormState } from '../types/usuario.types';

/** Límites de longitud alineados con el backend (@Size). */
export const FIELD_LIMITS = {
  nombre: { min: 3, max: 30 },
  apellidos: { min: 4, max: 40 },
  email: { min: 5, max: 50 }, 
  documento: { min: 7, max: 8 },
  codigoSis: { min: 9, max: 9 },
  telefono: { min: 7, max: 8 },
  rol: { min: 2, max: 30 },
} as const

/** Cada palabra ≥ 2 letras; formato Título (primera mayúscula, resto minúsculas). */
const NOMBRE_REGEX =
  /^[A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+(?:[ '-][A-ZÁÉÍÓÚÜÑ][a-záéíóúüñ]+)*$/

const LOCALE_NOMBRE = 'es-BO'

/** Primera letra mayúscula y resto minúsculas por palabra (respeta ' y -). */
export function toTitleCaseNombre(value: string): string {
  return value.replace(
    /[A-Za-záéíóúÁÉÍÓÚüÜñÑ]+(?:['-][A-Za-záéíóúÁÉÍÓÚüÜñÑ]+)*/g,
    (word) =>
      word
        .split(/(['-])/)
        .map((part) => {
          if (part === "'" || part === '-' || !part) return part
          const lower = part.toLocaleLowerCase(LOCALE_NOMBRE)
          return lower.charAt(0).toLocaleUpperCase(LOCALE_NOMBRE) + lower.slice(1)
        })
        .join(''),
  )
}

/**
 * Solo letras (con tildes), espacio, ' y -; formato Título.
 * Quita espacios iniciales y colapsa espacios dobles.
 * Con `trimEnds` también elimina el espacio final (blur/submit).
 */
export function sanitizeNombreInput(
  value: string,
  options?: { trimEnds?: boolean },
): string {
  let cleaned = value
    .replace(/[^A-Za-záéíóúÁÉÍÓÚüÜñÑ '-]/g, '')
    .replace(/^\s+/, '')
    .replace(/\s{2,}/g, ' ')

  cleaned = toTitleCaseNombre(cleaned)

  if (options?.trimEnds) {
    cleaned = cleaned.trimEnd()
  }
  return cleaned
}

/** True si, ignorando separadores, todas las letras son la misma (ej. Jjjjjjjjj). */
export function esMismaLetraRepetida(value: string): boolean {
  const letters = value.replace(/[^A-Za-záéíóúÁÉÍÓÚüÜñÑ]/g, '').toLocaleUpperCase(LOCALE_NOMBRE)
  if (letters.length < 2) return false
  const first = letters[0]
  return [...letters].every((c) => c === first)
}

const TECLADO = ['qwer', 'wert', 'erty', 'rtyu', 'tyui', 'yuio', 'uiop', 'asdf', 'sdfg', 'dfgh', 'fghj', 'ghjk', 'hjkl',
  'zxcv', 'xcvb', 'cvbn', 'vbnm']

/**
 * Por qué un nombre no parece real («Aaaa», «Qwerty», «Bbbb Cccc», «Jajaja»), o '' si está bien. Acepta apellidos
 * aimaras, quechuas o extranjeros («Kjarkas», «Q'uispe», «Schmidt»). Misma regla que el backend (ValidacionNombre).
 */
export function nombreSinSentido(valor: string): string {
  // El apóstrofo es parte de la palabra (Q'uispe → quispe); se separa por espacios y guiones.
  for (const palabra of valor.trim().toLowerCase().replace(/'/g, '').split(/[ -]+/)) {
    if (!palabra) continue
    if (/(\p{L})\1\1/u.test(palabra)) return 'no repitas la misma letra tres veces seguidas'
    if (!/[aeiouyáéíóúü]/.test(palabra)) return 'cada palabra debe tener al menos una vocal'
    if (/[^aeiouyáéíóúü]{5}/.test(palabra)) return 'tiene demasiadas consonantes seguidas'
    if (palabra.length >= 6 && /^(.{1,3})\1{2,}$/.test(palabra)) return 'no parece un nombre real'
    if (TECLADO.some((fila) => palabra.includes(fila))) return 'no parece un nombre real (letras seguidas del teclado)'
  }
  return ''
}

/**
 * Descripción escrita al azar (p. ej. «sfdsdf», «qwerty»): las mismas reglas que nombreSinSentido, palabra por palabra,
 * pero acepta siglas en mayúsculas (QR, PDF, SIS) y palabras con números (LAB-2, 1er), comunes en una descripción.
 * Devuelve el mensaje completo, o '' si la descripción está bien.
 */
export function descripcionSinSentido(valor: string): string {
  for (const cruda of valor.trim().split(/\s+/)) {
    const palabra = cruda.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, '')
    if (!palabra || /\d/.test(palabra) || /^\p{Lu}{2,6}$/u.test(palabra)) continue
    const motivo = nombreSinSentido(palabra)
    if (motivo) return `«${palabra}» no parece una palabra: ${motivo.replace(/^cada palabra debe tener/, 'debe tener').replace(/^no parece un nombre real/, 'parece escrita al azar')}.`
  }
  return ''
}

function validateNombrePersona(
  value: string,
  etiqueta: 'nombre' | 'apellidos',
  limits: { min: number; max: number },
): string {
  const trimmed = value.trim()
  const requerido =
    etiqueta === 'nombre' ? 'El nombre es obligatorio' : 'Los apellidos son obligatorios'

  if (!trimmed) return requerido
  if (trimmed.length < limits.min) return `Mínimo ${limits.min} caracteres`
  if (trimmed.length > limits.max) return `Máximo ${limits.max} caracteres`
  if (/\d/.test(trimmed)) {
    return etiqueta === 'nombre'
      ? 'El nombre no puede contener números'
      : 'Los apellidos no pueden contener números'
  }
  if (/\s{2,}/.test(trimmed)) {
    return 'No se permiten espacios consecutivos'
  }
  if (esMismaLetraRepetida(trimmed)) {
    return etiqueta === 'nombre'
      ? 'El nombre no puede ser la misma letra repetida'
      : 'Los apellidos no pueden ser la misma letra repetida'
  }
  if (!NOMBRE_REGEX.test(trimmed)) {
    return etiqueta === 'nombre'
      ? 'Ingresa un nombre válido (solo letras; cada palabra mínimo 2)'
      : 'Ingresa apellidos válidos (solo letras; cada palabra mínimo 2)'
  }
  const sinSentido = nombreSinSentido(trimmed)
  if (sinSentido) return `${etiqueta === 'nombre' ? 'El nombre' : 'Los apellidos'}: ${sinSentido}`
  return ''
}

export const validateNombre = (value: string): string =>
  validateNombrePersona(value, 'nombre', FIELD_LIMITS.nombre)

export const validateApellidos = (value: string): string =>
  validateNombrePersona(value, 'apellidos', FIELD_LIMITS.apellidos)



export const validateDocumento = (value: string): string => {
  if (!value.trim()) return 'El documento es obligatorio'
  if (!/^\d+$/.test(value)) return 'Solo números'
  if (value.length < FIELD_LIMITS.documento.min || value.length > FIELD_LIMITS.documento.max) {
    return 'Debe tener 7 u 8 dígitos'
  }
  // No ceros
  if (/^0+$/.test(value)) {
    return 'El documento no puede ser solo ceros'
  }
  // No repetidos (ej: 11111111)
  if (/^(\d)\1+$/.test(value)) {
    return 'El documento no puede ser un número repetido' 
  }

  // Demasiados dígitos repetidos (ej: 1111144)
  const counts = [...value].reduce((acc, d) => {
    acc[d] = (acc[d] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const maxRepeticiones = Math.max(...Object.values(counts));
  if (maxRepeticiones >= 6) {
    return 'El documento no es válido (demasiados dígitos repetidos)'
  }

  // >>> BLOQUEAR SECUENCIAS CONSECUTIVAS (ej: 12345678, 87654321) <<<
  const secuenciasAscendentes = "0123456789";
  const secuenciasDescendentes = "9876543210";
  if (secuenciasAscendentes.includes(value) || secuenciasDescendentes.includes(value)) {
    return 'El documento no puede ser una secuencia consecutiva'
  }

  // Un bloque de 2 a 4 dígitos que se repite (ej: 12121212, 12312312, 12341234)
  const esPatronRepetido = [2, 3, 4].some((largo) =>
    [...value].every((d, i) => i < largo || d === value[i - largo])
  )
  if (esPatronRepetido) {
    return 'El documento no puede ser un patrón repetido'
  }

  return ''
}
export const ALLOWED_EMAIL_DOMAIN = 'est.umss.edu'
/** Dominio del personal (ADMIN, DOCENTE, CONTROL): el que se sugiere al registrar un usuario. */
export const DOMINIO_PERSONAL = 'umss.edu'

/** Personal: @umss.edu.bo. Estudiantes: @est.umss.edu / @est.umss.edu.bo. */
const INSTITUTIONAL_EMAIL_REGEX =
  /^[a-zA-Z0-9._%+-]+@(est\.)?umss\.edu(?:\.bo)?$/i

const validateInstitutionalEmailBase = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed) return 'El correo es obligatorio'
  if (trimmed.length > FIELD_LIMITS.email.max) return `Máximo ${FIELD_LIMITS.email.max} caracteres`
  if (!INSTITUTIONAL_EMAIL_REGEX.test(trimmed)) return 'Solo se permiten correos institucionales UMSS'
  return ''
}

/* Valida las reglas generales de correo institucional usadas por personal. */
export const validateEmail = (value: string): string => {
  // Sin '@' no se supone un dominio: se pide completarlo (el de personal es @umss.edu).
  if (value.trim() && !value.includes('@')) return `Completa el dominio del correo (por ejemplo, @${DOMINIO_PERSONAL})`
  const baseError = validateInstitutionalEmailBase(value)
  if (baseError) return baseError

  const [local] = value.trim().split('@')
  if (local.length < 3) return 'La parte inicial del correo debe tener al menos 3 caracteres'
  if (/^0+$/.test(local)) return 'La parte inicial del correo no puede ser todo ceros'
  if (/^(\w)\1+$/.test(local)) return 'La parte inicial del correo no puede ser un dato repetido'

  return ''
}

/** El personal (ADMIN, DOCENTE, CONTROL y roles extra) usa @umss.edu o @umss.edu.bo; @est.umss.edu es de los estudiantes. */
export const MSG_DOMINIO_PERSONAL = 'El personal usa su correo @umss.edu (o @umss.edu.bo); @est.umss.edu es solo para las cuentas de estudiantes'

export const validateStaffEmail = (value: string): string => {
  const error = validateEmail(value)
  if (error) return error
  return /@umss\.edu(?:\.bo)?$/i.test(value.trim()) ? '' : MSG_DOMINIO_PERSONAL
}

/** El correo del estudiante es su código SIS en el dominio de estudiantes: 201904725@est.umss.edu. */
export const correoDelCodigoSis = (codigoSis: string): string => `${codigoSis.trim()}@${ALLOWED_EMAIL_DOMAIN}`

/** Código SIS del correo de un estudiante (201904725@est.umss.edu → 201904725), o '' si no tiene esa forma. */
export const codigoSisDelCorreo = (email: string): string => /^(\d{9})@est\.umss\.edu$/i.exec(email.trim())?.[1] ?? ''

/**
 * Correo del estudiante: su código SIS @est.umss.edu. Con el código SIS a mano, además deben coincidir.
 */
export const validateStudentEmail = (value: string, codigoSis?: string): string => {
  const trimmed = value.trim()
  if (!trimmed) return 'El correo es obligatorio'
  if (!codigoSisDelCorreo(trimmed)) return 'El correo debe ser el código SIS del estudiante @est.umss.edu (por ejemplo, 201904725@est.umss.edu)'
  const sis = codigoSis?.trim()
  if (sis && /^\d{9}$/.test(sis) && trimmed.toLowerCase() !== correoDelCodigoSis(sis)) {
    return `El correo debe ser ${correoDelCodigoSis(sis)}, con el mismo código SIS`
  }
  return ''
}

/** Dominios que el login ofrece para completar: el del personal y el de los estudiantes. */
export const DOMINIOS_LOGIN = [
  { dominio: DOMINIO_PERSONAL, quien: 'Personal' },
  { dominio: ALLOWED_EMAIL_DOMAIN, quien: 'Estudiante' },
] as const

/** Un código SIS (9 dígitos) solo puede ser de un estudiante. */
const esCodigoSis = (valor: string) => /^\d{9}$/.test(valor)

/**
 * Arma el correo del login a partir de lo que escribe el usuario.
 * El código SIS solo (9 dígitos) se completa con el dominio de estudiantes; con '@' se respeta tal cual.
 * Cualquier otro usuario sin '@' se deja igual: debe elegir su dominio (personal o estudiante).
 */
export const buildLoginEmail = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed || trimmed.includes('@') || !esCodigoSis(trimmed)) return trimmed
  return `${trimmed}@${ALLOWED_EMAIL_DOMAIN}`
}

/** Error del correo del login: sin dominio (y sin ser código SIS) pide elegirlo en vez de suponer uno. */
export const validateLoginEmail = (value: string): string => {
  const trimmed = value.trim()
  if (trimmed && !trimmed.includes('@') && !esCodigoSis(trimmed)) {
    return 'Elige tu dominio: @umss.edu (personal) o @est.umss.edu (estudiantes)'
  }
  return validateEmailFormat(buildLoginEmail(value))
}

/** Formato de correo genérico (login de cuentas ya existentes). */
export const validateEmailFormat = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed) return 'El correo es obligatorio'
  if (trimmed.length > FIELD_LIMITS.email.max) {
    return `Máximo ${FIELD_LIMITS.email.max} caracteres`
  }
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/
  if (!emailRegex.test(trimmed)) {
    return 'Formato de correo inválido'
  }
  return ''
}

export const validateRol = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed) return 'Debes seleccionar un rol'
  if (trimmed.length > FIELD_LIMITS.rol.max) {
    return `Máximo ${FIELD_LIMITS.rol.max} caracteres`
  }
  return ''
}

export const validateForm = (form: RegisterUserFormState): FormErrors => {
  const errors: FormErrors = {}

  const nombreError = validateNombre(form.nombre)
  if (nombreError) errors.nombre = nombreError

  const apellidosError = validateApellidos(form.apellidos)
  if (apellidosError) errors.apellidos = apellidosError

  const documentoError = validateDocumento(form.documento)
  if (documentoError) errors.documento = documentoError

  const emailError = validateStaffEmail(form.email)
  if (emailError) errors.email = emailError

  const rolError = validateRol(form.rol)
  if (rolError) errors.rol = rolError

  return errors
}

export const hasErrors = (errors: FormErrors): boolean => {
  return Object.keys(errors).length > 0
}

/**
 * Reglas del Código SIS:
 *  - 9 dígitos exactos
 *  - No puede ser todo ceros (000000000)
 *  - No puede ser todos los dígitos iguales (111111111, 222222222, etc.)
    - La unicidad la valida el backend.
 */
export const validateCodigoSis = (value: string): string => {
  const trimmed = value.trim()
  if (!trimmed) return 'El código SIS es obligatorio'
  if (!/^\d{9}$/.test(trimmed)) return 'El código SIS debe tener 9 dígitos'
  if (/^0+$/.test(trimmed)) return 'El código SIS no puede ser solo ceros'
  if (/^(\d)\1+$/.test(trimmed)) return 'El código SIS no puede ser un número repetido'
  return ''
}

/**
 * Reglas del teléfono/celular boliviano:
 *  - Opcional (vacío = válido)
 *  - Solo dígitos
 *  - 7 u 8 dígitos:
 *      · 7 dígitos → fijos (Cochabamba 4XXXXXX, La Paz 2XXXXXX)
 *      · 8 dígitos → celulares (6XXXXXXX, 7XXXXXXX) o fijos SCZ (3XXXXXXX)
 *  - Prefijo válido: 2, 3, 4 (fijos), 6, 7 (celulares)
 *  - No puede ser todo ceros ni todos iguales
 */
export const validateTelefono = (value: string): string => {
  const trimmed = value.trim()

  // Es opcional: si está vacío, no hay error
  if (!trimmed) return ''

  // Solo números
  if (!/^\d+$/.test(trimmed)) return 'Solo números'

  // 7 u 8 dígitos
  if (trimmed.length < FIELD_LIMITS.telefono.min || trimmed.length > FIELD_LIMITS.telefono.max) {
    return 'Debe tener 7 u 8 dígitos'
  }

  // Prefijo válido en Bolivia (2, 3, 4 fijos / 6, 7 celulares)
  if (!/^[23467]/.test(trimmed)) {
    return 'El teléfono debe empezar con 2, 3, 4, 6 o 7'
  }

  // No todo ceros
  if (/^0+$/.test(trimmed)) {
    return 'El teléfono no puede ser solo ceros'
  }

  // No todos los dígitos iguales (ej. 77777777, 66666666)
  if (/^(\d)\1+$/.test(trimmed)) {
    return 'El teléfono no puede ser un número repetido'
  }

  return ''
}

/**
 * El C.I. no puede ser igual al código SIS ni estar contenido en él (p. ej. SIS 202104010 y C.I. 20210401):
 * casi seguro se copió uno en el otro. Misma regla que ReglasEstudiante.validarSisDistintoDeCi.
 */
export function validateSisDistintoDeCi(codigoSis: string, ci: string): string | null {
  const sis = (codigoSis ?? '').trim()
  const doc = (ci ?? '').trim()
  if (!sis || !doc) return null
  return sis.includes(doc) ? 'El C.I. no puede ser igual al código SIS ni estar contenido en él' : null
}
