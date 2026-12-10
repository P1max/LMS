import React, { createContext, useContext, useEffect, useState } from 'react';
import PageBanner from '../../shared/PageBanner.jsx';
import { Link, NavLink } from 'react-router-dom';
import { getApiError, saveData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';

const NotificationsContext = createContext(null);
const when = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' });
const labels = {
  journal: 'Обновлена оценка или посещаемость',
  scheduled: 'Добавлено занятие',
  rescheduled: 'Изменились сведения о занятии',
  cancelled: 'Занятие отменено',
  restored: 'Занятие восстановлено',
};

export function NotificationsProvider({ accountId, children }) {
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision((current) => current + 1);
  const request = useResource(accountId ? '/notifications' : null, revision, accountId);

  useEffect(() => {
    if (!accountId) return;
    function refreshVisible() {
      if (document.visibilityState === 'visible') setRevision((current) => current + 1);
    }
    const timer = window.setInterval(refreshVisible, 20000);
    window.addEventListener('focus', refreshVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshVisible);
    };
  }, [accountId]);

  return <NotificationsContext.Provider value={{ ...request, refresh }}>{children}</NotificationsContext.Provider>;
}

export function NotificationsLink() {
  const { data } = useContext(NotificationsContext);
  return <NavLink to="/notifications">Уведомления{!!data?.unread && <span className="unread-count">{data.unread}</span>}</NavLink>;
}

export function Notifications() {
  const { data, loading, error, refresh } = useContext(NotificationsContext);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  async function markRead() {
    setSaving(true);
    setSaveError('');
    try {
      await saveData('/notifications/read', { through: data.items[0].id }, 'put');
      refresh();
    } catch (error) {
      setSaveError(getApiError(error));
    } finally {
      setSaving(false);
    }
  }

  return <main className="studio-container">
    <PageBanner title="Уведомления" description="Изменения в расписании и журнале." />
    {loading && !data && <p role="status">Загружаем уведомления…</p>}
    {(error || saveError) && <p className="studio-error" role="alert">{error || saveError}</p>}
    {data?.items.length === 0 && <p>Уведомлений пока нет.</p>}
    {!!data?.items.length && <>
      <div className="notification-toolbar">
        <Link to="/schedule">Моё расписание</Link>
        <button className="studio-outline" onClick={markRead} disabled={!data.unread || loading || saving}>Прочитать все</button>
      </div>
      <ul className="material-list">{data.items.map((item) => (
        <li key={item.id}>
          <div><strong>{labels[item.kind]}</strong>
            {item.title && <p><Link to={`/schedule?meeting=${item.meetingId}`}>{item.title}</Link></p>}
            <p><time dateTime={item.createdAt}>{when.format(new Date(item.createdAt))}</time></p></div>
          {!item.readAt && <span className="unread-count">Новое</span>}
        </li>
      ))}</ul>
    </>}
  </main>;
}
