import { addDays } from '../schedule/schedule'
import { texts } from '../texts'
import type { DateKey } from '../types'
import { toDate, weekdayIndex } from './dates'

type Props = {
  today: DateKey
  selected: DateKey
  onSelect(date: DateKey): void
}

/** Seven days, in blocks counted from today: the one that holds the selected day. */
export default function WeekStrip({ today, selected, onSelect }: Props) {
  let start = today
  while (addDays(start, 7) <= selected) start = addDays(start, 7)

  return (
    <nav className="week">
      {Array.from({ length: 7 }, (_, i) => addDays(start, i)).map((date) => (
        <button
          type="button"
          key={date}
          aria-current={date === selected ? 'date' : undefined}
          onClick={() => onSelect(date)}
        >
          <span className="weekday">{texts.weekdaysShort[weekdayIndex(date)]}</span>{' '}
          <span className="daynum">{toDate(date).getDate()}</span>
        </button>
      ))}
    </nav>
  )
}
