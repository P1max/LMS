import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import PageBanner from '../../shared/PageBanner.jsx';
import { getApiError, getAvatar, saveData, uploadAvatar } from '../../shared/api.js';

const roles = { student: 'Студент', teacher: 'Преподаватель', admin: 'Администратор' };

export function Avatar({ name, src, className = '' }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map((word) => [...word][0]).join('').toLocaleUpperCase('ru');
  return <span className={`profile-avatar ${className}`} aria-hidden="true">
    {src ? <img src={src} alt="" /> : initials}
  </span>;
}

export function useAvatar(accountId, version) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    if (!accountId || !version) return;
    const request = new AbortController();
    let url;
    getAvatar(request.signal).then((blob) => {
      if (request.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setImage({ accountId, version, url });
    }).catch(() => {});
    return () => {
      request.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [accountId, version]);
  return image && image.accountId === accountId && image.version === version ? image.url : null;
}

export default function Profile({ account, avatar, onUpdate, onPasswordChanged }) {
  const [name, setName] = useState(account.displayName || '');
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState(null);
  const file = useRef(null);

  async function run(field, action, message) {
    setBusy(field);
    setFeedback(null);
    try {
      onUpdate(await action());
      setFeedback({ message });
    } catch (error) {
      setFeedback({ message: getApiError(error), error: true });
    } finally {
      setBusy('');
    }
  }

  function selectPhoto(event) {
    const photo = event.target.files?.[0];
    event.target.value = '';
    if (!photo) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type) || photo.size > 4 * 1024 * 1024) {
      setFeedback({ error: true, message: 'Выберите фото JPEG, PNG или WebP размером до 4 МБ' });
      return;
    }
    run('photo', () => uploadAvatar(photo), 'Фото профиля обновлено');
  }

  return <main className="studio-container profile-page">
    <PageBanner title="Мой профиль"><Link to={`/people/${account.id}`}>Моя публичная страница</Link></PageBanner>
    <div className="profile-grid">
      <section className="profile-card profile-summary" aria-label="Учётная запись">
        <Avatar name={account.displayName || account.email} src={avatar} className="profile-avatar-large" />
        <div>
          <h2>{account.displayName || 'Укажите ваше имя'}</h2>
          <p>{account.email}</p>
          <span className={account.emailVerifiedAt ? 'profile-verified' : 'profile-unverified'}>
            {account.emailVerifiedAt ? 'Почта подтверждена' : 'Почта без подтверждения'}
          </span>
        </div>
        <dl>
          <div><dt>Роль</dt><dd>{roles[account.role]}{account.isGroupLeader && ' · староста'}</dd></div>
          {account.role === 'student' && <div><dt>Учебная группа</dt><dd>{account.groupName || 'Ожидает назначения'}{account.subgroup && ` · подгруппа ${account.subgroup}`}</dd></div>}
        </dl>
      </section>
      <section className="profile-card" aria-label="Настройки профиля">
        <h2>Настройки профиля</h2>
        <form className="profile-form" onSubmit={(event) => {
          event.preventDefault();
          run('name', () => saveData('/profile', { displayName: name }, 'patch'), 'Имя сохранено');
        }}>
          <label>Имя и фамилия<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} minLength={2} maxLength={90} required /></label>
          <p>Это имя будет отображаться в новых сообщениях в обсуждениях.</p>
          <button className="studio-primary" disabled={!!busy || name.trim() === (account.displayName || '')}>Сохранить имя</button>
        </form>
        <div className="profile-photo">
          <h3>Фото профиля</h3>
          <p>JPEG, PNG или WebP, до 4 МБ.</p>
          <input type="file" aria-label="Файл фотографии" accept="image/jpeg,image/png,image/webp" ref={file} onChange={selectPhoto} disabled={!!busy} hidden />
          <div className="profile-actions">
            <button className="studio-outline" disabled={!!busy} onClick={() => file.current.click()}>Загрузить фото</button>
            {account.avatarVersion && <button className="studio-outline" disabled={!!busy}
              onClick={() => run('photo', () => saveData('/profile/avatar', undefined, 'delete'), 'Фото профиля удалено')}>Удалить фото</button>}
          </div>
        </div>
        {feedback && <p className={feedback.error ? 'studio-error' : 'profile-feedback'} role={feedback.error ? 'alert' : 'status'}>{feedback.message}</p>}
      </section>
      <PasswordSettings onChanged={onPasswordChanged} />
    </div>
  </main>;
}

function PasswordSettings({ onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function changePassword(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = fields.get('password');
    if (password !== fields.get('repeatPassword')) {
      setError('Новый пароль и повтор должны совпадать');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveData('/profile/password', { currentPassword: fields.get('currentPassword'), password }, 'put');
      onChanged();
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  return <section className="profile-card profile-security" aria-label="Безопасность профиля">
    <h2>Безопасность</h2>
    <p>После смены пароля потребуется войти заново на всех устройствах.</p>
    <form className="profile-form" onSubmit={changePassword}>
      <label>Текущий пароль<input name="currentPassword" autoComplete="current-password" type="password" maxLength={72} required /></label>
      <label>Новый пароль<input name="password" autoComplete="new-password" type="password" minLength={8} maxLength={72} required /></label>
      <label>Повторите новый пароль<input name="repeatPassword" autoComplete="new-password" type="password" minLength={8} maxLength={72} required /></label>
      {error && <p className="studio-error" role="alert">{error}</p>}
      <button className="studio-outline" disabled={busy}>Изменить пароль</button>
    </form>
  </section>;
}
