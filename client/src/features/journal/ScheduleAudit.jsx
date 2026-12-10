import React, { useState } from 'react';
import { getApiError } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import { campusInputDate } from '../facilities/time.js';

const issueLabels = {
  unassigned: 'Нет преподавателя',
  legacy: 'Не указан корпус',
  capacity: 'Недостаточно мест',
  closed: 'Аудитория закрыта',
  room: 'Пересечение по аудитории',
  group: 'Пересечение по группе',
  teacher: 'Пересечение по преподавателю',
};

export default function ScheduleAudit({ accountId, zone, revision, onEdit }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState('');
  async function edit(id) {
    setEditing(true);
    setEditError('');
    try { await onEdit(id); }
    catch (error) { setEditError(getApiError(error)); }
    finally { setEditing(false); }
  }
  const result = useResource(open ? '/journal/audit' + query : null, revision + refresh, accountId);
  const format = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short', timeZone: zone });

  return <details className="academic-panel excel-schedule" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Проверить сохранённое расписание</summary>
    <form className="schedule-audit-filters" onSubmit={(event) => {
      event.preventDefault();
      setQuery('?' + new URLSearchParams(new FormData(event.currentTarget)).toString());
      setRefresh((current) => current + 1);
    }}>
      <label>Проверять с даты<input type="date" name="from" required defaultValue={campusInputDate(new Date(), zone).slice(0, 10)} /></label>
      <label>Дней<input type="number" name="days" min={1} max={62} defaultValue={14} required /></label>
      <button className="studio-outline" disabled={result.loading}>Проверить расписание</button>
    </form>
    {result.loading && <p role="status">Проверяем сохранённые занятия…</p>}
    {(result.error || editError) && <p role="alert" className="studio-error">{result.error || editError}</p>}
    {result.data?.entries.length === 0 && <p>За выбранный период проблемы не найдены.</p>}
    {result.data?.truncated && <p>Показаны первые 200 замечаний. Сузьте период для проверки.</p>}
    {!!result.data?.entries.length && <ul className="schedule-audit-list">
      {result.data.entries.map((item, index) => <li key={`${item.meetingId}:${item.kind}:${index}`}>
        <div><strong className="excel-conflict">{issueLabels[item.kind]}</strong>
          <p>{item.title} · {format.format(new Date(item.startsAt))}</p>
          <p>{[item.groupName, item.room, item.detail].filter(Boolean).join(' · ')}</p></div>
        <button className="studio-outline" disabled={editing} onClick={() => edit(item.meetingId)}>Редактировать пару</button>
      </li>)}
    </ul>}
  </details>;
}
