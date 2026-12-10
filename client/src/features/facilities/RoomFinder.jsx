import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useResource } from '../../shared/useResource.js';
import { campusInputDate } from './time.js';

export default function RoomFinder({ buildings, zone, revision, accountId, pickPath = '/journal', pickLabel = 'Выбрать для пары' }) {
  const [request, setRequest] = useState(null);
  const [searchRevision, setSearchRevision] = useState(0);
  const resource = useResource(request ? `/facilities/find-free?${request}` : null, revision + searchRevision, accountId);
  const criteria = request ? new URLSearchParams(request) : null;

  return <details className="student-panel facilities-finder">
    <summary>Подобрать свободную аудиторию</summary>
    <form className="facilities-filters" onSubmit={(event) => {
      event.preventDefault();
      const values = [...new FormData(event.currentTarget)].filter(([, value]) => value);
      setRequest(new URLSearchParams(values).toString());
      setSearchRevision((current) => current + 1);
    }}>
      <label>Начало пары ({zone})<input type="datetime-local" name="at" defaultValue={`${campusInputDate(new Date(), zone).slice(0, 10)}T09:00`} required /></label>
      <label>Длительность, мин<input type="number" name="minutes" min={5} max={480} defaultValue={90} required /></label>
      <label>Корпус для поиска<select name="buildingId"><option value="">Все корпуса</option>
        {buildings.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Мест от<input type="number" name="minCapacity" min={1} max={3000} /></label>
      <button className="studio-primary" disabled={resource.loading}>Найти аудитории</button>
    </form>
    {resource.loading && <p role="status">Проверяем занятость…</p>}
    {resource.error && <p role="alert" className="studio-error">{resource.error}</p>}
    {resource.data && <>
      <h3>Подходящие аудитории</h3>
      {resource.data.truncated && <p>Показаны первые 100 аудиторий. Выберите корпус, чтобы сузить список.</p>}
      {resource.data.rooms.length === 0 && <p>Свободных аудиторий по этим условиям нет.</p>}
      <ul>{resource.data.rooms.map((room) => <li key={room.id}>
        <div><strong>{room.label}</strong>
          <p>{[room.capacity && `Мест: ${room.capacity}`, room.equipment].filter(Boolean).join(' · ')}</p></div>
        <Link className="studio-outline" to={`${pickPath}?${new URLSearchParams({
          roomId: String(room.id), at: criteria.get('at'), minutes: criteria.get('minutes'),
        })}`}>{pickLabel}</Link>
      </li>)}</ul>
    </>}
  </details>;
}
