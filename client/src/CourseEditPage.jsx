import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { deleteCourse, loadCourse, saveCourse, useCatalogRequest } from './lms.js';
import { usePreferences } from './state/PreferencesContext.jsx';

const statuses = ['draft', 'published', 'archived'];

// Страница доступна только администратору: маршрут закрыт RequireAuth с role="admin".
export default function CourseEditPage() {
  const { id } = useParams();
  const { data: course, error } = useCatalogRequest(loadCourse, id);
  const { t } = usePreferences();
  if (error) {
    return (
      <section className="panel message-panel">
        <p role="alert">{error.status === 404 || error.status === 400 ? t('courseNotFound') : t(error.message)}</p>
        <Link className="button" to="/catalog">{t('backToCatalog')}</Link>
      </section>
    );
  }
  if (!course) return <section className="panel message-panel"><p role="status">{t('loading')}</p></section>;
  return <CourseForm key={course.id} course={course} />;
}

// Те же поля, что в форме правки ПЗ2.
const fields = ['title', 'description', 'teacher', 'durationHours', 'status'];
const pick = (course) => Object.fromEntries(fields.map((field) => [field, course[field]]));

function readForm(form) {
  const values = Object.fromEntries(new FormData(form));
  return {
    title: values.title.trim(),
    description: values.description.trim(),
    teacher: values.teacher.trim(),
    durationHours: Number(values.durationHours),
    status: values.status,
  };
}

function CourseForm({ course }) {
  const navigate = useNavigate();
  const { t } = usePreferences();
  // baseline — версия курса, от которой администратор начал правку; values — что показано в форме.
  const [edit, setEdit] = useState({ baseline: pick(course), values: pick(course), conflicts: {}, round: 0 });
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  function fail(failure) {
    if (failure.status === 404) setError(t('courseDeleted'));
    else if (failure.status === 400) setError(`${t('checkFields')} ${failure.details ?? ''}`);
    else if (failure.status === 409) setError(t('courseHasLessons'));
    else if (failure.status === 401 || failure.status === 403) setError(t('sessionExpired'));
    else setError(t(failure.message));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const draft = readForm(event.currentTarget);
    setPending(true);
    setError(null);
    try {
      // Как в ПЗ2: если курс успели изменить, не затираем чужие правки, а показываем расхождения.
      // shortcut: проверка и запись — два запроса, гонка в доли секунды возможна; для строгой защиты нужен If-Match на сервере.
      const current = pick(await loadCourse(undefined, course.id));
      const conflicts = {};
      const merged = { ...current };
      for (const field of fields) {
        const changedInDatabase = current[field] !== edit.baseline[field];
        const changedByEditor = draft[field] !== edit.baseline[field];
        if (changedByEditor) merged[field] = draft[field];
        if (changedInDatabase && changedByEditor && current[field] !== draft[field]) conflicts[field] = current[field];
      }
      const changedInDatabase = fields.some((field) => current[field] !== edit.baseline[field]);
      if (changedInDatabase) {
        setEdit({ baseline: current, values: merged, conflicts, round: edit.round + 1 });
        setError(t('changedMeanwhile'));
        setPending(false);
        return;
      }
      await saveCourse(course.id, draft);
      navigate(`/catalog/${course.id}`);
    } catch (failure) {
      fail(failure);
      setPending(false);
    }
  }

  async function handleDelete() {
    if (!window.confirm(t('confirmDelete'))) return;
    setPending(true);
    setError(null);
    try {
      await deleteCourse(course.id);
      navigate('/catalog');
    } catch (failure) {
      fail(failure);
      setPending(false);
    }
  }

  const hint = (field) => field in edit.conflicts &&
    <small className="field-conflict">{t('otherValue')}: «{field === 'status' ? t(`status_${edit.conflicts[field]}`) : edit.conflicts[field]}»</small>;

  return (
    <section className="panel login-panel">
      <Link className="back-link" to={`/catalog/${course.id}`}>← {t('backToCourse')}</Link>
      <p className="eyebrow">{t('courseNumber')}{course.id}</p>
      <h1>{t('editCourse')}</h1>
      <form key={edit.round} className="login-form" onSubmit={handleSubmit}>
        <label>{t('title')}<input name="title" defaultValue={edit.values.title} maxLength={30} required />{hint('title')}</label>
        <label>{t('description')}<input name="description" defaultValue={edit.values.description} maxLength={50} required />{hint('description')}</label>
        <label>{t('teacher')}<input name="teacher" defaultValue={edit.values.teacher} maxLength={25} required />{hint('teacher')}</label>
        <label>{t('durationHours')}<input name="durationHours" type="number" min="1" max="10000" step="1" defaultValue={edit.values.durationHours} required />{hint('durationHours')}</label>
        <label>{t('status')}
          <select name="status" defaultValue={edit.values.status}>
            {statuses.map((status) => <option key={status} value={status}>{t(`status_${status}`)}</option>)}
          </select>{hint('status')}
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="dashboard-actions">
          <button className="button" type="submit" disabled={pending}>{pending ? t('saving') : t('save')}</button>
          <button className="button danger-button" type="button" disabled={pending} onClick={handleDelete}>{t('deleteCourse')}</button>
        </div>
      </form>
    </section>
  );
}
