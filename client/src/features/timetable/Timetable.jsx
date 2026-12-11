import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useResource } from '../../shared/useResource.js';
import { campusInputDate } from '../facilities/time.js';
import DaySchedule from './DaySchedule.jsx';
import MeetingDialog from './MeetingDialog.jsx';
import { addDays, clock, dateFromDay, layoutWeek, nearestPair, pairMinutes, pairStarts, weekAnchor } from './week.js';
import './timetable.css';

const dayName = new Intl.DateTimeFormat('ru', { weekday: 'long', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const catalogFilters = [
  ['groupId', 'Группа', 'groupName'],
  ['teacherId', 'Преподаватель', 'teacherName'],
  ['roomId', 'Аудитория', 'room'],
];
const pixelsPerMinute = 1.35;
const noMeetings = [];

export default function Timetable({ account }) {
  const [params, setParams] = useSearchParams();
  const date = params.get('week');
  const dayView = params.get('view') === 'day';
  const highlight = params.get('highlight');
  const anchor = weekAnchor(date);
  const [revision, setRevision] = useState(0);
  const [filters, setFilters] = useState({});
  const [selection, setSelection] = useState(null);
  const [notice, setNotice] = useState('');
  const drag = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [target, setTarget] = useState(null);
  const admin = account.role === 'admin';
  const { data, loading, error } = useResource(anchor ? `/journal/schedule/week?week=${encodeURIComponent(anchor)}` : '/journal/schedule/week',
    revision, `${account.id}:${account.role}:${account.groupId}:${account.subgroup}`, { keep: true });

  const week = data?.week;
  const zone = data?.zone;
  const holidays = new Map((data?.holidays || []).map(({ date, name }) => [date, name]));
  const days = useMemo(() => week ? Array.from({ length: 7 }, (_, index) => addDays(week, index)) : [], [week]);
  const meetings = data?.meetings ?? noMeetings;
  const matching = useMemo(() => meetings.filter((meeting) =>
    catalogFilters.every(([key]) => !filters[key]?.value || String(meeting[key]) === filters[key].value) &&
    (!filters.subgroup || meeting.subgroup === null || String(meeting.subgroup) === filters.subgroup)), [meetings, filters]);
  const columns = useMemo(() => zone ? layoutWeek(days, matching, zone) : [], [days, matching, zone]);
  const cards = columns.flatMap((column) => column.cards);
  const firstHour = Math.min(8, ...cards.map((card) => Math.floor(card.from / 60)));
  const lastHour = Math.max(admin ? 22 : 19, ...cards.map((card) => Math.ceil(card.visualEnd / 60)));
  const firstMinute = firstHour * 60;
  const height = (lastHour - firstHour) * 60 * pixelsPerMinute;
  const firstDay = days[0];
  const lastDay = days[6];
  const selectedDay = days.includes(date) ? date : days.includes(data?.today) ? data.today : firstDay;
  const dayCards = dayView ? columns.find(({ day }) => day === selectedDay)?.cards ?? [] : [];
  const visibleMeetings = dayView ? dayCards.map(({ meeting }) => meeting) : matching;
  const activeFilters = Object.values(filters).some(Boolean);
  const cancelled = visibleMeetings.filter((meeting) => meeting.cancelledAt).length;
  const pageStart = dayView ? selectedDay : firstDay;
  const step = dayView ? 1 : 7;

  // Переход из брони: прокрутить к нужной паре, она подсвечена.
  useEffect(() => {
    if (highlight && data) document.querySelector('.week-card-highlight')?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  }, [highlight, data]);

  function navigate(day, showDay = dayView) {
    const next = new URLSearchParams();
    if (day) next.set('week', day);
    if (showDay) next.set('view', 'day');
    setParams(next);
  }

  function dragStart(event, meeting) {
    drag.current = { meeting, offset: event.clientY - event.currentTarget.getBoundingClientRect().top };
    event.dataTransfer.setData('text/plain', String(meeting.id));
    event.dataTransfer.effectAllowed = 'move';
    setDragging(true);
  }

  function dropTime(event) {
    const offset = (event.clientY - event.currentTarget.getBoundingClientRect().top - drag.current.offset) / pixelsPerMinute;
    return nearestPair(firstMinute + offset);
  }

  function dragOver(event, day) {
    if (!drag.current) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const minute = dropTime(event);
    setTarget((previous) => previous?.day === day && previous.minute === minute ? previous : { day, minute });
  }

  function dragEnd() {
    drag.current = null;
    setDragging(false);
    setTarget(null);
  }

  function drop(event, day) {
    if (!drag.current) return;
    event.preventDefault();
    const { meeting } = drag.current;
    const destination = `${day}T${clock(dropTime(event))}`;
    dragEnd();
    if (destination !== campusInputDate(meeting.startsAt, data.zone)) setSelection({ meeting, destination });
  }

  function moved(result, meeting) {
    setSelection(null);
    setNotice(`Пара «${meeting.title}» перенесена.`);
    const newDay = campusInputDate(result.startsAt, data.zone).slice(0, 10);
    if (!days.includes(newDay) || (dayView && newDay !== selectedDay)) navigate(newDay);
    setRevision((value) => value + 1);
  }

  const filterControls = <div className="week-filters">
    {catalogFilters.map(([key, label, title]) => {
      const options = new Map(meetings.filter((meeting) => meeting[key]).map((meeting) => [String(meeting[key]), meeting[title]]));
      const chosen = filters[key];
      if (chosen?.value && !options.has(chosen.value)) options.set(chosen.value, chosen.label);
      // Свою группу студенту и себя преподавателю выбирать незачем: такие фильтры скрыты.
      if ((key === 'groupId' && account.role === 'student') || (key === 'teacherId' && account.role === 'teacher')) return null;
      return <label key={key}><span id={`week-filter-${key}`}>{label}</span><select name={key} aria-labelledby={`week-filter-${key}`} value={chosen?.value || ''} onChange={(event) => {
        const value = event.target.value;
        setFilters((previous) => ({ ...previous, [key]: value ? { value, label: options.get(value) } : null }));
      }}>
        <option value="">Все</option>
        {Array.from(options).sort((a, b) => a[1].localeCompare(b[1], 'ru')).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>;
    })}
    {account.role !== 'student' && <label><span id="week-filter-subgroup">Подгруппа</span><select name="subgroup" aria-labelledby="week-filter-subgroup" value={filters.subgroup || ''} onChange={(event) => setFilters((previous) => ({ ...previous, subgroup: event.target.value }))}>
      <option value="">Все</option><option value="1">Первая и общие пары</option><option value="2">Вторая и общие пары</option>
    </select></label>}
    {activeFilters && <button className="studio-outline" type="button" onClick={() => setFilters({})}>Сбросить</button>}
  </div>;

  return <main className="studio-container week-view">
    <header className="week-top">
      <div className="week-title">
        <h1>{dayView ? 'Расписание на день' : 'Расписание на неделю'}</h1>
        {week && <p className="week-period">{dayView
          ? longDate.format(dateFromDay(selectedDay)) : longDate.formatRange(dateFromDay(firstDay), dateFromDay(lastDay))}</p>}
        {data?.studyWeek && <p className="week-study"><strong>{data.studyWeek}-я учебная неделя</strong> из 4 · {data.termName}</p>}
      </div>
      <div className="week-hero-actions">
        {week && <span className="week-zone">{data.zone}</span>}
        {account.role === 'student' ? <Link className="week-secondary" to="/schedule">Список и оценки <span aria-hidden="true">↗</span></Link>
          : <Link className="week-secondary" to="/journal">Журнал занятий <span aria-hidden="true">↗</span></Link>}
      </div>
    </header>
    <section className="week-controls" aria-label="Навигация и фильтры">
      <div className="schedule-modes" role="group" aria-label="Вид расписания">
        <button type="button" className="studio-outline" aria-pressed={!dayView} onClick={() => {
          if (dayView) navigate(date, false);
        }}>Неделя</button>
        <button type="button" className="studio-outline" aria-pressed={dayView} onClick={() => {
          if (!dayView) navigate(date, true);
        }}>День</button>
      </div>
      <div className="week-navigation">
        <div className="week-pages">
          <button type="button" className="studio-outline" aria-label={dayView ? 'Предыдущий день' : 'Предыдущая неделя'}
            disabled={!pageStart || addDays(pageStart, -step) < '1900-01-01'} onClick={() => navigate(addDays(pageStart, -step))}>←</button>
          <button type="button" className="studio-outline" onClick={() => navigate(null)}>Сегодня</button>
          <button type="button" className="studio-outline" aria-label={dayView ? 'Следующий день' : 'Следующая неделя'}
            disabled={!pageStart || addDays(pageStart, step) > '9998-12-31'} onClick={() => navigate(addDays(pageStart, step))}>→</button>
        </div>
        {admin && !dayView && <p className="week-move-hint">Перетащите пару — она встанет на начало ближайшей пары по звонкам. Любое время — в карточке.</p>}
        <label>Перейти к дате<input aria-label="Перейти к дате" type="date" name="week" min="1900-01-01" max="9998-12-31"
          value={(dayView ? selectedDay : week) || date || ''} onChange={(event) => { if (event.target.value && event.target.validity.valid) navigate(event.target.value); }} /></label>
      </div>
      {dayView ? <details className="day-filters">
        <summary>{activeFilters ? 'Фильтры применены' : 'Фильтры'}</summary>
        {filterControls}
      </details> : filterControls}
    </section>
    {notice && <p role="status" className="week-check-result week-notice">{notice}</p>}
    {loading && !data && <p role="status">Загружаем расписание…</p>}
    {error && <p role="alert" className="studio-error">{error}</p>}
    {data && <>
      <div className="week-summary">
        <p aria-busy={loading || undefined}><strong>{visibleMeetings.length - cancelled}</strong> запланировано{cancelled > 0 && <> <span aria-hidden="true">·</span> {cancelled} отменено</>}</p>
        {!dayView && <div className="week-key" aria-label="Обозначения">
          <span data-audience="all">Общие пары</span><span data-audience="1">Подгруппа 1</span><span data-audience="2">Подгруппа 2</span>
        </div>}
      </div>
      {dayView && holidays.has(selectedDay) && <p className="week-holiday-banner">Праздник: {holidays.get(selectedDay)}</p>}
      {dayView ? <DaySchedule cards={dayCards} account={account} filtered={activeFilters}
        onSelect={(meeting) => setSelection({ meeting })} /> : <div className="week-scroll" role="region" aria-label="Недельная сетка расписания" tabIndex={0}>
        <div className={`week-grid${dragging ? ' week-dragging' : ''}`}
          style={{
            gridTemplateColumns: `4rem ${columns.map(({ lanes }) => `minmax(${lanes * 9.75}rem, ${lanes}fr)`).join(' ')}`,
            minWidth: `${4 + columns.reduce((total, { lanes }) => total + lanes * 9.75, 0)}rem`,
          }}>
          <div className="week-grid-corner">Время</div>
          {columns.map(({ day }, index) => <div key={day}
            className={`week-day-heading${day === data.today ? ' week-current' : ''}`} data-weekend={index >= 5 || holidays.has(day) || undefined}
            aria-current={day === data.today ? 'date' : undefined}>
            <span>{dayName.format(dateFromDay(day))}</span><time dateTime={day}>{shortDate.format(dateFromDay(day))}</time>
            {holidays.has(day) && <small className="week-holiday" title={holidays.get(day)}>{holidays.get(day)}</small>}
          </div>)}
          <div className="week-axis" aria-hidden="true" style={{ height }}>
            {pairStarts.filter((start) => start + pairMinutes <= lastHour * 60).map((start) =>
              <span key={start} style={{ top: (start - firstMinute) * pixelsPerMinute }}>{clock(start)}</span>)}
          </div>
          {columns.map(({ day, cards: lessons, lanes }, index) => <section className="week-day" key={day}
            data-weekend={index >= 5 || undefined}
            aria-label={longDate.format(dateFromDay(day))} style={{ height, '--week-hour': `${60 * pixelsPerMinute}px` }}
            onDragOver={(event) => dragOver(event, day)} onDrop={(event) => drop(event, day)}>
            {pairStarts.map((start) => <i key={start} className="week-slot" aria-hidden="true" style={{ top: (start - firstMinute) * pixelsPerMinute }} />)}
            {!lessons.length && <p className="week-free">{holidays.has(day) ? 'Праздник' : activeFilters ? 'Нет совпадений' : 'Нет пар'}</p>}
            {lessons.map(({ meeting, from, visualEnd, lane, continuation }) => {
              const time = campusInputDate(meeting.startsAt, data.zone).slice(11);
              const movable = admin && !meeting.cancelledAt && !continuation;
              return <button type="button" key={meeting.id} draggable={movable}
                className={`week-card${meeting.cancelledAt ? ' week-card-cancelled' : ''}${String(meeting.id) === highlight ? ' week-card-highlight' : ''}`} data-audience={meeting.subgroup ?? 'all'}
                aria-label={`${meeting.title}, ${continuation ? 'продолжение' : time}, ${meeting.room}${meeting.cancelledAt ? ', отменена' : ''}`}
                onClick={() => setSelection({ meeting })} onDragStart={movable ? (event) => dragStart(event, meeting) : undefined}
                onDragEnd={movable ? dragEnd : undefined}
                style={{ top: (from - firstMinute) * pixelsPerMinute, height: (visualEnd - from) * pixelsPerMinute,
                  left: `calc(${100 * lane / lanes}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }}>
                <span>{continuation ? 'Продолжение' : time}{meeting.cancelledAt && ' · отменена'}</span>
                <strong>{meeting.title}</strong>
                <small>{meeting.groupName}{meeting.subgroup && ` · п/г ${meeting.subgroup}`}</small>
                <small>{meeting.room}</small>
              </button>;
            })}
            {target?.day === day && <span className="week-drop" style={{ top: (target.minute - firstMinute) * pixelsPerMinute }}>{clock(target.minute)}</span>}
          </section>)}
        </div>
      </div>}
    </>}
    {selection && data && <MeetingDialog selection={selection} account={account} zone={data.zone}
      onClose={() => setSelection(null)} onMoved={moved} />}
  </main>;
}
