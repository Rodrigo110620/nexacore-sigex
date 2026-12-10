import { beforeEach, describe, expect, it, vi } from 'vitest'
import api from '../services/api'
import { descargarFotoEstudiante } from '../services/estudianteService'
import { guardarFotoOffline } from '../services/fotosOffline'

vi.mock('../services/api', () => ({ default: { get: vi.fn() } }))
vi.mock('../services/fotosOffline', () => ({ fotoOffline: vi.fn(), guardarFotoOffline: vi.fn() }))

describe('Foto de perfil del personal', () => {
  beforeEach(() => vi.clearAllMocks())

  it('sin foto (204) avisa que no hay y no guarda nada para el modo sin conexión', async () => {
    vi.mocked(api.get).mockResolvedValue({ status: 204, data: new Blob([]) })
    await expect(descargarFotoEstudiante('/auth/me/foto?v=0')).rejects.toThrow('Sin foto')
    expect(guardarFotoOffline).not.toHaveBeenCalled()
  })

  it('con foto la devuelve y la guarda para usarla sin conexión', async () => {
    const foto = new Blob(['jpg'], { type: 'image/jpeg' })
    vi.mocked(api.get).mockResolvedValue({ status: 200, data: foto })
    await expect(descargarFotoEstudiante('/auth/me/foto?v=1')).resolves.toBe(foto)
    expect(guardarFotoOffline).toHaveBeenCalledWith('/auth/me/foto?v=1', foto)
  })
})
