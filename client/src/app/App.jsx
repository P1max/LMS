import React, { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getApiError, getData, login } from '../shared/api.js';
import Planning from '../features/planning/Planning.jsx';
import Timetable from '../features/timetable/Timetable.jsx';
import Facilities from '../features/facilities/Facilities.jsx';
import AcademicAdmin from '../features/academic/AcademicAdmin.jsx';
import CourseManagement from '../features/management/CourseManagement.jsx';
import { Discussions, DiscussionRoom } from '../features/discussions/Discussions.jsx';
import Journal from '../features/journal/Journal.jsx';
import MeetingJournal from '../features/journal/MeetingJournal.jsx';
import StudentSchedule from '../features/student/StudentSchedule.jsx';
import { Materials, MaterialsProgram, MaterialsEditor } from '../features/materials/Materials.jsx';
import { Notifications, NotificationsLink, NotificationsProvider } from '../features/notifications/Notifications.jsx';
import Profile, { Avatar, useAvatar } from '../features/profile/Profile.jsx';
import AcceptTeacherInvite from '../features/profile/AcceptTeacherInvite.jsx';
import EmailAccess from '../features/profile/EmailAccess.jsx';
import StudentDashboard from '../features/student/StudentDashboard.jsx';
import Catalog from '../features/learning/Catalog.jsx';
import { CourseFavoritesProvider } from '../features/learning/CourseFavorites.jsx';
import CourseWorkspace from '../features/learning/CourseWorkspace.jsx';
import Person from '../features/people/Person.jsx';
import Requests from '../features/requests/Requests.jsx';
import Messages from '../features/messages/Messages.jsx';
import MessagesLink from '../features/messages/MessagesLink.jsx';
import ThemeToggle from '../shared/ThemeToggle.jsx';
import Grades from '../features/grades/Grades.jsx';
import Gradebook from '../features/grades/Gradebook.jsx';
import '../styles/app.css';

function readAccount() {
  try {
    const token = localStorage.getItem('token');
    const account = JSON.parse(localStorage.getItem('lms-user'));
    const expiry = token && JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).exp;
    return expiry > Date.now() / 1000 ? account : null;
  } catch {
    return null;
  }
}

function AccessForm({ onAccess, passwordUpdated }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
  const next = location.state?.next || '/';

  async function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const credentials = { email: fields.get('email'), password: fields.get('password') };
    setBusy(true);
    setError('');
    try {
      onAccess(await login(credentials));
      navigate(next, { replace: true });
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="studio-container">
      <section className="access-panel">
        <h1>Вход в Семестр</h1>
        {location.state?.invitedTeacherEmail && <p role="status" className="profile-feedback">Аккаунт преподавателя готов. Войдите с новым паролем.</p>}
        {passwordUpdated && <p role="status" className="profile-feedback">Пароль обновлён. Войдите с новым паролем.</p>}
        <form onSubmit={submit}>
          <label>Электронная почта<input name="email" defaultValue={location.state?.invitedTeacherEmail || ''} autoComplete="email" type="email" maxLength={254} required /></label>
          <label>Пароль<input name="password" autoComplete="current-password" type="password" maxLength={72} required /></label>
          {error && <p className="studio-error" role="alert">{error}</p>}
          <button className="studio-primary" disabled={busy}>Войти</button>
        </form>
        <div className="access-links"><Link to="/recovery" state={location.state}>Забыли пароль?</Link>
        <Link to="/register" state={location.state}>Первый вход</Link></div>
        <p className="access-hint">Аккаунты студентов создаёт деканат. При первом входе подтвердите почту кодом и задайте пароль.</p>
      </section>
    </main>
  );
}

function CourseRoute({ account }) {
  const { courseId, lessonId } = useParams();
  return <CourseWorkspace key={`${courseId}:${account?.id ?? 'guest'}`} courseId={courseId} lessonId={lessonId} account={account} />;
}

function PersonRoute({ account }) {
  const { userId } = useParams();
  return <Person key={userId} account={account} />;
}

export default function App() {
  const [account, setAccount] = useState(readAccount);
  const navigate = useNavigate();
  const location = useLocation();
  const [verifiedAccountId, setVerifiedAccountId] = useState(null);
  const [passwordUpdated, setPasswordUpdated] = useState(false);

  const accountId = account?.id;
  const avatar = useAvatar(accountId, account?.avatarVersion);

  useEffect(() => {
    if (account) localStorage.setItem('lms-user', JSON.stringify(account));
  }, [account]);
  const profileLoading = !!accountId && accountId !== verifiedAccountId;
  const canEditMaterials = account?.role === 'admin' || account?.role === 'teacher';
  const canOpenJournal = account?.role === 'admin' || account?.role === 'teacher' || account?.isGroupLeader;

  useEffect(() => {
    if (!accountId) return;
    let controller;
    async function syncProfile() {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      const token = localStorage.getItem('token');
      const currentRequest = () => !request.signal.aborted && token === localStorage.getItem('token');
      try {
        const profile = await getData('/profile', request.signal);
        if (!currentRequest()) return;
        setAccount(profile);
      } catch (error) {
        if (!currentRequest() || error.response?.status !== 401) return;
        localStorage.removeItem('token');
        localStorage.removeItem('lms-user');
        setAccount(null);
      } finally {
        if (currentRequest()) setVerifiedAccountId(accountId);
      }
    }
    syncProfile();
    window.addEventListener('focus', syncProfile);
    return () => { controller?.abort(); window.removeEventListener('focus', syncProfile); };
  }, [accountId]);

  function acceptAccess({ token, user }) {
    setPasswordUpdated(false);
    localStorage.setItem('token', token);
    localStorage.setItem('lms-user', JSON.stringify(user));
    setVerifiedAccountId(null);
    setAccount(user);
  }

  function clearSession() {
    localStorage.removeItem('token');
    localStorage.removeItem('lms-user');
    setVerifiedAccountId(null);
    setAccount(null);
  }

  function logout() {
    clearSession();
    navigate('/');
  }

  function passwordChanged(next = '/profile') {
    setPasswordUpdated(true);
    clearSession();
    navigate('/login', { replace: true, state: { next } });
  }

  useEffect(() => {
    function expireSession() {
      clearSession();
    }
    window.addEventListener('lms:session-ended', expireSession);
    return () => window.removeEventListener('lms:session-ended', expireSession);
  }, []);

  const loadingView = <main className="studio-container"><p role="status">Проверяем доступ…</p></main>;
  return (
    <NotificationsProvider accountId={account?.role === 'student' ? account.id : null}>
      <div className="studio">
        <a className="studio-skip" href="#studio-content">К основному содержанию</a>
        <header className="studio-top">
          <Link className="studio-brand" to="/"><span className="studio-mark" aria-hidden="true"><i /><i /><i /></span>Семестр</Link>
          <nav aria-label="Главное меню">
            {account?.role === 'student' && <NavLink to="/student">Мой кабинет</NavLink>}
            {account && <NavLink to="/schedule/week">Неделя</NavLink>}
            {account?.role === 'student' && <NavLink to="/grades">Успеваемость</NavLink>}
            {canOpenJournal && <NavLink to="/journal">Журнал</NavLink>}
            {canEditMaterials && <NavLink to="/gradebook">Ведомость</NavLink>}
            {canEditMaterials && <NavLink to="/requests">Бронирование</NavLink>}
            {canEditMaterials && <NavLink to="/materials">Материалы</NavLink>}
            {account?.role === 'admin' && <NavLink to="/academic">Группы</NavLink>}
            {account?.role === 'admin' && <NavLink to="/facilities">Аудитории</NavLink>}
            {account?.role === 'admin' && <NavLink to="/manage">Курсы</NavLink>}
            {account?.role === 'student' && <NotificationsLink />}
            {account && <MessagesLink accountId={account.id} />}
            <NavLink to="/discussions">Обсуждения</NavLink>
            <NavLink end to="/catalog">Каталог</NavLink>
          </nav>
          <div className="studio-account"><ThemeToggle />{account ? (
            <><Link to="/profile" className="account-profile-link" aria-label="Мой профиль"><Avatar name={account.displayName || account.email} src={avatar} />
              <span title={account.displayName || account.email}>Мой профиль</span></Link><button onClick={logout}>Выйти</button></>
          ) : <Link to="/login">Войти</Link>}</div>
        </header>
        <div id="studio-content" tabIndex={-1}>
          <CourseFavoritesProvider accountId={accountId}>
          <Routes>
            <Route path="/" element={profileLoading ? loadingView : <Navigate to={account?.role === 'student' ? '/student' : account ? '/schedule/week' : '/catalog'} replace />} />
            <Route path="/catalog" element={<Catalog account={account} />} />
            <Route path="/student" element={profileLoading ? loadingView : !account
              ? <Navigate to="/login" state={{ next: '/student' }} replace />
              : account.role === 'student' ? <StudentDashboard account={account} /> : <Navigate to="/catalog" replace />} />
            <Route path="/courses/:courseId" element={<CourseRoute account={account} />} />
            <Route path="/courses/:courseId/lessons/:lessonId" element={<CourseRoute account={account} />} />
            <Route path="/login" element={<AccessForm onAccess={acceptAccess} passwordUpdated={passwordUpdated} />} />
            <Route path="/register" element={<EmailAccess key="register" onAccess={acceptAccess} />} />
            <Route path="/accept-invitation" element={<AcceptTeacherInvite />} />
            <Route path="/recovery" element={<EmailAccess key="recovery" recovery onAccess={passwordChanged} />} />
            <Route path="/profile" element={profileLoading ? loadingView : account ? <Profile key={account.id}
              account={account} avatar={avatar} onPasswordChanged={passwordChanged} onUpdate={(changes) => setAccount((current) => current && { ...current, ...changes })} />
              : <Navigate to="/login" state={{ next: '/profile' }} replace />} />
            <Route path="/schedule" element={account?.role === 'student' ? <StudentSchedule account={account} /> : <Navigate to="/login" replace />} />
            <Route path="/schedule/week" element={profileLoading ? loadingView : account ? <Timetable key={account.id} account={account} />
              : <Navigate to="/login" state={{ next: location.pathname + location.search }} replace />} />
            <Route path="/notifications" element={profileLoading ? loadingView : account?.role === 'student'
              ? <Notifications key={account.id} /> : <Navigate to="/" replace />} />
            <Route path="/grades" element={profileLoading ? loadingView : account?.role === 'student' ? <Grades key={account.id} account={account} /> : <Navigate to="/" replace />} />
            <Route path="/gradebook" element={profileLoading ? loadingView : canEditMaterials ? <Gradebook key={account.id} account={account} /> : <Navigate to="/" replace />} />
            <Route path="/journal" element={profileLoading ? loadingView : canOpenJournal ? <Journal account={account} /> : <Navigate to="/" replace />} />
            <Route path="/journal/:meetingId" element={profileLoading ? loadingView : canOpenJournal ? <MeetingJournal account={account} /> : <Navigate to="/" replace />} />
            <Route path="/discussions" element={account ? <Discussions account={account} /> : <Navigate to="/login" state={{ next: location.pathname }} replace />} />
            <Route path="/discussions/groups/:groupId/courses/:courseId" element={account ? <DiscussionRoom account={account} /> : <Navigate to="/login" state={{ next: location.pathname }} replace />} />
            <Route path="/materials" element={profileLoading ? loadingView : canEditMaterials ? <Materials account={account} /> : <Navigate to="/" replace />} />
            <Route path="/materials/groups/:groupId/courses/:courseId" element={profileLoading ? loadingView : canEditMaterials ? <MaterialsProgram account={account} /> : <Navigate to="/" replace />} />
            <Route path="/materials/groups/:groupId/courses/:courseId/lessons/:lessonId" element={profileLoading ? loadingView : canEditMaterials ? <MaterialsEditor account={account} /> : <Navigate to="/" replace />} />
            <Route path="/messages" element={account ? <Messages key={account.id} account={account} /> : <Navigate to="/login" state={{ next: location.pathname }} replace />} />
            <Route path="/messages/:userId" element={account ? <Messages key={account.id} account={account} /> : <Navigate to="/login" state={{ next: location.pathname }} replace />} />
            <Route path="/requests" element={profileLoading ? loadingView : canEditMaterials ? <Requests key={account.id} account={account} /> : <Navigate to="/" replace />} />
            <Route path="/people/:userId" element={profileLoading ? loadingView : account ? <PersonRoute account={account} />
              : <Navigate to="/login" state={{ next: location.pathname }} replace />} />
            <Route path="/academic" element={profileLoading ? loadingView : account?.role === 'admin' ? <AcademicAdmin account={account} /> : <Navigate to="/" replace />} />
            <Route path="/planning" element={profileLoading ? loadingView : account?.role === 'admin' ? <Planning account={account} /> : <Navigate to="/catalog" replace />} />
            <Route path="/facilities" element={profileLoading ? loadingView : account?.role === 'admin' ? <Facilities account={account} /> : <Navigate to="/catalog" replace />} />
            <Route path="/manage" element={profileLoading ? loadingView : account?.role === 'admin' ? <CourseManagement /> : <Navigate to="/" replace />} />
            <Route path="*" element={<main className="studio-container"><h1>Страница не найдена</h1><Link to="/catalog">Перейти в каталог</Link></main>} />
          </Routes>
          </CourseFavoritesProvider>
        </div>
      </div>
    </NotificationsProvider>
  );
}
