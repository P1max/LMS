import React, { createContext, useContext, useCallback, useReducer } from 'react';

import { useEncryptedState } from './useEncryptedState.js';

const STORAGE_KEY = 'lms-learning-state';
const LearningStateContext = createContext(null);
const LearningDispatchContext = createContext(null);
const emptyState = { favorites: [], progress: {} };

function normalizeLearningState(saved) {
  const favorites = Array.isArray(saved?.favorites)
    ? [...new Set(saved.favorites.filter((id) => Number.isSafeInteger(id) && id > 0))]
    : [];
  const progress = {};
  if (saved?.progress && typeof saved.progress === 'object') {
    for (const [id, value] of Object.entries(saved.progress)) {
      if (/^[1-9]\d*$/.test(id) && typeof value === 'number' && Number.isFinite(value)) {
        progress[id] = Math.min(100, Math.max(0, Math.round(value)));
      }
    }
  }
  return { favorites, progress };
}

export function learningReducer(state, action) {
  switch (action.type) {
    case 'RESTORE':
      return normalizeLearningState(action.state);
    case 'TOGGLE_FAVORITE': {
      const exists = state.favorites.includes(action.courseId);
      return {
        ...state,
        favorites: exists
          ? state.favorites.filter((id) => id !== action.courseId)
          : [...state.favorites, action.courseId],
      };
    }
    case 'SET_PROGRESS': {
      const value = Math.min(100, Math.max(0, Math.round(Number(action.value) || 0)));
      return { ...state, progress: { ...state.progress, [action.courseId]: value } };
    }
    default:
      return state;
  }
}

export function LearningProvider({ children }) {
  const [state, dispatch] = useReducer(learningReducer, emptyState);
  const restore = useCallback((saved) => dispatch({ type: 'RESTORE', state: saved }), []);
  const ready = useEncryptedState(STORAGE_KEY, state, restore, true);
  if (!ready) return <p role="status">Загрузка состояния…</p>;

  return (
    <LearningStateContext.Provider value={state}>
      <LearningDispatchContext.Provider value={dispatch}>{children}</LearningDispatchContext.Provider>
    </LearningStateContext.Provider>
  );
}

export function useLearningState() {
  const context = useContext(LearningStateContext);
  if (!context) throw new Error('useLearningState must be used inside LearningProvider');
  return context;
}

export function useLearningDispatch() {
  const context = useContext(LearningDispatchContext);
  if (!context) throw new Error('useLearningDispatch must be used inside LearningProvider');
  return context;
}
