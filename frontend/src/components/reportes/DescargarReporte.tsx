import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronDown, Download, FileSpreadsheet, FileText } from 'lucide-react'
import {
  archivoDelReporte, csvDelReporte, tablasDelReporte, tituloReporte,
  type FiltrosReporte, type FormatoReporte, type PestanaReporte, type Tabla,
} from '../../services/exportarReporteService'
import VistaPreviaDescarga, { type FormatoDescarga } from '../ui/VistaPreviaDescarga'
import { guardarArchivo } from '../../services/descargas'

const FORMATOS: FormatoDescarga[] = ['pdf', 'xlsx']

/** Lo que se previsualiza: los filtros quedan fijos al abrir y las filas se piden una sola vez para PDF, Excel y la tabla. */
interface Previa { formato: FormatoReporte; titulo: string; tituloGrupo?: string; filtros: FiltrosReporte; tablas: Promise<Tabla[]> }

/** «Descargar» de la pestaña de Reportes: Excel para trabajar los datos o PDF para presentarlos, con los filtros de la pantalla. */
export default function DescargarReporte({ pestana, filtros, onError, grupo }: {
  pestana: PestanaReporte
  filtros: FiltrosReporte
  onError: (mensaje: string) => void
  /** El grupo de la pestaña («Incidencias»…): si tiene varios tipos, se ofrece descargarlos todos juntos. */
  grupo?: { texto: string; pestanas: PestanaReporte[] }
}) {
  const [abierto, setAbierto] = useState(false)
  const [previa, setPrevia] = useState<Previa | null>(null)
  const [todoElGrupo, setTodoElGrupo] = useState(false)
  const caja = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false) }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc) }
  }, [abierto])

  // Antes de descargar se ve la vista previa (el PDF tal cual; el Excel, sus primeras filas), como en las demás descargas.
  const descargar = (formato: FormatoReporte, todoElGrupo = false) => {
    setAbierto(false)
    const delGrupo = todoElGrupo && grupo ? grupo : null
    setPrevia({
      formato, filtros,
      titulo: delGrupo ? `Reporte: ${delGrupo.texto}` : `Reporte: ${tituloReporte(pestana)}`,
      tituloGrupo: delGrupo?.texto,
      tablas: tablasDelReporte(delGrupo ? delGrupo.pestanas : [pestana], filtros),
    })
  }
  const obtener = useCallback(async (formato: FormatoDescarga) => {
    if (!previa) throw new Error('Sin reporte')
    return archivoDelReporte(await previa.tablas, formato as FormatoReporte, previa.filtros, previa.tituloGrupo, true)
  }, [previa])
  // Al descargar se pide de nuevo sin la marca de vista previa: así queda en el historial de operaciones.
  const alDescargar = useCallback(async (formato: FormatoDescarga) => {
    if (!previa) return
    guardarArchivo(await archivoDelReporte(await previa.tablas, formato as FormatoReporte, previa.filtros, previa.tituloGrupo))
  }, [previa])
  const obtenerCsv = useCallback(async () => {
    if (!previa) throw new Error('Sin reporte')
    return csvDelReporte(await previa.tablas)
  }, [previa])
  const cerrar = useCallback(() => setPrevia(null), [])
  const mensajeError = useCallback(() => {
    onError('No se pudo descargar el reporte. Revisa tu conexión e intenta de nuevo.')
    return 'No se pudo preparar el reporte. Revisa tu conexión e intenta de nuevo.'
  }, [onError])

  return (
    <div ref={caja} className="relative">
      <button type="button" onClick={() => setAbierto((v) => !v)} aria-haspopup="menu" aria-expanded={abierto}
        title="Descargar en Excel o PDF"
        className="inline-flex h-10 w-10 items-center justify-center gap-1.5 rounded-lg border border-[#B8CBEF] bg-white text-xs font-semibold text-[#0439D9] hover:bg-[#F1F6FF] disabled:opacity-60 sm:h-9 sm:w-auto sm:px-3">
        <Download size={14} aria-hidden="true" />
        {/* En el celular solo el ícono: no le quita espacio a las pestañas. */}
        <span className="sr-only sm:not-sr-only">Descargar</span>
        <ChevronDown size={13} aria-hidden="true" className="hidden sm:block" />
      </button>
      {abierto && (
        <div role="menu" aria-label="Formato de descarga" className="absolute right-0 z-30 mt-1.5 w-64 overflow-hidden rounded-xl border border-[#D8E3F5] bg-white py-1 shadow-lg">
          {grupo && grupo.pestanas.length > 1 && (
            <label className="mx-1 mb-1 flex cursor-pointer items-center gap-2 rounded-lg bg-[#F8FAFF] px-2.5 py-2 text-xs font-semibold text-[#334E7A]">
              <input type="checkbox" checked={todoElGrupo} onChange={(e) => setTodoElGrupo(e.target.checked)} className="h-4 w-4 accent-[#0439D9]" />
              Incluir todo «{grupo.texto}»
            </label>
          )}
          <button type="button" role="menuitem" onClick={() => void descargar('xlsx', todoElGrupo)} className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-[#F8FAFF]">
            <FileSpreadsheet size={17} className="mt-0.5 shrink-0 text-[#15803D]" aria-hidden="true" />
            <span><span className="block text-sm font-semibold text-[#011140]">Excel</span><span className="block text-[11px] text-[#627A9B]">{todoElGrupo ? 'Una hoja por tipo' : 'Para filtrar, contar y analizar'}</span></span>
          </button>
          <button type="button" role="menuitem" onClick={() => void descargar('pdf', todoElGrupo)} className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-[#F8FAFF]">
            <FileText size={17} className="mt-0.5 shrink-0 text-[#B42318]" aria-hidden="true" />
            <span><span className="block text-sm font-semibold text-[#011140]">PDF</span><span className="block text-[11px] text-[#627A9B]">{todoElGrupo ? 'Una sección por tipo' : 'Para presentar o imprimir'}</span></span>
          </button>
        </div>
      )}
      <VistaPreviaDescarga open={previa !== null} titulo={previa?.titulo ?? ''} formatos={FORMATOS} inicial={previa?.formato}
        obtener={obtener} obtenerCsv={obtenerCsv} onClose={cerrar} mensajeError={mensajeError} alDescargar={alDescargar} />
    </div>
  )
}
