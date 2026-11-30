import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ExamenesPage from '../pages/Examenes/ExamenesPage'
import { AuthProvider } from '../context/AuthContext'
import { listarExamenes, type ExamenDto } from '../services/examenService'
import { marcarServidor } from '../services/estadoConexion'
import { fechaLocal } from '../utils/examenFormat'

// Las demás peticiones de la pantalla quedan pendientes: así solo la lista de exámenes decide si hay servidor.
vi.mock('../services/api', () => {
  const pendiente = () => new Promise(() => {})
  return { default: { get: pendiente, post: pendiente, put: pendiente, patch: pendiente, delete: pendiente,
    defaults: { headers: { common: {} } }, interceptors: { request: { use: () => 0 }, response: { use: () => 0 } } } }
})
// Sin la conexión en vivo: sus recargas al reconectar se cruzarían con las de la prueba.
vi.mock('../hooks/useEnVivo', () => ({ default: () => undefined }))
vi.mock('../services/examenService', async (original) => ({
  ...(await original<typeof import('../services/examenService')>()),
  listarExamenes: vi.fn(),
}))
vi.mock('../services/periodoService', async (original) => ({
  ...(await original<typeof import('../services/periodoService')>()),
  listarPeriodos: vi.fn(() => Promise.resolve([])),
}))

const hoy = fechaLocal(new Date())
const examen = { idExamen: 1, idParalelo: 1, asignatura: 'Base de Datos I', sigla: 'BD1', grupo: 'G1', docente: 'Docente',
  fecha: hoy, horaInicio: '23:58:00', duracionMinutos: 1, ambienteNombre: '608', estado: 'programado', tipo: 'SEGUNDO_PARCIAL' } as unknown as ExamenDto

// Un token vigente (la sesión vencida se descarta al montar y cambiaría la cuenta del almacén del dispositivo).
const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '')
const TOKEN = `${b64({ alg: 'HS256' })}.${b64({ sub: 'docente@umss.edu', exp: Math.floor(Date.now() / 1000) + 3600 })}.firma`

function montar() {
  localStorage.setItem('token', TOKEN)
  localStorage.setItem('nombre', 'Docente')
  localStorage.setItem('roles', JSON.stringify(['DOCENTE']))
  return render(<AuthProvider><MemoryRouter initialEntries={['/dashboard/examenes']}><ExamenesPage /></MemoryRouter></AuthProvider>)
}

// Como el interceptor de api.ts: una petición sin respuesta marca el servidor como caído (otras peticiones de la
// pantalla pueden responder antes y volver a marcarlo como vivo).
const sinRespuesta = () => { marcarServidor(false); return Promise.reject(new Error('Network Error')) }
// Un 500: el servidor respondió (está vivo), pero la petición falló.
const errorDelServidor = () => { marcarServidor(true); return Promise.reject(new Error('500')) }

beforeEach(() => localStorage.clear())
afterEach(() => marcarServidor(true))

describe('Exámenes sin conexión', () => {
  it('muestra la última lista guardada, solo para consultar, y vuelve a la lista en vivo al reconectar', async () => {
    // Con conexión: se carga y queda guardada en el dispositivo.
    vi.mocked(listarExamenes).mockResolvedValue([examen])
    const primera = montar()
    await screen.findByRole('table')
    primera.unmount()

    // Sin servidor: la misma lista, con el aviso y sin poder registrar.
    vi.mocked(listarExamenes).mockImplementation(sinRespuesta)
    montar()
    const aviso = await screen.findByText(/mostrando los exámenes guardados en este dispositivo/)
    expect(aviso.closest('[role="status"]')).toHaveTextContent('Solo para consultar: registrar o editar requiere conexión.')
    expect(within(screen.getByRole('table')).getByText(/Base de Datos I/)).toBeInTheDocument()
    for (const boton of screen.getAllByRole('button', { name: /Registrar Examen/ })) expect(boton).toBeDisabled()

    // Vuelve el servidor: se recarga sola y el aviso desaparece.
    vi.mocked(listarExamenes).mockReset()
    vi.mocked(listarExamenes).mockResolvedValue([examen])
    await act(async () => { marcarServidor(true) })
    await vi.waitFor(() => expect(screen.queryByText(/mostrando los exámenes guardados/)).not.toBeInTheDocument(), { timeout: 4000 })
    for (const boton of screen.getAllByRole('button', { name: /Registrar Examen/ })) expect(boton).toBeEnabled()
  })

  it('sin nada guardado avisa la falta de conexión en lugar de un error', async () => {
    vi.mocked(listarExamenes).mockImplementation(sinRespuesta)
    montar()
    expect(await screen.findByText(/Sin conexión con el servidor\./)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('con el servidor respondiendo, un fallo sigue siendo un error (no se muestra la copia)', async () => {
    vi.mocked(listarExamenes).mockResolvedValue([examen])
    montar().unmount()
    vi.mocked(listarExamenes).mockImplementation(errorDelServidor)
    montar()
    expect(await screen.findByText('No se pudo cargar la lista de exámenes.')).toBeInTheDocument()
    expect(screen.queryByText(/mostrando los exámenes guardados/)).not.toBeInTheDocument()
  })

  it('una carga vieja que falla tarde no vuelve a mostrar la copia sobre la lista en vivo', async () => {
    vi.mocked(listarExamenes).mockResolvedValue([examen])
    const primera = montar()
    await screen.findByRole('table')
    primera.unmount()
    vi.mocked(listarExamenes).mockImplementation(sinRespuesta)
    montar()
    await screen.findByText(/mostrando los exámenes guardados/)

    // «Reintentar» queda colgado (el servidor tarda) y falla recién después de que la conexión volvió.
    let fallarTarde: (e: Error) => void = () => {}
    vi.mocked(listarExamenes).mockImplementationOnce(() => new Promise((_, rechazar) => { fallarTarde = rechazar }))
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
    vi.mocked(listarExamenes).mockResolvedValue([examen])
    await act(async () => { marcarServidor(true) })
    await vi.waitFor(() => expect(screen.queryByText(/mostrando los exámenes guardados/)).not.toBeInTheDocument())

    await act(async () => { marcarServidor(false); fallarTarde(new Error('Network Error')) })
    expect(screen.queryByText(/mostrando los exámenes guardados/)).not.toBeInTheDocument()
    expect(within(screen.getByRole('table')).getByText(/Base de Datos I/)).toBeInTheDocument()
  })
})
