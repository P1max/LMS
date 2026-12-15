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

function App() {
  const session = useSession();
  const { t } = usePreferences();
  const studentId = session.user?.role === 'student' ? session.user.id : null;

  return (
    // key пересоздаёт провайдер при смене пользователя, чтобы не перенести состояние одного студента другому.
    <LearningProvider key={studentId ?? 'guest'} userId={studentId}>
    <Routes>
      <Route element={<MainLayout userName={session.user?.email ?? t('guest')} />}>
        <Route index element={<HomePage />} />
        <Route path="catalog" element={<CatalogPage />} />
        <Route path="catalog/:id" element={<CoursePage isAdmin={session.user?.role === 'admin'} />} />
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

// Prop drilling (часть 1 ПЗ4): userName проходит MainLayout → Header → Navigation → UserMenu → UserAvatar,
// хотя использует его только UserAvatar. Тема, язык и состояние обучения берутся из контекстов напрямую.
function MainLayout({ userName }) {
  const { t, theme } = usePreferences();
  return (
    <div className={`app-shell theme-${theme}`}>
      <Header userName={userName} />
      <main className="page-content"><Outlet /></main>
      <footer className="site-footer">LMS · {t('footer')}</footer>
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
  const { t } = usePreferences();
  return (
    <span className="user-avatar" aria-label={`${t('user')}: ${userName}`}>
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
      <h1>{t('heroTitle')}</h1>
      <p className="lead">{t('heroText')}</p>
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
        <div><p className="eyebrow">{t('learning')}</p><h1>{t('catalog')}</h1></div>
        <span className="count-badge">{t('coursesCount')}: {courses.length}{learning && ` · ${t('inFavorites')}: ${learning.favorites.length}`}</span>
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
      <div className="card-topline"><span className="status-badge">{t(`status_${course.status}`)}</span><span className="course-id">#{course.id}</span></div>
      <h2>{course.title}</h2>
      <p>{course.description}</p>
      <dl className="course-meta">
        <div><dt>{t('teacher')}</dt><dd>{course.teacher}</dd></div>
        <div><dt>{t('duration')}</dt><dd>{course.durationHours} {t('hoursShort')}</dd></div>
      </dl>
      <div className="card-actions">
        <Link className="text-link" to={`/catalog/${course.id}`}>{t('details')} <span aria-hidden="true">→</span></Link>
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
        <p className="eyebrow">{t('courseNotFound')}</p>
        <h1>{t('noSuchCourse')}</h1>
        <p>{t('routeParam')}: <strong>{id}</strong></p>
        <Link className="button" to="/catalog">{t('backToCatalog')}</Link>
      </section>
    );
  }
  if (!course) return <LoadMessage error={error} />;

  return (
    <article className="panel detail-panel">
      <Link className="back-link" to="/catalog">← {t('allCourses')}</Link>
      <p className="eyebrow">{t('courseNumber')}{course.id}</p>
      <h1>{course.title}</h1>
      <p className="lead">{course.description}</p>
      <div className="detail-grid">
        <div><span>{t('teacher')}</span><strong>{course.teacher}</strong></div>
        <div><span>{t('duration')}</span><strong>{course.durationHours} {t('hoursShort')}</strong></div>
        <div><span>{t('status')}</span><strong>{t(`status_${course.status}`)}</strong></div>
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
        : <div className="panel empty-panel"><p>{t('noFavorites')}</p><Link className="button" to="/catalog">{t('catalog')}</Link></div>}
    </section>
  );
}

function AboutPage() {
  const { t } = usePreferences();
  return (
    <section className="panel content-panel">
      <p className="eyebrow">LMS</p>
      <h1>{t('about')}</h1>
      <p className="lead">{t('aboutLead')}</p>
      <h2>{t('aboutRolesTitle')}</h2>
      <ul className="about-list">
        <li><strong>{t('roleGuest')}</strong> — {t('roleGuestText')}</li>
        <li><strong>{t('roleStudent')}</strong> — {t('roleStudentText')}</li>
        <li><strong>{t('roleAdmin')}</strong> — {t('roleAdminText')}</li>
      </ul>
      <h2>{t('aboutDataTitle')}</h2>
      <p>{t('aboutDataText')}</p>
    </section>
  );
}

function LoadMessage({ error }) {
  const { t } = usePreferences();
  return (
    <section className="panel message-panel">
      {error ? (
        <p role="alert">{t(error.message)} <Link className="text-link" to="/" reloadDocument>{t('toHome')}</Link></p>
      ) : <p role="status">{t('loading')}</p>}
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
  const { t } = usePreferences();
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
      setError(t(failure.message));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel login-panel">
      <p className="eyebrow">{t('signInByEmail')}</p>
      <h1>{t('signInTitle')}</h1>
      <form className="login-form" onSubmit={handleLogin}>
        <label>{t('email')}<input name="email" type="email" maxLength={254} autoComplete="username" required /></label>
        <label>{t('password')}<input name="password" type="password" maxLength={72} autoComplete="current-password" required /></label>
        {(error || session.error) && <p role="alert">{error ?? t(session.error.message)}</p>}
        <button className="button" type="submit" disabled={pending}>
          {pending ? t('signingIn') : t('signInAction')}
        </button>
      </form>
      <p>{t('noAccount')} <Link className="text-link" to="/register" state={{ from: requested }}>{t('signUp')}</Link></p>
    </section>
  );
}

function DashboardPage({ session }) {
  const { t } = usePreferences();
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);

  async function handleLogout() {
    setPending(true);
    setError(null);
    try {
      await session.signOut();
    } catch (failure) {
      setError(t(failure.message));
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="panel content-panel">
      <p className="eyebrow">{t('protectedRoute')}</p>
      <h1>{t('dashboardTitle')}</h1>
      <p className="lead">{session.user.email}</p>
      <p>{t('role')}: {session.user.role === 'admin' ? t('roleAdmin') : t('roleStudent')}</p>
      {error && <p role="alert">{error}</p>}
      <div className="dashboard-actions">
        <Link className="text-link" to="/catalog">{t('goToCourses')} →</Link>
        <button type="button" className="button" onClick={handleLogout} disabled={pending}>{t('signOut')}</button>
      </div>
    </section>
  );
}

function NotFoundPage() {
  const location = useLocation();
  const { t } = usePreferences();
  return (
    <section className="panel message-panel">
      <p className="eyebrow">{t('error404')}</p>
      <h1>{t('pageNotFound')}</h1>
      <p>{t('route')} <strong>{location.pathname}</strong> {t('notRegistered')}</p>
      <Link className="button" to="/">{t('toHome')}</Link>
    </section>
  );
}

export default App;
