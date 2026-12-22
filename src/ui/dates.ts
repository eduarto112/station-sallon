import { toDateKey, addDays } from '../schedule/schedule'
import { texts } from '../texts'
import type { DateKey } from '../types'

export function toDate(date: DateKey): Date {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day, 12)
}

/** 0 for Monday .. 6 for Sunday. */
export const weekdayIndex = (date: DateKey): number => (toDate(date).getDay() + 6) % 7

export function dayTitle(date: DateKey, now: Date): string {
  const today = toDateKey(now)
  const d = toDate(date)
  const full = `${texts.weekdaysLong[weekdayIndex(date)]}, ${d.getDate()} ${texts.months[d.getMonth()]}`
  if (date === today) return `${texts.today} · ${full}`
  if (date === addDays(today, 1)) return `${texts.tomorrow} · ${full}`
  return full
}
