import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import { borrarPortalGuardado, obtenerMiPerfil, obtenerMisExamenes, SinConexionError } from '../services/panelEstudianteService'

vi.mock('../services/api', () => ({ default: { get: vi.fn() } }))

const sinRed = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })
const tokenDe = (sub: string) => `x.${btoa(JSON.stringify({ sub }))}.y`

describe('el estudiante ve sus exámenes sin conexión', () => {
  beforeEach(() => { localStorage.clear(); vi.clearAllMocks(); localStorage.setItem('token', tokenDe('202600001@est.umss.edu')) })

  it('usa lo último que vio con conexión', async () => {
    const examenes = [{ idExamen: 1, asignatura: 'Física', aula: '608' }]
    vi.mocked(api.get).mockResolvedValueOnce({ data: examenes }).mockResolvedValueOnce({ data: { nombre: 'Ana' } })
    await obtenerMisExamenes()
    await obtenerMiPerfil()
    vi.mocked(api.get).mockRejectedValue(sinRed)
    await expect(obtenerMisExamenes()).resolves.toEqual(examenes)
    await expect(obtenerMiPerfil()).resolves.toEqual({ nombre: 'Ana' })
  })

  it('no muestra lo guardado de otra cuenta, y sin nada guardado avisa que no hay conexión', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: [{ idExamen: 1 }] })
    await obtenerMisExamenes()
    localStorage.setItem('token', tokenDe('202600002@est.umss.edu'))
    vi.mocked(api.get).mockRejectedValue(sinRed)
    await expect(obtenerMisExamenes()).rejects.toBeInstanceOf(SinConexionError)
  })

  it('cerrar sesión lo borra', async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ data: [{ idExamen: 1 }] })
    await obtenerMisExamenes()
    borrarPortalGuardado()
    vi.mocked(api.get).mockRejectedValue(sinRed)
    await expect(obtenerMisExamenes()).rejects.toBeInstanceOf(SinConexionError)
  })
})
