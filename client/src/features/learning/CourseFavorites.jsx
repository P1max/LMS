import React, { createContext, useContext, useEffect, useReducer } from 'react';

const storageKey = 'semester:course-favorites';
const FavoritesContext = createContext(null);
const noFavorites = [];

function readFavorites() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || '{}');
    return Object.fromEntries(Object.entries(stored).flatMap(([profile, ids]) => {
      if (!/^user:\d+$/.test(profile) || !Array.isArray(ids)) return [];
      return [[profile, [...new Set(ids.filter((id) => Number.isSafeInteger(id) && id > 0))]]];
    }));
  } catch {
    return {};
  }
}

function favoritesReducer(state, { profile, courseId }) {
  const current = state[profile] || noFavorites;
  const next = current.includes(courseId) ? current.filter((id) => id !== courseId) : [...current, courseId];
  return { ...state, [profile]: next };
}

export function CourseFavoritesProvider({ accountId, children }) {
  const [state, dispatch] = useReducer(favoritesReducer, null, readFavorites);
  const profile = accountId ? `user:${accountId}` : null;

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // The catalog remains usable when browser storage is unavailable.
    }
  }, [state]);

  return <FavoritesContext.Provider value={{
    available: Boolean(profile),
    ids: state[profile] || noFavorites,
    toggle: (courseId) => dispatch({ profile, courseId }),
  }}>{children}</FavoritesContext.Provider>;
}

export function useCourseFavorites() {
  return useContext(FavoritesContext);
}

export function FavoriteCourseButton({ course }) {
  const { available, ids, toggle } = useCourseFavorites();
  if (!available) return null;
  const saved = ids.includes(course.id);
  return <button type="button" className="studio-outline" aria-pressed={saved}
    aria-label={`${saved ? 'Убрать из избранного' : 'В избранное'} · ${course.title}`}
    onClick={() => toggle(course.id)}>{saved ? 'В избранном' : 'В избранное'}</button>;
}
