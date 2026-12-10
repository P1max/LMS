import React, { useState } from 'react';
import { getApiError, saveData } from '../../shared/api.js';

const labels = {
  ready: 'Можно добавить',
  already: 'Уже в группе',
  missing: 'Сначала нужен аккаунт',
  staff: 'Другая роль',
};

export default function RosterImport({ groups, onSaved }) {
  const [groupId, setGroupId] = useState('');
  const [input, setInput] = useState('');
  const [review, setReview] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const selectedGroupId = groups.some(({ id }) => String(id) === groupId) ? groupId : '';
  const path = `/academic/groups/${selectedGroupId}/roster`;
  const ready = review?.filter(({ status }) => status === 'ready').map(({ email }) => email) || [];

  function invalidate() {
    setReview(null);
    setFeedback(null);
  }

  async function preview(event) {
    event.preventDefault();
    setBusy(true);
    invalidate();
    try {
      const emails = input.trim().split(/\s+/).filter(Boolean);
      setReview(await saveData(path + '/preview', { emails }));
    } catch (error) {
      setFeedback({ error: getApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    setBusy(true);
    setFeedback(null);
    try {
      const { added } = await saveData(path, { emails: ready });
      setReview(null);
      setInput(review.filter(({ status }) => status !== 'ready' && status !== 'already').map(({ email }) => email).join('\n'));
      setFeedback({ message: `Студентов добавлено: ${added}` });
      onSaved();
    } catch (error) {
      setReview(null);
      setFeedback({ error: getApiError(error) });
    } finally {
      setBusy(false);
    }
  }

  if (!groups.length) return null;
  return <details className="academic-panel roster-import">
    <summary>Добавить студентов списком</summary>
    <form onSubmit={preview} className="roster-form">
      <label>Группа для списка<select required value={selectedGroupId} disabled={busy} onChange={(event) => {
        setGroupId(event.target.value);
        invalidate();
      }}>
        <option value="">Выберите группу</option>
        {groups.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Почта студентов<textarea rows={4} required maxLength={51000} value={input} disabled={busy} onChange={(event) => {
        setInput(event.target.value);
        invalidate();
      }} /></label>
      <p>Вставьте до 200 адресов по одному на строку. Можно использовать список из таблицы.</p>
      <button className="studio-outline" disabled={busy || !selectedGroupId}>Проверить список</button>
    </form>
    {feedback?.error && <p className="studio-error" role="alert">{feedback.error}</p>}
    {feedback?.message && <p role="status">{feedback.message}</p>}
    {selectedGroupId && review && <>
      <ul className="roster-review">{review.map(({ email, status, groupName }) => <li key={email}>
        <span>{email}</span><strong>{status === 'assigned' ? `Другая группа · ${groupName}` : labels[status]}</strong>
      </li>)}</ul>
      {ready.length > 0 && <button className="studio-primary" disabled={busy} onClick={apply}>Добавить в группу · {ready.length}</button>}
    </>}
  </details>;
}
