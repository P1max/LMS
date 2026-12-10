import React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageBanner from '../../shared/PageBanner.jsx';
import { useResource } from '../../shared/useResource.js';
import { campusInputDate } from '../facilities/time.js';
import MeetingList from '../journal/MeetingList.jsx';
import { attendanceLabels } from '../journal/meetingLabels.js';
import ScheduleExport from './ScheduleExport.jsx';

const markFilters = { grades: 'Только с оценкой', absences: 'Только пропуски' };

function PersonalMarks({ meeting }) {
  return <dl>
    <div><dt>Посещаемость</dt><dd>{attendanceLabels[meeting.attendance] || 'Не отмечена'}</dd></div>
    <div><dt>Оценка</dt><dd>{meeting.grade ?? 'Не выставлена'}</dd></div>
  </dl>;
}

export default function StudentSchedule({ account }) {
  const { data, loading, error } = useResource('/journal/schedule', 0, `${account.id}:${account.groupId}:${account.subgroup}`);
  const [params, setParams] = useSearchParams();
  const meetingId = params.get('meeting');
  const courses = new Map(data?.map(({ courseId, courseTitle }) => [String(courseId), courseTitle]));
  const course = params.get('course') || '';
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const marks = params.get('marks') || '';
  const invalidPeriod = from && to && from > to;
  const zone = data?.[0]?.scheduleZone;
  const meetings = data?.filter((meeting) => {
    if (meetingId) return String(meeting.id) === meetingId;
    if (invalidPeriod || (course && String(meeting.courseId) !== course)) return false;
    if (marks === 'grades' && meeting.grade === null) return false;
    if (marks === 'absences' && meeting.attendance !== 'absent' && meeting.attendance !== 'excused') return false;
    if (!from && !to) return true;
    const day = campusInputDate(meeting.startsAt, zone).slice(0, 10);
    return (!from || day >= from) && (!to || day <= to);
  });

  function filter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  return <main className="studio-container">
    <PageBanner title="Моё расписание">
      <Link to="/schedule/week">Недельная сетка</Link><ScheduleExport />
    </PageBanner>
    <p>{account.groupName ? `Группа ${account.groupName}${account.subgroup ? ` · подгруппа ${account.subgroup}` : ''}. Посещаемость и оценки отображаются рядом с занятиями.` :
      'Расписание учебных занятий и ваши отметки.'}</p>
    {loading && <p role="status">Загружаем расписание…</p>}
    {error && <p role="alert">{error}</p>}
    {meetingId && <p><Link to="/schedule">Показать все занятия</Link></p>}
    {!meetingId && !!data?.length && <section className="schedule-filters" aria-label="Фильтры личного расписания">
      <label>Курс<select value={course} onChange={(event) => filter('course', event.target.value)}>
        <option value="">Все курсы</option>
        {course && !courses.has(course) && <option value={course}>Выбранный курс недоступен</option>}
        {[...courses].sort((a, b) => a[1].localeCompare(b[1], 'ru')).map(([id, title]) =>
          <option key={id} value={id}>{title}</option>)}
      </select></label>
      <label>Отметки<select value={marks} onChange={(event) => filter('marks', event.target.value)}>
        <option value="">Все занятия</option>
        {Object.entries(markFilters).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></label>
      <label>С даты<input type="date" name="from" value={from} onChange={(event) => filter('from', event.target.value)} /></label>
      <label>По дату<input type="date" name="to" value={to} onChange={(event) => filter('to', event.target.value)} /></label>
      {(course || from || to || marks) && <button type="button" className="studio-outline"
        onClick={() => setParams({}, { replace: true })}>Сбросить фильтры</button>}
    </section>}
    {invalidPeriod && !meetingId && <p className="studio-error" role="alert">Дата окончания должна быть не раньше даты начала.</p>}
    {meetingId && meetings?.length === 0 && <p>Занятие недоступно в вашем расписании.</p>}
    {!meetingId && data?.length === 0 && <p>Пока нет занятий.{!account.groupName && ' Учебную группу назначает администратор.'}</p>}
    {!meetingId && !invalidPeriod && !!data?.length && meetings?.length === 0 && <p role="status">По выбранным фильтрам занятий нет.</p>}
    {!!meetings?.length && <MeetingList meetings={meetings} zone={zone} renderDetails={(meeting) => <PersonalMarks meeting={meeting} />} />}
  </main>;
}
