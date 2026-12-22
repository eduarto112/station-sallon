/** Local date, `YYYY-MM-DD`. */
export type DateKey = string

/** Slot start time, `HH:MM`, 24-hour, on the hour or half hour, 08:00..23:30. */
export type Slot = string

export type Appointment = {
  id: number
  date: DateKey
  slot: Slot
  name: string
}
