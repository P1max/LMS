import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageBanner from '../../shared/PageBanner.jsx';
import { getData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import MeetingEditor from './MeetingEditor.jsx';
import MeetingList from './MeetingList.jsx';
import ScheduleAudit from './ScheduleAudit.jsx';
import ScheduleExcel from './ScheduleExcel.jsx';

export default function Journal({ account }) {
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(null);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [params] = useSearchParams();
  const roomParam = params.get('roomId');
  const slotParam = params.get('at') || '';
  const durationParam = Number(params.get('minutes'));
  const admin = account.role === 'admin';
  const courses = useResource(admin ? '/learning/courses' : null);
  const groups = useResource(admin ? '/academic/groups' : null, 0, account.id);
  const facilities = useResource(admin ? '/facilities' : null, 0, account.id);
  const prefill = {
    roomId: facilities.data?.rooms.some(({ id, enabled }) => enabled && String(id) === roomParam) ? roomParam : '',
    at: /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(slotParam) ? slotParam : '',
    minutes: Number.isInteger(durationParam) && durationParam >= 5 && durationParam <= 480 ? durationParam : 85,
  };
  const meetings = useResource('/journal/meetings', revision, account.id);
  const rows = meetings.data || [];
  const query = search.trim().toLocaleLowerCase('ru');
  const visible = rows.filter((meeting) =>
    (filter === 'all' || String(meeting.groupId) === filter) &&
    (!query || [meeting.title, meeting.courseTitle, meeting.groupName, meeting.room].some((value) => value?.toLocaleLowerCase('ru').includes(query))));
  // Сначала сегодняшние и будущие пары, прошедшие — свёрнуты и идут от последней.
  const now = Date.now();
  const ended = (meeting) => new Date(meeting.startsAt).getTime() + meeting.durationMinutes * 60000 < now;
  const upcoming = visible.filter((meeting) => !ended(meeting));
  const past = visible.filter(ended).reverse();
  const actions = (meeting) => <div className="meeting-actions">
    <Link className="studio-outline" to={`/journal/${meeting.id}`}>Открыть журнал</Link>
    {admin && <button className="studio-outline" onClick={() => editMeeting(meeting)}>Редактировать</button>}
  </div>;
  const filters = new Map(rows.map(({ groupId, groupName }) => [String(groupId), groupName || 'Без группы']));
  const error = groups.error || courses.error || facilities.error || meetings.error;
  const editorReady = Boolean(admin && groups.data && courses.data && facilities.data);
  useEffect(() => {
    if (editorReady && prefill.roomId && prefill.at) document.getElementById('meeting-editor')?.scrollIntoView({ block: 'start' });
  }, [editorReady, prefill.roomId, prefill.at]);
  function editMeeting(meeting) {
    setEditing(meeting);
    requestAnimationFrame(() => {
      const editor = document.getElementById('meeting-editor');
      editor?.focus({ preventScroll: true });
      editor?.scrollIntoView({ block: 'start' });
    });
  }
  return <main className="studio-container journal-page">
    <PageBanner title="Журнал занятий" description={admin ? 'Расписание, оценки и посещаемость' :
      account.role === 'teacher' ? 'Журнал ваших групп и курсов' : 'Посещаемость вашей группы'}>
      <Link to="/schedule/week">Недельная сетка</Link>
      {admin && <Link to="/planning">Планирование семестра</Link>}
    </PageBanner>
    {error && <p className="studio-error" role="alert">{error}</p>}
    {meetings.loading && !meetings.data && <p role="status">Загружаем занятия…</p>}
    <section className="admin-surface" aria-labelledby="journal-meetings-heading">
      <div className="section-heading"><h2 id="journal-meetings-heading">Занятия в расписании</h2>
        {editorReady && <div className="meeting-actions">
          <a href="#meeting-editor" className="studio-outline" onClick={() => setEditing(null)}>Добавить занятие</a>
          <a href="#journal-tools">Excel и проверка</a>
        </div>}
      </div>
      <div className="journal-filters">
        <label>Поиск занятия<input type="search" placeholder="Тема, курс или аудитория…" maxLength={120} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {filters.size > 1 && <label>Группа <select aria-label="Группа" value={filter} onChange={(event) => setFilter(event.target.value)}>
          <option value="all">Все группы</option>{[...filters].map(([id, name]) => <option value={id} key={id}>{name}</option>)}
        </select></label>}
      </div>
      {meetings.data && !visible.length && <p>{query ? 'Занятия по этому запросу не найдены.' : 'В этой группе пока нет занятий.'}</p>}
      {!!upcoming.length && <MeetingList meetings={upcoming} renderDetails={actions} />}
      {meetings.data && !upcoming.length && !!past.length && <p>Предстоящих занятий нет.</p>}
      {!!past.length && <details className="journal-past" open={!upcoming.length || !!query}>
        <summary>Прошедшие занятия ({past.length}), сначала последние</summary>
        <MeetingList meetings={past} renderDetails={actions} />
      </details>}
    </section>
    {editorReady && <MeetingEditor key={editing?.id || `new:${params}`} prefill={prefill} editing={editing} onEdit={setEditing}
      groups={groups.data} meetings={rows} courses={courses.data} facilities={facilities.data} accountId={account.id} onSaved={() => setRevision((current) => current + 1)} />}
    {admin && <section id="journal-tools" aria-label="Инструменты расписания">
      {groups.data && <ScheduleExcel accountId={account.id} groups={groups.data.groups} onSaved={() => setRevision((current) => current + 1)} />}
      {facilities.data && <ScheduleAudit accountId={account.id} zone={facilities.data.zone} revision={revision}
        onEdit={async (id) => editMeeting(await getData(`/journal/meetings/${id}`))} />}
    </section>}
  </main>;
}
