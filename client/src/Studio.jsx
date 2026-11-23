import React, { useEffect, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getApiError, getData, login } from './api.js';
import Planning from './features/planning/Planning.jsx';
import Timetable from './features/timetable/Timetable.jsx';
import Facilities from './features/facilities/Facilities.jsx';
import AcademicAdmin from './features/academic/AcademicAdmin.jsx';
import CourseManagement from './features/management/CourseManagement.jsx';
import { Discussions, DiscussionRoom } from './features/discussions/Discussions.jsx';
import { Journal, MeetingJournal, Schedule } from './features/journal/Journal.jsx';
import { Materials, MaterialsProgram, MaterialsEditor } from './features/materials/Materials.jsx';
import { Notifications, NotificationsLink, NotificationsProvider } from './features/notifications/Notifications.jsx';
import Profile, { Avatar, useAvatar } from './features/profile/Profile.jsx';
import AcceptTeacherInvite from './features/profile/AcceptTeacherInvite.jsx';
import EmailAccess from './features/profile/EmailAccess.jsx';
import StudentDashboard from './features/student/StudentDashboard.jsx';
import Catalog from './features/learning/Catalog.jsx';
import CourseWorkspace from './features/learning/CourseWorkspace.jsx';
import './studio.css';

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
        <Link to="/register" state={location.state}>Создать аккаунт студента</Link></div>
      </section>
    </main>
  );
}

function CourseRoute({ account }) {
  const { courseId, lessonId } = useParams();
  return <CourseWorkspace key={`${courseId}:${account?.id ?? 'guest'}`} courseId={courseId} lessonId={lessonId} account={account} />;
}

export default function Studio() {
  const [account, setAccount] = useState(readAccount);
  const navigate = useNavigate();
  const location = useLocation();
  const [verifiedAccountId, setVerifiedAccountId] = useState(null);
  const [passwordUpdated, setPasswordUpdated] = useState(false);

  const accountId = account?.id;
  const navigation = useRef(null);
  const avatar = useAvatar(accountId, account?.avatarVersion);

  useEffect(() => {
    if (account) localStorage.setItem('lms-user', JSON.stringify(account));
  }, [account]);
  const profileLoading = !!accountId && accountId !== verifiedAccountId;
  const canEditMaterials = account?.role === 'admin' || account?.role === 'teacher';
  const canOpenJournal = account?.role === 'admin' || account?.role === 'teacher' || account?.isGroupLeader;

  useEffect(() => {
    const menu = navigation.current;
    const active = menu?.querySelector('[aria-current="page"]');
    if (!active || menu.scrollWidth <= menu.clientWidth) return;
    const bounds = menu.getBoundingClientRect();
    const link = active.getBoundingClientRect();
    if (link.right > bounds.right - 5) menu.scrollLeft += link.right - bounds.right + 5;
    if (link.left < bounds.left + 5) menu.scrollLeft -= bounds.left - link.left + 5;
  }, [location.pathname, accountId, canOpenJournal, canEditMaterials]);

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
          <nav ref={navigation} aria-label="Главное меню">
            {account?.role === 'student' && <NavLink to="/student">Мой кабинет</NavLink>}
            {account && <NavLink to="/schedule/week">Неделя</NavLink>}
            <NavLink end to="/catalog">Каталог</NavLink>
            {account?.role === 'student' && <NotificationsLink />}
            {canEditMaterials && <NavLink to="/materials">Материалы</NavLink>}
            {canOpenJournal && <NavLink to="/journal">Журнал</NavLink>}
            {account?.role === 'admin' && <NavLink to="/academic">Группы и доступ</NavLink>}
            {account?.role === 'admin' && <NavLink to="/facilities">Аудитории</NavLink>}
            <NavLink to="/discussions">Обсуждения</NavLink>
            {account?.role === 'admin' && <NavLink to="/manage">Курсы и настройки</NavLink>}
          </nav>
          <div className="studio-account">{account ? (
            <><Link to="/profile" className="account-profile-link" aria-label="Мой профиль"><Avatar name={account.displayName || account.email} src={avatar} />
              <span title={account.displayName || account.email}>Мой профиль</span></Link><button onClick={logout}>Выйти</button></>
          ) : <Link to="/login">Войти</Link>}</div>
        </header>
        <div id="studio-content" tabIndex={-1}>
          <Routes>
            <Route path="/" element={account?.role === 'student' ? <Navigate to="/student" replace /> : <Navigate to="/catalog" replace />} />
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
            <Route path="/schedule" element={account?.role === 'student' ? <Schedule account={account} /> : <Navigate to="/login" replace />} />
            <Route path="/schedule/week" element={profileLoading ? loadingView : account ? <Timetable key={account.id} account={account} />
              : <Navigate to="/login" state={{ next: location.pathname + location.search }} replace />} />
            <Route path="/notifications" element={profileLoading ? loadingView : account?.role === 'student'
              ? <Notifications key={account.id} /> : <Navigate to="/" replace />} />
            <Route path="/journal" element={profileLoading ? loadingView : canOpenJournal ? <Journal account={account} /> : <Navigate to="/" replace />} />
            <Route path="/journal/:meetingId" element={profileLoading ? loadingView : canOpenJournal ? <MeetingJournal account={account} /> : <Navigate to="/" replace />} />
            <Route path="/discussions" element={account ? <Discussions account={account} /> : <Navigate to="/login" state={{ next: location.pathname }} replace />} />
            <Route path="/discussions/groups/:groupId/courses/:courseId" element={account ? <DiscussionRoom account={account} /> : <Navigate to="/login" state={{ next: location.pathname }} replace />} />
            <Route path="/materials" element={profileLoading ? loadingView : canEditMaterials ? <Materials account={account} /> : <Navigate to="/" replace />} />
            <Route path="/materials/groups/:groupId/courses/:courseId" element={profileLoading ? loadingView : canEditMaterials ? <MaterialsProgram account={account} /> : <Navigate to="/" replace />} />
            <Route path="/materials/groups/:groupId/courses/:courseId/lessons/:lessonId" element={profileLoading ? loadingView : canEditMaterials ? <MaterialsEditor account={account} /> : <Navigate to="/" replace />} />
            <Route path="/academic" element={profileLoading ? loadingView : account?.role === 'admin' ? <AcademicAdmin account={account} /> : <Navigate to="/" replace />} />
            <Route path="/planning" element={profileLoading ? loadingView : account?.role === 'admin' ? <Planning account={account} /> : <Navigate to="/catalog" replace />} />
            <Route path="/facilities" element={profileLoading ? loadingView : account?.role === 'admin' ? <Facilities account={account} /> : <Navigate to="/catalog" replace />} />
            <Route path="/manage" element={profileLoading ? loadingView : account?.role === 'admin' ? <CourseManagement /> : <Navigate to="/" replace />} />
            <Route path="*" element={<main className="studio-container"><h1>Страница не найдена</h1><Link to="/catalog">Перейти в каталог</Link></main>} />
          </Routes>
        </div>
      </div>
    </NotificationsProvider>
  );
}
