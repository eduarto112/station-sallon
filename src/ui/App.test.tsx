import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBook } from '../book/book'
import type { Book } from '../book/book'
import type { Notifier } from '../notify/notifier'
import App from './App'

let databases = 0
const newBook = (): Book => createBook(`app-test-${++databases}`)

function fakeNotifier(permission: ReturnType<Notifier['permission']> = 'granted') {
  const shown: (string | null)[] = []
  const badges: number[] = []
  const notifier: Notifier = {
    permission: () => permission,
    requestPermission: async () => permission,
    show: async (text) => void shown.push(text),
    badge: async (count) => void badges.push(count),
  }
  return { notifier, shown, badges }
}

/** Tuesday 22 December 2026, local time. */
const at = (hour: number, minute = 0, day = 22) => new Date(2026, 11, day, hour, minute)

function openApp({ book = newBook(), now = at(7), notifier = fakeNotifier().notifier } = {}) {
  render(<App book={book} notifier={notifier} now={() => now} />)
  return { book, user: userEvent.setup() }
}

const slot = (time: string) => screen.getByRole('button', { name: new RegExp(`^${time}`) })

describe('day view', () => {
  it("shows today's date and 32 slots with only the customer name on booked ones", async () => {
    const book = newBook()
    await book.book('2026-12-22', '09:00', 'Eduarto')
    openApp({ book })

    expect(screen.getByRole('heading', { name: 'Sot · E martë, 22 dhjetor' })).toBeInTheDocument()
    const rows = screen.getAllByRole('listitem')
    expect(rows).toHaveLength(32)
    expect(rows[0]).toHaveTextContent(/^08:00\s*I lirë$/)
    expect(rows[31]).toHaveTextContent(/^23:30\s*I lirë$/)
    expect(await screen.findByText('Eduarto')).toBeInTheDocument()
    expect(slot('09:00')).toHaveTextContent(/^09:00\s*Eduarto$/)
  })
})

describe('booking', () => {
  it('books a free slot with a customer name', async () => {
    const { book, user } = openApp()

    await user.click(slot('10:30'))
    const dialog = screen.getByRole('dialog', { name: '10:30' })
    expect(within(dialog).getByRole('heading', { name: '10:30' })).toBeInTheDocument()
    expect(within(dialog).queryByText('Termin i ri')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Anulo' })).toBeInTheDocument()
    await user.type(within(dialog).getByRole('textbox', { name: 'Emri i klientit' }), 'Eduarto')
    await user.click(within(dialog).getByRole('button', { name: 'Ruaj' }))

    expect(await screen.findByText('Eduarto')).toBeInTheDocument()
    expect(slot('10:30')).toHaveTextContent(/^10:30\s*Eduarto$/)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await book.appointmentsOn('2026-12-22')).toMatchObject([{ slot: '10:30', name: 'Eduarto' }])
  })

  it('asks for a name instead of saving a blank one', async () => {
    const { book, user } = openApp()

    await user.click(slot('10:30'))
    await user.type(screen.getByRole('textbox'), '   ')
    await user.click(screen.getByRole('button', { name: 'Ruaj' }))

    expect(await screen.findByText('Shkruaj emrin e klientit.')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(await book.appointmentsOn('2026-12-22')).toEqual([])
  })

  it('says the slot is taken when it was booked in the meantime', async () => {
    const { book, user } = openApp()

    await user.click(slot('10:30'))
    await book.book('2026-12-22', '10:30', 'Arben')
    await user.type(screen.getByRole('textbox'), 'Eduarto')
    await user.click(screen.getByRole('button', { name: 'Ruaj' }))

    expect(await screen.findByText('Ky orar është i zënë.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Anulo' }))
    expect(slot('10:30')).toHaveTextContent(/^10:30\s*Arben$/)
    expect(await book.appointmentsOn('2026-12-22')).toMatchObject([{ name: 'Arben' }])
  })
})

const slotCount = () => screen.getByRole('spinbutton', { name: 'Numri i orareve' })

/** Opens a free slot, types the name, replaces the slot count and saves. */
async function bookWithCount(user: ReturnType<typeof userEvent.setup>, time: string, name: string, count: string) {
  await user.click(slot(time))
  await user.type(screen.getByRole('textbox'), name)
  await user.clear(slotCount())
  if (count) await user.type(slotCount(), count)
  await user.click(screen.getByRole('button', { name: 'Ruaj' }))
}

describe('slot count on booking', () => {
  it('books that many consecutive slots from the selected one', async () => {
    const { user } = openApp()

    await bookWithCount(user, '10:00', 'Eduarto', '3')

    await vi.waitFor(() => expect(slot('10:00')).toHaveTextContent(/^10:00\s*Eduarto$/))
    expect(slot('10:30')).toHaveTextContent(/^10:30\s*Eduarto$/)
    expect(slot('11:00')).toHaveTextContent(/^11:00\s*Eduarto$/)
    expect(slot('11:30')).toHaveTextContent(/^11:30\s*I lirë$/)
  })

  it('starts at 1 and allows at most the slots left in the day', async () => {
    const { user } = openApp()

    await user.click(slot('23:00'))

    expect(slotCount()).toHaveValue(1)
    expect(slotCount()).toHaveAttribute('min', '1')
    expect(slotCount()).toHaveAttribute('max', '2')
  })

  it('books no further than the last slot of the day', async () => {
    const { book, user } = openApp()

    await bookWithCount(user, '23:00', 'Eduarto', '5')

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect((await book.appointmentsOn('2026-12-22')).map((a) => a.slot)).toEqual(['23:00', '23:30'])
  })

  it.each(['', '0', '-2', '2.5'])('books one slot when the count is "%s"', async (count) => {
    const { book, user } = openApp()

    await bookWithCount(user, '10:00', 'Eduarto', count)

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect((await book.appointmentsOn('2026-12-22')).map((a) => a.slot)).toEqual(['10:00'])
  })

  it('books nothing when one of the slots is taken', async () => {
    const book = newBook()
    await book.book('2026-12-22', '10:30', 'Arben')
    const { user } = openApp({ book })
    await screen.findByText('Arben')

    await bookWithCount(user, '10:00', 'Eduarto', '2')

    expect(await screen.findByText('Ky orar është i zënë.')).toBeInTheDocument()
    expect((await book.appointmentsOn('2026-12-22')).map((a) => [a.slot, a.name])).toEqual([['10:30', 'Arben']])
  })

  it('is not offered when editing an appointment', async () => {
    const book = newBook()
    await book.book('2026-12-22', '09:00', 'Eduarto')
    const { user } = openApp({ book })
    await screen.findByText('Eduarto')

    await user.click(slot('09:00'))

    expect(screen.queryByRole('spinbutton', { name: 'Numri i orareve' })).not.toBeInTheDocument()
  })
})

describe('autocomplete', () => {
  async function bookWithCustomers(names: string[]) {
    const book = newBook()
    for (const [i, name] of names.entries()) await book.book('2026-12-29', `${10 + i}:00`, name)
    return book
  }

  const suggestions = () => screen.queryAllByRole('option').map((o) => o.textContent)

  it('suggests remembered names once three letters are typed', async () => {
    const book = await bookWithCustomers(['Eduarto', 'Arben', 'Ana Eduardi', 'Edmond'])
    const { user } = openApp({ book })

    await user.click(slot('10:30'))
    const input = screen.getByRole('textbox')
    await user.type(input, 'Ed')
    expect(suggestions()).toEqual([])
    await user.type(input, 'u')

    await screen.findByRole('option', { name: 'Eduarto' })
    expect(suggestions()).toEqual(['Ana Eduardi', 'Eduarto'])
  })

  it('fills the input with the tapped suggestion', async () => {
    const book = await bookWithCustomers(['Eduarto'])
    const { user } = openApp({ book })

    await user.click(slot('10:30'))
    await user.type(screen.getByRole('textbox'), 'edu')
    await user.click(await screen.findByRole('option', { name: 'Eduarto' }))

    expect(screen.getByRole('textbox')).toHaveValue('Eduarto')
    expect(suggestions()).toEqual([])
  })
})

describe('editing', () => {
  async function openWithEduarto() {
    const book = newBook()
    await book.book('2026-12-22', '09:00', 'Eduarto')
    const app = openApp({ book })
    await screen.findByText('Eduarto')
    await app.user.click(slot('09:00'))
    return app
  }

  it('renames a booked slot, starting from the current name', async () => {
    const { book, user } = await openWithEduarto()

    const dialog = screen.getByRole('dialog', { name: 'Ndrysho terminin' })
    const input = within(dialog).getByRole('textbox', { name: 'Emri i klientit' })
    expect(input).toHaveValue('Eduarto')
    await user.clear(input)
    await user.type(input, 'Arben')
    await user.click(within(dialog).getByRole('button', { name: 'Ruaj' }))

    expect(await screen.findByText('Arben')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await book.appointmentsOn('2026-12-22')).toMatchObject([{ slot: '09:00', name: 'Arben' }])
  })

  it('deletes only after the confirmation', async () => {
    const { book, user } = await openWithEduarto()

    await user.click(screen.getByRole('button', { name: 'Fshi' }))
    expect(screen.getByText('Ta fshij këtë termin?')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Anulo' }))
    expect(await book.appointmentsOn('2026-12-22')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Fshi' }))
    await user.click(screen.getByRole('button', { name: 'Po, fshije' }))

    await vi.waitFor(() => expect(slot('09:00')).toHaveTextContent(/^09:00\s*I lirë$/))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(await book.appointmentsOn('2026-12-22')).toEqual([])
  })
})

describe('past slots', () => {
  it('cannot book or edit finished slots, but can book the running one', async () => {
    const book = newBook()
    await book.book('2026-12-22', '09:00', 'Eduarto')
    const { user } = openApp({ book, now: at(10, 5) })
    await screen.findByText('Eduarto')

    expect(slot('08:00')).toBeDisabled()
    expect(slot('09:00')).toBeDisabled()
    expect(slot('09:30')).toBeDisabled()
    expect(slot('10:00')).toBeEnabled()
    await user.click(slot('08:00'))
    await user.click(slot('09:00'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(slot('10:00'))
    await user.type(screen.getByRole('textbox'), 'Arben')
    await user.click(screen.getByRole('button', { name: 'Ruaj' }))
    expect(await screen.findByText('Arben')).toBeInTheDocument()
  })
})

describe('navigation', () => {
  const heading = () => screen.getByRole('heading', { level: 1 })
  const previous = () => screen.getByRole('button', { name: 'Dita e mëparshme' })
  const next = () => screen.getByRole('button', { name: 'Dita tjetër' })

  it('moves a day at a time with the arrows, never before today', async () => {
    const book = newBook()
    await book.book('2026-12-23', '08:00', 'Arben')
    const { user } = openApp({ book, now: at(10) })

    expect(previous()).toBeDisabled()
    await user.click(next())
    expect(heading()).toHaveTextContent('Nesër · E mërkurë, 23 dhjetor')
    expect(await screen.findByText('Arben')).toBeInTheDocument()
    expect(slot('08:00')).toBeEnabled()

    await user.click(previous())
    expect(heading()).toHaveTextContent('Sot · E martë, 22 dhjetor')
    expect(screen.queryByText('Arben')).not.toBeInTheDocument()
  })

  it('jumps between days with a week strip that starts today', async () => {
    const { user } = openApp({ now: at(10) })
    const strip = () => within(screen.getByRole('navigation'))
    const days = () => strip().getAllByRole('button').map((b) => b.textContent)
    const current = () => strip().getByRole('button', { current: 'date' })

    expect(days()).toEqual(['Mar 22', 'Mër 23', 'Enj 24', 'Pre 25', 'Sht 26', 'Die 27', 'Hën 28'])
    expect(current()).toHaveTextContent('Mar 22')

    await user.click(strip().getByRole('button', { name: /28/ }))
    expect(heading()).toHaveTextContent('E hënë, 28 dhjetor')
    expect(current()).toHaveTextContent('Hën 28')

    await user.click(next())
    expect(days()).toEqual(['Mar 29', 'Mër 30', 'Enj 31', 'Pre 1', 'Sht 2', 'Die 3', 'Hën 4'])
    expect(current()).toHaveTextContent('Mar 29')
  })
})

describe('on open', () => {
  it('deletes the appointments dated before today', async () => {
    const book = newBook()
    await book.book('2026-12-21', '09:00', 'Arben')
    await book.book('2026-12-22', '09:00', 'Eduarto')
    openApp({ book })

    await screen.findByText('Eduarto')
    await vi.waitFor(async () => expect(await book.appointmentsOn('2026-12-21')).toEqual([]))
    expect(await book.appointmentsOn('2026-12-22')).toHaveLength(1)
    expect(await book.customerNames()).toContain('Arben')
  })
})

describe('notification', () => {
  async function bookWithTomorrow() {
    const book = newBook()
    await book.book('2026-12-23', '09:00', 'Arben')
    return book
  }

  it("puts the number of appointments still to come today on the icon badge", async () => {
    const book = await bookWithTomorrow()
    await book.book('2026-12-22', '09:00', 'Ilir')
    await book.book('2026-12-22', '14:30', 'Eduarto')
    await book.book('2026-12-22', '16:00', 'Arben')
    const { notifier, badges } = fakeNotifier()
    const { user } = openApp({ book, notifier, now: at(10) })

    await vi.waitFor(() => expect(badges.at(-1)).toBe(2))

    await user.click(slot('16:00'))
    await user.click(screen.getByRole('button', { name: 'Fshi' }))
    await user.click(screen.getByRole('button', { name: 'Po, fshije' }))
    await vi.waitFor(() => expect(badges.at(-1)).toBe(1))
  })

  it("announces today's next appointment on open", async () => {
    const book = await bookWithTomorrow()
    await book.book('2026-12-22', '14:30', 'Eduarto')
    const { notifier, shown } = fakeNotifier()
    openApp({ book, notifier, now: at(10) })

    await vi.waitFor(() => expect(shown.at(-1)).toBe('Next: Eduarto, 14:30'))
  })

  it('does not announce tomorrow at 19:59', async () => {
    const { notifier, shown } = fakeNotifier()
    openApp({ book: await bookWithTomorrow(), notifier, now: at(19, 59) })

    await vi.waitFor(() => expect(shown).not.toEqual([]))
    expect(shown.at(-1)).toBeNull()
  })

  it('announces tomorrow from 20:00', async () => {
    const { notifier, shown } = fakeNotifier()
    openApp({ book: await bookWithTomorrow(), notifier, now: at(20, 0) })

    await vi.waitFor(() => expect(shown.at(-1)).toBe('Next: Arben, nesër 09:00'))
  })
})

describe('notification after changes', () => {
  it('follows booking, renaming and deleting', async () => {
    const { notifier, shown } = fakeNotifier()
    const { user } = openApp({ notifier, now: at(10) })
    await vi.waitFor(() => expect(shown.at(-1)).toBeNull())

    await user.click(slot('14:30'))
    await user.type(screen.getByRole('textbox'), 'Eduarto')
    await user.click(screen.getByRole('button', { name: 'Ruaj' }))
    await vi.waitFor(() => expect(shown.at(-1)).toBe('Next: Eduarto, 14:30'))

    await user.click(slot('14:30'))
    await user.clear(screen.getByRole('textbox'))
    await user.type(screen.getByRole('textbox'), 'Arben')
    await user.click(screen.getByRole('button', { name: 'Ruaj' }))
    await vi.waitFor(() => expect(shown.at(-1)).toBe('Next: Arben, 14:30'))

    await user.click(slot('14:30'))
    await user.click(screen.getByRole('button', { name: 'Fshi' }))
    await user.click(screen.getByRole('button', { name: 'Po, fshije' }))
    await vi.waitFor(() => expect(shown.at(-1)).toBeNull())
  })
})

describe('notification permission', () => {
  const enable = () => screen.queryByRole('button', { name: 'Aktivizo njoftimet' })

  it('asks for permission on a tap, then posts the notification', async () => {
    const book = newBook()
    await book.book('2026-12-22', '14:30', 'Eduarto')
    let permission: NotificationPermission = 'default'
    const shown: (string | null)[] = []
    // Like the real adapter: nothing is shown without permission.
    const notifier: Notifier = {
      permission: () => permission,
      requestPermission: async () => (permission = 'granted'),
      show: async (text) => {
        if (permission === 'granted') shown.push(text)
      },
      badge: async () => {},
    }
    const { user } = openApp({ book, notifier, now: at(10) })
    await screen.findByText('Eduarto')
    expect(shown).toEqual([])

    await user.click(enable()!)

    await vi.waitFor(() => expect(shown).toEqual(['Next: Eduarto, 14:30']))
    expect(enable()).not.toBeInTheDocument()
  })

  it.each(['granted', 'denied', 'unsupported'] as const)('has no button when permission is %s', (permission) => {
    openApp({ notifier: fakeNotifier(permission).notifier })

    expect(enable()).not.toBeInTheDocument()
  })
})

describe('coming back to the app', () => {
  it('drops the days that passed, moves to today and updates the notification', async () => {
    const book = newBook()
    await book.book('2026-12-22', '09:00', 'Eduarto')
    await book.book('2026-12-23', '14:30', 'Arben')
    const { notifier, shown } = fakeNotifier()
    let now = at(7)
    render(<App book={book} notifier={notifier} now={() => now} />)
    await screen.findByText('Eduarto')

    now = at(10, 0, 23)
    document.dispatchEvent(new Event('visibilitychange'))

    expect(await screen.findByText('Arben')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Sot · E mërkurë, 23 dhjetor')
    await vi.waitFor(() => expect(shown.at(-1)).toBe('Next: Arben, 14:30'))
    expect(await book.appointmentsOn('2026-12-22')).toEqual([])
  })

  it('closes a sheet left open for a day that has passed', async () => {
    let now = at(10)
    render(<App book={newBook()} notifier={fakeNotifier().notifier} now={() => now} />)
    await userEvent.click(slot('14:30'))

    now = at(7, 0, 23)
    document.dispatchEvent(new Event('visibilitychange'))

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('while the app stays open', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('dims a slot once it is finished, without a tap', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    let now = at(10, 59)
    render(<App book={newBook()} notifier={fakeNotifier().notifier} now={() => now} />)
    expect(slot('10:30')).toBeEnabled()

    now = at(11, 0)
    await act(() => vi.advanceTimersByTimeAsync(60_000))

    expect(slot('10:30')).toBeDisabled()
  })
})

describe('a slot that finishes while its sheet is open', () => {
  async function openSheetAt1028(book = newBook()) {
    const time = { now: at(10, 28) }
    render(<App book={book} notifier={fakeNotifier().notifier} now={() => time.now} />)
    const user = userEvent.setup()
    const saved = await book.appointmentsOn('2026-12-22')
    if (saved.length > 0) await screen.findByText(saved[0].name)
    await user.click(slot('10:00'))
    time.now = at(10, 31)
    return { book, user }
  }

  async function bookedAt10() {
    const book = newBook()
    await book.book('2026-12-22', '10:00', 'Eduarto')
    return book
  }

  it('is not booked', async () => {
    const { book, user } = await openSheetAt1028()

    await user.type(screen.getByRole('textbox'), 'Eduarto')
    await user.click(screen.getByRole('button', { name: 'Ruaj' }))

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await book.appointmentsOn('2026-12-22')).toEqual([])
    expect(slot('10:00')).toBeDisabled()
  })

  it('is not renamed', async () => {
    const { book, user } = await openSheetAt1028(await bookedAt10())

    await user.clear(screen.getByRole('textbox'))
    await user.type(screen.getByRole('textbox'), 'Arben')
    await user.click(screen.getByRole('button', { name: 'Ruaj' }))

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await book.appointmentsOn('2026-12-22')).toMatchObject([{ name: 'Eduarto' }])
  })

  it('is not deleted', async () => {
    const { book, user } = await openSheetAt1028(await bookedAt10())

    await user.click(screen.getByRole('button', { name: 'Fshi' }))
    await user.click(screen.getByRole('button', { name: 'Po, fshije' }))

    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await book.appointmentsOn('2026-12-22')).toHaveLength(1)
  })
})

describe('database errors', () => {
  const failure = () => Promise.reject(new Error('database is broken'))
  const loadFailed = 'Të dhënat nuk u ngarkuan. Mbylle dhe hape aplikacionin.'
  const saveFailed = 'Nuk u ruajt. Provo përsëri.'

  async function bookedAt9() {
    const book = newBook()
    await book.book('2026-12-22', '09:00', 'Eduarto')
    return book
  }

  it('still loads the day when deleting old appointments fails', async () => {
    openApp({ book: { ...(await bookedAt9()), purgeBefore: failure } })

    expect(await screen.findByText('Eduarto')).toBeInTheDocument()
  })

  it('says so when the day cannot be loaded', async () => {
    openApp({ book: { ...newBook(), appointmentsOn: failure } })

    expect(await screen.findByRole('alert')).toHaveTextContent(loadFailed)
  })

  it('says so when a booking cannot be saved, and keeps the sheet', async () => {
    const { user } = openApp({ book: { ...newBook(), bookSlots: failure } })

    await user.click(slot('10:30'))
    await user.type(screen.getByRole('textbox'), 'Eduarto')
    await user.click(screen.getByRole('button', { name: 'Ruaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(saveFailed)
    expect(screen.getByRole('textbox')).toHaveValue('Eduarto')
  })

  it('says so when a rename cannot be saved', async () => {
    const { user } = openApp({ book: { ...(await bookedAt9()), rename: failure } })
    await screen.findByText('Eduarto')

    await user.click(slot('09:00'))
    await user.click(screen.getByRole('button', { name: 'Ruaj' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(saveFailed)
  })

  it('says so when a delete fails', async () => {
    const { user } = openApp({ book: { ...(await bookedAt9()), remove: failure } })
    await screen.findByText('Eduarto')

    await user.click(slot('09:00'))
    await user.click(screen.getByRole('button', { name: 'Fshi' }))
    await user.click(screen.getByRole('button', { name: 'Po, fshije' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(saveFailed)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('says so when the customer names cannot be loaded', async () => {
    const { user } = openApp({ book: { ...newBook(), customerNames: failure } })

    await user.click(slot('10:30'))

    expect(await screen.findByRole('alert')).toHaveTextContent(loadFailed)
  })
})

describe('notification while the app stays open', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('announces tomorrow once the clock reaches 20:00', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const book = newBook()
    await book.book('2026-12-23', '09:00', 'Arben')
    const { notifier, shown } = fakeNotifier()
    let now = at(19, 59)
    render(<App book={book} notifier={notifier} now={() => now} />)
    await vi.waitFor(() => expect(shown.at(-1)).toBeNull())

    now = at(20, 0)
    await act(() => vi.advanceTimersByTimeAsync(60_000))

    await vi.waitFor(() => expect(shown.at(-1)).toBe('Next: Arben, nesër 09:00'))
  })
})

describe('the sheet and the keyboard', () => {
  async function openWithEduarto() {
    const book = newBook()
    await book.book('2026-12-22', '09:00', 'Eduarto')
    const app = openApp({ book })
    await screen.findByText('Eduarto')
    await app.user.click(slot('09:00'))
    return app
  }

  it('closes on Escape', async () => {
    const { user } = await openWithEduarto()

    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('focuses Anulo on the delete confirmation, so Enter does not delete', async () => {
    const { book, user } = await openWithEduarto()

    await user.click(screen.getByRole('button', { name: 'Fshi' }))
    expect(screen.getByRole('button', { name: 'Anulo' })).toHaveFocus()
    await user.keyboard('{Enter}')

    expect(screen.queryByText('Ta fshij këtë termin?')).not.toBeInTheDocument()
    expect(await book.appointmentsOn('2026-12-22')).toHaveLength(1)
  })

  it('gives the focus back to the slot when it closes', async () => {
    const { user } = await openWithEduarto()

    await user.click(screen.getByRole('button', { name: 'Anulo' }))

    expect(slot('09:00')).toHaveFocus()
  })
})
