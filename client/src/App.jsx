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
import { LearningProvider, useLearningDispatch, useLearningState } from './state/LearningContext.jsx';
import { usePreferences } from './state/PreferencesContext.jsx';
import RegisterPage from './RegisterPage.jsx';
import CourseEditPage from './CourseEditPage.jsx';
import { loadCourse, loadCourses, useCatalogRequest, useSession } from './lms.js';

const courseStatuses = {
  draft: 'Черновик',
  published: 'Опубликован',
  archived: 'В архиве',
};

function App() {
  const session = useSession();
  const studentId = session.user?.role === 'student' ? session.user.id : null;

  return (
    // key пересоздаёт провайдер при смене пользователя, чтобы не перенести состояние одного студента другому.
    <LearningProvider key={studentId ?? 'guest'} userId={studentId}>
    <Routes>
      <Route element={<MainLayout userName={session.user?.email ?? 'Гость'} />}>
        <Route index element={<HomePage />} />
        <Route path="catalog" element={<CatalogPage />} />
        <Route path="catalog/:id" element={<CoursePage isAdmin={session.user?.role === 'admin'} />} />
        <Route path="prop-drilling" element={<PropDrillingPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="login" element={<LoginPage session={session} />} />
        <Route path="register" element={<RegisterPage session={session} />} />
        <Route element={<RequireAuth session={session} />}>
          <Route path="dashboard" element={<DashboardPage session={session} />} />
        </Route>
        <Route element={<RequireAuth session={session} role="student" />}>
          <Route path="favorites" element={<FavoritesPage />} />
        </Route>
        <Route element={<RequireAuth session={session} role="admin" />}>
          <Route path="catalog/:id/edit" element={<CourseEditPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
    </LearningProvider>
  );
}

function MainLayout({ userName }) {
  const preferences = usePreferences();
  return (
    <div className={`app-shell theme-${preferences.theme}`}>
      <Header userName={userName} />
      <main className="page-content"><Outlet /></main>
      <footer className="site-footer">LMS · {preferences.language === 'ru' ? 'состояние учебного каталога' : 'learning catalog state'}</footer>
    </div>
  );
}

function Header({ userName }) {
  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" to="/">LMS Courses</Link>
        <Navigation userName={userName} />
      </div>
    </header>
  );
}

function Navigation({ userName }) {
  const { t, theme, toggleTheme, toggleLanguage } = usePreferences();
  const learning = useLearningState();
  return (
    <nav className="main-nav" aria-label={t('home')}>
      <NavLink to="/" end className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>{t('home')}</NavLink>
      <NavLink to="/catalog" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>{t('catalog')}</NavLink>
      {learning && <NavLink to="/favorites" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>{t('favorites')}</NavLink>}
      <NavLink to="/prop-drilling" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>{t('propDrilling')}</NavLink>
      <NavLink to="/about" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>{t('about')}</NavLink>
      <NavLink to="/dashboard" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>{t('dashboard')}</NavLink>
      <button className="header-control" type="button" onClick={toggleTheme}>
        {theme === 'light' ? t('darkTheme') : t('lightTheme')}
      </button>
      <button className="header-control" type="button" onClick={toggleLanguage}>
        {t('language')}: {t('switchLanguage')}
      </button>
      <UserMenu userName={userName} />
    </nav>
  );
}

function UserMenu({ userName }) {
  return <div className="user-menu"><UserAvatar userName={userName} /></div>;
}

function UserAvatar({ userName }) {
  return (
    <span className="user-avatar" aria-label={`Пользователь: ${userName}`}>
      <span className="avatar-mark" aria-hidden="true">{userName.slice(0, 1)}</span>
      <span>{userName}</span>
    </span>
  );
}

function HomePage() {
  const { t } = usePreferences();
  return (
    <section className="hero panel">
      <p className="eyebrow">Learning management system</p>
      <h1>Учитесь в удобном темпе</h1>
      <p className="lead">Каталог курсов, подробные страницы и общее состояние обучения собраны в одном приложении.</p>
      <Link className="button" to="/catalog">{t('catalog')}</Link>
    </section>
  );
}

function CatalogPage() {
  const { t } = usePreferences();
  const learning = useLearningState();
  const { data: courses, error } = useCatalogRequest(loadCourses);
  if (!courses) return <LoadMessage error={error} />;

  return (
    <section>
      <div className="section-heading">
        <div><p className="eyebrow">Обучение</p><h1>{t('catalog')}</h1></div>
        <span className="count-badge">{courses.length} курса{learning && ` · ${learning.favorites.length} в избранном`}</span>
      </div>
      <div className="course-grid">{courses.map((course) => <CourseCard key={course.id} course={course} />)}</div>
    </section>
  );
}

function CourseCard({ course }) {
  const learning = useLearningState();
  const dispatch = useLearningDispatch();
  const { t } = usePreferences();
  const isFavorite = learning?.favorites.includes(course.id);
  return (
    <article className="course-card panel">
      <div className="card-topline"><span className="status-badge">{courseStatuses[course.status] ?? course.status}</span><span className="course-id">#{course.id}</span></div>
      <h2>{course.title}</h2>
      <p>{course.description}</p>
      <dl className="course-meta">
        <div><dt>Преподаватель</dt><dd>{course.teacher}</dd></div>
        <div><dt>Продолжительность</dt><dd>{course.durationHours} ч.</dd></div>
      </dl>
      <div className="card-actions">
        <Link className="text-link" to={`/catalog/${course.id}`}>Подробнее <span aria-hidden="true">→</span></Link>
        {learning && <button className={`favorite-button${isFavorite ? ' selected' : ''}`} type="button" aria-pressed={isFavorite}
          onClick={() => dispatch({ type: 'TOGGLE_FAVORITE', courseId: course.id })}>
          {isFavorite ? '★' : '☆'} {isFavorite ? t('unfavorite') : t('favorite')}
        </button>}
      </div>
    </article>
  );
}

function CoursePage({ isAdmin }) {
  const { id } = useParams();
  return <CourseDetails key={id} id={id} isAdmin={isAdmin} />;
}

function CourseDetails({ id, isAdmin }) {
  const { data: course, error } = useCatalogRequest(loadCourse, id);
  const { t } = usePreferences();
  const learning = useLearningState();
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
  if (!course) return <LoadMessage error={error} />;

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
      {isAdmin && <Link className="button secondary-button detail-edit" to={`/catalog/${course.id}/edit`}>{t('editCourse')}</Link>}
      {learning && <CourseFavoriteButton courseId={course.id} />}
      {learning && <CourseProgress courseId={course.id} t={t} />}
      {!learning && !isAdmin && <p className="guest-hint"><Link className="text-link" to="/login">{t('signIn')}</Link> {t('signInToTrack')}</p>}
    </article>
  );
}

function CourseFavoriteButton({ courseId }) {
  const { favorites } = useLearningState();
  const dispatch = useLearningDispatch();
  const { t } = usePreferences();
  const isFavorite = favorites.includes(courseId);
  return (
    <button className={`favorite-button detail-favorite${isFavorite ? ' selected' : ''}`} type="button" aria-pressed={isFavorite}
      onClick={() => dispatch({ type: 'TOGGLE_FAVORITE', courseId })}>
      {isFavorite ? '★' : '☆'} {isFavorite ? t('unfavorite') : t('favorite')}
    </button>
  );
}

function CourseProgress({ courseId, t }) {
  const { progress } = useLearningState();
  const dispatch = useLearningDispatch();
  const value = progress[courseId] || 0;
  return (
    <section className="progress-card" aria-label={t('progress')}>
      <div className="progress-heading"><h2>{t('progress')}</h2><strong>{value}%</strong></div>
      <progress max="100" value={value}>{value}%</progress>
      {value === 100
        ? <p className="completed-message" role="status">{t('completed')}</p>
        : <button className="button secondary-button" type="button"
            onClick={() => dispatch({ type: 'SET_PROGRESS', courseId, value: value + 25 })}>{t('increaseProgress')}</button>}
    </section>
  );
}

function FavoritesPage() {
  const { favorites } = useLearningState();
  const { t } = usePreferences();
  const { data: courses, error } = useCatalogRequest(loadCourses);
  if (!courses) return <LoadMessage error={error} />;

  const favoriteCourses = courses.filter((course) => favorites.includes(course.id));
  return (
    <section>
      <div className="section-heading"><div><p className="eyebrow">LMS</p><h1>{t('favorites')}</h1></div></div>
      {favoriteCourses.length
        ? <div className="course-grid">{favoriteCourses.map((course) => <CourseCard key={course.id} course={course} />)}</div>
        : <div className="panel empty-panel"><p>В избранном пока нет курсов.</p><Link className="button" to="/catalog">{t('catalog')}</Link></div>}
    </section>
  );
}

function PropDrillingPage() {
  return (
    <section className="panel content-panel">
      <p className="eyebrow">Передача данных через свойства</p>
      <h1>Цепочка prop drilling</h1>
      <p>Имя пользователя доходит до аватара через промежуточные компоненты. Шапка и меню передают значение дальше, хотя сами не используют имя для своей логики.</p>
      <ol className="drilling-chain">
        <li>App передаёт userName в MainLayout.</li>
        <li>MainLayout передаёт его в Header.</li>
        <li>Header передаёт его в Navigation.</li>
        <li>Navigation передаёт его в UserMenu.</li>
        <li>UserMenu передаёт его в UserAvatar.</li>
      </ol>
      <p>Цепочка показана намеренно. Для темы и языка используется контекст, который позволяет нужным компонентам получить значение напрямую.</p>
    </section>
  );
}

function AboutPage() {
  const { t } = usePreferences();
  return (
    <section className="panel content-panel">
      <p className="eyebrow">LMS</p>
      <h1>{t('about')}</h1>
      <p>Учебное приложение показывает каталог курсов, динамические страницы и инструменты персонального обучения.</p>
      <p>Тема, язык, избранные курсы и прогресс доступны на разных страницах без передачи одинаковых свойств через всё дерево компонентов.</p>
    </section>
  );
}

function LoadMessage({ error }) {
  return (
    <section className="panel message-panel">
      {error ? (
        <p role="alert">{error.message} <Link className="text-link" to="/" reloadDocument>На главную</Link></p>
      ) : <p role="status">Загрузка…</p>}
    </section>
  );
}

function RequireAuth({ session, role }) {
  const location = useLocation();
  if (session.loading || session.error) return <LoadMessage error={session.error} />;
  if (!session.user) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }
  // Маршрут только для роли: остальным пользователям показываем 404, а не форму.
  if (role && session.user.role !== role) return <NotFoundPage />;
  return <Outlet />;
}

function LoginPage({ session }) {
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
      <p className="eyebrow">Вход по почте</p>
      <h1>Вход в личный кабинет</h1>
      <form className="login-form" onSubmit={handleLogin}>
        <label>Электронная почта<input name="email" type="email" maxLength={254} autoComplete="username" required /></label>
        <label>Пароль<input name="password" type="password" maxLength={72} autoComplete="current-password" required /></label>
        {(error || session.error) && <p role="alert">{error ?? session.error.message}</p>}
        <button className="button" type="submit" disabled={pending}>
          {pending ? 'Выполняется вход…' : 'Войти'}
        </button>
      </form>
      <p>Нет аккаунта? <Link className="text-link" to="/register" state={{ from: requested }}>Зарегистрироваться</Link></p>
    </section>
  );
}

function DashboardPage({ session }) {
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
      <p className="lead">{session.user.email}</p>
      <p>Роль: {session.user.role === 'admin' ? 'Администратор' : 'Студент'}</p>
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
