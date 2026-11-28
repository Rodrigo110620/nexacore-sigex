import { describe, expect, it } from 'vitest'
import { csvDelReporte } from '../services/exportarReporteService'
import { leerCsv } from '../services/descargas'

const texto = (b: Blob) => new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsText(b) })

describe('csvDelReporte (vista previa del Excel)', () => {
  it('lleva encabezado y filas, con comillas y punto y coma escapados', async () => {
    const csv = csvDelReporte([{ titulo: 'Expulsiones', columnas: ['Estudiante', 'Motivo'], filas: [['Ana "la" Paz', 'Uso de celular; reincidente']] }])
    expect(leerCsv(await texto(csv.blob))).toEqual([['Estudiante', 'Motivo'], ['Ana "la" Paz', 'Uso de celular; reincidente']])
  })

  it('en un grupo pone cada sección con su título', async () => {
    const csv = csvDelReporte([
      { titulo: 'Intentos', columnas: ['A'], filas: [['1']] },
      { titulo: 'Expulsiones', columnas: ['B'], filas: [['2']] },
    ])
    expect(leerCsv(await texto(csv.blob))).toEqual([['Intentos'], ['A'], ['1'], ['Expulsiones'], ['B'], ['2']])
  })
})
