import { describe, expect, it } from 'vitest'
import { createBook, EmptyNameError, SlotTakenError } from './book'

const freshBook = () => createBook(crypto.randomUUID())

describe('appointment book', () => {
  it('lists a booked appointment on its day', async () => {
    const book = freshBook()

    const booked = await book.book('2026-12-22', '14:30', 'Eduarto')

    expect(booked).toEqual({ id: expect.any(Number), date: '2026-12-22', slot: '14:30', name: 'Eduarto' })
    expect(await book.appointmentsOn('2026-12-22')).toEqual([booked])
  })

  it('sorts a day by slot and leaves out other days', async () => {
    const book = freshBook()
    await book.book('2026-12-22', '16:00', 'Arben')
    await book.book('2026-12-23', '08:00', 'Besnik')
    await book.book('2026-12-22', '09:30', 'Dritan')

    const day = await book.appointmentsOn('2026-12-22')

    expect(day.map((a) => [a.slot, a.name])).toEqual([
      ['09:30', 'Dritan'],
      ['16:00', 'Arben'],
    ])
  })

  it('trims the name', async () => {
    const book = freshBook()

    await book.book('2026-12-22', '10:00', '  Eduarto  ')

    expect((await book.appointmentsOn('2026-12-22'))[0].name).toBe('Eduarto')
  })

  it('refuses a blank name', async () => {
    const book = freshBook()

    await expect(book.book('2026-12-22', '10:00', '   ')).rejects.toThrow(EmptyNameError)
    expect(await book.appointmentsOn('2026-12-22')).toEqual([])
  })

  it('refuses a second booking for a taken slot', async () => {
    const book = freshBook()
    await book.book('2026-12-22', '10:00', 'Arben')

    await expect(book.book('2026-12-22', '10:00', 'Besnik')).rejects.toThrow(SlotTakenError)
    expect((await book.appointmentsOn('2026-12-22')).map((a) => a.name)).toEqual(['Arben'])
  })

  it('lets only one of two simultaneous bookings of a slot succeed', async () => {
    const book = freshBook()

    const results = await Promise.allSettled([
      book.book('2026-12-22', '10:00', 'Arben'),
      book.book('2026-12-22', '10:00', 'Besnik'),
    ])

    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected'])
    expect(results.find((r) => r.status === 'rejected')?.reason).toBeInstanceOf(SlotTakenError)
    expect(await book.appointmentsOn('2026-12-22')).toHaveLength(1)
  })

  it('renames an appointment, trimming the new name', async () => {
    const book = freshBook()
    const booked = await book.book('2026-12-22', '10:00', 'Arben')

    await book.rename(booked.id, '  Besnik ')

    expect(await book.appointmentsOn('2026-12-22')).toEqual([{ ...booked, name: 'Besnik' }])
  })

  it('refuses to rename to a blank name', async () => {
    const book = freshBook()
    const booked = await book.book('2026-12-22', '10:00', 'Arben')

    await expect(book.rename(booked.id, '  ')).rejects.toThrow(EmptyNameError)
    expect(await book.appointmentsOn('2026-12-22')).toEqual([booked])
  })

  it('removes an appointment and frees its slot', async () => {
    const book = freshBook()
    const booked = await book.book('2026-12-22', '10:00', 'Arben')

    await book.remove(booked.id)

    expect(await book.appointmentsOn('2026-12-22')).toEqual([])
    await book.book('2026-12-22', '10:00', 'Besnik')
    expect((await book.appointmentsOn('2026-12-22')).map((a) => a.name)).toEqual(['Besnik'])
  })

  it('purges appointments dated before the given date only', async () => {
    const book = freshBook()
    await book.book('2025-12-31', '10:00', 'Arben')
    await book.book('2026-12-21', '23:30', 'Besnik')
    await book.book('2026-12-22', '08:00', 'Dritan')
    await book.book('2026-12-23', '08:00', 'Eduarto')

    await book.purgeBefore('2026-12-22')

    expect(await book.appointmentsOn('2025-12-31')).toEqual([])
    expect(await book.appointmentsOn('2026-12-21')).toEqual([])
    expect(await book.appointmentsOn('2026-12-22')).toHaveLength(1)
    expect(await book.appointmentsOn('2026-12-23')).toHaveLength(1)
  })

  it('remembers customer names after their appointments are gone', async () => {
    const book = freshBook()
    const booked = await book.book('2026-12-23', '10:00', ' Arben ')
    await book.book('2026-12-21', '10:00', 'Besnik')

    await book.remove(booked.id)
    await book.purgeBefore('2026-12-22')

    expect((await book.customerNames()).sort()).toEqual(['Arben', 'Besnik'])
  })

  it('stores a name once when only the capitals differ, keeping the first spelling', async () => {
    const book = freshBook()

    await book.book('2026-12-22', '10:00', 'Eduarto')
    await book.book('2026-12-22', '10:30', 'eduarto')
    await book.book('2026-12-22', '11:00', 'EDUARTO')

    expect(await book.customerNames()).toEqual(['Eduarto'])
  })

  it('remembers the new name after a rename', async () => {
    const book = freshBook()
    const booked = await book.book('2026-12-22', '10:00', 'Arben')

    await book.rename(booked.id, 'Besnik')

    expect((await book.customerNames()).sort()).toEqual(['Arben', 'Besnik'])
  })

  it('does not remember the name of a refused booking', async () => {
    const book = freshBook()
    await book.book('2026-12-22', '10:00', 'Arben')

    await expect(book.book('2026-12-22', '10:00', 'Besnik')).rejects.toThrow(SlotTakenError)

    expect(await book.customerNames()).toEqual(['Arben'])
  })

  it('keeps appointments and names when the book is opened again', async () => {
    const dbName = crypto.randomUUID()
    await createBook(dbName).book('2026-12-22', '10:00', 'Arben')

    const reopened = createBook(dbName)

    expect((await reopened.appointmentsOn('2026-12-22')).map((a) => a.name)).toEqual(['Arben'])
    expect(await reopened.customerNames()).toEqual(['Arben'])
  })

  it('books several slots under one name, returned in slot order', async () => {
    const book = freshBook()

    const booked = await book.bookSlots('2026-12-22', ['10:00', '10:30'], '  Eduarto ')

    expect(booked).toEqual([
      { id: expect.any(Number), date: '2026-12-22', slot: '10:00', name: 'Eduarto' },
      { id: expect.any(Number), date: '2026-12-22', slot: '10:30', name: 'Eduarto' },
    ])
    expect(await book.appointmentsOn('2026-12-22')).toEqual(booked)
    expect(await book.customerNames()).toEqual(['Eduarto'])
  })

  it('books none of the slots when one of them is taken', async () => {
    const book = freshBook()
    await book.book('2026-12-22', '10:30', 'Arben')

    await expect(book.bookSlots('2026-12-22', ['10:00', '10:30'], 'Besnik')).rejects.toThrow(SlotTakenError)

    expect((await book.appointmentsOn('2026-12-22')).map((a) => [a.slot, a.name])).toEqual([['10:30', 'Arben']])
    expect(await book.customerNames()).toEqual(['Arben'])
  })
})
