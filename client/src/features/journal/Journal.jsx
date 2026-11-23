import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import PageBanner from '../../components/PageBanner.jsx';
import { getApiError, getData, saveData } from '../../api.js';
import { campusInputDate } from '../facilities/time.js';
import ScheduleAudit from './ScheduleAudit.jsx';
import ScheduleExcel from './ScheduleExcel.jsx';
import ScheduleExport from '../student/ScheduleExport.jsx';
import { useResource } from '../../useResource.js';

const attendanceLabels = {
  present: 'Присутствовал', absent: 'Н · отсутствовал', late: 'Опоздал', excused: 'Уважительная причина',
};
const roleLabels = { admin: 'Администратор', teacher: 'Преподаватель', leader: 'Староста' };
const dateLabel = new Intl.DateTimeFormat('ru', { dateStyle: 'long', timeStyle: 'short' });
const showDate = (value) => dateLabel.format(new Date(value));

export function Schedule({ account }) {
  const { data, loading, error } = useResource('/journal/schedule', 0, `${account.id}:${account.groupId}:${account.subgroup}`);
  const [params] = useSearchParams();
  const meetingId = params.get('meeting');
  const meetings = meetingId ? data?.filter(({ id }) => String(id) === meetingId) : data;
  return <main className="studio-container">
    <PageBanner title="Моё расписание">
      <Link to="/schedule/week">Недельная сетка</Link><ScheduleExport />
    </PageBanner>
    <p>{account.groupName ? `Группа ${account.groupName}${account.subgroup ? ` · подгруппа ${account.subgroup}` : ''}. Посещаемость и оценки отображаются рядом с занятиями.` : 'Расписание учебных занятий и ваши отметки.'}</p>
    {loading && <p role="status">Загружаем расписание…</p>}
    {error && <p role="alert">{error}</p>}
    {meetingId && <p><Link to="/schedule">Показать все занятия</Link></p>}
    {meetingId && meetings?.length === 0 && <p>Занятие недоступно в вашем расписании.</p>}
    {!meetingId && data?.length === 0 && <p>Пока нет занятий.{!account.groupName && ' Учебную группу назначает администратор.'}</p>}
    {!!meetings?.length && <MeetingList meetings={meetings} />}
  </main>;
}

function MeetingList({ meetings, journal = false, editable = false, onEdit }) {
  return <ul className="meeting-list">{meetings.map((meeting) => (
    <li key={meeting.id} data-cancelled={Boolean(meeting.cancelledAt)}>
      <div><time dateTime={meeting.startsAt}>{showDate(meeting.startsAt)}</time>
        {meeting.cancelledAt && <p className="meeting-cancelled">Отменено</p>}</div>
      <div><h3>{meeting.title}</h3><p>{meeting.courseTitle}{meeting.groupName && ` / ${meeting.groupName}`}{meeting.subgroup && ` · подгруппа ${meeting.subgroup}`}</p>
        <p>{meeting.room} / {meeting.durationMinutes} мин.</p></div>
      {journal ? <div className="meeting-actions">
        <Link className="studio-outline" to={`/journal/${meeting.id}`}>Открыть журнал</Link>
        {editable && <button className="studio-outline" onClick={() => onEdit(meeting)}>Редактировать</button>}
      </div> : <dl><div><dt>Посещаемость</dt><dd>{attendanceLabels[meeting.attendance] || 'Не отмечена'}</dd></div>
        <div><dt>Оценка</dt><dd>{meeting.grade ?? 'Не выставлена'}</dd></div></dl>}
    </li>
  ))}</ul>;
}

function MeetingEditor({ meetings, groups, courses, facilities, accountId, prefill, editing, onEdit, onSaved }) {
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

export function Journal({ account }) {
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [params] = useSearchParams();
  const roomParam = params.get('roomId');
  const slotParam = params.get('at') || '';
  const durationParam = Number(params.get('minutes'));
  const admin = account.role === 'admin';
  const courses = useResource(admin ? '/learning/courses' : null);
  const groups = useResource(admin ? '/academic/groups' : null, 0, account.id);
  const facilities = useResource(admin ? '/facilities' : null, 0, account.id);
  const prefill = {
    roomId: facilities.data?.rooms.some(({ id, enabled }) => enabled && String(id) === roomParam) ? roomParam : '',
    at: /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(slotParam) ? slotParam : '',
    minutes: Number.isInteger(durationParam) && durationParam >= 5 && durationParam <= 480 ? durationParam : 90,
  };
  const meetings = useResource('/journal/meetings', revision, account.id);
  const rows = meetings.data || [];
  const query = search.trim().toLocaleLowerCase('ru');
  const visible = rows.filter((meeting) =>
    (filter === 'all' || String(meeting.groupId) === filter) &&
    (!query || [meeting.title, meeting.courseTitle, meeting.groupName, meeting.room].some((value) => value?.toLocaleLowerCase('ru').includes(query))));
  const filters = new Map(rows.map(({ groupId, groupName }) => [String(groupId), groupName || 'Без группы']));
  const error = groups.error || courses.error || facilities.error || meetings.error;
  const editorReady = Boolean(admin && groups.data && courses.data && facilities.data);
  useEffect(() => {
    if (editorReady && prefill.roomId && prefill.at) document.getElementById('meeting-editor')?.scrollIntoView({ block: 'start' });
  }, [editorReady, prefill.roomId, prefill.at]);
  function editMeeting(meeting) {
    setEditing(meeting);
    requestAnimationFrame(() => {
      const editor = document.getElementById('meeting-editor');
      editor?.focus({ preventScroll: true });
      editor?.scrollIntoView({ block: 'start' });
    });
  }
  return <main className="studio-container journal-page">
    <PageBanner title="Журнал занятий" description={admin ? 'Расписание, оценки и посещаемость' :
      account.role === 'teacher' ? 'Журнал ваших групп и курсов' : 'Посещаемость вашей группы'}>
      <Link to="/schedule/week">Недельная сетка</Link>
      {admin && <Link to="/planning">Планирование семестра</Link>}
    </PageBanner>
    {error && <p className="studio-error" role="alert">{error}</p>}
    {meetings.loading && !meetings.data && <p role="status">Загружаем занятия…</p>}
    <section className="admin-surface" aria-labelledby="journal-meetings-heading">
      <div className="section-heading"><h2 id="journal-meetings-heading">Занятия в расписании</h2>
        {editorReady && <div className="meeting-actions">
          <a href="#meeting-editor" className="studio-outline" onClick={() => setEditing(null)}>Добавить занятие</a>
          <a href="#journal-tools">Excel и проверка</a>
        </div>}
      </div>
      <div className="journal-filters">
        <label>Поиск занятия<input type="search" placeholder="Тема, курс или аудитория…" maxLength={120} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {filters.size > 1 && <label>Группа <select aria-label="Группа" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="all">Все группы</option>{[...filters].map(([id, name]) => <option value={id} key={id}>{name}</option>)}
        </select></label>}
      </div>
      {meetings.data && !visible.length && <p>{query ? 'Занятия по этому запросу не найдены.' : 'В этой группе пока нет занятий.'}</p>}
      {!!visible.length && <MeetingList meetings={visible} journal editable={admin} onEdit={editMeeting} />}
    </section>
    {editorReady && <MeetingEditor key={editing?.id || `new:${params}`} prefill={prefill} editing={editing} onEdit={setEditing}
      groups={groups.data} meetings={rows} courses={courses.data} facilities={facilities.data} accountId={account.id} onSaved={() => setRevision((current) => current + 1)} />}
    {admin && <section id="journal-tools" aria-label="Инструменты расписания">
      {groups.data && <ScheduleExcel accountId={account.id} groups={groups.data.groups} onSaved={() => setRevision((current) => current + 1)} />}
      {facilities.data && <ScheduleAudit accountId={account.id} zone={facilities.data.zone} revision={revision}
        onEdit={async (id) => editMeeting(await getData(`/journal/meetings/${id}`))} />}
    </section>}
  </main>;
}

function RecordForm({ path, record, permission, cancelled, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({});
  const [currentAttendance, setCurrentAttendance] = useState(record.attendance);
  const leader = permission === 'leader';
  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const grade = fields.get('grade');
    const data = leader ? { attendance: 'absent' } : { attendance: fields.get('attendance') || null, grade: grade ? Number(grade) : null };
    setBusy(true);
    setResult({});
    try {
      const saved = await saveData(`${path}/${record.studentId}`, data, 'put');
      setCurrentAttendance(saved.attendance);
      setResult({ message: 'Отметка сохранена' });
      onSaved();
    } catch (error) {
      setResult({ error: getApiError(error) });
    } finally {
      setBusy(false);
    }
  }
  return <form className="record-form" onSubmit={submit} onChange={() => setResult({})}>
    <strong>{record.email}</strong>
    {leader ? <span>{attendanceLabels[currentAttendance] || 'Не отмечена'}</span> : <>
      <label>Посещаемость<select name="attendance" defaultValue={record.attendance || ''} disabled={cancelled}>
        <option value="">Не отмечена</option>{Object.entries(attendanceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Оценка<input name="grade" type="number" min={1} max={10} step={1} placeholder="1–10" defaultValue={record.grade ?? ''} disabled={cancelled} /></label>
    </>}
    <button className="studio-primary" disabled={busy || cancelled || (leader && !!currentAttendance)}>{leader ? 'Поставить Н' : 'Сохранить'}</button>
    {result.error && <p className="studio-error" role="alert">{result.error}</p>}
    {result.message && <p role="status">{result.message}</p>}
  </form>;
}

function JournalHistory({ path, revision, accountId }) {
  const { data, loading, error } = useResource(path, revision, accountId);
  return <section className="academic-panel">
    <h2>Последние изменения</h2>
    {loading && !data && <p role="status">Загружаем историю…</p>}
    {error && <p role="alert">{error}</p>}
    {data?.length === 0 && <p>Изменений пока нет.</p>}
    {!!data?.length && <ul className="journal-history">{data.map((change) => (
      <li key={change.id}><time dateTime={change.createdAt}>{showDate(change.createdAt)}</time>
        <div><strong>{change.actorEmail} ({roleLabels[change.actorRole]})</strong><br />{change.studentEmail}</div>
        <div>Посещаемость: {attendanceLabels[change.previousAttendance] || '—'} → {attendanceLabels[change.attendance] || '—'}<br />
          Оценка: {change.previousGrade ?? '—'} → {change.grade ?? '—'}</div></li>
    ))}</ul>}
  </section>;
}

export function MeetingJournal({ account }) {
  const { meetingId } = useParams();
  const [revision, setRevision] = useState(0);
  const base = `/journal/meetings/${meetingId}`;
  const response = useResource(`${base}/records`, 0, account.id);
  const { meeting, permission, records } = response.data ?? {};
  return <main className="studio-container journal-page">
    <PageBanner title={meeting?.title || 'Журнал занятия'} description={meeting &&
      [showDate(meeting.startsAt), meeting.room, meeting.groupName, meeting.subgroup && `Подгруппа ${meeting.subgroup}`].filter(Boolean).join(' · ')}>
      <Link to="/journal">Все занятия</Link>
    </PageBanner>
    {meeting?.cancelledAt && <p className="meeting-cancelled">Занятие отменено</p>}
    {response.loading && <p role="status">Загружаем список студентов…</p>}
    {response.error && <p role="alert">{response.error}</p>}
    {records?.length === 0 && <p>В журнале пока нет студентов.</p>}
    {records?.map((record) => <RecordForm key={`${meeting.id}:${record.studentId}:${permission}`} path={`${base}/records`} record={record}
      permission={permission} cancelled={Boolean(meeting.cancelledAt)} onSaved={() => setRevision((current) => current + 1)} />)}
    {meeting && permission !== 'leader' && <JournalHistory accountId={account.id} path={`${base}/changes`} revision={revision} />}
  </main>;
}
