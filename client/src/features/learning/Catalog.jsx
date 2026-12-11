import React, { useState } from 'react';
import PageBanner from '../../shared/PageBanner.jsx';
import { Link } from 'react-router-dom';
import { useResource } from '../../shared/useResource.js';
import { FavoriteCourseButton, useCourseFavorites } from './CourseFavorites.jsx';

export default function Catalog({ account }) {
  const { data: courses, loading, error } = useResource('/learning/courses');
  const [search, setSearch] = useState('');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const { available, ids } = useCourseFavorites();
  const showFavorites = available && favoritesOnly;
  const query = search.trim().toLocaleLowerCase('ru');
  const visible = courses?.filter((course) => (!showFavorites || ids.includes(course.id)) &&
    `${course.title} ${course.teacher}`.toLocaleLowerCase('ru').includes(query)) ?? [];

  return (
    <main className="studio-container catalog">
      <PageBanner title="Каталог курсов" description="Выберите курс и откройте его программу.">
        {account?.role === 'admin' && <a href="/catalog/print" title="Страница собирается на сервере шаблоном EJS — для стенда кафедры или приёмной комиссии">Каталог для печати</a>}
      </PageBanner>
      <section className="catalog-list" aria-label="Опубликованные курсы">
        <div className="catalog-tools">
          <h2>Опубликованные курсы</h2>
          {available && <label><input type="checkbox" checked={showFavorites} onChange={(event) => setFavoritesOnly(event.target.checked)} /> Только избранное</label>}
          <input type="search" maxLength={120} aria-label="Поиск курсов" placeholder="Название или преподаватель" value={search} onChange={(event) => setSearch(event.target.value)} />
        </div>
        {loading && <p role="status">Загружаем каталог…</p>}
        {error && <p role="alert">{error}</p>}
        {courses && !visible.length && <p>{query ? 'По этому запросу ничего не найдено.' : showFavorites ? 'Добавьте курс в избранное, чтобы видеть его здесь.' : 'Курсов пока нет.'}</p>}
        <ul>
          {visible.map((course) => (
            <li key={course.id}>
              <div>
                <p className="course-meta">{course.teacher} / {course.durationHours} ч.</p>
                <h3><Link to={`/courses/${course.id}`}>{course.title}</Link></h3>
                <p>{course.description}</p>
              </div>
              <div className="meeting-actions">
                <Link className="studio-outline" to={`/courses/${course.id}`}>{account?.role === 'admin' ? 'Прогресс группы' : 'Открыть программу'}</Link>
                <FavoriteCourseButton course={course} />
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
