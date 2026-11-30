import { useState } from 'react'
import { Tags } from 'lucide-react'
import { cambiarTipoExamen, type ExamenDto, type TipoExamen } from '../../services/examenService'
import { TIPOS_EXAMEN } from '../../utils/examenFormat'

/**
 * Detalle de un examen sin tipo (registrado antes de que existiera): permite ponérselo aunque ya haya finalizado,
 * sin tocar nada más del examen. Lo muestra quien puede editarlo.
 */
export default function PonerTipoExamen({ examen, onActualizado }: { examen: ExamenDto; onActualizado: (e: ExamenDto) => void }) {
  const [tipo, setTipo] = useState<TipoExamen | ''>('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  const guardar = async () => {
    if (!tipo || guardando) return
    setGuardando(true)
    setError('')
    try {
      onActualizado(await cambiarTipoExamen(examen.idExamen, examen.idParalelo, tipo))
    } catch (e: unknown) {
      const mensaje = (e as { response?: { data?: { mensaje?: string } } })?.response?.data?.mensaje
      setError(mensaje || 'No se pudo guardar el tipo. Inténtalo de nuevo.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section aria-labelledby="poner-tipo-examen" className="rounded-2xl border border-[#B8CBEF] bg-[#EFF5FF] p-4 sm:px-5">
      <h2 id="poner-tipo-examen" className="flex items-center gap-2 text-sm font-bold text-[#011140]">
        <Tags size={16} className="text-[#0439D9]" aria-hidden="true" /> Este examen no tiene tipo
      </h2>
      <p className="mt-0.5 text-xs text-[#42618e]">
        Se registró antes de que existiera el tipo de examen. Indícalo para que se distinga en las listas, el portal del
        estudiante y los reportes; no cambia nada más del examen.
      </p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label htmlFor="poner-tipo" className="sr-only">Tipo de examen</label>
        <select id="poner-tipo" value={tipo} onChange={(e) => { setTipo(e.target.value as TipoExamen | ''); setError('') }}
          className="h-9 rounded-lg border border-[#D8E3F5] bg-white px-3 text-sm text-[#011140] sm:w-60">
          <option value="">Elige el tipo</option>
          {TIPOS_EXAMEN.map((t) => <option key={t.valor} value={t.valor}>{t.texto}</option>)}
        </select>
        <button type="button" onClick={() => void guardar()} disabled={!tipo || guardando}
          className="inline-flex h-9 items-center justify-center rounded-lg bg-[#0439D9] px-4 text-sm font-semibold text-white hover:bg-[#0027a2] disabled:opacity-50">
          {guardando ? 'Guardando…' : 'Guardar tipo'}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-xs font-semibold text-[#B91C1C]">{error}</p>}
    </section>
  )
}
