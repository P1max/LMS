import React from 'react';
import { Link } from 'react-router-dom';
import PageBanner from '../../shared/PageBanner.jsx';
import { useResource } from '../../shared/useResource.js';
import { attendanceLabels } from '../journal/meetingLabels.js';
import { gradeTone, shortDay, summarize } from './stats.js';

function Stat({ value, label, tone = '' }) {
  return <div className={`person-stat ${tone}`}><strong>{value ?? '—'}</strong><span>{label}</span></div>;
}

function CourseCard({ course, zone }) {
  const stats = summarize(course.meetings);
  const grades = course.meetings.filter((meeting) => meeting.grade !== null);
  const absences = course.meetings.filter((meeting) => meeting.attendance === 'absent' || meeting.attendance === 'excused');
  return <article className="grades-course" aria-labelledby={`course-${course.id}`}>
    <header>
      <div><h2 id={`course-${course.id}`}>{course.title}</h2>
        {course.teacher && <p>{course.teacher}</p>}</div>
      <dl className="grades-figures">
        <div><dt>Средний</dt><dd className={gradeTone(stats.average)}>{stats.average ?? '—'}</dd></div>
        <div><dt>Посещаемость</dt><dd>{stats.attendance === null ? '—' : `${stats.attendance}%`}</dd></div>
        <div><dt>Пропуски «Н»</dt><dd className={stats.absent ? 'grades-danger' : ''}>{stats.absent}</dd></div>
      </dl>
    </header>
    {grades.length ? <ol className="grades-chips" aria-label={`Оценки по курсу ${course.title}`}>
      {grades.map((meeting) => <li key={meeting.id}>
        <Link to={`/schedule?meeting=${meeting.id}`} className={`grades-chip ${gradeTone(meeting.grade)}`}
          title={`${meeting.title}, ${shortDay(meeting.startsAt, zone)}`}>
          <strong>{meeting.grade}</strong><span>{shortDay(meeting.startsAt, zone)}</span>
        </Link>
      </li>)}
    </ol> : <p className="student-empty">Оценок пока нет.</p>}
    {absences.length > 0 && <p className="grades-absences">
      Пропуски: {absences.map((meeting, index) => <React.Fragment key={meeting.id}>{index > 0 && ', '}
        <Link to={`/schedule?meeting=${meeting.id}`} title={attendanceLabels[meeting.attendance]}>
          {shortDay(meeting.startsAt, zone)}{meeting.attendance === 'excused' ? ' (уваж.)' : ''}
        </Link></React.Fragment>)}
    </p>}
    <footer>{course.past} из {course.total} занятий прошло · <Link to={`/schedule?course=${course.id}`}>все занятия курса</Link></footer>
  </article>;
}

export default function Grades({ account }) {
  const { data, loading, error } = useResource('/journal/schedule', 0, `${account.id}:${account.groupId}:${account.subgroup}`);
  const zone = data?.[0]?.scheduleZone;
  const now = Date.now();
  const courses = new Map();
  for (const meeting of data || []) {
    if (meeting.cancelledAt) continue;
    const course = courses.get(meeting.courseId) || { id: meeting.courseId, title: meeting.courseTitle, teacher: meeting.teacherName, meetings: [], past: 0, total: 0 };
    course.total += 1;
    if (new Date(meeting.startsAt).getTime() <= now || meeting.grade !== null || meeting.attendance) {
      course.past += 1;
      course.meetings.push(meeting);
    }
    courses.set(meeting.courseId, course);
  }
  const list = [...courses.values()].sort((a, b) => a.title.localeCompare(b.title, 'ru'));
  const overall = summarize(list.flatMap((course) => course.meetings));

  return <main className="studio-container grades-page">
    <PageBanner title="Успеваемость" description={account.groupName ? `Группа ${account.groupName} · оценки и посещаемость по каждому предмету` : 'Оценки и посещаемость по предметам'}>
      <Link to="/schedule">Все занятия списком</Link>
    </PageBanner>
    {loading && <p role="status">Загружаем оценки…</p>}
    {error && <p className="studio-error" role="alert">{error}</p>}
    {data && !list.length && <p>Пока нет занятий.{!account.groupName && ' Учебную группу назначает администратор.'}</p>}
    {!!list.length && <>
      <section className="person-stats" aria-label="Итог по всем предметам">
        <Stat value={overall.average} label={`Средний балл · ${overall.graded} оценок`} tone="person-stat-accent" />
        <Stat value={overall.attendance === null ? null : `${overall.attendance}%`} label="Посещаемость по отмеченным парам" />
        <Stat value={overall.absent} label="Пропусков «Н»" tone={overall.absent ? 'person-stat-warn' : ''} />
        <Stat value={overall.excused} label="По уважительной причине" />
      </section>
      <div className="grades-list">{list.map((course) => <CourseCard key={course.id} course={course} zone={zone} />)}</div>
    </>}
  </main>;
}
