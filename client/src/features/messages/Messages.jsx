import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { getApiError, getData, saveData } from '../../shared/api.js';
import { Avatar } from '../profile/Profile.jsx';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3000';
const roles = { student: 'Студент', teacher: 'Преподаватель', admin: 'Администратор' };
const time = (value) => new Date(value).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
const day = (value) => new Date(value).toLocaleDateString('ru', { day: 'numeric', month: 'long' });

export default function Messages({ account }) {
  const { userId } = useParams();
  const activeId = userId ? Number(userId) : null;
  const navigate = useNavigate();
  const [contacts, setContacts] = useState(null);
  const [filter, setFilter] = useState('');
  const [thread, setThread] = useState(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('connecting');
  const [typing, setTyping] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const socketRef = useRef(null);
  const activeRef = useRef(activeId);
  const listRef = useRef(null);
  activeRef.current = activeId;

  const loadContacts = () => getData('/messages/contacts').then(setContacts).catch((e) => setError(getApiError(e)));

  useEffect(() => { loadContacts(); }, []);

  useEffect(() => {
    if (!activeId) { setThread(null); return undefined; }
    const controller = new AbortController();
    setThread(null);
    getData(`/messages/with/${activeId}`, controller.signal).then((data) => {
      setThread({ ...data, userId: activeId });
      setContacts((list) => list?.map((item) => item.id === activeId ? { ...item, unread: 0 } : item));
      window.dispatchEvent(new Event('lms:messages-read'));
    }).catch((e) => { if (!controller.signal.aborted) setThread({ userId: activeId, error: getApiError(e) }); });
    return () => controller.abort();
  }, [activeId]);

  useEffect(() => {
    const socket = io(`${SOCKET_URL.replace(/\/$/, "")}/direct`, { auth: { token: localStorage.getItem('token') } });
    socketRef.current = socket;
    socket.on('connect', () => setStatus('online'));
    socket.on('disconnect', () => setStatus('offline'));
    socket.on('connect_error', () => setStatus('offline'));
    socket.on('dm:typing', ({ from }) => {
      setTyping(from);
      clearTimeout(socket.typingTimer);
      socket.typingTimer = setTimeout(() => setTyping(null), 2500);
    });
    socket.on('dm:message', (message) => {
      const other = message.fromId === account.id ? message.toId : message.fromId;
      const open = other === activeRef.current;
      if (open) {
        setThread((current) => current && current.userId === other && !current.messages.some(({ id }) => id === message.id)
          ? { ...current, messages: [...current.messages, message] } : current);
        if (message.fromId !== account.id) saveData(`/messages/with/${other}/read`).catch(() => {});
        setTyping(null);
      }
      setContacts((list) => {
        if (!list) return list;
        const updated = list.map((item) => item.id === other
          ? { ...item, last: message, unread: open || message.fromId === account.id ? 0 : item.unread + 1 } : item);
        return updated.sort((a, b) => (b.last ? Date.parse(b.last.createdAt) : 0) - (a.last ? Date.parse(a.last.createdAt) : 0));
      });
    });
    return () => { socket.removeAllListeners(); socket.disconnect(); };
  }, [account.id]);

  useLayoutEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [thread?.messages?.length, thread?.userId]);

  async function loadOlder() {
    const first = thread.messages[0];
    const data = await getData(`/messages/with/${activeId}?before=${first.id}`);
    setThread((current) => ({ ...current, messages: [...data.messages, ...current.messages], hasMore: data.hasMore }));
  }

  function send(event) {
    event.preventDefault();
    const value = text.trim();
    if (!value || !socketRef.current) return;
    setSending(true);
    setError('');
    socketRef.current.timeout(7000).emit('dm:send', { to: activeId, text: value, clientId: crypto.randomUUID() }, (timeout, result) => {
      setSending(false);
      if (timeout) return setError('Сервер не ответил. Попробуйте ещё раз');
      if (!result.ok) return setError(result.error);
      setText('');
      return undefined;
    });
  }

  const shown = (contacts ?? []).filter((item) => `${item.name} ${item.groupName ?? ''}`.toLocaleLowerCase('ru').includes(filter.toLocaleLowerCase('ru')));
  const contact = thread?.contact || contacts?.find(({ id }) => id === activeId);
  let lastDay = '';

  return <main className="studio-container messages-page">
    <div className={`messages-shell ${activeId ? 'has-thread' : ''}`}>
      <aside className="messages-contacts" aria-label="Собеседники">
        <header><h1>Сообщения</h1>
          <span className={`messages-status messages-${status}`}>{status === 'online' ? 'онлайн' : status === 'offline' ? 'нет связи' : 'подключение…'}</span>
        </header>
        <input type="search" placeholder="Найти человека или группу" value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Поиск собеседника" />
        {!contacts && !error && <p role="status">Загружаем…</p>}
        {contacts?.length === 0 && <p className="student-empty">Пока не с кем переписываться: вы не состоите в группе.</p>}
        <ul>{shown.map((item) => <li key={item.id}>
          <button type="button" aria-current={item.id === activeId ? 'true' : undefined} onClick={() => navigate(`/messages/${item.id}`)}>
            <Avatar name={item.name} />
            <span className="messages-contact-text">
              <strong>{item.name}</strong>
              <small>{item.last ? `${item.last.fromId === account.id ? 'Вы: ' : ''}${item.last.text}` : [roles[item.role], item.groupName, item.isGroupLeader && 'староста'].filter(Boolean).join(' · ')}</small>
            </span>
            {item.unread > 0 && <span className="messages-unread" aria-label={`Непрочитанных: ${item.unread}`}>{item.unread}</span>}
          </button>
        </li>)}</ul>
      </aside>
      <section className="messages-thread" aria-label="Переписка">
        {!activeId && <div className="messages-empty"><p>Выберите собеседника слева.</p>
          <p className="student-empty">Студенты пишут одногруппникам и своим преподавателям, преподаватели — студентам своих групп и коллегам. Сообщения приходят мгновенно через WebSocket.</p></div>}
        {activeId && <>
          <header className="messages-thread-head">
            <button type="button" className="messages-back" onClick={() => navigate('/messages')} aria-label="К списку">←</button>
            {contact && <><Avatar name={contact.name} /><div><Link to={`/people/${contact.id}`}><strong>{contact.name}</strong></Link>
              <small>{typing === activeId ? 'печатает…' : [roles[contact.role], contact.groupName].filter(Boolean).join(' · ')}</small></div></>}
          </header>
          <div className="messages-list" ref={listRef}>
            {thread?.error && <p role="alert" className="studio-error">{thread.error}</p>}
            {!thread && <p role="status">Загружаем переписку…</p>}
            {thread?.hasMore && <button type="button" className="studio-outline messages-older" onClick={loadOlder}>Показать раньше</button>}
            {thread?.messages?.length === 0 && <p className="student-empty messages-hint">Напишите первое сообщение.</p>}
            {thread?.messages?.map((message) => {
              const label = day(message.createdAt);
              const divider = label !== lastDay ? <p className="messages-day" key={`d:${message.id}`}>{label}</p> : null;
              lastDay = label;
              return <React.Fragment key={message.id}>{divider}
                <div className={`messages-bubble ${message.fromId === account.id ? 'mine' : ''}`}>
                  <p>{message.text}</p><time dateTime={message.createdAt}>{time(message.createdAt)}{message.fromId === account.id && message.readAt ? ' · прочитано' : ''}</time>
                </div></React.Fragment>;
            })}
          </div>
          {thread?.contact && <form className="messages-compose" onSubmit={send}>
            <textarea rows={1} value={text} maxLength={1000} placeholder="Сообщение" aria-label="Текст сообщения" onChange={(event) => {
              setText(event.target.value);
              socketRef.current?.emit('dm:typing', { to: activeId });
            }} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) send(event); }} />
            <button className="studio-primary" disabled={sending || !text.trim() || status !== 'online'}>Отправить</button>
          </form>}
          {error && <p role="alert" className="studio-error messages-error">{error}</p>}
        </>}
      </section>
    </div>
  </main>;
}
