import { beforeEach, describe, expect, it } from 'vitest'
import {
  borrarCredencialesSinConexion,
  guardarCredencialSinConexion,
  recuperarSesionSinConexion,
  VIGENCIA_MS,
} from '../services/sesionSinConexion'

const control = { token: 't.c.x', nombre: 'Control Uno', roles: ['CONTROL'], permisos: ['CONTROL_INGRESO_TODOS'] }

describe('volver a entrar sin servidor en un dispositivo donde ya se entró', () => {
  beforeEach(() => localStorage.clear())

  it('con la misma contraseña recupera la sesión, y no guarda la contraseña', async () => {
    await guardarCredencialSinConexion('Ctl@umss.edu', 'Clave#Segura1', control)
    expect(JSON.stringify(localStorage)).not.toContain('Clave#Segura1')
    await expect(recuperarSesionSinConexion('ctl@umss.edu', 'Clave#Segura1')).resolves.toEqual(control)
  })

  it('con otra contraseña, otro correo o pasada la vigencia no entra', async () => {
    await guardarCredencialSinConexion('ctl@umss.edu', 'Clave#Segura1', control)
    await expect(recuperarSesionSinConexion('ctl@umss.edu', 'otra')).resolves.toBeNull()
    await expect(recuperarSesionSinConexion('otro@umss.edu', 'Clave#Segura1')).resolves.toBeNull()
    await expect(recuperarSesionSinConexion('ctl@umss.edu', 'Clave#Segura1', Date.now() + VIGENCIA_MS + 1)).resolves.toBeNull()
  })

  it('no se guarda para el ADMIN ni para el estudiante', async () => {
    await guardarCredencialSinConexion('adm@umss.edu', 'Clave#Segura1', { token: 't', nombre: 'A', roles: ['ADMIN'], permisos: ['REPORTES_VER'] })
    await guardarCredencialSinConexion('est@est.umss.edu', 'Clave#Segura1', { token: 't', nombre: 'E', roles: ['ESTUDIANTE'], permisos: [] })
    expect(Object.keys(localStorage).filter((k) => k.startsWith('sigex:sesion-sin-conexion'))).toEqual([])
  })

  it('el docente sí puede (registra el control de sus exámenes)', async () => {
    const docente = { token: 't', nombre: 'D', roles: ['DOCENTE'], permisos: ['CONTROL_INGRESO_PROPIOS'] }
    await guardarCredencialSinConexion('doc@umss.edu', 'Clave#Segura1', docente)
    await expect(recuperarSesionSinConexion('doc@umss.edu', 'Clave#Segura1')).resolves.toEqual(docente)
  })

  it('borrar credenciales no deja ninguna', async () => {
    await guardarCredencialSinConexion('ctl@umss.edu', 'Clave#Segura1', control)
    borrarCredencialesSinConexion()
    await expect(recuperarSesionSinConexion('ctl@umss.edu', 'Clave#Segura1')).resolves.toBeNull()
  })
})
