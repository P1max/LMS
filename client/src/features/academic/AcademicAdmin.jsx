import React, { useState } from 'react';
import PageBanner from '../../shared/PageBanner.jsx';
import { getApiError, saveData } from '../../shared/api.js';
import TeacherInvitations from './TeacherInvitations.jsx';
import RosterImport from './RosterImport.jsx';
import { useResource } from '../../shared/useResource.js';

const roleLabels = { student: 'Студент', teacher: 'Преподаватель', admin: 'Администратор' };

function UserEditor({ user, groups, disabled, save, ownAccount }) {
  const [role, setRole] = useState(user.role);
  const [group, setGroup] = useState(String(user.groupId ?? ''));
  const [subgroup, setSubgroup] = useState(String(user.subgroup ?? ''));
  return <form className="academic-row user-editor" onSubmit={(event) => {
    event.preventDefault();
    save(`/academic/users/${user.id}`, { role, groupId: role === 'student' && group ? Number(group) : null, subgroup: role === 'student' && group && subgroup ? Number(subgroup) : null }, 'put', 'Доступ пользователя обновлён');
  }}>
    <strong>{user.email}{ownAccount && ' (вы)'}</strong>
    <label>Роль<select value={role} onChange={(event) => setRole(event.target.value)} disabled={ownAccount}>
      {Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    <label>Учебная группа<select name="groupId" disabled={role !== 'student'} value={group} onChange={(event) => { setGroup(event.target.value); setSubgroup(''); }}>
      <option value="">Без группы</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
    </select></label>
    <label>Подгруппа<select disabled={role !== 'student' || !group} value={subgroup} onChange={(event) => setSubgroup(event.target.value)}>
      <option value="">Не назначена</option><option value="1">Первая</option><option value="2">Вторая</option>
    </select></label>
    <button className="studio-outline" disabled={disabled || ownAccount}>Сохранить доступ</button>
  </form>;
}

function GroupEditor({ group, users, assignments, courses, disabled, save }) {
  const members = users.filter((user) => user.groupId === group.id);
  const teachers = users.filter((user) => user.role === 'teacher');
  const [courseId, setCourseId] = useState('');
  const assignment = assignments.find((item) => item.groupId === group.id && String(item.courseId) === courseId);
  const groupAssignments = assignments.filter((item) => item.groupId === group.id);
  return <details className="academic-panel group-editor">
    <summary>
      <strong>{group.name}</strong>
      <span>Студентов: {members.length} · Назначений: {groupAssignments.length}</span>
    </summary>
    <form key={`${group.name}:${group.leaderId}`} className="academic-row" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      save(`/academic/groups/${group.id}`, { name: fields.get('name'), leaderId: Number(fields.get('leaderId')) || null }, 'put', 'Группа обновлена');
    }}>
      <label>Название группы<input name="name" defaultValue={group.name} required maxLength={60} /></label>
      <label>Староста<select name="leaderId" defaultValue={group.leaderId ?? ''}>
        <option value="">Не назначен</option>{members.map((user) => <option key={user.id} value={user.id}>{user.email}</option>)}
      </select></label>
      <button className="studio-outline" disabled={disabled}>Сохранить группу</button>
      <button type="button" className="danger" disabled={disabled} onClick={() => {
        if (window.confirm(`Удалить группу «${group.name}»?`)) {
          void save(`/academic/groups/${group.id}`, undefined, 'delete', 'Группа удалена');
        }
      }}>Удалить группу</button>
    </form>
    <h3>Курсы и преподаватели</h3>
    {groupAssignments.length ? <ul className="assignment-list">{groupAssignments.map((item) => (
      <li key={item.courseId}><span>{courses.find(({ id }) => id === item.courseId)?.title || `Курс №${item.courseId}`}</span>
        <span>{users.find(({ id }) => id === item.teacherId)?.email}</span>
        <button className="studio-outline" disabled={disabled} onClick={() => save(`/academic/groups/${group.id}/assignments/${item.courseId}`, { teacherId: null }, 'put', 'Назначение снято')}>Снять назначение</button>
      </li>
    ))}</ul> : <p>Преподаватели пока не назначены.</p>}
    <form className="academic-row" onSubmit={(event) => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      save(`/academic/groups/${group.id}/assignments/${courseId}`, { teacherId: Number(fields.get('teacherId')) }, 'put', 'Преподаватель назначен');
    }}>
      <label>Курс<select value={courseId} onChange={(event) => setCourseId(event.target.value)} required>
        <option value="" disabled>Выберите курс</option>{courses.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
      </select></label>
      <label>Преподаватель<select key={`${courseId}:${assignment?.teacherId}`} name="teacherId" required defaultValue={assignment?.teacherId ?? ''}>
        <option value="" disabled>Выберите преподавателя</option>{teachers.map(({ id, email }) => <option key={id} value={id}>{email}</option>)}
      </select></label>
      <button className="studio-primary" disabled={disabled || !teachers.length}>Назначить</button>
    </form>
    <details><summary>Состав группы · {members.length}</summary>
      {members.length ? <ul>{members.map(({ id, email, subgroup }) => <li key={id}>{email}{subgroup && ` · подгруппа ${subgroup}`}{id === group.leaderId && ' · Староста'}</li>)}</ul> : <p>Добавьте студентов через раздел «Пользователи».</p>}
    </details>
  </details>;
}

export default function AcademicAdmin({ account }) {
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState({});
  const [search, setSearch] = useState('');
  const [groupSearch, setGroupSearch] = useState('');
  const users = useResource('/admin/users', revision, account.id);
  const groups = useResource('/academic/groups', revision, account.id);
  const courses = useResource('/courses');
  const isLoading = users.loading || groups.loading || courses.loading;
  const error = users.error || groups.error || courses.error;
  const disabled = busy || isLoading;

  async function save(path, body, method, message) {
    setBusy(true);
    setResult({});
    try {
      await saveData(path, body, method);
      setRevision((current) => current + 1);
      setResult({ message });
      return true;
    } catch (requestError) {
      setResult({ error: getApiError(requestError) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const visibleGroups = groups.data?.groups.filter(({ name }) => name.toLocaleLowerCase('ru').includes(groupSearch.trim().toLocaleLowerCase('ru')));
  const visibleUsers = users.data?.filter(({ email }) => email.toLowerCase().includes(search.trim().toLowerCase()));

  return <main className="studio-container academic-page">
    <PageBanner title="Группы и доступ" description="Состав групп, старосты и назначения по курсам">
      <a href="#study-groups">Группы</a>
      {users.data && <a href="#academic-users">Пользователи</a>}
    </PageBanner>
    {error && <p className="studio-error" role="alert">{error}</p>}
    {(result.error || result.message) && <div className="academic-feedback" data-error={Boolean(result.error)}>
      <p role={result.error ? 'alert' : 'status'}>{result.error || result.message}</p>
      <button type="button" className="studio-outline" aria-label="Закрыть уведомление" onClick={() => setResult({})}>×</button>
    </div>}
    {isLoading && !groups.data && <p role="status">Загружаем группы и пользователей…</p>}
    <section id="study-groups" className="admin-surface">
      <div className="section-heading"><h2>Учебные группы</h2>
        <label>Поиск группы<input type="search" value={groupSearch} maxLength={60} placeholder="Название группы…"
          onChange={(event) => setGroupSearch(event.target.value)} /></label>
      </div>
      <form className="academic-row create-group" onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        if (await save('/academic/groups', { name: fields.get('name') }, 'post', 'Группа создана')) {
          form.reset();
          setGroupSearch('');
        }
      }}>
        <label>Новая группа<input name="name" required maxLength={60} placeholder="Например, ИТ-21" /></label>
        <button className="studio-primary" disabled={disabled}>Создать группу</button>
      </form>
      {visibleGroups && users.data && courses.data && <div className="academic-groups">
        {!visibleGroups.length && <p>{groupSearch.trim() ? 'Группы не найдены.' : 'Учебных групп пока нет.'}</p>}
        {visibleGroups.map((group) => (
          <GroupEditor key={group.id} group={group} users={users.data} courses={courses.data}
            assignments={groups.data.assignments} disabled={disabled} save={save} />
        ))}
      </div>}
    </section>
    <TeacherInvitations accountId={account.id} />
    {groups.data && <RosterImport groups={groups.data.groups} onSaved={() => setRevision((current) => current + 1)} />}
    {groups.data && visibleUsers && <section className="admin-surface" id="academic-users">
      <div className="section-heading"><h2>Пользователи</h2>
        <label>Поиск по почте<input type="search" maxLength={254} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      </div>
      {!visibleUsers.length && <p>Пользователи не найдены.</p>}
      {visibleUsers.map((user) => (
        <UserEditor key={`${user.id}:${user.role}:${user.groupId}:${user.subgroup}`} user={user} groups={groups.data.groups} disabled={disabled} save={save} ownAccount={user.id === account.id} />
      ))}
    </section>}
  </main>;
}
