import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageBanner from '../../shared/PageBanner.jsx';
import { getApiError, saveData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import { attendanceLabels } from '../journal/meetingLabels.js';
import { gradeTone, shortDay, shortMarks, summarize } from './stats.js';

const attendanceOrder = ['present', 'late', 'absent', 'excused'];

function CellEditor({ cell, onClose, onSaved }) {
  const dialog = useRef(null);
  const [attendance, setAttendance] = useState(cell.record?.attendance ?? '');
  const [grade, setGrade] = useState(cell.record?.grade ?? '');
  const [state, setState] = useState({ saving: false, error: '' });
  useEffect(() => { dialog.current?.showModal(); }, []);

  async function submit(event) {
    event.preventDefault();
    setState({ saving: true, error: '' });
    try {
      const saved = await saveData(`/journal/meetings/${cell.meeting.id}/records/${cell.student.id}`,
        { attendance: attendance || null, grade: grade === '' ? null : Number(grade) }, 'put');
      onSaved({ meetingId: cell.meeting.id, studentId: cell.student.id, ...saved });
    } catch (error) {
      setState({ saving: false, error: getApiError(error) });
    }
  }

  return <dialog ref={dialog} className="gradebook-dialog" aria-labelledby="gradebook-dialog-title" onClose={onClose}>
    <form onSubmit={submit}>
      <h2 id="gradebook-dialog-title">{cell.student.name}</h2>
      <p>{cell.meeting.title} · {shortDay(cell.meeting.startsAt, cell.zone)}</p>
      <fieldset>
        <legend>Посещаемость</legend>
        {attendanceOrder.map((value) => <label key={value}>
          <input type="radio" name="attendance" value={value} checked={attendance === value} onChange={() => setAttendance(value)} />
          {attendanceLabels[value]}
        </label>)}
        <label><input type="radio" name="attendance" value="" checked={attendance === ''} onChange={() => setAttendance('')} />Не отмечена</label>
      </fieldset>
      <label>Оценка<select value={grade} onChange={(event) => setGrade(event.target.value)}>
        <option value="">Без оценки</option>
        {Array.from({ length: 10 }, (_, index) => 10 - index).map((value) => <option key={value} value={value}>{value}</option>)}
      </select></label>
      {state.error && <p className="studio-error" role="alert">{state.error}</p>}
      <div className="meeting-actions">
        <button type="submit" className="studio-primary" disabled={state.saving}>{state.saving ? 'Сохраняем…' : 'Сохранить'}</button>
        <button type="button" className="studio-outline" onClick={() => dialog.current?.close()}>Отмена</button>
        <Link to={`/journal/${cell.meeting.id}`}>Весь журнал занятия</Link>
      </div>
    </form>
  </dialog>;
}

function cellText(record) {
  if (!record) return '';
  const mark = shortMarks[record.attendance] || '';
  if (record.grade !== null && record.grade !== undefined) return mark && mark !== 'оп' ? `${record.grade}/${mark}` : String(record.grade);
  return mark || (record.attendance === 'present' ? '✓' : '');
}

export default function Gradebook({ account }) {
  const [params, setParams] = useSearchParams();
  const options = useResource('/journal/gradebook', 0, account.id);
  const list = options.data || [];
  const fallback = list[0] ?? null; // сразу открываем первую пару «группа + курс», а не пустой экран
  const groupId = params.get('groupId') || (fallback ? String(fallback.groupId) : '');
  const courseId = params.get('courseId') || (fallback ? String(fallback.courseId) : '');
  const selected = groupId && courseId ? `${groupId}:${courseId}` : '';
  const sheet = useResource(selected ? `/journal/gradebook?groupId=${groupId}&courseId=${courseId}` : null, 0, `${account.id}:${selected}`);
  const [records, setRecords] = useState(new Map());
  const [editing, setEditing] = useState(null);
  const data = sheet.data;

  useEffect(() => {
    setRecords(new Map((data?.records || []).map((record) => [`${record.studentId}:${record.meetingId}`, record])));
  }, [data]);

  function choose(value) {
    const [nextGroup, nextCourse] = value.split(':');
    setParams(value ? { groupId: nextGroup, courseId: nextCourse } : {}, { replace: true });
  }

  function saved(record) {
    setRecords((current) => new Map(current).set(`${record.studentId}:${record.meetingId}`, record));
    setEditing(null);
  }

  const meetings = data?.meetings || [];
  const students = data?.students || [];
  const zone = data?.zone;
  return <main className="studio-container gradebook-page">
    <PageBanner title="Ведомость" description="Оценки и посещаемость группы по предмету: строка — студент, столбец — занятие">
      <Link to="/journal">Журнал по занятиям</Link>
    </PageBanner>
    {(options.error || sheet.error) && <p className="studio-error" role="alert">{options.error || sheet.error}</p>}
    {options.data && !list.length && <p>За вами пока не закреплены группы и курсы. Их назначает администратор в разделе «Группы».</p>}
    {list.length > 0 && <section className="admin-surface gradebook-controls">
      <label>Группа и курс<select value={selected} onChange={(event) => choose(event.target.value)}>
        {list.map((item) => <option key={`${item.groupId}:${item.courseId}`} value={`${item.groupId}:${item.courseId}`}>
          {item.groupName} — {item.courseTitle}{account.role === 'admin' ? ` (${item.teacherName})` : ''}
        </option>)}
      </select></label>
      {data && <p className="gradebook-legend">
        <span><b>8</b> оценка</span><span><b className="grades-danger">Н</b> не был</span><span><b>У</b> уважительная</span>
        <span><b>оп</b> опоздал</span><span><b>✓</b> присутствовал</span>
      </p>}
    </section>}
    {sheet.loading && !data && <p role="status">Загружаем ведомость…</p>}
    {data && !meetings.length && <p>Прошедших занятий по этому курсу пока нет.</p>}
    {data && !!meetings.length && <div className="gradebook-scroll" tabIndex={0} role="region" aria-label={`Ведомость ${data.groupName}, ${data.courseTitle}`}>
      <table className="gradebook-table">
        <thead><tr>
          <th scope="col" className="gradebook-name">Студент</th>
          {meetings.map((meeting) => <th scope="col" key={meeting.id}>
            <Link to={`/journal/${meeting.id}`} title={meeting.title}>{shortDay(meeting.startsAt, zone)}</Link>
            {meeting.subgroup && <small>п/г {meeting.subgroup}</small>}
          </th>)}
          <th scope="col" className="gradebook-total">Средний</th>
          <th scope="col" className="gradebook-total">Посещ.</th>
          <th scope="col" className="gradebook-total">Н</th>
        </tr></thead>
        <tbody>{students.map((student) => {
          const own = meetings.map((meeting) => records.get(`${student.id}:${meeting.id}`)).filter(Boolean);
          const stats = summarize(own);
          return <tr key={student.id}>
            <th scope="row" className="gradebook-name"><Link to={`/people/${student.id}`}>{student.name}</Link>
              {student.subgroup && <small>п/г {student.subgroup}</small>}</th>
            {meetings.map((meeting) => {
              const record = records.get(`${student.id}:${meeting.id}`);
              if (meeting.subgroup && student.subgroup && meeting.subgroup !== student.subgroup) {
                return <td key={meeting.id} className="gradebook-off" aria-label="Занятие другой подгруппы" />;
              }
              const text = cellText(record);
              return <td key={meeting.id}>
                <button type="button" className={`gradebook-cell ${gradeTone(record?.grade)} ${record?.attendance === 'absent' ? 'grades-danger' : ''}`}
                  aria-label={`${student.name}, ${shortDay(meeting.startsAt, zone)}: ${text || 'нет отметки'}. Изменить`}
                  onClick={() => setEditing({ student, meeting, record, zone })}>{text}</button>
              </td>;
            })}
            <td className={`gradebook-total ${gradeTone(stats.average)}`}>{stats.average ?? '—'}</td>
            <td className="gradebook-total">{stats.attendance === null ? '—' : `${stats.attendance}%`}</td>
            <td className={`gradebook-total ${stats.absent ? 'grades-danger' : ''}`}>{stats.absent}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>}
    {editing && <CellEditor cell={editing} onClose={() => setEditing(null)} onSaved={saved} />}
    {data && <p className="student-empty">Нажмите на ячейку, чтобы поставить оценку или отметку. Студент сразу получает уведомление.</p>}
  </main>;
}
