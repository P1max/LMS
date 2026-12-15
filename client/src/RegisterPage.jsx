import React, { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';

export default function RegisterPage({ session }) {
  const { state } = useLocation();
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
      setError('Введите пароль');
      return;
    }
    if (!form.elements.email.validity.valid) {
      setError('Введите корректную электронную почту');
      return;
    }
    if (credentials.password !== credentials.passwordConfirmation) {
      setError('Пароли не совпадают');
      return;
    }

    setError(null);
    setPending(true);
    try {
      await session.signUp(credentials);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel login-panel">
      <h1>Регистрация</h1>
      <form className="login-form" onSubmit={handleSubmit} noValidate>
        <label>
          Электронная почта
          <input name="email" type="email" maxLength={254} autoComplete="username" required />
        </label>
        <label>
          Пароль
          <input name="password" type="password" maxLength={72} autoComplete="new-password" required />
        </label>
        <label>
          Повторите пароль
          <input name="passwordConfirmation" type="password" maxLength={72} autoComplete="new-password" required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="button" type="submit" disabled={pending || session.loading}>
          {pending ? 'Создаём аккаунт…' : 'Создать аккаунт'}
        </button>
      </form>
      <p>Уже есть аккаунт? <Link className="text-link" to="/login" state={{ from: state?.from }}>Войти</Link></p>
    </section>
  );
}
