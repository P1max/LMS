import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import PageBanner from '../../shared/PageBanner.jsx';
import { getPersonAvatar } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import { Avatar } from '../profile/Profile.jsx';
import { attendanceLabels, showDate } from '../journal/meetingLabels.js';

const roles = { student: 'Студент', teacher: 'Преподаватель', admin: 'Администратор' };

function usePersonAvatar(userId, version) {
  const [image, setImage] = useState(null);
  useEffect(() => {
    if (!version) return;
    const request = new AbortController();
    let url;
    getPersonAvatar(userId, request.signal).then((blob) => {
      url = URL.createObjectURL(blob);
      setImage({ key: `${userId}:${version}`, url });
    }).catch(() => {});
    return () => { request.abort(); if (url) URL.revokeObjectURL(url); };
  }, [userId, version]);
  return image?.key === `${userId}:${version}` ? image.url : null;
}

function Stat({ value, label, tone = '' }) {
  return <div className={`person-stat ${tone}`}><strong>{value}</strong><span>{label}</span></div>;
}

function Progress({ progress }) {
  const visited = progress.present + progress.late;
  const marked = visited + progress.absent; // уважительные пропуски не снижают посещаемость, как в stats.js
  return <section className="profile-card" aria-label="Успеваемость">
    <h2>Успеваемость</h2>
    <div className="person-stats">
      <Stat value={progress.averageGrade ?? '—'} label={`Средний балл · оценок ${progress.grades}`} tone="person-stat-accent" />
      <Stat value={marked ? `${Math.round((visited / marked) * 100)}%` : '—'} label="Посещаемость" />
      <Stat value={progress.absent} label="Пропусков «Н»" tone={progress.absent ? 'person-stat-warn' : ''} />
      <Stat value={progress.excused} label="По уважительной" />
    </div>
    <h3>Последние отметки</h3>
    {progress.recent.length === 0 ? <p className="student-empty">Отметок пока нет.</p> : <ul className="person-list">
      {progress.recent.map((item) => <li key={item.meetingId}>
        <div><strong>{item.title}</strong><p>{item.courseTitle} · {showDate(item.startsAt)}</p></div>
        <span className={item.grade ? 'student-grade' : 'student-absence'}>{item.grade ?? attendanceLabels[item.attendance]}</span>
      </li>)}
    </ul>}
  </section>;
}

export default function Person({ account }) {
  const { userId } = useParams();
  const { data: person, loading, error } = useResource(`/people/${userId}`, 0, account.id);
  const avatar = usePersonAvatar(userId, person?.avatarVersion);
  const self = person?.id === account.id;
  const name = person ? person.displayName || person.email : '';

  return <main className="studio-container person-page">
    <PageBanner title={person ? name : 'Страница пользователя'} description={person && [
      roles[person.role], person.isGroupLeader && 'староста', person.groupName && `группа ${person.groupName}`,
      person.subgroup && `подгруппа ${person.subgroup}`,
    ].filter(Boolean).join(' · ')}>
      {self && <Link to="/profile">Редактировать профиль</Link>}
      {person && !self && <Link to={`/messages/${person.id}`}>Написать сообщение</Link>}
    </PageBanner>
    {loading && <p role="status">Загружаем страницу…</p>}
    {error && <p role="alert" className="studio-error">{error}</p>}
    {person && <div className="profile-grid">
      <section className="profile-card profile-summary" aria-label="Карточка">
        <Avatar name={name} src={avatar} className="profile-avatar-large" />
        <div><h2>{name}</h2><p><a href={`mailto:${person.email}`}>{person.email}</a></p></div>
        <dl>
          <div><dt>Роль</dt><dd>{roles[person.role]}{person.isGroupLeader && ' · староста'}</dd></div>
          {person.role === 'student' && <div><dt>Группа</dt><dd>{person.groupName || 'Не назначена'}{person.subgroup && ` · подгруппа ${person.subgroup}`}</dd></div>}
          <div><dt>В системе с</dt><dd>{new Date(person.createdAt).toLocaleDateString('ru')}</dd></div>
        </dl>
      </section>
      <div className="person-main">
        {person.progress && <Progress progress={person.progress} />}
        {person.role === 'student' && !person.progress && <section className="profile-card">
          <h2>Успеваемость</h2><p className="student-empty">Оценки и пропуски видят сам студент, его преподаватели и администратор.</p>
        </section>}
        {person.teachers.length > 0 && <section className="profile-card" aria-label="Преподаватели группы">
          <h2>Преподаватели</h2>
          <ul className="person-list">{person.teachers.map((teacher) => <li key={`${teacher.id}:${teacher.courseTitle}`}>
            <Link to={`/people/${teacher.id}`}>{teacher.name}</Link><span>{teacher.courseTitle}</span>
          </li>)}</ul>
        </section>}
        {person.teaching.length > 0 && <section className="profile-card" aria-label="Ведёт занятия">
          <h2>Ведёт занятия</h2>
          <ul className="person-list">{person.teaching.map((item) => <li key={`${item.groupId}:${item.courseTitle}`}>
            <strong>{item.courseTitle}</strong><span>{item.groupName}</span>
          </li>)}</ul>
        </section>}
        {person.classmates.length > 0 && <section className="profile-card" aria-label="Одногруппники">
          <h2>Группа {person.groupName} · {person.classmates.length}</h2>
          <ul className="person-people">{person.classmates.map((mate) => <li key={mate.id}>
            <Link to={`/people/${mate.id}`} aria-current={mate.id === person.id ? 'page' : undefined}>
              <Avatar name={mate.name} />{mate.name}</Link>
            {mate.isGroupLeader && <span className="person-badge">староста</span>}
            {mate.subgroup && <span className="person-muted">п/г {mate.subgroup}</span>}
          </li>)}</ul>
        </section>}
      </div>
    </div>}
  </main>;
}
