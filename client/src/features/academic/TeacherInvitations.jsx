import React, { useState } from 'react';
import { getApiError, saveData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';

const listPath = '/academic/teacher-invitations';
const labels = { pending: 'Ожидает', accepted: 'Принято', expired: 'Истекло', revoked: 'Отозвано' };
const when = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' });

export default function TeacherInvitations({ accountId }) {
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  const [revision, setRevision] = useState(0);
  const [cursor, setCursor] = useState(null);
  const [result, setResult] = useState(null);
  const { data, loading, error } = useResource(opened ? listPath + (cursor ? `?before=${cursor}` : '') : null, revision, accountId);

  async function update(path, method, body, message) {
    setBusy(true);
    setResult(null);
    try {
      await saveData(path, body, method);
      setResult({ message });
      setRevision((current) => current + 1);
      return true;
    } catch (requestError) {
      setResult({ error: getApiError(requestError) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  return <details className="academic-panel teacher-invites" onToggle={(event) => setOpened(event.currentTarget.open)}>
    <summary>Пригласить преподавателя</summary>
    <form className="roster-form" onSubmit={async (event) => {
      event.preventDefault();
      if (await update(listPath, 'post', { email }, 'Приглашение отправлено')) {
        setEmail('');
        setCursor(null);
      }
    }}>
      <label>Почта преподавателя<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} disabled={busy} /></label>
      <p>Ссылка действует 48 часов. Повторное приглашение заменит предыдущую ссылку.</p>
      <button className="studio-primary" disabled={busy}>Отправить приглашение</button>
    </form>
    {(result?.error || error) && <p className="studio-error" role="alert">{result?.error || error}</p>}
    {result?.message && <p role="status">{result.message}</p>}
    {loading && !data && <p role="status">Загружаем приглашения…</p>}
    {data?.items.length === 0 && <p>Приглашений пока нет.</p>}
    {!!data?.items.length && <ul className="teacher-invite-list" aria-label="Приглашения преподавателей">
      {data.items.map((invite) => <li key={invite.id}>
        <div><strong>{invite.email}</strong>
          <p>{when.format(new Date(invite.createdAt))} · отправил {invite.invitedByEmail}</p>
          {invite.status === 'pending' && <p>Действует до {when.format(new Date(invite.expiresAt))}</p>}
        </div>
        <div className="teacher-invite-actions">
          <span className={`teacher-invite-state teacher-invite-${invite.status}`}>{labels[invite.status]}</span>
          {invite.status === 'pending' && <button className="studio-outline" disabled={busy || loading}
            onClick={() => update(`${listPath}/${invite.id}`, 'delete', undefined, 'Приглашение отозвано')}>Отозвать</button>}
        </div>
      </li>)}
    </ul>}
    <div className="teacher-invite-actions">
      {cursor && <button className="studio-outline" disabled={loading} onClick={() => setCursor(null)}>К последним</button>}
      {data?.before && <button className="studio-outline" disabled={loading} onClick={() => setCursor(data.before)}>Более ранние</button>}
    </div>
  </details>;
}
