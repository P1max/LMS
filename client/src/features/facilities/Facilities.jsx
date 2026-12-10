import React, { useState } from 'react';
import PageBanner from '../../shared/PageBanner.jsx';
import { Link } from 'react-router-dom';
import { getApiError, saveData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import RoomConsolidation from './RoomConsolidation.jsx';
import RoomFinder from './RoomFinder.jsx';
import { campusInputDate } from './time.js';

function BuildingForm({ building, save, busy }) {
  return <form className="facilities-form" onSubmit={(event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    save(building ? `/facilities/buildings/${building.id}` : '/facilities/buildings', fields, building, 'Корпус сохранён');
  }}>
    <label>Название корпуса<input name="name" required maxLength={80} defaultValue={building?.name} /></label>
    <label>Адрес корпуса<input name="address" maxLength={180} defaultValue={building?.address} /></label>
    <button className="studio-primary" disabled={busy}>Сохранить корпус</button>
  </form>;
}

function RoomForm({ room, buildings, activeBuilding, save, busy }) {
  return <form className="facilities-form" onSubmit={(event) => {
    event.preventDefault();
    const { buildingId, number, capacity, equipment, enabled } = Object.fromEntries(new FormData(event.currentTarget));
    save(room ? `/facilities/rooms/${room.id}` : '/facilities/rooms',
      { buildingId: Number(buildingId), number, capacity: capacity ? Number(capacity) : null, equipment, enabled: enabled === 'on' },
      room, 'Аудитория сохранена');
  }}>
    <label>Корпус аудитории<select name="buildingId" required defaultValue={room?.buildingId || activeBuilding || ''}>
      <option value="">Выберите корпус</option>
      {buildings.filter((item) => !item.legacy || room?.buildingId === item.id).map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
    </select></label>
    <label>Номер аудитории<input name="number" required maxLength={80} defaultValue={room?.number} /></label>
    <label>Вместимость<input name="capacity" type="number" min={1} max={3000} defaultValue={room?.capacity ?? ''} /></label>
    <label>Оборудование<input name="equipment" maxLength={200} defaultValue={room?.equipment} placeholder="Например, проектор и 24 компьютера" /></label>
    <label className="facilities-checkbox"><input name="enabled" type="checkbox" defaultChecked={room?.enabled ?? true} /> Доступна для расписания</label>
    <button className="studio-primary" disabled={busy}>Сохранить аудиторию</button>
  </form>;
}

function DayAvailability({ room, zone, accountId, revision, onChange, today }) {
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const path = `/facilities/rooms/${room.id}/closures`;
  const resource = useResource(date ? `/facilities/availability?roomId=${room.id}&date=${date}` : null, revision, accountId);
  const time = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit', timeZone: zone, hourCycle: 'h23' });
  const interval = ({ startsAt, endsAt }) => `${time.format(new Date(startsAt))}–${time.format(new Date(endsAt))}`;

  async function change(target, payload, method, notice) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await saveData(target, payload, method);
      setMessage(notice);
      onChange();
      return true;
    } catch (requestError) {
      setError(getApiError(requestError));
      return false;
    } finally { setBusy(false); }
  }

  return <section className="student-panel facilities-day" aria-labelledby="facilities-availability">
    <header className="student-panel-heading">
      <div><h2 id="facilities-availability">{room.label}</h2>
        {room.address && <p>{room.address}</p>}
        <p>Код {room.id}{room.capacity && ` · Мест: ${room.capacity}`}{!room.enabled && ' · Закрыта для расписания'}</p>
        {room.equipment && <p>{room.equipment}</p>}</div>
      <label>Дата занятости<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
    </header>
    <p className="facilities-zone">Занятость · {zone}</p>
    {resource.loading && !resource.data && <p role="status">Проверяем расписание…</p>}
    {(error || resource.error) && <p role="alert" className="studio-error">{error || resource.error}</p>}
    {message && <p role="status">{message}</p>}
    {resource.data && <>
      <h3>Свободные окна с 08:00 до 22:00</h3>
      {resource.data.free.length ? <div className="facilities-slots">
        {resource.data.free.map((entry) => <span key={entry.startsAt}>{interval(entry)}</span>)}
      </div> : <p>Свободных окон нет.</p>}
      <h3>Пары и закрытия</h3>
      {resource.data.entries.length ? <ul className="facilities-occupancy">
        {resource.data.entries.map((entry) => <li key={`${entry.kind}:${entry.id}`}>
          <strong>{interval(entry)}</strong>
          <div>
            {entry.kind === 'meeting' ? <Link to={`/journal/${entry.id}`}>{entry.title}</Link> : <strong>{entry.title}</strong>}
            <p>{entry.kind === 'closure' ? 'Аудитория закрыта' : [entry.groupName, entry.teacherEmail].filter(Boolean).join(' · ')}</p>
          </div>
          {entry.kind === 'closure' && <button className="studio-outline" disabled={busy}
            onClick={() => change(`${path}/${entry.id}`, undefined, 'delete', 'Закрытие снято')}>Снять закрытие</button>}
        </li>)}
      </ul> : <p>Пары и закрытия на эту дату отсутствуют.</p>}
    </>}
    {room.enabled && date && <details className="facilities-closure">
      <summary>Закрыть на время</summary>
      <form key={date} className="facilities-form" onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        if (await change(path, Object.fromEntries(new FormData(form)), 'post', 'Период недоступности сохранён')) form.reset();
      }}>
        <div className="facilities-interval">
          <label>Начало закрытия<input type="datetime-local" name="startsAt" required defaultValue={`${date}T08:00`} /></label>
          <label>Окончание закрытия<input type="datetime-local" name="endsAt" required defaultValue={`${date}T10:00`} /></label>
        </div>
        <label>Причина закрытия<input name="reason" required maxLength={120} placeholder="Например, обслуживание оборудования" /></label>
        <button className="studio-outline" disabled={busy}>Закрыть аудиторию</button>
      </form>
    </details>}
  </section>;
}

export default function Facilities({ account }) {
  const [revision, setRevision] = useState(0);
  const [buildingId, setBuildingId] = useState('');
  const [roomId, setRoomId] = useState(null);
  const [editor, setEditor] = useState(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const { data, loading, error } = useResource('/facilities', revision, account.id);
  const refresh = () => setRevision((current) => current + 1);
  const buildings = data?.buildings || [];
  const building = buildings.find(({ id }) => String(id) === buildingId);
  const rooms = (data?.rooms || []).filter((room) => (!building || room.buildingId === building.id) &&
    `${room.label} ${room.equipment}`.toLowerCase().includes(search.trim().toLowerCase()));
  const room = roomId === null ? rooms[0] : rooms.find(({ id }) => id === roomId) || rooms[0];

  async function save(path, body, editing, message) {
    setBusy(true);
    setResult(null);
    try {
      const saved = await saveData(path, body, editing ? 'put' : 'post');
      if (path.startsWith('/facilities/rooms')) {
        setBuildingId(String(body.buildingId));
        setRoomId(saved.id);
        setSearch('');
      } else setBuildingId(String(saved.id));
      setEditor(null);
      setResult({ message });
      refresh();
    } catch (requestError) {
      setResult({ error: getApiError(requestError) });
    } finally { setBusy(false); }
  }

  async function removeRoom() {
    if (!window.confirm(`Удалить аудиторию «${room.label}»?`)) return;
    setBusy(true);
    setResult(null);
    try {
      await saveData(`/facilities/rooms/${room.id}`, undefined, 'delete');
      setRoomId(null);
      setEditor(null);
      setResult({ message: 'Аудитория удалена' });
      refresh();
    } catch (requestError) {
      setResult({ error: getApiError(requestError) });
    } finally { setBusy(false); }
  }

  return <main className="studio-container">
    <PageBanner title="Аудитории" />
    <div className="facilities-actions">
      <button className="studio-primary" onClick={() => setEditor({ type: 'building' })}>Добавить корпус</button>
      <button className="studio-outline" disabled={!buildings.some((item) => !item.legacy)}
        onClick={() => setEditor({ type: 'room' })}>Добавить аудиторию</button>
    </div>
    {(error || result?.error) && <p className="studio-error" role="alert">{error || result.error}</p>}
    {result?.message && <p role="status">{result.message}</p>}
    {loading && !data && <p role="status">Загружаем справочник…</p>}
    {editor && <section className="student-panel facilities-editor">
      <header className="student-panel-heading">
        <h2>{editor.type === 'building' ? (editor.item ? 'Изменить корпус' : 'Новый корпус') : (editor.item ? 'Изменить аудиторию' : 'Новая аудитория')}</h2>
        <button className="studio-outline" disabled={busy} onClick={() => { setEditor(null); setResult(null); }}>Закрыть форму</button>
      </header>
      {editor.type === 'building'
        ? <BuildingForm key={editor.item?.id || 'new'} building={editor.item} save={save} busy={busy} />
        : <RoomForm key={editor.item?.id || 'new'} room={editor.item} buildings={buildings} activeBuilding={building?.id} save={save} busy={busy} />}
    </section>}
    {data && <RoomFinder buildings={buildings} zone={data.zone} accountId={account.id} revision={revision} />}
    {data && <div className="facilities-grid">
      <section className="student-panel facilities-directory" aria-label="Справочник аудиторий">
        <h2>Справочник</h2>
        <label>Фильтр по корпусу<select value={buildingId} onChange={(event) => { setBuildingId(event.target.value); setRoomId(null); }}>
          <option value="">Все корпуса</option>
          {buildings.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        {building && !building.legacy && <button className="studio-outline" onClick={() => setEditor({ type: 'building', item: building })}>Изменить корпус</button>}
        <label>Поиск в справочнике<input type="search" value={search} maxLength={80} onChange={(event) => setSearch(event.target.value)} /></label>
        {!rooms.length && <p>В этом списке пока нет аудиторий.</p>}
        {!!rooms.length && <ul>{rooms.map((item) => <li key={item.id}>
          <button className="facilities-room" aria-pressed={room?.id === item.id} onClick={() => setRoomId(item.id)}>
            <strong>{item.label}</strong>
            <span>{!item.enabled ? 'Закрыта' : item.capacity ? `Мест: ${item.capacity}` : 'Вместимость не задана'}</span>
          </button>
        </li>)}</ul>}
        {room && <div className="facilities-actions">
          <button className="studio-outline" disabled={busy || loading} onClick={() => setEditor({ type: 'room', item: room })}>Изменить аудиторию</button>
          <button className="danger" disabled={busy || loading} onClick={removeRoom}>Удалить аудиторию</button>
        </div>}
      </section>
      {room && <div className="facilities-content">
        <DayAvailability key={room.id} room={room} zone={data.zone} accountId={account.id}
          revision={revision} onChange={refresh} today={campusInputDate(new Date(), data.zone).slice(0, 10)} />
        {room.legacyLabel !== null && <RoomConsolidation key={`merge:${room.id}`} source={room} zone={data.zone}
          candidates={data.rooms.filter((candidate) => candidate.id !== room.id && candidate.enabled && !candidate.buildingLegacy)}
          onMerged={({ targetId, meetings }) => {
            const target = data.rooms.find(({ id }) => id === targetId);
            setBuildingId(String(target.buildingId));
            setRoomId(targetId);
            setSearch('');
            setResult({ message: `Аудитории объединены. Перенесено пар: ${meetings}` });
            refresh();
          }} />}
      </div>}
    </div>}
  </main>;
}
