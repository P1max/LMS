import React, { useEffect, useRef, useState } from 'react';
import { getApiError, saveData } from '../../shared/api.js';

const base = '/journal/planning';
const labels = { ready: 'Добавится', conflict: 'Пересечение', skipped: 'Пропуск', existing: 'Уже есть', invalid: 'Ошибка' };
const localeDate = new Intl.DateTimeFormat('ru', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const emptyRule = (id) => ({ id, courseId: '', roomId: '', title: '', subgroup: '', startsAt: '', endsOn: '', durationMinutes: '90', frequency: 'cycle', weeks: [1, 2, 3, 4] });

function RuleEditor({ rule, index, term, courses, rooms, edit, remove, busy }) {
  return <fieldset className="planning-rule" disabled={busy}>
    <legend>Правило {index + 1}</legend>
    <label className="planning-wide">Тема пары<input value={rule.title} onChange={(event) => edit('title', event.target.value)} required maxLength={120} /></label>
    <label>Курс правила<select value={rule.courseId} onChange={(event) => edit('courseId', event.target.value)} required>
      <option value="">Выберите курс</option>
      {courses.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
    </select></label>
    <label>Аудитория правила<select value={rule.roomId} onChange={(event) => edit('roomId', event.target.value)} required>
      <option value="">Выберите аудиторию</option>
      {rooms.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
    </select></label>
    {/* Расписание повторяется циклом из четырёх учебных недель; внутри цикла пары могут отличаться. */}
    <fieldset className="planning-wide planning-weeks">
      <legend>Учебные недели цикла</legend>
      {[1, 2, 3, 4].map((week) => <label key={week}><input type="checkbox" checked={rule.weeks.includes(week)}
        onChange={(event) => edit('weeks', event.target.checked ? [...rule.weeks, week].sort() : rule.weeks.filter((item) => item !== week))} />
        {week}-я</label>)}
      <span className="planning-hint">{rule.weeks.length === 4 ? 'каждую неделю' : rule.weeks.length ? `только в ${rule.weeks.join(', ')}-ю неделю цикла` : 'отметьте хотя бы одну'}</span>
    </fieldset>
    <label>Начало первой пары<input type="datetime-local" min={term.startsOn + 'T00:00'} max={term.endsOn + 'T23:59'}
      value={rule.startsAt} onChange={(event) => edit('startsAt', event.target.value)} required /></label>
    <label>Повторять по дату<input type="date" min={rule.startsAt.slice(0, 10) || term.startsOn} max={term.endsOn}
      value={rule.endsOn} onChange={(event) => edit('endsOn', event.target.value)} /></label>
    <label>Длительность, мин<input type="number" min={5} max={480} value={rule.durationMinutes}
      onChange={(event) => edit('durationMinutes', event.target.value)} required /></label>
    <label>Для кого<select value={rule.subgroup} onChange={(event) => edit('subgroup', event.target.value)}>
      <option value="">Вся группа</option><option value="1">Подгруппа 1</option><option value="2">Подгруппа 2</option>
    </select></label>
    {remove && <button type="button" className="studio-outline" onClick={remove}>Убрать правило {index + 1}</button>}
  </fieldset>;
}

function PreviewCalendar({ entries, selected, onSelect }) {
  const monthFormat = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const days = new Map();
  for (const entry of entries) {
    const summary = days.get(entry.day) || { count: 0, issues: 0, skipped: 0 };
    summary.count++;
    summary.issues += Number(['conflict', 'invalid'].includes(entry.status));
    summary.skipped += Number(entry.status === 'skipped');
    days.set(entry.day, summary);
  }
  const months = [...new Set([...days.keys()].map((day) => day.slice(0, 7)))];
  return <div className="planning-months" aria-label="Календарь дат">
    {months.map((month) => {
      const first = new Date(month + '-01T12:00Z');
      const size = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
      const offset = (first.getUTCDay() + 6) % 7;
      return <section className="planning-month" key={month}>
        <h4>{monthFormat.format(first)}</h4>
        <div className="planning-calendar-grid">
          {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((weekday) => <span key={weekday} className="planning-calendar-weekday">{weekday}</span>)}
          {Array.from({ length: offset }, (_, i) => <span key={`empty-${i}`} aria-hidden="true" />)}
          {Array.from({ length: size }, (_, index) => {
            const day = `${month}-${String(index + 1).padStart(2, '0')}`;
            const summary = days.get(day);
            return summary ? <button type="button" key={day} aria-pressed={selected === day}
              aria-label={`${day}, дат: ${summary.count}, пересечений или ошибок: ${summary.issues}, пропусков: ${summary.skipped}`}
              className={`planning-calendar-day ${summary.issues ? 'has-issue' : summary.skipped === summary.count ? 'is-skipped' : 'is-planned'}`}
              onClick={() => onSelect(selected === day ? null : day)}>{index + 1}</button>
              : <span key={day} className="planning-calendar-day">{index + 1}</span>;
          })}
        </div>
      </section>;
    })}
  </div>;
}

function Preview({ report, filter, onFilter, onSave, busy }) {
  const [day, setDay] = useState(null);
  const heading = useRef(null);
  useEffect(() => { heading.current?.scrollIntoView({ block: 'nearest' }); }, []);
  const visible = report.entries.filter((entry) => (!day || entry.day === day) &&
    (filter === 'all' || entry.status === filter || (filter === 'problems' && ['conflict', 'invalid'].includes(entry.status))));
  const blocked = !!(report.summary.conflict || report.summary.invalid);
  return <section ref={heading} className="planning-preview" aria-label="Даты пар">
    <header className="student-panel-heading"><h3>Какие пары появятся</h3>
      <label>Показать<select value={filter} onChange={(event) => { setDay(null); onFilter(event.target.value); }}>
        <option value="all">Все даты</option><option value="problems">Пересечения и ошибки</option>
        <option value="ready">Готовые даты</option><option value="skipped">Пропуски</option>
      </select></label>
    </header>
    <ul className="excel-summary">{Object.entries(report.summary).map(([key, value]) => <li className={`excel-${key}`} data-empty={value === 0 || undefined} key={key}>{labels[key]} <strong>{value}</strong></li>)}</ul>
    {blocked && <p className="studio-error">Исправьте пересечения или время. Добавление заблокировано.</p>}
    {report.holidaysUnavailable && <p className="planning-hint">Сервис праздников сейчас недоступен: государственные праздники не учтены, проверьте даты вручную.</p>}
    {!!report.entries.length && <PreviewCalendar entries={report.entries} selected={day}
      onSelect={(value) => { setDay(value); onFilter('all'); }} />}
    {day && <button type="button" className="studio-outline" onClick={() => setDay(null)}>Показать даты всех дней</button>}
    {!visible.length && <p>Дат по этому фильтру нет.</p>}
    {!!visible.length && <ol className="planning-dates">{visible.map((entry) => (
      <li key={entry.number} className={`planning-date-${entry.status}`}>
        <time dateTime={entry.day}><strong>{localeDate.format(new Date(entry.day + 'T12:00Z'))}</strong><span>{entry.time}</span></time>
        <div><strong>{entry.title}</strong>
          <p>Правило {entry.rule} · {entry.subgroup ? `подгруппа ${entry.subgroup}` : 'вся группа'} · {entry.room} · {entry.durationMinutes} мин.</p>
          {entry.details.map((detail, index) => <p key={index}>{detail}</p>)}
        </div>
        <span className={`planning-state excel-${entry.status}`}>{labels[entry.status]}</span>
      </li>
    ))}</ol>}
    <button className="studio-primary" disabled={busy || blocked || !report.summary.ready} onClick={onSave}>Добавить пары в расписание</button>
  </section>;
}

export default function SeriesBuilder({ term, groups, catalogue, courses, zone, onSaved }) {
  const nextRule = useRef(2);
  const [groupId, setGroupId] = useState('');
  const [name, setName] = useState('');
  const [rules, setRules] = useState([emptyRule(1)]);
  const [report, setReport] = useState(null);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const assigned = new Set(groups.assignments.filter((item) => String(item.groupId) === groupId).map(({ courseId }) => courseId));
  const roomOptions = catalogue.rooms.filter(({ enabled }) => enabled);
  const selectedCourses = courses.filter(({ id }) => assigned.has(id));

  function invalidate() { setReport(null); setFeedback(null); }
  const payload = () => ({
    name, groupId: Number(groupId), termId: term.id,
    rules: rules.map(({ id, ...rule }) => ({ ...rule, courseId: Number(rule.courseId), roomId: Number(rule.roomId), durationMinutes: Number(rule.durationMinutes) })),
  });
  async function run(action) {
    setBusy(true);
    setFeedback(null);
    try { await action(); }
    catch (error) { setFeedback({ error: getApiError(error) }); }
    finally { setBusy(false); }
  }

  return <section className="planning-surface planning-builder">
    <h2>Повторяющиеся пары</h2>
    <p className="planning-hint">Часовой пояс {zone}. Первая неделя семестра — с понедельника недели его начала. Для месячного повтора дата первой пары задаёт номер дня недели в месяце.</p>
    <form onSubmit={(event) => {
      event.preventDefault();
      setReport(null);
      setFilter('all');
      run(async () => setReport(await saveData(base + '/series/preview', payload())));
    }}>
      <div className="planning-rule planning-basics">
        <label>Название<input placeholder="Например, «Лекции по вёрстке, ИС-21»" value={name} maxLength={100} required disabled={busy} onChange={(event) => { setName(event.target.value); invalidate(); }} /></label>
        <label>Группа<select value={groupId} required disabled={busy} onChange={(event) => {
          setGroupId(event.target.value);
          setRules((current) => current.map((rule) => ({ ...rule, courseId: '' })));
          invalidate();
        }}><option value="">Выберите группу</option>
          {groups.groups.map(({ id, name: group }) => <option value={id} key={id}>{group}</option>)}
        </select></label>
      </div>
      {groupId && !selectedCourses.length && <p className="studio-error">Сначала назначьте преподавателя на опубликованный курс группы.</p>}
      {!roomOptions.length && <p className="studio-error">Добавьте действующую аудиторию в справочник.</p>}
      {rules.map((rule, index) => <RuleEditor key={rule.id} rule={rule} index={index} term={term} courses={selectedCourses} rooms={roomOptions}
        busy={busy} edit={(key, value) => {
          setRules((current) => current.map((item) => item.id === rule.id ? { ...item, [key]: value } : item));
          invalidate();
        }} remove={rules.length > 1 ? () => {
          setRules((current) => current.filter(({ id }) => id !== rule.id));
          invalidate();
        } : null} />)}
      <div className="planning-actions">
        <button type="button" className="studio-outline" disabled={busy || rules.length >= 10} onClick={() => {
          const added = emptyRule(nextRule.current++);
          setRules((current) => [...current, added]);
          invalidate();
        }}>Добавить правило</button>
        <button className="studio-primary" disabled={busy || !selectedCourses.length || !roomOptions.length}>Проверить даты</button>
      </div>
    </form>
    {busy && <p role="status">Проверяем расписание…</p>}
    {feedback?.error && <p role="alert" className="studio-error">{feedback.error}</p>}
    {feedback?.message && <p role="status">{feedback.message}</p>}
    {report && <Preview key={report.preview} report={report} filter={filter} onFilter={setFilter} busy={busy} onSave={() => run(async () => {
      const result = await saveData(base + '/series', { ...payload(), preview: report.preview });
      setReport(null);
      setFeedback({ message: `Сохранено пар: ${result.count}` });
      onSaved();
    })} />}
  </section>;
}
