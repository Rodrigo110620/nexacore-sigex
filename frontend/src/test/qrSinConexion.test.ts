import { beforeEach, describe, expect, it } from 'vitest'
import { sha256, sha256Hex } from '../utils/sha256'
import {
  estudiantePorQrSinConexion,
  guardarEstudianteControl,
  guardarExamenSinConexion,
  guardarQrsSinConexion,
} from '../services/controlOfflineService'

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')

describe('SHA-256 propio (para HTTP sin Web Crypto)', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ])('coincide con el vector conocido de %j', (texto, esperado) => {
    expect(hex(sha256(new TextEncoder().encode(texto)))).toBe(esperado)
  })

  it('da lo mismo que Web Crypto con un QR real y con más de un bloque', async () => {
    const qr = 'SIGEX2.' + 'A1b2_C3-d4'.repeat(13)
    expect(hex(sha256(new TextEncoder().encode(qr)))).toBe(await sha256Hex(qr))
    const largo = 'ñ'.repeat(200)
    expect(hex(sha256(new TextEncoder().encode(largo)))).toBe(await sha256Hex(largo))
  })
})

describe('el control reconoce sin servidor el QR fijo del correo', () => {
  const qrFijo = 'SIGEX2.contenidoCifradoDePrueba_1234567890abcdefghij'
  beforeEach(async () => {
    localStorage.clear()
    guardarExamenSinConexion(20, {
      estudiantes: [{ idEstudiante: 7, nombre: 'Ana', apellidos: 'Paz', codigoSis: '202600007', ci: '7000007', carrera: null,
        estado: 'HABILITADO', motivoInhabilitacion: null, ingresado: false }],
      ingresos: [], resumen: null, guardadoEn: 1,
    })
    guardarEstudianteControl(20, { idEstudiante: 7, nombre: 'Ana', apellidos: 'Paz', codigoSis: '202600007', ci: '7000007',
      carrera: null, fotoUrl: null, estado: 'HABILITADO', motivoInhabilitacion: null })
    guardarQrsSinConexion(20, [{ idEstudiante: 7, hash: (await sha256Hex(qrFijo)).toUpperCase() }])
  })

  it('con el hash guardado devuelve la ficha del estudiante (aunque el QR traiga espacios)', async () => {
    await expect(estudiantePorQrSinConexion(20, `  ${qrFijo}\n`)).resolves.toMatchObject({ idEstudiante: 7, codigoSis: '202600007' })
  })

  it('un QR fijo desconocido, de otro examen o alterado no se reconoce', async () => {
    await expect(estudiantePorQrSinConexion(20, qrFijo + 'x')).resolves.toBeNull()
    await expect(estudiantePorQrSinConexion(21, qrFijo)).resolves.toBeNull()
    await expect(estudiantePorQrSinConexion(20, 'texto cualquiera')).resolves.toBeNull()
  })

  it('el QR temporal del panel se distingue: solo el servidor lo valida', async () => {
    await expect(estudiantePorQrSinConexion(20, 'SIGEX3.loquesea')).resolves.toBe('temporal')
  })
})
