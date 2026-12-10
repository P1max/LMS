import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageBanner from '../../shared/PageBanner.jsx';
import { getApiError, saveData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import { showDate } from '../journal/meetingLabels.js';
import RoomFinder from '../facilities/RoomFinder.jsx';

const statusLabels = { pending: 'На рассмотрении', approved: 'Одобрена', rejected: 'Отклонена', withdrawn: 'Отозвана' };

function RequestForm({ assignments, rooms, zone, onSent }) {
  const [params] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const published = assignments.filter(({ status }) => status === 'published');

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));
    const [groupId, courseId] = fields.assignment.split(':').map(Number);
    setBusy(true);
    setResult(null);
    try {
      await saveData('/journal/requests', {
        groupId, courseId, title: fields.title, startsAt: fields.startsAt, durationMinutes: Number(fields.durationMinutes),
        roomId: Number(fields.roomId), subgroup: fields.subgroup ? Number(fields.subgroup) : null, comment: fields.comment,
      });
      form.reset();
      setResult({ message: 'Заявка отправлена администратору' });
      onSent();
    } catch (error) {
      setResult({ error: getApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  if (!published.length) return <p className="student-empty">Вам пока не назначены опубликованные курсы.</p>;
  return <form className="record-form request-form" onSubmit={submit}>
    <label>Группа и курс<select name="assignment" required>
      {published.map((item) => <option key={`${item.groupId}:${item.courseId}`} value={`${item.groupId}:${item.courseId}`}>
        {item.groupName} — {item.courseTitle}</option>)}
    </select></label>
    <label>Тема пары<input name="title" maxLength={120} placeholder="Например, консультация перед экзаменом" required /></label>
    <label>Начало ({zone})<input name="startsAt" type="datetime-local" defaultValue={params.get('at') || ''} required /></label>
    <label>Длительность, мин<input name="durationMinutes" type="number" min={5} max={480} defaultValue={params.get('minutes') || 90} required /></label>
    <label>Аудитория<select name="roomId" defaultValue={params.get('roomId') || ''} required>
      <option value="" disabled>Выберите аудиторию</option>
      {rooms.map((room) => <option key={room.id} value={room.id}>{room.label}{room.capacity ? ` · ${room.capacity} мест` : ''}</option>)}
    </select></label>
    <label>Для кого<select name="subgroup" defaultValue=""><option value="">Вся группа</option>
      <option value="1">Подгруппа 1</option><option value="2">Подгруппа 2</option></select></label>
    <label className="request-comment">Комментарий для администратора<input name="comment" maxLength={300} placeholder="Необязательно" /></label>
    <button className="studio-primary" disabled={busy}>Отправить заявку</button>
    {result?.error && <p className="studio-error" role="alert">{result.error}</p>}
    {result?.message && <p role="status">{result.message}</p>}
  </form>;
}

function RequestCard({ item, zone, isAdmin, onChange }) {
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [error, setError] = useState('');
  async function act(path, body, method = 'post') {
    setBusy(true);
    setError('');
    try { await saveData(path, body, method); onChange(); }
    catch (requestError) { setError(getApiError(requestError)); }
    finally { setBusy(false); }
  }
  const base = `/journal/requests/${item.id}`;
  return <li className={`request-card request-${item.status}`}>
    <div className="request-main">
      <span className={`request-status request-status-${item.status}`}>{statusLabels[item.status]}</span>
      <h3>{item.title}</h3>
      <p>{showDate(item.startsAt, zone)} · {item.durationMinutes} мин · {item.room}</p>
      <p>{item.groupName}{item.subgroup ? `, подгруппа ${item.subgroup}` : ''} — {item.courseTitle}</p>
      {isAdmin && <p>Преподаватель: <Link to={`/people/${item.teacherId}`}>{item.teacherName}</Link></p>}
      {item.comment && <p className="request-note">«{item.comment}»</p>}
      {item.decisionNote && <p className="request-note">Ответ{item.decidedByName ? ` (${item.decidedByName})` : ''}: {item.decisionNote}</p>}
      {item.meetingId && <p><Link to={`/schedule/week?week=${item.startsAt.slice(0, 10)}`}>Посмотреть в расписании</Link></p>}
    </div>
    {item.status === 'pending' && <div className="request-actions">
      {isAdmin ? <>
        <button className="studio-primary" disabled={busy} onClick={() => act(`${base}/approve`)}>Одобрить и поставить</button>
        {!rejecting && <button className="studio-outline" disabled={busy} onClick={() => setRejecting(true)}>Отклонить</button>}
        {rejecting && <form className="request-reject" onSubmit={(event) => {
          event.preventDefault();
          act(`${base}/reject`, { note: new FormData(event.currentTarget).get('note') });
        }}>
          <label>Причина отказа<input name="note" maxLength={300} required autoFocus /></label>
          <button className="studio-outline" disabled={busy}>Отправить отказ</button>
        </form>}
      </> : <button className="studio-outline" disabled={busy} onClick={() => act(base, undefined, 'delete')}>Отозвать</button>}
    </div>}
    {error && <p className="studio-error" role="alert">{error}</p>}
  </li>;
}

export default function Requests({ account }) {
  const isAdmin = account.role === 'admin';
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((current) => current + 1);
  const list = useResource('/journal/requests', revision, account.id);
  const facilities = useResource('/facilities', 0, account.id);
  const assignments = useResource(isAdmin ? null : '/materials/assignments', 0, account.id);
  const requests = list.data?.requests ?? [];
  const pending = requests.filter(({ status }) => status === 'pending');
  const zone = list.data?.zone;

  return <main className="studio-container requests-page">
    <PageBanner title="Заявки на пары" description={isAdmin
      ? 'Преподаватели предлагают дополнительные пары, вы решаете — при одобрении пара сразу появляется в расписании'
      : 'Подберите свободную аудиторию и попросите администратора поставить пару'}>
      <Link to="/schedule/week">Моё расписание</Link>
    </PageBanner>
    {!isAdmin && facilities.data && <RoomFinder buildings={facilities.data.buildings} zone={facilities.data.zone}
      revision={revision} accountId={account.id} pickPath="/requests" pickLabel="Взять в заявку" />}
    {!isAdmin && <section className="student-panel">
      <div className="student-panel-heading"><h2>Новая заявка</h2></div>
      {(facilities.error || assignments.error) && <p className="studio-error" role="alert">{facilities.error || assignments.error}</p>}
      {facilities.data && assignments.data && <RequestForm key={window.location.search} assignments={assignments.data}
        rooms={facilities.data.rooms.filter(({ enabled }) => enabled)} zone={facilities.data.zone} onSent={refresh} />}
    </section>}
    <section className="student-panel">
      <div className="student-panel-heading">
        <h2>{isAdmin ? 'Входящие заявки' : 'Мои заявки'}</h2>
        <span>{pending.length ? `ждут решения: ${pending.length}` : 'нет ожидающих'}</span>
      </div>
      {list.loading && !list.data && <p role="status">Загружаем заявки…</p>}
      {list.error && <p className="studio-error" role="alert">{list.error}</p>}
      {list.data && !requests.length && <p className="student-empty">Заявок пока нет.</p>}
      <ul className="request-list">{requests.map((item) => <RequestCard key={`${item.id}:${item.status}`} item={item} zone={zone}
        isAdmin={isAdmin} onChange={refresh} />)}</ul>
    </section>
  </main>;
}
