import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { EmptyNameError, SlotTakenError } from '../book/book'
import { suggestNames } from '../schedule/schedule'
import { texts } from '../texts'
import type { Appointment, Slot } from '../types'

type Props = {
  slot: Slot
  /** The appointment in this slot when the sheet was opened; absent for a new one. */
  appointment?: Appointment
  loadNames(): Promise<string[]>
  onSave(name: string): Promise<void>
  onDelete(): Promise<void>
  onClose(): void
}

export default function AppointmentDialog({ slot, appointment, loadNames, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState(appointment?.name ?? '')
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
      await onSave(name)
      onClose()
    } catch (e) {
      if (e instanceof EmptyNameError) setError(texts.emptyName)
      else if (e instanceof SlotTakenError) setError(texts.slotTaken)
      else fail(e)
    }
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
      <form className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onSubmit={submit}>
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
