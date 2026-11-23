import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { getApiError, saveData } from '../../api.js';
import { campusInputDate } from '../facilities/time.js';

export default function MeetingDialog({ selection, account, zone, onClose, onMoved }) {
  const { meeting, destination } = selection;
  const current = campusInputDate(meeting.startsAt, zone);
  const [next, setNext] = useState(destination || current);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef(null);
  const canMove = account.role === 'admin' && !meeting.cancelledAt;
  const canOpenJournal = account.role !== 'student' ||
    (account.isGroupLeader && account.groupId === meeting.groupId);
  const path = `/journal/meetings/${meeting.id}/move`;

  useEffect(() => {
    dialog.current.showModal();
  }, []);

  async function check(event) {
    event.preventDefault();
    if (busy || next === current) return;
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      setPreview(await saveData(path + '/preview', { startsAt: next }));
    } catch (failure) {
      setError(getApiError(failure));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (busy || !preview?.preview) return;
    setBusy(true);
    setError('');
    try {
      const moved = await saveData(path, { startsAt: preview.startsAt, preview: preview.preview }, 'put');
      onMoved(moved, meeting);
    } catch (failure) {
      setPreview(null);
      setError(getApiError(failure));
    } finally {
      setBusy(false);
    }
  }

  const format = new Intl.DateTimeFormat('ru', { dateStyle: 'full', timeStyle: 'short', timeZone: zone });
  return <dialog ref={dialog} className="week-dialog" aria-labelledby="week-dialog-title" onClose={onClose}
    onCancel={(event) => { if (busy) event.preventDefault(); }}>
    <header>
      <div><p className="week-overline">{meeting.courseTitle}</p><h2 id="week-dialog-title">{meeting.title}</h2></div>
      <button className="studio-outline" type="button" disabled={busy} onClick={() => dialog.current.close()} aria-label="Закрыть">×</button>
    </header>
    <dl className="week-details">
      <div><dt>Начало</dt><dd>{format.format(new Date(meeting.startsAt))}</dd></div>
      <div><dt>Длительность</dt><dd>{meeting.durationMinutes} мин.</dd></div>
      <div><dt>Группа</dt><dd>{meeting.groupName || '—'}{meeting.subgroup && ` · подгруппа ${meeting.subgroup}`}</dd></div>
      <div><dt>Преподаватель</dt><dd>{meeting.teacherName || '—'}</dd></div>
      <div><dt>Аудитория</dt><dd>{meeting.room}</dd></div>
    </dl>
    {meeting.cancelledAt && <p className="studio-error">Пара отменена</p>}
    {canMove && <form className="week-move-form" onSubmit={check} aria-busy={busy}>
      <h3>Перенос пары</h3>
      <label>Новое начало ({zone})<input type="datetime-local" name="startsAt" required max="9998-12-31T23:59" min="1900-01-01T00:00"
        value={next} disabled={busy} onChange={(event) => { setNext(event.target.value); setPreview(null); setError(''); }} /></label>
      {error && <p role="alert" className="studio-error">{error}</p>}
      {preview?.preview && <p role="status" className="week-check-result">
        Пересечений нет. Новое начало — {format.format(new Date(preview.startsAt))}.
      </p>}
      {!!preview?.conflicts.length && <div role="alert" className="week-conflicts">
        <strong>Перенос невозможен</strong>
        <ul>{preview.conflicts.map(({ id, kind, message, startsAt }) =>
          <li key={`${kind}-${id}`}>{message} · {format.format(new Date(startsAt))}</li>)}</ul>
      </div>}
      <div className="meeting-actions">
        {preview?.preview
          ? <button type="button" className="studio-primary" disabled={busy} onClick={confirm}>Подтвердить перенос</button>
          : <button type="submit" className="studio-outline" disabled={busy || !next || current === next}>Проверить перенос</button>}
      </div>
    </form>}
    {canOpenJournal && <Link className="week-journal-link" to={`/journal/${meeting.id}`}>Открыть журнал пары</Link>}
  </dialog>;
}
