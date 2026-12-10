import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getApiError, saveData } from '../../shared/api.js';

export default function AcceptTeacherInvite() {
  const [secret] = useState(() => window.location.hash.slice(1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
    }
  }, []);

  async function accept(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = fields.get('password');
    if (password !== fields.get('repeatPassword')) {
      setError('Пароли должны совпадать');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const account = await saveData('/auth/accept-teacher-invitation', { secret, password });
      navigate('/login', { replace: true, state: { invitedTeacherEmail: account.email } });
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  return <main className="studio-container">
    <section className="access-panel">
      <h1>Приглашение преподавателя</h1>
      {/^[a-zA-Z0-9_-]{43}$/.test(secret) ? <>
        <p>Задайте пароль для входа в кабинет преподавателя.</p>
        <form onSubmit={accept}>
          <label>Новый пароль<input name="password" autoComplete="new-password" type="password" minLength={8} maxLength={72} required /></label>
          <label>Повторите пароль<input name="repeatPassword" autoComplete="new-password" type="password" minLength={8} maxLength={72} required /></label>
          {error && <p className="studio-error" role="alert">{error}</p>}
          <button className="studio-primary" disabled={busy}>Принять приглашение</button>
        </form>
      </> : <p role="alert">Откройте полную ссылку из письма. Если срок истёк, попросите администратора отправить новое приглашение.</p>}
      <Link to="/login">Перейти ко входу</Link>
    </section>
  </main>;
}
