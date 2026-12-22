import Dexie from 'dexie'
import type { EntityTable } from 'dexie'
import type { Appointment, DateKey, Slot } from '../types'

export class SlotTakenError extends Error {}
export class EmptyNameError extends Error {}

export type Book = {
  /** Appointments of one day, sorted by slot. */
  appointmentsOn(date: DateKey): Promise<Appointment[]>
  /** Books a slot. Trims the name. Throws EmptyNameError for a blank name, SlotTakenError if the slot already has an appointment. Remembers the customer name. */
  book(date: DateKey, slot: Slot, name: string): Promise<Appointment>
  /** Books every slot under one name, all or nothing, with the same rules as `book`. Returns the appointments in the order of `slots`. */
  bookSlots(date: DateKey, slots: Slot[], name: string): Promise<Appointment[]>
  /** Changes the name of an appointment (same trim/blank rule). Remembers the new customer name. */
  rename(id: number, name: string): Promise<void>
  remove(id: number): Promise<void>
  /** Deletes every appointment dated before `date`. Customer names stay. */
  purgeBefore(date: DateKey): Promise<void>
  /** Every remembered customer name, each once. */
  customerNames(): Promise<string[]>
}

/** `key` is the lower-cased name, so capitals do not make a second customer. */
type Customer = { key: string; name: string }

type Database = Dexie & {
  appointments: EntityTable<Appointment, 'id'>
  customers: EntityTable<Customer, 'key'>
}

function cleanName(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) throw new EmptyNameError()
  return trimmed
}

export function createBook(dbName = 'station-sallon'): Book {
  const db = new Dexie(dbName) as Database
  db.version(1).stores({
    appointments: '++id, date, &[date+slot]',
    customers: 'key',
  })

  /** Only inside `write`, so the name is kept exactly when the appointment is. */
  async function remember(name: string) {
    const key = name.toLowerCase()
    if (!(await db.customers.get(key))) await db.customers.add({ key, name })
  }

  /** One transaction over both tables: all of it happens, or none of it. */
  const write = <T>(work: () => Promise<T>) => db.transaction('rw', db.appointments, db.customers, work)

  const book: Book = {
    appointmentsOn(date) {
      return db.appointments.where('date').equals(date).sortBy('slot')
    },
    async book(date, slot, name) {
      const [booked] = await book.bookSlots(date, [slot], name)
      return booked
    },
    async bookSlots(date, slots, name) {
      name = cleanName(name)
      return write(async () => {
        const booked: Appointment[] = []
        for (const slot of slots) booked.push({ id: await db.appointments.add({ date, slot, name }), date, slot, name })
        await remember(name)
        return booked
      }).catch((error: unknown) => {
        if (error instanceof Dexie.DexieError && error.name === 'ConstraintError') throw new SlotTakenError()
        throw error
      })
    },
    async rename(id, name) {
      const newName = cleanName(name)
      await write(async () => {
        await db.appointments.update(id, { name: newName })
        await remember(newName)
      })
    },
    async remove(id) {
      await db.appointments.delete(id)
    },
    async purgeBefore(date) {
      await db.appointments.where('date').below(date).delete()
    },
    async customerNames() {
      return (await db.customers.toArray()).map((customer) => customer.name)
    },
  }
  return book
}
