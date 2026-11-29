import { describe, expect, it } from 'vitest'
import { detalleCortoIntento } from '../utils/detalleIntento'

describe('Detalle corto de un intento', () => {
  it('se queda con dónde estaba el estudiante y quita lo que ya dice la etiqueta', () => {
    expect(detalleCortoIntento('Ya está rindiendo Cálculo II (prueba) en el aula 607 desde las 20:11, que se cruza en horario con este examen. Para ingresar aquí debe registrarse antes su salida de ese examen.'))
      .toBe('Ya está rindiendo Cálculo II (prueba) en el aula 607 desde las 20:11.')
    expect(detalleCortoIntento('Ya rindió Física en el aula 690B, que se cruza en horario con este examen. Un estudiante rinde solo uno de los exámenes que se cruzan.'))
      .toBe('Ya rindió Física en el aula 690B.')
  })

  it('un detalle de una sola oración queda igual', () => {
    expect(detalleCortoIntento('Le corresponde el aula 608.')).toBe('Le corresponde el aula 608.')
    expect(detalleCortoIntento('Sin inscripción en la materia')).toBe('Sin inscripción en la materia')
  })
})
