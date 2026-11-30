import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import PanelLayout from '../layout/PanelLayout'
import MobileBottomNav from '../navigation/MobileBottomNav'
import { navItemsFor } from '../navigation/navItems'
import { useAuth } from '../../context/AuthContext'

/** Qué se hace en cada módulo, para las tarjetas del inicio. */
const DETALLE: Record<string, string> = {
  '/dashboard/examenes': 'Exámenes programados, su horario, aulas y estudiantes.',
  '/dashboard/control': 'Control de ingreso de los exámenes de hoy.',
  '/dashboard/reportes': 'Intentos, expulsiones, excepciones e ingresos.',
  '/dashboard/estudiantes': 'Buscar estudiantes y ver su ficha y su foto.',
  '/dashboard/usuarios': 'Cuentas del personal y sus roles.',
  '/dashboard/mesa-ayuda': 'Consultas de ayuda por responder.',
  '/dashboard/configuracion': 'Roles y permisos.',
}

/**
 * Inicio de un rol extra que no controla ni programa exámenes (p. ej. uno que solo ve estudiantes): un saludo y los
 * módulos que sus permisos le abren, los mismos del menú.
 */
export default function InicioGeneral() {
  const auth = useAuth()
  const modulos = navItemsFor(auth.roles, auth.permisos).filter((m) => m.to !== '/dashboard/inicio')
  const primerNombre = auth.nombre?.trim().split(/\s+/)[0]
  const rol = auth.roles.find((r) => r !== 'ESTUDIANTE') ?? ''
  return (
    <PanelLayout compactDesktop title="INICIO" description="Tus accesos en SIGEX">
      <div className="mx-auto w-full max-w-5xl px-4 py-6 pb-[calc(4.75rem+env(safe-area-inset-bottom))] sm:px-6 min-[960px]:pb-8">
        <section className="rounded-2xl bg-gradient-to-br from-[#0439D9] to-[#2563EB] p-5 text-white shadow-sm sm:p-6">
          <h1 className="text-xl font-bold sm:text-2xl">¡Hola{primerNombre ? `, ${primerNombre}` : ''}!</h1>
          <p className="mt-1 text-sm text-white/85">
            {rol ? <>Tu rol <b className="text-white">{rol}</b> te da acceso a lo siguiente.</> : 'Esto es lo que puedes usar.'}
          </p>
        </section>
        {modulos.length === 0 ? (
          <p className="mt-5 rounded-xl border border-[#D8E3F5] bg-white p-4 text-sm text-[#42618e]">
            Tu rol todavía no tiene permisos asignados. Pide al administrador que te los asigne.
          </p>
        ) : (
          <ul className="mt-5 grid gap-3 sm:grid-cols-2" aria-label="Tus módulos">
            {modulos.map(({ label, to, icon: Icono }) => (
              <li key={to}>
                <Link to={to} className="flex items-center gap-3 rounded-xl border border-[#D8E3F5] bg-white p-4 shadow-sm hover:border-[#0439D9] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0439D9]/40">
                  <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#E9F1FF] text-[#0439D9]"><Icono size={19} aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold text-[#011140]">{label}</span>
                    {DETALLE[to] && <span className="block text-xs text-[#627A9B]">{DETALLE[to]}</span>}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-[#0439D9]" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <MobileBottomNav />
    </PanelLayout>
  )
}
