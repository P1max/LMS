import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getApiError, login, register, saveData } from '../../shared/api.js';

export default function EmailAccess({ onAccess, recovery = false }) {
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('email');
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const wait = Math.max(0, Math.ceil((deadline - now) / 1000));

  useEffect(() => {
    if (!deadline) return;
    const timer = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  async function sendCode() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { resendAfter } = await saveData(recovery ? '/auth/recovery-code' : '/auth/registration-code', { email });
      const current = Date.now();
      setNow(current);
      setDeadline(current + resendAfter * 1000);
      setStep('code');
      setNotice(recovery
        ? 'Если адрес подтверждён, на него придёт код. Проверьте папку «Спам».'
        : 'Если деканат создал аккаунт на этот адрес, придёт код. Проверьте папку «Спам». Уже активировали аккаунт — войдите с паролем.');
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(event) {
    event.preventDefault();
    if (step === 'email') return sendCode();
    const fields = new FormData(event.currentTarget);
    const credentials = { email, password: fields.get('password') };
    setBusy(true);
    setError('');
    try {
      const payload = { ...credentials, code: fields.get('code') };
      if (recovery) {
        await saveData('/auth/password-reset', payload);
        onAccess(location.state?.next || '/profile');
        return;
      }
      await register(payload);
      onAccess(await login(credentials));
      navigate(location.state?.next || '/student', { replace: true });
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  return <main className="studio-container">
    <section className="access-panel">
      <h1>{recovery ? 'Восстановление доступа' : 'Первый вход'}</h1>
      {!recovery && step === 'email' && <p>Введите почту, которую вы сообщили деканату. Мы пришлём код, после него вы зададите пароль.</p>}
      <p className="registration-step">Шаг {step === 'email' ? '1' : '2'} из 2</p>
      {step === 'code' && <p className="registration-address">Код для <strong>{email}</strong></p>}
      <form onSubmit={confirm}>
        {step === 'email' ? <label>Электронная почта
          <input value={email} onChange={(event) => setEmail(event.target.value)} name="email" autoComplete="email" type="email" maxLength={254} required />
        </label> : <>
          <label>Код из письма<input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required /></label>
          <label>{recovery ? 'Новый пароль' : 'Пароль'}<input name="password" autoComplete="new-password" type="password" minLength={8} maxLength={72} required /></label>
        </>}
        {error && <p className="studio-error" role="alert">{error}</p>}
        <button className="studio-primary" disabled={busy}>{step === 'email' ? 'Получить код' : recovery ? 'Сохранить новый пароль' : 'Задать пароль и войти'}</button>
      </form>
      {step === 'code' && <>
        {notice && <p role="status">{notice}</p>}
        <div className="profile-actions registration-controls">
          <button className="studio-outline" disabled={busy || wait > 0} onClick={sendCode}>{wait ? `Повторить через ${wait} с` : 'Отправить код ещё раз'}</button>
          <button className="studio-outline" disabled={busy} onClick={() => { setStep('email'); setError(''); }}>Изменить адрес</button>
        </div>
      </>}
      <p><Link to="/login" state={location.state}>{recovery ? 'Вернуться ко входу' : 'Уже задали пароль? Войти'}</Link></p>
    </section>
  </main>;
}
