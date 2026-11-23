import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useResource } from '../../useResource.js';

export default function Catalog({ account }) {
  const { data: courses, loading, error } = useResource('/learning/courses');
  const [search, setSearch] = useState('');
  const query = search.trim().toLocaleLowerCase('ru');
  const visible = courses?.filter((course) => `${course.title} ${course.teacher}`.toLocaleLowerCase('ru').includes(query)) ?? [];

  return (
    <main className="studio-container catalog">
      <div className="catalog-intro">
        <h1>Каталог курсов</h1>
        <p>Выберите курс, откройте программу и начните с любого занятия.</p>
      </div>
      <section className="catalog-list" aria-label="Опубликованные курсы">
        <div className="catalog-tools">
          <div>
            <h2>Опубликованные курсы</h2>
            <a href="/catalog/print">Версия для печати</a>
          </div>
          <input type="search" maxLength={120} aria-label="Поиск курсов" placeholder="Название или преподаватель" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        {loading && <p role="status">Загружаем каталог…</p>}
        {error && <p role="alert">{error}</p>}
        {courses && !visible.length && <p>{query ? 'По этому запросу ничего не найдено.' : 'Курсов пока нет.'}</p>}
        <ul>
          {visible.map((course) => (
            <li key={course.id}>
              <div>
                <p className="course-meta">{course.teacher} / {course.durationHours} ч.</p>
                <h3><Link to={`/courses/${course.id}`}>{course.title}</Link></h3>
                <p>{course.description}</p>
              </div>
              <Link className="studio-outline" to={`/courses/${course.id}`}>{account?.role === 'admin' ? 'Прогресс группы' : 'Открыть программу'}</Link>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
