import { describe, expect, it } from 'vitest'
import { descripcionSinSentido } from '../utils/validators'
import { PLANTILLAS_ROL } from '../utils/plantillasRol'

describe('Descripción de un rol', () => {
  it('acepta las descripciones de todas las plantillas', () => {
    for (const p of PLANTILLAS_ROL) expect(descripcionSinSentido(p.descripcion), p.descripcion).toBe('')
  })

  it('acepta siglas en mayúsculas y palabras con números', () => {
    for (const d of ['Revisa fotos y QR', 'Descarga el acta en PDF', 'Consulta reportes del SIS', 'Encargado de laboratorio LAB-2',
      'Supervisa exámenes de 1er año', 'Rol para TI (soporte)']) {
      expect(descripcionSinSentido(d), d).toBe('')
    }
  })

  it('rechaza texto escrito al azar y dice qué palabra falla, con el mensaje bien redactado', () => {
    expect(descripcionSinSentido('Apoya en sfdsdf')).toBe('«sfdsdf» no parece una palabra: debe tener al menos una vocal.')
    expect(descripcionSinSentido('qwerty del aula')).toMatch(/^«qwerty» no parece una palabra: parece escrita al azar/)
    expect(descripcionSinSentido('aaaayuda al control')).toMatch(/no repitas la misma letra/)
    expect(descripcionSinSentido('rol bcd de prueba')).toBe('«bcd» no parece una palabra: debe tener al menos una vocal.')
  })
})
