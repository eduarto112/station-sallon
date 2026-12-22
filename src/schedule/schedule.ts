import { texts } from '../texts'
import type { Appointment, DateKey, Slot } from '../types'

export const SLOTS: readonly Slot[] = Array.from({ length: 32 }, (_, i) => {
  const hour = String(8 + Math.floor(i / 2)).padStart(2, '0')
  return `${hour}:${i % 2 === 0 ? '00' : '30'}`
})

const pad = (n: number): string => String(n).padStart(2, '0')

export function toDateKey(d: Date): DateKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function addDays(date: DateKey, n: number): DateKey {
  const [year, month, day] = date.split('-').map(Number)
  // Noon keeps the result on the right day when a DST change skips or repeats an hour.
  return toDateKey(new Date(year, month - 1, day + n, 12))
}

export function hasSlotStarted(date: DateKey, slot: Slot, now: Date): boolean {
  const today = toDateKey(now)
  if (date !== today) return date < today
  return slot <= `${pad(now.getHours())}:${pad(now.getMinutes())}`
}

export function nextAppointment(appointments: Appointment[], now: Date): Appointment | null {
  const firstNotStarted = (date: DateKey): Appointment | null =>
    appointments
      .filter((a) => a.date === date && !hasSlotStarted(a.date, a.slot, now))
      .sort((a, b) => a.slot.localeCompare(b.slot))[0] ?? null

  const today = toDateKey(now)
  const next = firstNotStarted(today)
  if (next || now.getHours() < 20) return next
  return firstNotStarted(addDays(today, 1))
}

/**
 * The number for the icon badge: today's appointments that have not started.
 * One customer on consecutive slots is one appointment, counted by its first slot.
 */
export function remainingToday(appointments: Appointment[], now: Date): number {
  const today = toDateKey(now)
  const nameAt = new Map(appointments.filter((a) => a.date === today).map((a) => [a.slot, a.name]))
  return SLOTS.filter((slot, i) => {
    const name = nameAt.get(slot)
    const continuesBlock = i > 0 && nameAt.get(SLOTS[i - 1]) === name
    return name !== undefined && !continuesBlock && !hasSlotStarted(today, slot, now)
  }).length
}

export function notificationText(appointment: Appointment, now: Date): string {
  const day = appointment.date === toDateKey(now) ? '' : `${texts.notificationTomorrow} `
  return `Next: ${appointment.name}, ${day}${appointment.slot}`
}

const fold = (text: string): string =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function suggestNames(names: string[], query: string): string[] {
  const typed = fold(query.trim())
  if (typed.length < 3) return []
  return names
    .filter((name) => ` ${fold(name)}`.includes(` ${typed}`))
    .sort((a, b) => a.localeCompare(b, 'sq'))
    .slice(0, 5)
}

/** True once the slot's 30 minutes are over. */
export function hasSlotEnded(date: DateKey, slot: Slot, now: Date): boolean {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = slot.split(':').map(Number)
  return now >= new Date(year, month - 1, day, hour, minute + 30)
}
