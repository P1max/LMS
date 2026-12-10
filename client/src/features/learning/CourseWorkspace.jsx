import React, { useEffect, useState } from 'react';
import PageBanner from '../../shared/PageBanner.jsx';
import { io } from 'socket.io-client';
import { Link } from 'react-router-dom';
import { getApiError, putLearningData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import LessonMaterial from './LessonMaterial.jsx';
import { FavoriteCourseButton } from './CourseFavorites.jsx';

function GroupInsights({ courseId, base, account }) {
  const [revision, setRevision] = useState(0);
  const [live, setLive] = useState(false);
  const { data, loading, error } = useResource(`${base}/insights`, revision, account.id);

  useEffect(() => {
    const serverUrl = new URL(import.meta.env.VITE_SOCKET_URL || 'http://localhost:3000', window.location.origin);
    const socket = io(`${serverUrl.origin}/learning-updates`, { auth: { token: localStorage.getItem('token') } });
    function refresh() { setRevision((current) => current + 1); }
    function onConnect() { setLive(true); refresh(); }
    function onDisconnect() { setLive(false); }
    function onProgress(event) { if (String(event.courseId) === courseId) refresh(); }
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('progress:changed', onProgress);
    return () => { socket.removeAllListeners(); socket.disconnect(); };
  }, [courseId]);
  return (
    <section className="lesson-content" aria-label="Прогресс группы">
      <div className="insights-heading">
        <h2>Прогресс группы</h2>
        {live ? <span>Обновляется в реальном времени</span> : (
          <button className="studio-outline" onClick={() => setRevision((current) => current + 1)}>Обновить</button>
        )}
      </div>
      <p>Сколько записавшихся студентов отметили каждое занятие пройденным.</p>
      {loading && !data && <p role="status">Считаем результаты…</p>}
      {error && <p role="alert">{error}</p>}
      {data?.length === 0 && <p>В курсе пока нет занятий.</p>}
      {!!data?.length && !data[0].enrolled && <p>На курс ещё никто не записался.</p>}
      {!!data?.[0]?.enrolled && <ul className="group-progress">{data.map((row) => (
        <li key={row.id}>
          <label htmlFor={`group-${row.id}`}>{row.title}</label>
          <span>{row.completed} из {row.enrolled}</span>
          <progress id={`group-${row.id}`} value={row.completed} max={row.enrolled} />
        </li>
      ))}</ul>}
    </section>
  );
}

export default function CourseWorkspace({ courseId, lessonId, account }) {
  const coursePath = `/courses/${courseId}`;
  const base = `/learning${coursePath}`;
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false);
  const [actionError, setActionError] = useState('');
  const courseRequest = useResource(base);
  const progressRequest = useResource(account?.role === 'student' ? `${base}/progress` : null, revision, account?.id);
  const groupProgram = useResource(account?.role === 'student' && account.groupId ? `${base}/program` : null, 0, account?.groupId);
  const { course, lessons: commonLessons = [] } = courseRequest.data ?? {};
  const lessons = [...commonLessons, ...(groupProgram.data || [])];
  const selected = lessonId ? lessons.find(({ id }) => String(id) === lessonId) : lessons[0];
  const isEnrolled = progressRequest.data?.enrolled;
  const materialPath = isEnrolled && selected ? `${base}/lessons/${selected.id}` : null;
  const material = useResource(materialPath, 0, account?.id);
  const completedIds = (progressRequest.data?.completedIds || []).filter((id) => lessons.some((lesson) => lesson.id === id));
  const completed = completedIds.includes(selected?.id);

  async function mutate(path) {
    setPending(true);
    setActionError('');
    try {
      await putLearningData(path);
      setRevision((current) => current + 1);
    } catch (error) {
      setActionError(getApiError(error));
    } finally {
      setPending(false);
    }
  }

  if (!course) return <main className="studio-container"><Link to="/catalog">Каталог</Link><p role={courseRequest.error ? 'alert' : 'status'}>{courseRequest.error || 'Загружаем программу…'}</p></main>;

  return (
    <main className="studio-container workspace">
      <Link className="back-to-catalog" to="/catalog">Каталог курсов</Link>
      <PageBanner title={course.title} description={`${course.teacher} · ${course.durationHours} ч.`}>
        {account && <FavoriteCourseButton course={course} />}
      </PageBanner>
      <div className="workspace-grid">
        <aside className="syllabus">
          <h2>Программа курса</h2>
          {isEnrolled && <div className="personal-progress">
            <label htmlFor="personal-progress">Пройдено {completedIds.length} из {lessons.length}</label>
            <progress id="personal-progress" value={completedIds.length} max={lessons.length || 1} />
          </div>}
          <ol>{lessons.map((lesson, index) => (
            <li key={lesson.id}>
              <Link to={`${coursePath}/lessons/${lesson.id}`} aria-current={selected?.id === lesson.id ? 'page' : undefined}>
                <span className="lesson-position" aria-label={completedIds.includes(lesson.id) ? 'Пройдено' : undefined}>{completedIds.includes(lesson.id) ? '✓' : index + 1}</span>
                <span>{lesson.title}</span>
              </Link>
            </li>
          ))}</ol>
          {groupProgram.loading && <p role="status">Загружаем программу группы…</p>}
          {groupProgram.error && <p className="studio-error" role="alert">{groupProgram.error}</p>}
          {!lessons.length && !groupProgram.loading && !groupProgram.error && <p>Занятия ещё готовятся.</p>}
        </aside>
        {account?.role === 'admin' ? <GroupInsights courseId={courseId} base={base} account={account} /> : (
          <article className="lesson-content">
            <h2>{selected?.title || (lessonId && !groupProgram.loading ? 'Занятие не найдено' : 'О курсе')}</h2>
            {progressRequest.loading && <p role="status">Загружаем прогресс…</p>}
            {progressRequest.error && <p role="alert">{progressRequest.error}</p>}
            {actionError && <p className="studio-error" role="alert">{actionError}</p>}
            {!isEnrolled && <p>{course.description}</p>}
            {!account && <Link className="studio-primary" to="/login" state={{ next: coursePath }}>Войти, чтобы записаться</Link>}
            {account && progressRequest.data && !isEnrolled && lessons.length > 0 && (
              <button className="studio-primary" disabled={pending || progressRequest.loading} onClick={() => mutate(`${base}/enrollment`)}>Записаться на курс</button>
            )}
            {material.loading && <p role="status">Загружаем материал…</p>}
            {material.error && <p role="alert">{material.error}</p>}
            {material.data && <>
              <LessonMaterial blocks={material.data.blocks} />
              <footer className="lesson-actions">
                {completed ? <p role="status">✓ Занятие пройдено</p> : (
                  <button className="studio-primary" disabled={pending || progressRequest.loading} onClick={() => mutate(`${materialPath}/completion`)}>Отметить пройденным</button>
                )}
                {lessons[lessons.indexOf(selected) + 1] && <Link className="studio-outline" to={`${coursePath}/lessons/${lessons[lessons.indexOf(selected) + 1].id}`}>Следующее занятие</Link>}
              </footer>
            </>}
          </article>
        )}
      </div>
    </main>
  );
}
