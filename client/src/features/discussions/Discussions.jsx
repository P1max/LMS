import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import PageBanner from '../../shared/PageBanner.jsx';
import { Link, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { getApiError, getData } from '../../shared/api.js';
import DiscussionInsights from './DiscussionInsights.jsx';
import { useResource } from '../../shared/useResource.js';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || 'http://localhost:3000';
const roleLabels = { teacher: 'Преподаватель', admin: 'Администратор' };
const when = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' });
const roomPath = (groupId, courseId) => `/discussions/groups/${groupId}/courses/${courseId}`;

export function Discussions({ account }) {
  const { data, loading, error } = useResource('/discussions/rooms', 0, account.id);
  return <main className="studio-container">
    <PageBanner title="Обсуждения" description="Выберите курс своей учебной группы." />
    {loading && <p role="status">Загружаем обсуждения…</p>}
    {error && <p role="alert">{error}</p>}
    {data?.length === 0 && <p>У вашей учётной записи пока нет доступных обсуждений. Группы и курсы назначает администратор.</p>}
    {!!data?.length && <ul className="material-list">{data.map(({ groupId, groupName, courseId, courseTitle }) => (
      <li key={`${groupId}:${courseId}`}>
        <div><strong>{courseTitle}</strong><p>{groupName}</p></div>
        <Link className="studio-outline" to={roomPath(groupId, courseId)}>Открыть обсуждение</Link>
      </li>
    ))}</ul>}
  </main>;
}

function mergeMessages(current, additional) {
  const messages = new Map(current.map((message) => [message.id, message]));
  for (const message of additional) messages.set(message.id, message);
  return [...messages.values()].sort((left, right) => left.id.localeCompare(right.id));
}

function Room({ account, room }) {
  const { groupId, groupName, courseId, courseTitle } = room;
  const base = roomPath(groupId, courseId);
  const path = `${base}/messages`;
  const topics = useResource(`${base}/lessons`, 0, account.id);
  const [connection, setConnection] = useState('Подключаемся…');
  const [connected, setConnected] = useState(false);
  const [messages, setMessages] = useState([]);
  const [before, setBefore] = useState(null);
  const [loading, setLoading] = useState(true);
  const [olderBusy, setOlderBusy] = useState(false);
  const [text, setText] = useState('');
  const [lessonId, setLessonId] = useState('');
  const [insightsRevision, setInsightsRevision] = useState(0);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [historyError, setHistoryError] = useState('');
  const [revision, setRevision] = useState(0);
  const socketRef = useRef(null);
  const listRef = useRef(null);
  const pendingRef = useRef(null);
  const scroll = useRef('end');
  const olderAnchor = useRef(null);
  const olderRequest = useRef(null);

  useEffect(() => {
    const socket = io(SOCKET_URL, { auth: { token: localStorage.getItem('token'), groupId, courseId }, autoConnect: false });
    socketRef.current = socket;
    let active = true;
    let historyRequest;

    socket.on('chat:ready', async () => {
      setConnected(true);
      setConnection('На связи');
      setHistoryError('');
      historyRequest?.abort();
      historyRequest = new AbortController();
      const { signal } = historyRequest;
      try {
        const page = await getData(path, signal);
        if (!active || signal.aborted) return;
        if (listRef.current && listRef.current.scrollHeight - listRef.current.scrollTop - listRef.current.clientHeight < 80) {
          scroll.current = 'end';
        }
        setMessages((current) => mergeMessages(current, page.messages));
        // Keep the older end of a timeline that the reader has already extended.
        setBefore((current) => olderAnchor.current ? current : page.before);
      } catch (error) {
        if (active && !signal.aborted) setHistoryError(getApiError(error));
      } finally {
        if (active && !signal.aborted) setLoading(false);
      }
    });
    socket.on('chat:message', (message) => {
      if (message.lessonId) setInsightsRevision((current) => current + 1);
      const list = listRef.current;
      if (list && list.scrollHeight - list.scrollTop - list.clientHeight < 80 && scroll.current !== 'anchor') scroll.current = 'end';
      setMessages((current) => mergeMessages(current, [message]));
    });
    socket.on('connect_error', (error) => {
      setConnected(false);
      setLoading(false);
      setConnection(error.message === 'xhr poll error' ? 'Сервер недоступен. Переподключаемся…' : error.message);
    });
    socket.on('disconnect', (reason) => {
      setConnected(false);
      setSending(false);
      setConnection(reason === 'io server disconnect' ? 'Доступ к обсуждению нужно проверить заново' : 'Связь потеряна. Переподключаемся…');
    });
    socket.connect();
    return () => {
      active = false;
      historyRequest?.abort();
      olderRequest.current?.abort();
      socket.removeAllListeners();
      socket.disconnect();
      if (socketRef.current === socket) socketRef.current = null;
    };
  }, [groupId, courseId, path, revision]);

  useLayoutEffect(() => {
    if (!listRef.current) return;
    if (scroll.current === 'end') listRef.current.scrollTop = listRef.current.scrollHeight;
    if (scroll.current === 'anchor') listRef.current.scrollTop = listRef.current.scrollHeight - olderAnchor.current.distance;
    scroll.current = null;
  }, [messages]);

  async function loadOlder() {
    if (!before || olderBusy) return;
    setOlderBusy(true);
    setHistoryError('');
    const request = new AbortController();
    olderRequest.current = request;
    try {
      const page = await getData(`${path}?before=${encodeURIComponent(before)}`, request.signal);
      if (request.signal.aborted) return;
      const list = listRef.current;
      olderAnchor.current = { distance: list.scrollHeight - list.scrollTop };
      scroll.current = 'anchor';
      setMessages((current) => mergeMessages(current, page.messages));
      setBefore(page.before);
    } catch (error) {
      if (!request.signal.aborted) setHistoryError(getApiError(error));
    } finally {
      if (olderRequest.current === request) setOlderBusy(false);
    }
  }

  function send(event) {
    event.preventDefault();
    const socket = socketRef.current;
    const message = text.trim();
    if (!socket?.connected || !connected || !message || sending) return;
    const selectedLesson = lessonId ? Number(lessonId) : null;
    if (pendingRef.current?.text !== message || pendingRef.current.lessonId !== selectedLesson) {
      pendingRef.current = { text: message, lessonId: selectedLesson, clientId: crypto.randomUUID() };
    }
    setSending(true);
    setSendError('');
    socket.timeout(7000).emit('chat:send', pendingRef.current, (timeoutError, result) => {
      if (socketRef.current !== socket) return;
      setSending(false);
      if (timeoutError || !result?.ok) {
        setSendError(timeoutError ? 'Ответ не получен. Нажмите «Отправить» снова' : result.error);
        return;
      }
      pendingRef.current = null;
      scroll.current = 'end';
      setText('');
      setMessages((current) => mergeMessages(current, [result.message]));
    });
  }

  return <main className="studio-container">
    <Link to="/discussions">Все обсуждения</Link>
    <PageBanner title={courseTitle} description={`Обсуждение группы ${groupName}`} />
    {account.role !== 'student' && <DiscussionInsights path={`${base}/insights`} revision={insightsRevision} accountId={account.id} />}
    <section className="discussion-panel">
      <div className="discussion-toolbar">
        <p role="status">{connection}</p>
        {!connected && <button className="studio-outline" onClick={() => { setLoading(true); setOlderBusy(false); setRevision((current) => current + 1); }}>Переподключиться</button>}
        {before && connected && <button className="studio-outline" onClick={loadOlder} disabled={olderBusy}>Загрузить предыдущие</button>}
        {historyError && connected && <button className="studio-outline" onClick={() => { setLoading(true); setRevision((current) => current + 1); }}>Повторить загрузку</button>}
      </div>
      {historyError && <p className="studio-error" role="alert">{historyError}</p>}
      <ol className="discussion-thread" ref={listRef} aria-label="История обсуждения">
        {loading && <li>Загружаем историю…</li>}
        {!loading && !historyError && messages.length === 0 && <li>Напишите первое сообщение.</li>}
        {messages.map((message) => <li key={message.id} className={message.authorId === account.id ? 'discussion-own' : ''}>
          <div className="discussion-byline"><strong>{message.authorId === account.id ? 'Вы' : message.author}</strong>
            {roleLabels[message.authorRole] && <span>{roleLabels[message.authorRole]}</span>}
            <time dateTime={message.createdAt}>{when.format(new Date(message.createdAt))}</time></div>
          {message.lessonId && <span className="discussion-topic">
            Вопрос по занятию · {topics.data?.find((topic) => topic.id === message.lessonId)?.title || 'Занятие'}
          </span>}
          <p>{message.text}</p>
        </li>)}
      </ol>
      <form className="discussion-compose" onSubmit={send}>
        {account.role === 'student' && !!topics.data?.length && <label className="discussion-topic-select">
          Тема сообщения
          <select value={lessonId} onChange={(event) => setLessonId(event.target.value)} disabled={sending}>
            <option value="">Обсуждение курса</option>
            {topics.data.map(({ id, title }) => <option key={id} value={id}>Вопрос · {title}</option>)}
          </select>
        </label>}
        <label>Сообщение<textarea rows={2} value={text} maxLength={1000} disabled={sending} onChange={(event) => setText(event.target.value)} /></label>
        <button className="studio-primary" disabled={!connected || !text.trim() || sending}>{sending ? 'Отправляем…' : 'Отправить'}</button>
      </form>
      {sendError && <p className="studio-error" role="alert">{sendError}</p>}
    </section>
  </main>;
}

export function DiscussionRoom({ account }) {
  const { groupId, courseId } = useParams();
  const { data, loading, error } = useResource('/discussions/rooms', 0, account.id);
  const room = data?.find((item) => String(item.groupId) === groupId && String(item.courseId) === courseId);
  if (room) return <Room key={`${account.id}:${groupId}:${courseId}`} account={account} room={room} />;
  return <main className="studio-container"><Link to="/discussions">Все обсуждения</Link>
    <p role={loading ? 'status' : 'alert'}>{loading ? 'Проверяем доступ…' : error || 'Обсуждение недоступно'}</p></main>;
}
