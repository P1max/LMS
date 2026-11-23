import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getApiError, saveData } from '../../api.js';
import { useResource } from '../../useResource.js';

const attendanceLabels = {
  present: 'Присутствовал', absent: 'Отсутствовал', late: 'Опоздал', excused: 'Уважительная причина',
};
const dateLabel = new Intl.DateTimeFormat('ru', { dateStyle: 'long', timeStyle: 'short' });

export function Schedule({ account }) {
  const { data, loading, error } = useResource('/journal/schedule', 0, account.id);
  return (
    <main className="studio-container">
      <h1>Моё расписание</h1>
      <p>Занятия, посещаемость и оценки по курсам, на которые вы записаны.</p>
      {loading && <p role="status">Загружаем расписание…</p>}
      {error && <p role="alert">{error}</p>}
      {data?.length === 0 && <p>Пока нет занятий. <Link to="/">Открыть каталог</Link></p>}
      {!!data?.length && <MeetingList meetings={data} />}
    </main>
  );
}

function MeetingList({ meetings, manage = false }) {
  return <ul className="meeting-list">{meetings.map((meeting) => (
    <li key={meeting.id}>
      <time dateTime={meeting.startsAt}>{dateLabel.format(new Date(meeting.startsAt))}</time>
      <div><h3>{meeting.title}</h3><p>{meeting.courseTitle}</p><p>{meeting.room} / {meeting.durationMinutes} мин.</p></div>
      {manage ? <Link className="studio-outline" to={`/journal/${meeting.id}`}>Открыть журнал</Link> : (
        <dl><div><dt>Посещаемость</dt><dd>{attendanceLabels[meeting.attendance] || 'Не отмечена'}</dd></div>
          <div><dt>Оценка</dt><dd>{meeting.grade ?? 'Не выставлена'}</dd></div></dl>
      )}
    </li>
  ))}</ul>;
}

export function Journal({ account }) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({});
  const [busy, setBusy] = useState(false);
  const courses = useResource('/learning/courses');
  const meetings = useResource('/journal/meetings', revision, account.id);

  async function createMeeting(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const startsAt = new Date(fields.startsAt);
    if (Number.isNaN(startsAt.getTime())) { setResult({ error: 'Проверьте дату занятия' }); return; }
    setBusy(true);
    setResult({});
    try {
      await saveData('/journal/meetings', { ...fields, startsAt: startsAt.toISOString(), durationMinutes: Number(fields.durationMinutes) });
      form.reset();
      setResult({ message: 'Занятие добавлено в расписание' });
      setRevision((number) => number + 1);
    } catch (error) {
      setResult({ error: getApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="studio-container">
      <h1>Журнал занятий</h1>
      <details className="meeting-editor" open>
        <summary>Добавить занятие в расписание</summary>
        <form onSubmit={createMeeting}>
          <label>Курс<select name="courseId" required defaultValue=""><option value="" disabled>Выберите курс</option>{courses.data?.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}</select></label>
          <label>Тема<input name="title" maxLength={120} required /></label>
          <label>Начало<input name="startsAt" type="datetime-local" required /></label>
          <label>Место или аудитория<input name="room" maxLength={80} required /></label>
          <label>Длительность, мин<input name="durationMinutes" type="number" min={5} max={480} defaultValue={90} required /></label>
          <button className="studio-primary" disabled={busy || !courses.data?.length}>Добавить занятие</button>
        </form>
        {(result.error || courses.error) && <p className="studio-error" role="alert">{result.error || courses.error}</p>}
        {result.message && <p role="status">{result.message}</p>}
      </details>
      <h2>Занятия в расписании</h2>
      {meetings.error && <p role="alert">{meetings.error}</p>}
      {meetings.data?.length === 0 && <p>Добавьте первое занятие, чтобы открыть его журнал.</p>}
      {meetings.data && <MeetingList meetings={meetings.data} manage />}
    </main>
  );
}

function RecordForm({ path, record }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({});
  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setResult({});
    try {
      const grade = fields.get('grade');
      await saveData(`${path}/${record.enrollmentId}`, { attendance: fields.get('attendance') || null, grade: grade ? Number(grade) : null }, 'put');
      setResult({ message: 'Отметка сохранена' });
    } catch (error) {
      setResult({ error: getApiError(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="record-form" onSubmit={submit} onChange={() => setResult({})}>
      <strong>{record.email}</strong>
      <label>Посещаемость<select name="attendance" defaultValue={record.attendance || ''}>
        <option value="">Не отмечена</option>{Object.entries(attendanceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Оценка<input name="grade" type="number" min={1} max={10} step={1} placeholder="1–10" defaultValue={record.grade ?? ''} /></label>
      <button className="studio-primary" disabled={busy}>Сохранить</button>
      {result.error && <p className="studio-error" role="alert">{result.error}</p>}
      {result.message && <p role="status">{result.message}</p>}
    </form>
  );
}

export function MeetingJournal({ account }) {
  const { meetingId } = useParams();
  const path = `/journal/meetings/${meetingId}/records`;
  const meetings = useResource('/journal/meetings', 0, account.id);
  const records = useResource(path, 0, account.id);
  const meeting = meetings.data?.find(({ id }) => String(id) === meetingId);
  return (
    <main className="studio-container">
      <Link to="/journal">Все занятия</Link>
      <header className="workspace-heading"><h1>{meeting?.title || 'Журнал занятия'}</h1>{meeting && <p>{dateLabel.format(new Date(meeting.startsAt))} / {meeting.room}</p>}</header>
      {records.loading && <p role="status">Загружаем список студентов…</p>}
      {records.error && <p role="alert">{records.error}</p>}
      {records.data?.length === 0 && <p>На курс пока никто не записался.</p>}
      {records.data?.map((record) => <RecordForm key={record.enrollmentId} path={path} record={record} />)}
    </main>
  );
}
