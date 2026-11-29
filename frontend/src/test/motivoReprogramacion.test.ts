import { describe, expect, it } from 'vitest'
import { normalizarMotivoReprogramacion, validarMotivoReprogramacion } from '../utils/motivoReprogramacion'

describe('Motivo de la reprogramación', () => {
  it('admite signos de puntuación y códigos de aula', () => {
    expect(validarMotivoReprogramacion('Corte de luz, se repite en el aula 690B.')).toBeNull()
    expect(validarMotivoReprogramacion('¿Feriado? Se pasa al lunes: mismo horario (pabellón A).')).toBeNull()
  })

  it('corrige los espacios de más y los saltos de línea en vez de rechazarlos', () => {
    expect(validarMotivoReprogramacion('  Corte de luz,  se repite\nel lunes ')).toBeNull()
    expect(normalizarMotivoReprogramacion('  Corte de luz,  se repite\nel lunes ')).toBe('Corte de luz, se repite el lunes')
  })

  it('sigue rechazando símbolos raros, texto sin sentido y signos solos', () => {
    expect(validarMotivoReprogramacion('Corte de luz #2 <aula>')).toBe('El motivo tiene caracteres no permitidos: # < >')
    expect(validarMotivoReprogramacion('Se repite asdfghjkl')).toContain('no es válida')
    expect(validarMotivoReprogramacion('!!!!!!!!!!!!')).toContain('no solo números')
  })
})
