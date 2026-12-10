import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { getApiError, saveData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import { campusInputDate } from '../facilities/time.js';

export default function MeetingEditor({ meetings, groups, courses, facilities, accountId, prefill, editing, onEdit, onSaved }) {
  const [groupId, setGroupId] = useState('');
  const [subgroup, setSubgroup] = useState(String(editing?.subgroup ?? ''));
  const [buildingId, setBuildingId] = useState('');
  const [roomId, setRoomId] = useState(editing?.roomId ? String(editing.roomId) : prefill.roomId);
  const [startsAt, setStartsAt] = useState(editing ? campusInputDate(editing.startsAt, facilities.zone) : prefill.at);
  const [durationMinutes, setDurationMinutes] = useState(String(editing?.durationMinutes ?? prefill.minutes));
  const duration = Number(durationMinutes);
  const chosenRooms = facilities.rooms.filter((room) => (!buildingId || String(room.buildingId) === buildingId) &&
    (room.enabled || room.id === editing?.roomId));
  const slotPath = roomId && startsAt && Number.isInteger(duration) && duration >= 5 && duration <= 480
    ? `/facilities/availability?roomId=${roomId}&date=${startsAt.slice(0, 10)}&at=${encodeURIComponent(startsAt)}&minutes=${duration}${editing ? `&exclude=${editing.id}` : ''}`
    : null;
  const slot = useResource(slotPath, 0, accountId);
  const selectedRoom = facilities.rooms.find(({ id }) => String(id) === roomId);
  const selectedGroup = groups.groups.find(({ id }) => id === (editing?.groupId ?? Number(groupId)));
  const studentCount = subgroup === '1' ? selectedGroup?.subgroup1Count : subgroup === '2' ? selectedGroup?.subgroup2Count : selectedGroup?.studentCount;
  const shortCapacity = selectedRoom?.capacity && studentCount > selectedRoom.capacity;

  const [result, setResult] = useState({});
  const [busy, setBusy] = useState(false);
  const selectedCourses = courses.filter((course) => groups.assignments.some((assignment) =>
    assignment.groupId === Number(groupId) && assignment.courseId === course.id));

  async function save(path, body, method, message) {
    setBusy(true);
    setResult({});
    try {
      await saveData(path, body, method);
      setResult({ message });
      onSaved();
      return true;
    } catch (error) {
      setResult({ error: getApiError(error) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const data = { ...fields, startsAt, roomId: Number(roomId), subgroup: subgroup ? Number(subgroup) : null, durationMinutes: duration };
    const saved = await save(editing ? `/journal/meetings/${editing.id}` : '/journal/meetings', data,
      editing ? 'put' : 'post', editing ? 'Расписание обновлено' : 'Занятие добавлено');
    if (saved && !editing) {
      form.reset();
      setGroupId('');
      setSubgroup('');
      setRoomId('');
      setStartsAt('');
      setDurationMinutes('90');
    }
  }

  const current = editing && meetings.find(({ id }) => id === editing.id);
  return <section id="meeting-editor" tabIndex={-1} className="meeting-editor" aria-label={editing ? 'Редактирование занятия' : 'Добавление занятия'}>
    <h2>{editing ? 'Редактирование занятия' : 'Добавить занятие'}</h2>
    {editing && <p>{editing.courseTitle}{editing.groupName && ` / ${editing.groupName}`}</p>}
    {!editing && !groups.assignments.length && <p>Сначала назначьте преподавателя группе на странице <Link to="/academic">«Группы и доступ»</Link>.</p>}
    <form onSubmit={submit}>
      {!editing && <>
        <label>Группа<select value={groupId} name="groupId" onChange={(event) => setGroupId(event.target.value)} required>
          <option value="" disabled>Выберите группу</option>{groups.groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
        </select></label>
        <label>Курс<select key={groupId} name="courseId" required defaultValue=""><option value="" disabled>Выберите курс</option>
          {selectedCourses.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}</select></label>
      </>}
      {(!editing || editing.groupId) && <label>Подгруппа<select value={subgroup} onChange={(event) => setSubgroup(event.target.value)}>
        <option value="">Вся группа</option><option value="1">Первая</option><option value="2">Вторая</option>
      </select></label>}
      <label>Тема<input name="title" maxLength={120} defaultValue={editing?.title} required /></label>
      <label>Начало ({facilities.zone})<input name="startsAt" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required /></label>
      <label>Корпус<select value={buildingId} onChange={(event) => { setBuildingId(event.target.value); setRoomId(''); }}>
        <option value="">Все корпуса</option>
        {facilities.buildings.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Аудитория<select name="roomId" required value={roomId} onChange={(event) => setRoomId(event.target.value)}>
        <option value="">Выберите аудиторию</option>
        {chosenRooms.map(({ id, label, capacity, enabled }) => <option key={id} value={id} disabled={!enabled}>
          {label}{capacity ? ` · ${capacity} мест` : ''}{!enabled ? ' · закрыта' : ''}
        </option>)}
      </select></label>
      <label>Длительность, мин<input name="durationMinutes" type="number" min={5} max={480} value={durationMinutes}
        onChange={(event) => setDurationMinutes(event.target.value)} required /></label>
      <button className="studio-primary" disabled={busy || !roomId || (!editing && !selectedCourses.length)}>{editing ? 'Сохранить занятие' : 'Добавить занятие'}</button>
    </form>
    {!chosenRooms.length && <p>Подходящих аудиторий нет. Откройте <Link to="/facilities">справочник аудиторий</Link>.</p>}
    {shortCapacity && <p className="studio-error" role="status">
      Вместимость аудитории: {selectedRoom.capacity}. В группе зарегистрировано студентов: {studentCount}.
    </p>}
    {slot.data?.slot && <p role="status" className={slot.data.slot.available ? 'studio-success' : 'studio-error'}>
      {slot.data.slot.available ? 'Аудитория свободна в выбранное время' : `Аудитория недоступна · ${slot.data.slot.reason}`}
    </p>}
    {editing && <div className="meeting-actions">
      <button className="studio-outline" onClick={() => onEdit(null)}>Закрыть редактирование</button>
      <button className="studio-outline" disabled={busy} onClick={() => save(`/journal/meetings/${editing.id}/cancellation`,
        { cancelled: !current?.cancelledAt }, 'put', current?.cancelledAt ? 'Занятие восстановлено' : 'Занятие отменено')}>
        {current?.cancelledAt ? 'Восстановить занятие' : 'Отменить занятие'}</button>
    </div>}
    {result.error && <p className="studio-error" role="alert">{result.error}</p>}
    {result.message && <p role="status">{result.message}</p>}
  </section>;
}
