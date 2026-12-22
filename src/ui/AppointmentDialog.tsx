import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { EmptyNameError, SlotTakenError } from '../book/book'
import { SLOTS, suggestNames } from '../schedule/schedule'
import { texts } from '../texts'
import type { Appointment, Slot } from '../types'

type Props = {
  slot: Slot
  /** The appointment in this slot when the sheet was opened; absent for a new one. */
  appointment?: Appointment
  loadNames(): Promise<string[]>
  /** `count` is the number of slots to book; it only matters for a new appointment. */
  onSave(name: string, count: number): Promise<void>
  onDelete(): Promise<void>
  onClose(): void
}

export default function AppointmentDialog({ slot, appointment, loadNames, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState(appointment?.name ?? '')
  const [count, setCount] = useState('1')
  const maxCount = SLOTS.length - SLOTS.indexOf(slot)
  const [error, setError] = useState<string | null>(null)
  const [names, setNames] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    loadNames().then(setNames, (e: unknown) => {
      console.warn(e)
      setError(texts.loadFailed)
    })
    // Once per opening of the sheet.
  }, [])

  const suggestions = suggestNames(names, name).filter((suggestion) => suggestion !== name)

  async function submit(event: FormEvent) {
    event.preventDefault()
    try {
      await onSave(name, clampedCount())
      onClose()
    } catch (e) {
      if (e instanceof EmptyNameError) setError(texts.emptyName)
      else if (e instanceof SlotTakenError) setError(texts.slotTaken)
      else fail(e)
    }
  }

  /** The typed count, within 1 and the slots left; anything that is not a whole number from 1 is 1. */
  function clampedCount() {
    const typed = Number(count)
    return Number.isInteger(typed) && typed >= 1 ? Math.min(typed, maxCount) : 1
  }

  function fail(e: unknown) {
    console.warn(e)
    setError(texts.saveFailed)
  }

  async function confirmDelete() {
    try {
      await onDelete()
      onClose()
    } catch (e) {
      fail(e)
    }
  }

  const alert = error && (
    <p className="error" role="alert">
      {error}
    </p>
  )

  // On the document: focus is not always inside the sheet (iPhone taps do not focus buttons).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // The iPhone keyboard covers the page without resizing it: keep the backdrop on the visible part.
  const backdrop = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const viewport = window.visualViewport
    const element = backdrop.current
    if (!viewport || !element) return
    const fit = () => {
      element.style.top = `${viewport.offsetTop}px`
      element.style.height = `${viewport.height}px`
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
    }
  }, [])

  return (
    <div className="backdrop" ref={backdrop}>
      <form className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" noValidate onSubmit={submit}>
        {appointment ? (
          <>
            <h2 id="sheet-title">{texts.editAppointment}</h2>
            <p className="sheet-time">{slot}</p>
          </>
        ) : (
          <h2 id="sheet-title" className="sheet-time">
            {slot}
          </h2>
        )}
        {confirming ? (
          <>
            <p>{texts.confirmDelete}</p>
            {alert}
            <div className="actions">
              <button key="keep" type="button" autoFocus onClick={() => setConfirming(false)}>
                {texts.cancel}
              </button>
              <button key="confirm" type="button" className="danger" onClick={confirmDelete}>
                {texts.confirmDeleteYes}
              </button>
            </div>
          </>
        ) : (
          <>
            <label>
              {texts.customerName}
              <input autoFocus autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            {suggestions.length > 0 && (
              <div className="suggestions" role="listbox">
                {suggestions.map((suggestion) => (
                  <button
                    type="button"
                    role="option"
                    aria-selected="false"
                    key={suggestion}
                    onClick={() => setName(suggestion)}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            )}
            {!appointment && (
              <label className="count">
                {texts.slotCount}
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={maxCount}
                  step={1}
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                />
              </label>
            )}
            {alert}
            {appointment && (
              <button key="delete" type="button" className="danger" onClick={() => setConfirming(true)}>
                {texts.delete}
              </button>
            )}
            <div className="actions">
              <button type="button" onClick={onClose}>
                {texts.cancel}
              </button>
              <button type="submit" className="primary">
                {texts.save}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
