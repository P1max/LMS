import React from 'react';
import { Link } from 'react-router-dom';
import { canOpenMeetingJournal, clock } from './week.js';

export default function DaySchedule({ cards, account, filtered, onSelect }) {
  return <section className="day-schedule" aria-label="Список занятий на день">
    {!cards.length && <p>{filtered ? 'На эту дату нет занятий по выбранным фильтрам.' : 'На эту дату занятий нет.'}</p>}
    {!!cards.length && <ul>{cards.map(({ meeting, from, continuation }) => (
      <li key={meeting.id} data-audience={meeting.subgroup ?? 'all'} data-cancelled={Boolean(meeting.cancelledAt)}>
        <div className="day-schedule-time">
          {continuation ? <span>Продолжение</span> : <time dateTime={meeting.startsAt}>{clock(from)}</time>}
          {meeting.cancelledAt && <span className="meeting-cancelled">Отменена</span>}
        </div>
        <div className="day-schedule-info">
          <h2>{meeting.title}</h2>
          <p>{meeting.courseTitle}{meeting.groupName && ` · ${meeting.groupName}`}{meeting.subgroup && ` · подгруппа ${meeting.subgroup}`}</p>
          <p>{meeting.room} · {meeting.durationMinutes} мин.</p>
        </div>
        <div className="meeting-actions">
          <button type="button" className="studio-outline" aria-label={`Подробнее о паре «${meeting.title}»`}
            onClick={() => onSelect(meeting)}>Подробнее</button>
          {canOpenMeetingJournal(account, meeting) && <Link className="studio-outline"
            aria-label={`Открыть журнал пары «${meeting.title}»`} to={`/journal/${meeting.id}`}>Журнал пары</Link>}
        </div>
      </li>
    ))}</ul>}
  </section>;
}
