/** ISO local con offset («2026-09-25T09:00:00-04:00»): no usar toISOString(), que convierte la hora visible a UTC. */
export function horaLocalDelDispositivo(fecha: Date = new Date()): string {
  const minutos = -fecha.getTimezoneOffset()
  const signo = minutos >= 0 ? '+' : '-'
  const absoluto = Math.abs(minutos)
  const local = new Date(fecha.getTime() - fecha.getTimezoneOffset() * 60_000).toISOString().slice(0, 19)
  return `${local}${signo}${String(Math.floor(absoluto / 60)).padStart(2, '0')}:${String(absoluto % 60).padStart(2, '0')}`
}
