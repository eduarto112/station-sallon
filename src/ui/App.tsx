import { useEffect, useRef, useState } from 'react'
import type { TouchEvent } from 'react'
import type { Book } from '../book/book'
import type { Notifier } from '../notify/notifier'
import { addDays, hasSlotEnded, nextAppointment, notificationText, remainingToday, SLOTS, toDateKey } from '../schedule/schedule'
import { texts } from '../texts'
import type { Appointment, DateKey, Slot } from '../types'
import AppointmentDialog from './AppointmentDialog'
import { dayTitle } from './dates'
import WeekStrip from './WeekStrip'

export type AppProps = { book: Book; notifier: Notifier; now: () => Date }

/** What the bottom sheet was opened for. */
type Sheet = { date: DateKey; slot: Slot; appointment?: Appointment }

export default function App({ book, notifier, now }: AppProps) {
  const today = toDateKey(now())
  const [selected, setSelected] = useState(today)
  // A day that has passed in the meantime can no longer be open.
  const day = selected < today ? today : selected
  const [loaded, setLoaded] = useState<{ date: DateKey; list: Appointment[] }>({ date: today, list: [] })
  const appointments = loaded.date === day ? loaded.list : []
  const [sheet, setSheet] = useState<Sheet | null>(null)
  // A sheet left open for a day that has passed is dropped, so it cannot book another day.
  const openSheet = sheet && sheet.date >= today ? sheet : null
  const [version, setVersion] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)

  const notifications = useRef(Promise.resolve())

  /** Queued, so that an older result can never replace a newer one. */
  // The minute timer reposts only when the text changes, so an open app never buzzes every minute.
  const lastText = useRef<string | null | undefined>(undefined)
  function updateNotification(onlyIfChanged = false) {
    notifications.current = notifications.current
      .then(async () => {
        const current = now()
        const date = toDateKey(current)
        const upcoming = [
          ...(await book.appointmentsOn(date)),
          ...(await book.appointmentsOn(addDays(date, 1))),
        ]
        // The badge is silent, so it is refreshed every time, also from the minute timer.
        await notifier.badge(remainingToday(upcoming, current))
        const next = nextAppointment(upcoming, current)
        const text = next && notificationText(next, current)
        if (onlyIfChanged && text === lastText.current) return
        lastText.current = text
        await notifier.show(text)
      })
      .catch((error: unknown) => console.error(error))
  }

  // Opening today starts at the first slot not finished; other days start at the top.
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (day !== today) {
      if (list.current) list.current.scrollTop = 0
      return
    }
    const upcoming = list.current?.querySelector('li:not(.past)')
    // jsdom has no scrollIntoView.
    upcoming?.scrollIntoView?.({ block: 'start' })
  }, [day])

  // A sideways swipe on the list changes the day: left for the next, right for the previous.
  const touch = useRef<{ x: number; y: number } | null>(null)
  function swipeStart(event: TouchEvent) {
    const { clientX: x, clientY: y } = event.touches[0]
    touch.current = event.touches.length === 1 ? { x, y } : null
  }
  function swipeEnd(event: TouchEvent) {
    const from = touch.current
    touch.current = null
    if (!from) return
    const dx = event.changedTouches[0].clientX - from.x
    const dy = event.changedTouches[0].clientY - from.y
    if (Math.abs(dx) < 60 || Math.abs(dx) < 1.5 * Math.abs(dy)) return
    if (dx < 0) setSelected(addDays(day, 1))
    else if (day > today) setSelected(addDays(day, -1))
  }

  // Re-renders once a minute, so that slots dim as they finish.
  const [, setTick] = useState(0)
  useEffect(() => {
    // It also reposts the notification: 20:00 or an appointment's start may have passed.
    const timer = setInterval(() => {
      setTick((t) => t + 1)
      updateNotification(true)
    }, 60_000)
    return () => clearInterval(timer)
  }, [])

  // On open and on every return to the app. Days are loaded only once the old appointments are gone.
  useEffect(() => {
    const refresh = () =>
      void book
        .purgeBefore(toDateKey(now()))
        // Old appointments are only clutter; the day must load anyway.
        .catch((error: unknown) => console.warn(error))
        .then(changed)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    refresh()
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [book])

  useEffect(() => {
    if (version === 0) return
    // A result that arrives after the day changed is stale.
    let cancelled = false
    book.appointmentsOn(day).then(
      (list) => {
        if (cancelled) return
        setLoaded({ date: day, list })
        setLoadFailed(false)
      },
      (error: unknown) => {
        console.warn(error)
        if (!cancelled) setLoadFailed(true)
      },
    )
    return () => {
      cancelled = true
    }
  }, [book, day, version])

  /** Reloads the open day and reposts the notification. */
  function changed() {
    setVersion((v) => v + 1)
    updateNotification()
  }

  async function enableNotifications() {
    await notifier.requestPermission()
    changed()
  }

  async function save(name: string, count: number, { date, slot, appointment }: Sheet) {
    try {
      // The slot can finish while the sheet is open; then nothing is written.
      if (hasSlotEnded(date, slot, now())) return
      if (appointment) await book.rename(appointment.id, name)
      else {
        const first = SLOTS.indexOf(slot)
        await book.bookSlots(date, SLOTS.slice(first, first + count), name)
      }
    } finally {
      changed()
    }
  }

  async function remove({ date, slot, appointment }: Sheet) {
    if (appointment && !hasSlotEnded(date, slot, now())) await book.remove(appointment.id)
    changed()
  }

  return (
    <main className="app">
      <header className="header">
        <div className="daybar">
          <button
            type="button"
            className="arrow"
            aria-label={texts.previousDay}
            disabled={day === today}
            onClick={() => setSelected(addDays(day, -1))}
          >
            ‹
          </button>
          <h1>{dayTitle(day, now())}</h1>
          <button type="button" className="arrow" aria-label={texts.nextDay} onClick={() => setSelected(addDays(day, 1))}>
            ›
          </button>
        </div>
        <WeekStrip today={today} selected={day} onSelect={setSelected} />
        {notifier.permission() === 'default' && (
          <button type="button" className="enable" onClick={enableNotifications}>
            {texts.enableNotifications}
          </button>
        )}
        {loadFailed && (
          <p className="error" role="alert">
            {texts.loadFailed}
          </p>
        )}
      </header>
      <ul className="slots" ref={list} onTouchStart={swipeStart} onTouchEnd={swipeEnd}>
        {SLOTS.map((time) => {
          const appointment = appointments.find((a) => a.slot === time)
          const ended = hasSlotEnded(day, time, now())
          return (
            <li key={time} className={ended ? 'past' : undefined}>
              <button
                type="button"
                className={appointment ? 'slot booked' : 'slot'}
                disabled={ended}
                onClick={() => setSheet({ date: day, slot: time, appointment })}
              >
                <span className="time">{time}</span>{' '}
                <span className="name">{appointment?.name ?? texts.freeSlot}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {openSheet && (
        <AppointmentDialog
          slot={openSheet.slot}
          appointment={openSheet.appointment}
          loadNames={() => book.customerNames()}
          onSave={(name, count) => save(name, count, openSheet)}
          onDelete={() => remove(openSheet)}
          onClose={() => {
            // Before the sheet unmounts, so that focus does not fall back to the page.
            const button = list.current?.querySelectorAll('button')[SLOTS.indexOf(openSheet.slot)]
            button?.focus({ preventScroll: true })
            setSheet(null)
          }}
        />
      )}
    </main>
  )
}
