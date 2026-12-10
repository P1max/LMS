import React, { useEffect, useState } from 'react';
import { NavLink } from 'react-router-dom';
import { getData } from '../../shared/api.js';

export default function MessagesLink({ accountId }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    const load = () => document.visibilityState === 'visible' &&
      getData('/messages/unread').then(({ count: value }) => alive && setCount(value)).catch(() => {});
    load();
    const timer = setInterval(load, 15000);
    window.addEventListener('focus', load);
    window.addEventListener('lms:messages-read', load);
    return () => { alive = false; clearInterval(timer); window.removeEventListener('focus', load); window.removeEventListener('lms:messages-read', load); };
  }, [accountId]);
  return <NavLink to="/messages">Сообщения{count > 0 && <span className="unread-count" aria-label={`непрочитанных: ${count}`}>{count}</span>}</NavLink>;
}
