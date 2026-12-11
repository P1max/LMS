import React, { useState } from 'react';
import { getApiError, saveData } from '../../shared/api.js';

const labels = {
  ready: 'Можно добавить',
  already: 'Уже в группе',
  new: 'Будет создан аккаунт',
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
  const ready = review?.filter(({ status }) => status === 'ready' || status === 'new').map(({ name, email }) => `${name} ${email}`.trim()) || [];

  function invalidate() {
    setReview(null);
    setFeedback(null);
  }

  async function preview(event) {
    event.preventDefault();
    setBusy(true);
    invalidate();
    try {
      const emails = input.split('\n').map((line) => line.trim()).filter(Boolean);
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
      const { added, created } = await saveData(path, { emails: ready });
      setReview(null);
      setInput(review.filter(({ status }) => !['ready', 'already', 'new'].includes(status)).map(({ email }) => email).join('\n'));
      setFeedback({ message: `Добавлено в группу: ${added + created}, из них новых аккаунтов: ${created}. Студенты входят через «Первый вход» по коду на почту.` });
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
      <label>Студенты: ФИО и почта<textarea placeholder={'Иванова Анна anna@bsuir.by\nПетров Олег oleg@bsuir.by'} rows={4} required maxLength={51000} value={input} disabled={busy} onChange={(event) => {
        setInput(event.target.value);
        invalidate();
      }} /></label>
      <p>До 200 строк, по одному студенту в строке, можно вставить из таблицы деканата. Аккаунты без пароля создадутся сразу, пароль студент задаст сам при первом входе.</p>
      <button className="studio-outline" disabled={busy || !selectedGroupId}>Проверить список</button>
    </form>
    {feedback?.error && <p className="studio-error" role="alert">{feedback.error}</p>}
    {feedback?.message && <p role="status">{feedback.message}</p>}
    {selectedGroupId && review && <>
      <ul className="roster-review">{review.map(({ email, name, status, groupName }) => <li key={email}>
        <span>{name ? `${name} · ${email}` : email}</span><strong>{status === 'assigned' ? `Другая группа · ${groupName}` : labels[status]}</strong>
      </li>)}</ul>
      {ready.length > 0 && <button className="studio-primary" disabled={busy} onClick={apply}>Создать и добавить · {ready.length}</button>}
    </>}
  </details>;
}
