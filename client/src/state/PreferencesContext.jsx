import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import { useEncryptedState } from './useEncryptedState.js';

const PreferencesContext = createContext(null);

const messages = {
  ru: {
    home: 'Главная', catalog: 'Каталог', favorites: 'Избранное', about: 'О проекте',
    dashboard: 'Кабинет', language: 'Язык',
    switchLanguage: 'EN', darkTheme: 'Тёмная тема', lightTheme: 'Светлая тема',
    favorite: 'В избранное', unfavorite: 'Убрать из избранного',
    progress: 'Прогресс обучения', increaseProgress: 'Завершить ещё 25%',
    completed: 'Курс завершён',
    editCourse: 'Редактировать курс', save: 'Сохранить', saving: 'Сохраняем…',
    title: 'Название', description: 'Описание', teacher: 'Преподаватель', durationHours: 'Продолжительность, ч',
    status: 'Статус', status_draft: 'Черновик', status_published: 'Опубликован',
    status_archived: 'В архиве', courseNumber: 'Курс №', backToCourse: 'К курсу', backToCatalog: 'Вернуться в каталог',
    courseNotFound: 'Курс не найден', loading: 'Загрузка…', checkFields: 'Проверьте поля.',
    sessionExpired: 'Сеанс истёк или нет прав. Войдите снова под администратором.',
    deleteCourse: 'Удалить курс', confirmDelete: 'Удалить курс без возможности восстановления?',
    courseDeleted: 'Курс уже удалён другим пользователем.', courseHasLessons: 'У курса есть занятия, его нельзя удалить.',
    changedMeanwhile: 'Пока вы редактировали, курс изменил другой администратор. Форма обновлена: его правки и ваши собраны вместе, под полями с расхождением показано его значение. Проверьте и сохраните ещё раз.',
    otherValue: 'Значение другого администратора',
    aboutLead: 'Учебная LMS: каталог курсов с преподавателями и продолжительностью, личный кабинет студента и управление курсами для администратора.',
    aboutRolesTitle: 'Кто что может', roleGuest: 'Гость', roleStudent: 'Студент', roleAdmin: 'Администратор',
    roleGuestText: 'смотрит каталог и страницы курсов, может зарегистрироваться.',
    roleStudentText: 'добавляет курсы в избранное и отмечает прогресс обучения по каждому курсу.',
    roleAdminText: 'редактирует и удаляет курсы. Если курс одновременно правят двое, второй увидит расхождения и решит, что сохранить.',
    aboutDataTitle: 'Где хранятся данные',
    aboutDataText: 'Курсы и аккаунты хранятся на сервере в PostgreSQL, вход — в защищённой cookie. Тема, язык, избранное и прогресс хранятся в этом браузере в зашифрованном виде, отдельно для каждого студента.',
    guest: 'Гость', user: 'Пользователь', footer: 'LMS · учебный каталог курсов',
    heroTitle: 'Учитесь в удобном темпе', heroText: 'Каталог курсов, подробные страницы и ваш прогресс обучения собраны в одном приложении.',
    learning: 'Обучение', coursesCount: 'Курсов', inFavorites: 'в избранном', duration: 'Продолжительность', hoursShort: 'ч',
    details: 'Подробнее', noSuchCourse: 'В каталоге нет записи с таким номером', routeParam: 'Параметр маршрута',
    allCourses: 'Все курсы', noFavorites: 'В избранном пока нет курсов.', toHome: 'На главную',
    signInByEmail: 'Вход по почте', signInTitle: 'Вход в личный кабинет', email: 'Электронная почта', password: 'Пароль',
    signingIn: 'Выполняется вход…', signInAction: 'Войти', noAccount: 'Нет аккаунта?', signUp: 'Зарегистрироваться',
    registration: 'Регистрация', repeatPassword: 'Повторите пароль', creatingAccount: 'Создаём аккаунт…',
    createAccount: 'Создать аккаунт', haveAccount: 'Уже есть аккаунт?', enterPassword: 'Введите пароль',
    enterValidEmail: 'Введите корректную электронную почту', passwordsDiffer: 'Пароли не совпадают',
    protectedRoute: 'Защищённый маршрут', dashboardTitle: 'Личный кабинет', role: 'Роль', goToCourses: 'Перейти к курсам',
    signOut: 'Выйти', error404: 'Ошибка 404', pageNotFound: 'Страница не найдена', route: 'Маршрут',
    notRegistered: 'не зарегистрирован в приложении.',
    errorNetwork: 'Не удалось связаться с сервером. Проверьте, что он запущен.', errorUnavailable: 'Хранилище данных временно недоступно.',
    errorServer: 'Не удалось получить ответ от сервера.', errorCredentials: 'Неверная почта или пароль.',
    errorLoginFields: 'Проверьте почту и пароль.', errorRegister: 'Не удалось зарегистрироваться. Проверьте введённые данные.',
    signIn: 'Войдите как студент,', signInToTrack: 'чтобы добавлять курс в избранное и отмечать прогресс обучения.',
  },
  en: {
    home: 'Home', catalog: 'Catalog', favorites: 'Favorites', about: 'About',
    dashboard: 'Dashboard', language: 'Language',
    switchLanguage: 'RU', darkTheme: 'Dark theme', lightTheme: 'Light theme',
    favorite: 'Add to favorites', unfavorite: 'Remove from favorites',
    progress: 'Learning progress', increaseProgress: 'Complete another 25%',
    completed: 'Course completed',
    editCourse: 'Edit course', save: 'Save', saving: 'Saving…',
    title: 'Title', description: 'Description', teacher: 'Teacher', durationHours: 'Duration, h',
    status: 'Status', status_draft: 'Draft', status_published: 'Published',
    status_archived: 'Archived', courseNumber: 'Course #', backToCourse: 'Back to course', backToCatalog: 'Back to catalog',
    courseNotFound: 'Course not found', loading: 'Loading…', checkFields: 'Check the fields.',
    sessionExpired: 'Session expired or not allowed. Sign in again as an administrator.',
    deleteCourse: 'Delete course', confirmDelete: 'Delete the course permanently?',
    courseDeleted: 'The course was already deleted by another user.', courseHasLessons: 'The course has lessons and cannot be deleted.',
    changedMeanwhile: 'Another administrator changed the course while you were editing. The form now combines their changes with yours; fields that differ show their value below. Review and save again.',
    otherValue: 'Other administrator’s value',
    aboutLead: 'A learning LMS: a course catalog with teachers and duration, a student dashboard and course management for administrators.',
    aboutRolesTitle: 'Who can do what', roleGuest: 'Guest', roleStudent: 'Student', roleAdmin: 'Administrator',
    roleGuestText: 'browses the catalog and course pages and can sign up.',
    roleStudentText: 'adds courses to favorites and tracks learning progress for each course.',
    roleAdminText: 'edits and deletes courses. If two people edit a course at once, the second one sees the differences and decides what to keep.',
    aboutDataTitle: 'Where data is stored',
    aboutDataText: 'Courses and accounts are stored on the server in PostgreSQL, the session in a protected cookie. Theme, language, favorites and progress are stored encrypted in this browser, separately for each student.',
    guest: 'Guest', user: 'User', footer: 'LMS · learning course catalog',
    heroTitle: 'Learn at your own pace', heroText: 'The course catalog, course pages and your learning progress in one application.',
    learning: 'Learning', coursesCount: 'Courses', inFavorites: 'in favorites', duration: 'Duration', hoursShort: 'h',
    details: 'Details', noSuchCourse: 'There is no course with this number in the catalog', routeParam: 'Route parameter',
    allCourses: 'All courses', noFavorites: 'No favorite courses yet.', toHome: 'Home',
    signInByEmail: 'Email sign-in', signInTitle: 'Sign in to your dashboard', email: 'Email', password: 'Password',
    signingIn: 'Signing in…', signInAction: 'Sign in', noAccount: 'No account?', signUp: 'Sign up',
    registration: 'Sign up', repeatPassword: 'Repeat password', creatingAccount: 'Creating account…',
    createAccount: 'Create account', haveAccount: 'Already have an account?', enterPassword: 'Enter a password',
    enterValidEmail: 'Enter a valid email', passwordsDiffer: 'Passwords do not match',
    protectedRoute: 'Protected route', dashboardTitle: 'Dashboard', role: 'Role', goToCourses: 'Go to courses',
    signOut: 'Sign out', error404: 'Error 404', pageNotFound: 'Page not found', route: 'Route',
    notRegistered: 'is not registered in the application.',
    errorNetwork: 'Could not reach the server. Check that it is running.', errorUnavailable: 'Data storage is temporarily unavailable.',
    errorServer: 'The server did not respond.', errorCredentials: 'Wrong email or password.',
    errorLoginFields: 'Check your email and password.', errorRegister: 'Could not sign up. Check the entered data.',
    signIn: 'Sign in as a student', signInToTrack: 'to add the course to favorites and track your progress.',
  },
};

export function PreferencesProvider({ children }) {
  const [theme, setTheme] = useState('light');
  const [language, setLanguage] = useState('ru');
  const savedPreferences = useMemo(() => ({ theme, language }), [theme, language]);
  const restore = useCallback((saved) => {
    setTheme(saved?.theme === 'dark' ? 'dark' : 'light');
    setLanguage(saved?.language === 'en' ? 'en' : 'ru');
  }, []);
  const ready = useEncryptedState('lms-preferences', savedPreferences, restore);
  const value = useMemo(() => ({
    theme,
    language,
    toggleTheme: () => setTheme((current) => current === 'light' ? 'dark' : 'light'),
    toggleLanguage: () => setLanguage((current) => current === 'ru' ? 'en' : 'ru'),
    t: (key) => messages[language][key] || key,
  }), [language, theme]);

  if (!ready) return <p role="status">Загрузка настроек…</p>;
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences() {
  const context = useContext(PreferencesContext);
  if (!context) throw new Error('usePreferences must be used inside PreferencesProvider');
  return context;
}
