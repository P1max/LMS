import React, { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { usePreferences } from './state/PreferencesContext.jsx';

export default function RegisterPage({ session }) {
  const { state } = useLocation();
  const { t } = usePreferences();
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  const requested = state?.from;
  const destination = requested?.pathname === '/dashboard'
    ? { pathname: requested.pathname, search: requested.search, hash: requested.hash }
    : '/dashboard';

  if (session.user) return <Navigate to={destination} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const credentials = Object.fromEntries(new FormData(form));
    if (!credentials.password) {
      setError(t('enterPassword'));
      return;
    }
    if (!form.elements.email.validity.valid) {
      setError(t('enterValidEmail'));
      return;
    }
    if (credentials.password !== credentials.passwordConfirmation) {
      setError(t('passwordsDiffer'));
      return;
    }

    setError(null);
    setPending(true);
    try {
      await session.signUp(credentials);
    } catch (failure) {
      setError(t(failure.message));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel login-panel">
      <h1>{t('registration')}</h1>
      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <label>
          {t('email')}
          <input name="email" type="email" maxLength={254} autoComplete="username" required />
        </label>
        <label>
          {t('password')}
          <input name="password" type="password" maxLength={72} autoComplete="new-password" required />
        </label>
        <label>
          {t('repeatPassword')}
          <input name="passwordConfirmation" type="password" maxLength={72} autoComplete="new-password" required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="button" type="submit" disabled={pending || session.loading}>
          {pending ? t('creatingAccount') : t('createAccount')}
        </button>
      </form>
      <p>{t('haveAccount')} <Link className="text-link" to="/login" state={{ from: state?.from }}>{t('signInAction')}</Link></p>
    </section>
  );
}
