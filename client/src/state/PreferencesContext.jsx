import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import { useEncryptedState } from './useEncryptedState.js';

const PreferencesContext = createContext(null);

const messages = {
  ru: {
    home: 'Главная', catalog: 'Каталог', favorites: 'Избранное', about: 'О проекте',
    dashboard: 'Кабинет', propDrilling: 'Передача props', language: 'Язык',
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
    signIn: 'Войдите как студент,', signInToTrack: 'чтобы добавлять курс в избранное и отмечать прогресс обучения.',
  },
  en: {
    home: 'Home', catalog: 'Catalog', favorites: 'Favorites', about: 'About',
    dashboard: 'Dashboard', propDrilling: 'Prop drilling', language: 'Language',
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
