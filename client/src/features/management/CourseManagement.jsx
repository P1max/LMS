import React, { useEffect, useState } from 'react';
import PageBanner from '../../shared/PageBanner.jsx';
import CourseConflict from './CourseConflict.jsx';
import {
  addCourse,
  fetchCourses,
  getApiError,
  removeCourse,
  updateCourse,
} from '../../shared/api.js';

const emptyForm = {
  title: '',
  description: '',
  teacher: '',
  durationHours: '',
  status: 'draft',
  startDate: '',
};

function courseForm(course) {
  return {
    title: course.title, description: course.description, teacher: course.teacher,
    durationHours: String(course.durationHours), status: course.status, startDate: course.startDate?.slice(0, 10) ?? '',
  };
}

function coursePayload(form) {
  return {
    title: form.title.trim(), description: form.description.trim(), teacher: form.teacher.trim(),
    durationHours: Number(form.durationHours), status: form.status, startDate: form.startDate || null,
  };
}

function versionConflict(error) {
  const response = error.response?.data;
  return response?.code === 'COURSE_VERSION_CONFLICT' ? response.data : null;
}

function CourseManagement() {
  const [courses, setCourses] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [conflict, setConflict] = useState(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const timerId = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 350);

    return () => clearTimeout(timerId);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadCourses() {
      setLoading(true);
      setError('');

      try {
        const data = await fetchCourses({
          search: debouncedSearch,
          status: filter,
          signal: controller.signal,
        });
        setCourses(data);
      } catch (requestError) {
        if (requestError.code !== 'ERR_CANCELED') {
          setError(getApiError(requestError));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadCourses();

    return () => controller.abort();
  }, [debouncedSearch, filter, reloadKey]);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((currentForm) => ({ ...currentForm, [name]: value }));
    setFormError('');
  }

  function resetForm() {
    setForm(emptyForm);
    setEditing(null);
    setConflict(null);
    setFormError('');
  }

  function applyConflict(latest, merged) {
    setEditing(latest);
    setForm(merged);
    setConflict(null);
    setNotice('Проверьте объединённые поля и сохраните изменения.');
  }

  function compareEdits(latest) {
    const original = courseForm(editing);
    const current = courseForm(latest);
    const merged = { ...current };
    const fields = [];
    for (const key of Object.keys(current)) {
      if (form[key].trim() === original[key].trim() || form[key].trim() === current[key].trim()) continue;
      if (current[key].trim() === original[key].trim()) merged[key] = form[key];
      else fields.push({ key, saved: current[key], draft: form[key] });
    }
    setCourses((items) => items.map((item) => item.id === latest.id ? latest : item));
    if (fields.length) setConflict({ latest, merged, fields });
    else applyConflict(latest, merged);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setNotice('');
    setError('');
    setFormError('');
    if (['title', 'teacher', 'description', 'durationHours'].some((key) => !form[key].trim())) {
      setFormError('Заполните название, описание, преподавателя и количество часов.');
      return;
    }

    const data = coursePayload(form);
    let changes = data;
    if (editing) {
      const baseline = coursePayload(courseForm(editing));
      changes = Object.fromEntries(Object.entries(data).filter(([key, value]) => value !== baseline[key]));
      if (!Object.keys(changes).length) {
        setNotice('В курсе нет изменений.');
        return;
      }
    }

    setSaving(true);
    try {
      if (editing) await updateCourse(editing.id, changes, editing.version);
      else await addCourse(data);
      resetForm();
      setReloadKey((key) => key + 1);
      setNotice(editing ? 'Курс обновлён.' : 'Курс добавлен.');
    } catch (requestError) {
      const latest = versionConflict(requestError);
      if (editing && latest) compareEdits(latest);
      else setFormError(getApiError(requestError));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(course) {
    if (!window.confirm(`Удалить курс «${course.title}»?`)) return;
    setNotice('');
    setError('');
    setSaving(true);
    try {
      await removeCourse(course.id, course.version);
      if (editing?.id === course.id) resetForm();
      setReloadKey((key) => key + 1);
      setNotice('Курс удалён.');
    } catch (requestError) {
      const latest = versionConflict(requestError);
      if (latest) setCourses((items) => items.map((item) => item.id === latest.id ? latest : item));
      setError(latest ? 'Курс изменился. Проверьте карточку и подтвердите удаление ещё раз.' : getApiError(requestError));
    } finally {
      setSaving(false);
    }
  }

  function startEditing(course) {
    setEditing(course);
    setForm(courseForm(course));
    setConflict(null);
    setFormError('');
    setNotice('');
  }

  return (
    <main className="studio-container course-management">
      <PageBanner title="Управление курсами" />
      <section className="card">
        <h2>{!editing ? 'Добавить курс' : 'Редактировать курс'}</h2>
        {conflict && <CourseConflict key={conflict.latest.version} conflicts={conflict.fields} onResolve={(choices) => {
          const merged = { ...conflict.merged };
          for (const { key, draft, saved } of conflict.fields) merged[key] = choices[key] === 'draft' ? draft : saved;
          applyConflict(conflict.latest, merged);
        }} />}
        {!conflict && <form className="course-form" onSubmit={handleSubmit}>
          <label>
            Название
            <input name="title" maxLength={255} value={form.title} onChange={handleChange} />
          </label>
          <label>
            Преподаватель
            <input name="teacher" maxLength={255} value={form.teacher} onChange={handleChange} />
          </label>
          <label>
            Часы
            <input
              name="durationHours"
              type="text"
              inputMode="numeric"
              pattern="[0-9]{1,5}"
              maxLength={5}
              value={form.durationHours}
              onChange={handleChange}
            />
          </label>
          <label>
            Дата начала
            <input
              name="startDate"
              type="date"
              value={form.startDate}
              onChange={handleChange}
            />
          </label>
          <label>
            Статус
            <select name="status" value={form.status} onChange={handleChange}>
              <option value="draft">Черновик</option>
              <option value="published">Опубликован</option>
              <option value="archived">Архив</option>
            </select>
          </label>
          <label className="wide-field">
            Описание
            <textarea
              name="description"
              maxLength={2000}
              value={form.description}
              onChange={handleChange}
              rows="2"
            />
          </label>
          {notice && (
            <p className="success-message wide-field" role="status">
              {notice}
            </p>
          )}
          {formError && (
            <p className="error-message wide-field" role="alert">
              {formError}
            </p>
          )}
          <div className="form-actions wide-field">
            <button type="submit" disabled={saving}>
              {saving
                ? 'Сохранение...'
                : !editing
                  ? 'Добавить курс'
                  : 'Сохранить изменения'}
            </button>
            {editing && (
              <button type="button" className="secondary" disabled={saving} onClick={resetForm}>
                Отмена
              </button>
            )}
          </div>
        </form>}
      </section>

      <section className="card">
        <div className="toolbar">
          <input
            value={search}
            maxLength={120}
            aria-label="Поиск по курсам"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Поиск на сервере"
          />
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="all">Все статусы</option>
            <option value="draft">Черновики</option>
            <option value="published">Опубликованные</option>
            <option value="archived">Архив</option>
          </select>
          <button
            className="secondary"
            onClick={() => {
              setDebouncedSearch(search.trim());
              setReloadKey((currentKey) => currentKey + 1);
            }}
          >
            Обновить
          </button>
        </div>

        {error && (
          <div className="error-box">
            <p className="error-message">{error}</p>
            <button
              className="secondary"
              onClick={() => setReloadKey((currentKey) => currentKey + 1)}
            >
              Повторить
            </button>
          </div>
        )}

        {loading ? (
          <p className="loading-message">Загрузка курсов...</p>
        ) : (
          <div className="course-list">
            {courses.length === 0 ? (
              <p className="empty-state">Курсы не найдены.</p>
            ) : (
              courses.map((course) => (
                <article className="course-item" key={course.id}>
                  <div>
                    <div className="course-title-row">
                      <h3>{course.title}</h3>
                      <span className={`status status-${course.status}`}>
                        {course.status}
                      </span>
                    </div>
                    <p>{course.description}</p>
                    <small>
                      {course.teacher} · {course.durationHours} ч.
                      {course.startDate &&
                        ` · начало: ${course.startDate.slice(0, 10)}`}
                    </small>
                  </div>
                  <div className="item-actions">
                    <button className="secondary" disabled={saving} onClick={() => startEditing(course)}>
                      Изменить
                    </button>
                    <button className="danger" disabled={saving} onClick={() => handleDelete(course)}>
                      Удалить
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        )}
      </section>
    </main>
  );
}

export default CourseManagement;
