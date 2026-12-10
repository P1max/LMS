import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useResource } from '../../shared/useResource.js';
import ScheduleExport from './ScheduleExport.jsx';

const fullDate = new Intl.DateTimeFormat('ru', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDate = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const clock = new Intl.DateTimeFormat('ru', { hour: '2-digit', minute: '2-digit' });
const meetingLink = (id) => `/schedule?meeting=${id}`;
const format = (formatter, iso) => formatter.format(new Date(iso));

function Upcoming({ meetings }) {
  return <section className="student-panel student-upcoming" id="student-upcoming" aria-labelledby="upcoming-label">
    <header className="student-panel-heading">
      <h2 id="upcoming-label">Ближайшие пары</h2>
      <Link to="/schedule">Всё расписание</Link>
    </header>
    {!meetings.length && <p className="student-empty">Предстоящих пар пока нет.</p>}
    <ul>{meetings.map((meeting) => (
      <li key={meeting.id}>
        <div className="student-time">
          <time dateTime={meeting.startsAt}>{format(clock, meeting.startsAt)}</time>
          <span>{format(shortDate, meeting.startsAt)}</span>
        </div>
        <div className="student-meeting">
          <Link to={meetingLink(meeting.id)}>{meeting.title}</Link>
          <p>{meeting.courseTitle}{meeting.subgroup && ` · подгруппа ${meeting.subgroup}`}</p>
          <p>{meeting.room} · {meeting.durationMinutes} мин.</p>
        </div>
        {meeting.inProgress && <span className="student-in-progress">Идёт сейчас</span>}
      </li>
    ))}</ul>
    {!!meetings.length && <footer><ScheduleExport /></footer>}
  </section>;
}

function Grades({ grades }) {
  return <section className="student-panel" id="student-grades" aria-labelledby="grades-label">
    <header className="student-panel-heading"><h2 id="grades-label">Последние оценки</h2><Link to="/schedule?marks=grades">Все оценки</Link></header>
    {!grades.length && <p className="student-empty">Оценок пока нет.</p>}
    <ul className="student-results">{grades.map(({ id, title, courseTitle, grade, gradedAt }) => (
      <li key={id}>
        <div><Link to={meetingLink(id)}>{courseTitle}</Link><p>{title} · {format(shortDate, gradedAt)}</p></div>
        <span className="student-grade" aria-label={`Оценка ${grade} из 10`}>{grade}</span>
      </li>
    ))}</ul>
  </section>;
}

function Absences({ data }) {
  return <section className="student-panel" id="student-absences" aria-labelledby="absences-label">
    <header className="student-panel-heading"><h2 id="absences-label">Пропуски за 30 дней</h2><Link to="/schedule?marks=absences">Все пропуски</Link></header>
    <dl className="student-counts">
      <div><dt>Без уважительной причины</dt><dd>{data.unexcusedCount}</dd></div>
      <div><dt>По уважительной причине</dt><dd>{data.excusedCount}</dd></div>
    </dl>
    {!data.absences.length && <p className="student-empty">За этот период пропусков нет.</p>}
    <ul className="student-results">{data.absences.map(({ id, title, courseTitle, startsAt, attendance }) => (
      <li key={id}>
        <div><Link to={meetingLink(id)}>{courseTitle}</Link><p>{title} · {format(shortDate, startsAt)}</p></div>
        <span className={attendance === 'absent' ? 'student-absence' : 'student-excused'}>
          {attendance === 'absent' ? 'Н' : 'Уваж.'}
        </span>
      </li>
    ))}</ul>
  </section>;
}

function StudentGlance({ data }) {
  const next = data.upcoming[0];
  return <nav className="student-glance" aria-label="Краткая сводка">
    <a href="#student-upcoming"><span>Ближайшая пара</span><strong>{next ? format(clock, next.startsAt) : '—'}</strong>
      {next && <small>{format(shortDate, next.startsAt)}</small>}</a>
    <a href="#student-grades"><span>Свежая оценка</span><strong>{data.grades[0]?.grade ?? '—'}</strong></a>
    <a href="#student-absences"><span>Пропуски</span><strong>{data.unexcusedCount + data.excusedCount}</strong><small>за 30 дней</small></a>
  </nav>;
}

export default function StudentDashboard({ account }) {
  const [revision, setRevision] = useState(0);
  const { data, loading, error } = useResource('/journal/dashboard', revision, `${account.id}:${account.groupId}:${account.subgroup}`);

  useEffect(() => {
    const refresh = () => setRevision((current) => current + 1);
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, 60000);
    return () => {
      window.removeEventListener('focus', refresh);
      window.clearInterval(timer);
    };
  }, []);

  return <main className="studio-container student-home">
    <header className="student-home-header">
      <div>
        <p>{fullDate.format(new Date())}</p>
        <h1>Личный кабинет</h1>
        {account.displayName && <p>{account.displayName}</p>}
      </div>
      <div className="student-home-actions">
        {account.groupName && <span>Группа {account.groupName}{account.subgroup && ` · подгруппа ${account.subgroup}`}</span>}
        <Link to="/schedule/week">Открыть неделю <span aria-hidden="true">↗</span></Link>
      </div>
    </header>
    {loading && !data && <p role="status">Загружаем расписание и журнал…</p>}
    {error && <div className="student-load-error" role="alert">
      <p>{error}</p>
      <button className="studio-outline" onClick={() => setRevision((current) => current + 1)}>Повторить</button>
    </div>}
    {!account.groupId && <p className="student-group-note">Учебную группу назначает администратор. Открытые курсы доступны в <Link to="/catalog">каталоге</Link>.</p>}
    {data && <><StudentGlance data={data} /><div className="student-grid">
      <Upcoming meetings={data.upcoming} />
      <div className="student-sidebar">
        <Grades grades={data.grades} />
        <Absences data={data} />
      </div>
    </div></>}
  </main>;
}
