import { describe, expect, test } from 'vitest'
import {
  addDays,
  hasSlotEnded,
  hasSlotStarted,
  nextAppointment,
  remainingToday,
  notificationText,
  SLOTS,
  suggestNames,
  toDateKey,
} from './schedule'

describe('SLOTS', () => {
  test('has 32 half-hour slots from 08:00 to 23:30', () => {
    expect(SLOTS).toHaveLength(32)
    expect(SLOTS.slice(0, 4)).toEqual(['08:00', '08:30', '09:00', '09:30'])
    expect(SLOTS.slice(-2)).toEqual(['23:00', '23:30'])
  })
})

describe('toDateKey', () => {
  test('gives the local date, just after midnight and just before it', () => {
    expect(toDateKey(new Date(2026, 0, 5, 0, 0))).toBe('2026-01-05')
    expect(toDateKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
  })
})

describe('addDays', () => {
  test('crosses month and year ends', () => {
    expect(addDays('2026-12-22', 1)).toBe('2026-12-23')
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
  })

  test('counts whole days across DST changes', () => {
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29')
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30')
    expect(addDays('2026-10-24', 2)).toBe('2026-10-26')
  })
})

describe('hasSlotStarted', () => {
  test('is true from the exact start time of the slot', () => {
    expect(hasSlotStarted('2026-12-22', '14:30', new Date(2026, 11, 22, 14, 29, 59))).toBe(false)
    expect(hasSlotStarted('2026-12-22', '14:30', new Date(2026, 11, 22, 14, 30))).toBe(true)
    expect(hasSlotStarted('2026-12-22', '14:30', new Date(2026, 11, 22, 14, 31))).toBe(true)
  })

  test('is true for past dates and false for future dates', () => {
    expect(hasSlotStarted('2026-12-21', '23:30', new Date(2026, 11, 22, 8, 0))).toBe(true)
    expect(hasSlotStarted('2026-12-23', '08:00', new Date(2026, 11, 22, 23, 59))).toBe(false)
  })
})

describe('nextAppointment', () => {
  test('gives the earliest appointment today that has not started', () => {
    const appointments = [
      { id: 1, date: '2026-12-23', slot: '08:00', name: 'Nesër' },
      { id: 2, date: '2026-12-22', slot: '16:00', name: 'Arben' },
      { id: 3, date: '2026-12-22', slot: '14:30', name: 'Eduarto' },
      { id: 4, date: '2026-12-22', slot: '09:00', name: 'Ilir' },
      { id: 5, date: '2026-12-21', slot: '18:00', name: 'Dje' },
    ]
    expect(nextAppointment(appointments, new Date(2026, 11, 22, 12, 0))).toEqual(
      { id: 3, date: '2026-12-22', slot: '14:30', name: 'Eduarto' },
    )
  })

  const evening = [
    { id: 1, date: '2026-12-23', slot: '10:00', name: 'Arben' },
    { id: 2, date: '2026-12-23', slot: '09:00', name: 'Eduarto' },
  ]

  test('before 20:00 with nothing left today gives null, not tomorrow', () => {
    expect(nextAppointment(evening, new Date(2026, 11, 22, 19, 59))).toBeNull()
  })

  test('from 20:00 with nothing left today gives the first of tomorrow', () => {
    expect(nextAppointment(evening, new Date(2026, 11, 22, 20, 0))).toEqual(
      { id: 2, date: '2026-12-23', slot: '09:00', name: 'Eduarto' },
    )
  })

  test('from 20:00 prefers an appointment still to come today, up to 23:30', () => {
    const late = [...evening, { id: 3, date: '2026-12-22', slot: '23:30', name: 'Ilir' }]
    expect(nextAppointment(late, new Date(2026, 11, 22, 23, 29))).toEqual(
      { id: 3, date: '2026-12-22', slot: '23:30', name: 'Ilir' },
    )
    expect(nextAppointment(late, new Date(2026, 11, 22, 23, 30))?.name).toBe('Eduarto')
  })

  test('skips an appointment that starts exactly now', () => {
    const two = [
      { id: 1, date: '2026-12-22', slot: '14:30', name: 'Ilir' },
      { id: 2, date: '2026-12-22', slot: '15:00', name: 'Arben' },
    ]
    expect(nextAppointment(two, new Date(2026, 11, 22, 14, 30))?.name).toBe('Arben')
  })

  test('finds tomorrow across a year end and never looks further', () => {
    const appointments = [
      { id: 1, date: '2027-01-02', slot: '08:00', name: 'Arben' },
      { id: 2, date: '2027-01-01', slot: '08:00', name: 'Eduarto' },
    ]
    expect(nextAppointment(appointments, new Date(2026, 11, 31, 21, 0))?.name).toBe('Eduarto')
    expect(nextAppointment(appointments.slice(0, 1), new Date(2026, 11, 31, 21, 0))).toBeNull()
  })
})

describe('notificationText', () => {
  test('shows name and time for an appointment today', () => {
    const appointment = { id: 1, date: '2026-12-22', slot: '14:30', name: 'Eduarto' }
    expect(notificationText(appointment, new Date(2026, 11, 22, 12, 0))).toBe('Next: Eduarto, 14:30')
  })

  test('says nesër for an appointment tomorrow', () => {
    const appointment = { id: 1, date: '2027-01-01', slot: '09:00', name: 'Eduarto' }
    expect(notificationText(appointment, new Date(2026, 11, 31, 21, 0))).toBe(
      'Next: Eduarto, nesër 09:00',
    )
  })
})

describe('suggestNames', () => {
  test('needs at least 3 characters, not counting surrounding spaces', () => {
    expect(suggestNames(['Eduarto'], 'Ed')).toEqual([])
    expect(suggestNames(['Eduarto'], '  Ed  ')).toEqual([])
    expect(suggestNames(['Eduarto'], 'Edu')).toEqual(['Eduarto'])
  })

  test('matches the start of any word, not the middle of one', () => {
    const names = ['Eduarto Shurdha', 'Arben']
    expect(suggestNames(names, 'Shu')).toEqual(['Eduarto Shurdha'])
    expect(suggestNames(names, 'uar')).toEqual([])
    expect(suggestNames(names, 'Eduarto Shu')).toEqual(['Eduarto Shurdha'])
  })

  test('ignores capitals and accents on both sides', () => {
    const names = ['Eduarto', 'Çelik', 'Gëzim']
    expect(suggestNames(names, 'edu')).toEqual(['Eduarto'])
    expect(suggestNames(names, 'cel')).toEqual(['Çelik'])
    expect(suggestNames(names, 'GEZ')).toEqual(['Gëzim'])
    expect(suggestNames(names, 'édu')).toEqual(['Eduarto'])
  })

  test('returns at most 5 names, in alphabetical order', () => {
    const names = ['Arta Gimi', 'Arta Feri', 'Arta Cani', 'Arta Elezi', 'Arta Bici', 'Arta Alia']
    expect(suggestNames(names, 'art')).toEqual([
      'Arta Alia', 'Arta Bici', 'Arta Cani', 'Arta Elezi', 'Arta Feri',
    ])
  })
})

describe('hasSlotEnded', () => {
  const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute)

  test('is true once the 30 minutes are over', () => {
    expect(hasSlotEnded('2026-12-22', '10:00', at(22, 9, 59))).toBe(false)
    expect(hasSlotEnded('2026-12-22', '10:00', at(22, 10, 29))).toBe(false)
    expect(hasSlotEnded('2026-12-22', '10:00', at(22, 10, 30))).toBe(true)
  })

  test('ends the 23:30 slot at midnight', () => {
    expect(hasSlotEnded('2026-12-22', '23:30', at(22, 23, 59))).toBe(false)
    expect(hasSlotEnded('2026-12-22', '23:30', at(23, 0, 0))).toBe(true)
  })

  test('is true for past dates and false for future ones', () => {
    expect(hasSlotEnded('2026-12-21', '23:30', at(22, 7, 0))).toBe(true)
    expect(hasSlotEnded('2026-12-23', '08:00', at(22, 23, 59))).toBe(false)
  })
})

describe('remainingToday', () => {
  const noon = new Date(2026, 11, 22, 12, 0)

  test('counts today\'s appointments that have not started', () => {
    const appointments = [
      { id: 1, date: '2026-12-22', slot: '09:00', name: 'Ilir' },
      { id: 2, date: '2026-12-22', slot: '12:00', name: 'Besa' },
      { id: 3, date: '2026-12-22', slot: '14:30', name: 'Eduarto' },
      { id: 4, date: '2026-12-22', slot: '16:00', name: 'Arben' },
      { id: 5, date: '2026-12-23', slot: '09:00', name: 'Nesër' },
    ]
    expect(remainingToday(appointments, noon)).toBe(2)
  })

  test('counts one customer booked on consecutive slots once', () => {
    const appointments = [
      { id: 1, date: '2026-12-22', slot: '14:00', name: 'Eduarto' },
      { id: 2, date: '2026-12-22', slot: '14:30', name: 'Eduarto' },
      { id: 3, date: '2026-12-22', slot: '15:00', name: 'Eduarto' },
      { id: 4, date: '2026-12-22', slot: '15:30', name: 'Arben' },
      { id: 5, date: '2026-12-22', slot: '17:00', name: 'Eduarto' },
    ]
    expect(remainingToday(appointments, noon)).toBe(3)
  })

  test('does not count the rest of a block that is already under way', () => {
    const appointments = [
      { id: 1, date: '2026-12-22', slot: '11:30', name: 'Eduarto' },
      { id: 2, date: '2026-12-22', slot: '12:00', name: 'Eduarto' },
      { id: 3, date: '2026-12-22', slot: '12:30', name: 'Eduarto' },
      { id: 4, date: '2026-12-22', slot: '13:00', name: 'Arben' },
    ]
    expect(remainingToday(appointments, noon)).toBe(1)
  })
})
