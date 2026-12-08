import React, { useState } from 'react';
import {
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';

import { loadCourse, loadCourses, useCatalogRequest, useSession } from './lms.js';

const demoMode = import.meta.env.MODE === 'demo';

function App() {
  const session = useSession(demoMode);

  return (
    // Общий макет выводит выбранную страницу через Outlet.
    <Routes>
      <Route element={<MainLayout />}>
        <Route index element={<HomePage />} />
        <Route path="catalog" element={<CatalogPage demoMode={demoMode} />} />
        <Route path="catalog/:id" element={<CoursePage demoMode={demoMode} />} />
        <Route path="about" element={<AboutPage />} />
        <Route
          path="login"
          element={
            <LoginPage
              session={session}
              demoMode={demoMode}
            />
          }
        />
        <Route element={<RequireAuth session={session} />}>
          <Route path="dashboard" element={<DashboardPage session={session} demoMode={demoMode} />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

function MainLayout() {
  return (
    <>
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/">LMS Courses</Link>
          <nav className="main-nav" aria-label="Основная навигация">
            <NavLink to="/" end className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>Главная</NavLink>
            <NavLink to="/catalog" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>Каталог</NavLink>
            <NavLink to="/about" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>О проекте</NavLink>
            <NavLink to="/dashboard" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>Кабинет</NavLink>
          </nav>
        </div>
      </header>
      <main className="page-content"><Outlet /></main>
      <footer className="site-footer">Учебный каталог LMS · маршруты открываются без полной перезагрузки</footer>
    </>
  );
}

function HomePage() {
  return (
    <section className="hero panel">
      <p className="eyebrow">Learning management system</p>
      <h1>Учитесь в удобном темпе</h1>
      <p className="lead">Каталог курсов, подробные страницы и личный кабинет собраны в одном приложении.</p>
      <Link className="button" to="/catalog">Открыть каталог</Link>
    </section>
  );
}

function CatalogPage({ demoMode }) {
  const { data: courses, error } = useCatalogRequest(loadCourses, demoMode);
  if (error) return <LoadMessage error={error} />;
  if (courses === null) return <LoadMessage />;
  return (
    <section>
      <div className="section-heading">
        <div><p className="eyebrow">Обучение</p><h1>Каталог курсов</h1></div>
        <span className="count-badge">Курсов: {courses.length}</span>
      </div>
      {courses.length === 0 && <p>В каталоге пока нет курсов.</p>}
      <div className="course-grid">
        {courses.map((course) => <CourseCard key={course.id} course={course} />)}
      </div>
    </section>
  );
}

function CourseCard({ course }) {
  return (
    <article className="course-card panel">
      <div className="card-topline"><span className="status-badge">{courseStatuses[course.status] ?? course.status}</span><span className="course-id">#{course.id}</span></div>
      <h2>{course.title}</h2>
      <p>{course.description}</p>
      <dl className="course-meta">
        <div><dt>Преподаватель</dt><dd>{course.teacher}</dd></div>
        <div><dt>Продолжительность</dt><dd>{course.durationHours} ч.</dd></div>
      </dl>
      <Link className="text-link" to={`/catalog/${course.id}`}>Подробнее <span aria-hidden="true">→</span></Link>
    </article>
  );
}

function CoursePage({ demoMode }) {
  const { id } = useParams();
  return <CourseDetails key={id} id={id} demoMode={demoMode} />;
}

function CourseDetails({ id, demoMode }) {
  const { data: course, error } = useCatalogRequest(loadCourse, demoMode, id);

  if (error?.status === 404 || error?.status === 400) {
    return (
      <section className="panel message-panel">
        <p className="eyebrow">Курс не найден</p>
        <h1>В каталоге нет записи с таким номером</h1>
        <p>Параметр маршрута: <strong>{id}</strong></p>
        <Link className="button" to="/catalog">Вернуться в каталог</Link>
      </section>
    );
  }

  if (error) return <LoadMessage error={error} />;
  if (course === null) return <LoadMessage />;

  return (
    <article className="panel detail-panel">
      <Link className="back-link" to="/catalog">← Все курсы</Link>
      <p className="eyebrow">Курс №{course.id}</p>
      <h1>{course.title}</h1>
      <p className="lead">{course.description}</p>
      <div className="detail-grid">
        <div><span>Преподаватель</span><strong>{course.teacher}</strong></div>
        <div><span>Продолжительность</span><strong>{course.durationHours} часов</strong></div>
        <div><span>Статус</span><strong>{courseStatuses[course.status] ?? course.status}</strong></div>
      </div>
    </article>
  );
}

function AboutPage() {
  return (
    <section className="panel content-panel">
      <p className="eyebrow">О проекте</p>
      <h1>Каталог учебных курсов</h1>
      <p className="lead">Учебное приложение показывает, как маршрутизация делит одностраничный интерфейс на страницы.</p>
      <p>Переходы между каталогом и карточкой курса выполняются без полной перезагрузки браузера. Адрес страницы отражает выбранный раздел.</p>
    </section>
  );
}

const courseStatuses = {
  draft: 'Черновик',
  published: 'Опубликован',
  archived: 'В архиве',
};

function LoadMessage({ error }) {
  return (
    <section className="panel message-panel">
      {error ? (
        <p role="alert">{error.message} <Link className="text-link" to="/" reloadDocument>На главную</Link></p>
      ) : <p role="status">Загрузка…</p>}
    </section>
  );
}

function RequireAuth({ session }) {
  const location = useLocation();
  if (session.loading || session.error) return <LoadMessage error={session.error} />;
  if (!session.user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  return <Outlet />;
}

function LoginPage({ session, demoMode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const requested = location.state?.from;
  const destination = requested?.pathname === '/dashboard'
    ? { pathname: requested.pathname, search: requested.search, hash: requested.hash }
    : '/dashboard';
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  if (session.loading) return <LoadMessage />;
  if (session.user) return <Navigate to={destination} replace />;

  async function handleLogin(event) {
    event.preventDefault();
    const credentials = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setError(null);
    try {
      await session.signIn(credentials);
      navigate(destination, { replace: true });
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel login-panel">
      <p className="eyebrow">{demoMode ? 'Демонстрационный вход' : 'Вход по почте'}</p>
      <h1>Вход в личный кабинет</h1>
      <form className="login-form" onSubmit={handleLogin}>
        {demoMode ? (
          <p>Кнопка имитирует вход. После нажатия откроется личный кабинет.</p>
        ) : (
          <>
            <label>Электронная почта<input name="email" type="email" maxLength={254} autoComplete="username" required /></label>
            <label>Пароль<input name="password" type="password" maxLength={72} autoComplete="current-password" required /></label>
          </>
        )}
        {(error || session.error) && <p role="alert">{error ?? session.error.message}</p>}
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Выполняется вход…' : demoMode ? 'Войти в демонстрационном режиме' : 'Войти'}
        </button>
      </form>
    </section>
  );
}

function DashboardPage({ session, demoMode }) {
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  async function handleLogout() {
    setPending(true);
    setError(null);
    try {
      await session.signOut();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel content-panel">
      <p className="eyebrow">Защищённый маршрут</p>
      <h1>Личный кабинет</h1>
      <p className="lead">{demoMode ? 'Демонстрационный сеанс' : session.user.email}</p>
      {!demoMode && <p>Роль: {session.user.role === 'admin' ? 'Администратор' : 'Студент'}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="dashboard-actions">
        <Link className="text-link" to="/catalog">Перейти к курсам →</Link>
        <button type="button" className="button" onClick={handleLogout} disabled={pending}>Выйти</button>
      </div>
    </section>
  );
}

function NotFoundPage() {
  const location = useLocation();
  return (
    <section className="panel message-panel">
      <p className="eyebrow">Ошибка 404</p>
      <h1>Страница не найдена</h1>
      <p>Маршрут <strong>{location.pathname}</strong> не зарегистрирован в приложении.</p>
      <Link className="button" to="/">На главную</Link>
    </section>
  );
}

export default App;
