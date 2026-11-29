import { Ban, LockOpen, Mail, Pencil } from 'lucide-react'
import { claseFilaViva, useFilasVivasActuales } from '../../hooks/useFilaViva'
import { MarcaFilaViva } from '../ui/FilaViva'
import RoleBadge from './RoleBadge'
import StatusBadge from './StatusBadge'
import UserAvatar from './UserAvatar'
import { estaBloqueado, puedeBloquear } from './userStatus.utils'
import type { UserListItem } from '../../types/user'

interface UserCardProps {
  user: UserListItem
  onEditClick?: (user: UserListItem) => void
  onToggleBlockClick?: (user: UserListItem) => void
}

export default function UserCard({ user, onEditClick, onToggleBlockClick }: UserCardProps) {
  const fullName = `${user.nombre} ${user.apellidos}`
  const canEdit = Boolean(onEditClick)
  const bloquear = puedeBloquear(user)
  const accion = bloquear ? 'Bloquear' : 'Desbloquear'
  const viva = useFilasVivasActuales().get(Number(user.id))

  return (
    <li>
      {/* Celular: nombre con su rol y C.I. debajo, estado arriba a la derecha; abajo el correo con las acciones. */}
      <article aria-labelledby={`user-card-${user.id}`} className={`rounded-2xl border border-[#D8E3F5] bg-white p-3.5 text-[#011140] shadow-sm transition-shadow hover:shadow-md sm:p-4 ${claseFilaViva(viva)}`}>
        <div className="flex items-start gap-3">
          <UserAvatar user={user} size="card" />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3 id={`user-card-${user.id}`} className="min-w-0 break-words text-[15px] font-bold leading-snug sm:text-base">{fullName}<MarcaFilaViva estado={viva} /></h3>
              <span className="shrink-0"><StatusBadge status={user.estado} bloqueado={estaBloqueado(user)} compacto /></span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <RoleBadge role={user.rol} compacto />
              {user.ci && <span className="text-[11px] tabular-nums text-[#627A9B] sm:text-xs">C.I. {user.ci}</span>}
            </div>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-[#F6F9FE] py-1.5 pl-3 pr-1.5">
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-[#45628D] sm:text-sm">
            <Mail size={14} aria-hidden="true" className="shrink-0 text-[#8BA0BF]" />
            <span className="min-w-0 break-all">{user.email}</span>
          </span>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => onEditClick?.(user)}
              disabled={!canEdit}
              aria-label={canEdit ? `Editar a ${fullName}` : `Editar a ${fullName}, no disponible`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#D6E4FF] bg-white text-[#3D70C9] hover:bg-[#F1F6FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0439D9] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-80"
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onToggleBlockClick?.(user)}
              disabled={!onToggleBlockClick}
              aria-label={`${accion} a ${fullName}`}
              className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0439D9] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${
                bloquear
                  ? 'border-[#F5C2C2] text-[#B91C1C] hover:bg-[#FDECEC]'
                  : 'border-[#BFE8D8] text-[#159570] hover:bg-[#ECFDF5]'
              }`}
            >
              {bloquear ? <Ban size={15} aria-hidden="true" /> : <LockOpen size={15} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </article>
    </li>
  )
}
