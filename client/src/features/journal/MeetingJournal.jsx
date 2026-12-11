import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getApiError, saveData } from '../../shared/api.js';
import PageBanner from '../../shared/PageBanner.jsx';
import { useResource } from '../../shared/useResource.js';
import { attendanceLabels, showDate } from './meetingLabels.js';

const roleLabels = { admin: 'Администратор', teacher: 'Преподаватель', leader: 'Староста' };

function RecordForm({ path, record, permission, cancelled, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({});
  const [currentAttendance, setCurrentAttendance] = useState(record.attendance);
  const leader = permission === 'leader';
  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const grade = fields.get('grade');
    const data = leader ? { attendance: currentAttendance === 'absent' ? null : 'absent' } : { attendance: fields.get('attendance') || null, grade: grade ? Number(grade) : null };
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
    <strong><Link to={`/people/${record.studentId}`}>{record.name || record.email}</Link>{record.name && <small className="record-email">{record.email}</small>}</strong>
    {leader ? <span>{attendanceLabels[currentAttendance] || 'Не отмечена'}</span> : <>
      <label>Посещаемость<select name="attendance" defaultValue={record.attendance || ''} disabled={cancelled}>
        <option value="">Не отмечена</option>{Object.entries(attendanceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Оценка<input name="grade" type="number" min={1} max={10} step={1} placeholder="1–10" defaultValue={record.grade ?? ''} disabled={cancelled} /></label>
    </>}
    <button className={leader && currentAttendance === 'absent' ? 'studio-outline' : 'studio-primary'}
      disabled={busy || cancelled || (leader && !!currentAttendance && currentAttendance !== 'absent')}>
      {leader ? (currentAttendance === 'absent' ? 'Снять Н' : 'Поставить Н') : 'Сохранить'}</button>
    {result.error && <p className="studio-error" role="alert">{result.error}</p>}
    {result.message && <p role="status">{result.message}</p>}
  </form>;
}

function JournalHistory({ path, revision, accountId }) {
  const { data, loading, error } = useResource(path, revision, accountId);
  return <section className="academic-panel">
    <h2>История изменений</h2>
    <p className="student-empty">Кто и когда менял отметку или оценку — на случай спора со студентом.</p>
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

export default function MeetingJournal({ account }) {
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
