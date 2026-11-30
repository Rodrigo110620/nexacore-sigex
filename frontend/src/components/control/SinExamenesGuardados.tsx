import { CloudOff, RotateCcw } from 'lucide-react'

/**
 * Control sin servidor y sin exámenes guardados en este dispositivo: no es una falla, solo no hay nada que mostrar.
 * Explica cómo dejar el examen listo para trabajar sin internet (abrir Control con conexión antes del examen).
 */
export default function SinExamenesGuardados({ onReintentar }: { onReintentar: () => void }) {
  return (
    <section role="status" className="flex flex-col items-center gap-2 rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-6 text-center">
      <CloudOff size={28} className="text-[#B45309]" aria-hidden="true" />
      <p className="text-base font-bold text-[#92400E]">Sin conexión con el servidor</p>
      <p className="max-w-md text-sm text-[#92400E]">
        No hay exámenes de hoy guardados en este dispositivo. Para registrar ingresos sin internet, abre Control con
        conexión antes del examen: sus estudiantes, fichas y fotos se guardan solos.
      </p>
      <button type="button" onClick={onReintentar}
        className="mt-1 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[#FCD34D] bg-white px-4 text-sm font-semibold text-[#92400E] hover:bg-[#FEF3C7]">
        <RotateCcw size={15} aria-hidden="true" /> Reintentar
      </button>
    </section>
  )
}
