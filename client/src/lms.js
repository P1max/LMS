import { useEffect, useState } from 'react';
import { demoCourses } from './demoCourses.js';

async function request(path, options) {
  let response;
  try {
    response = await fetch(path, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Не удалось связаться с сервером. Проверьте, что он запущен.');
  }

  if (!response.ok) {
    const message = response.status === 503
      ? 'Хранилище данных временно недоступно.'
      : 'Не удалось получить ответ от сервера.';
    throw Object.assign(new Error(message), { status: response.status });
  }
  if (response.status === 204) return null;
  return response.json();
}

export async function loadCourses(demoMode, _id, signal) {
  if (demoMode) return demoCourses;
  return (await request('/api/v1/courses', { signal })).data;
}

export async function loadCourse(demoMode, id, signal) {
  if (!demoMode) {
    return (await request('/api/v1/courses/' + encodeURIComponent(id), { signal })).data;
  }
  const course = demoCourses.find((item) => item.id === Number(id));
  if (!course) throw Object.assign(new Error('Курс не найден.'), { status: 404 });
  return course;
}

export function useCatalogRequest(load, demoMode, id) {
  const [result, setResult] = useState({ data: null, error: null });
  useEffect(() => {
    const controller = new AbortController();
    load(demoMode, id, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ data, error: null });
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ data: null, error });
      },
    );
    return () => controller.abort();
  }, [load, demoMode, id]);
  return result;
}

const sessionPath = '/auth/session';
const anonymous = { user: null, error: null, loading: false };

export function useSession(demoMode) {
  const [session, setSession] = useState({ ...anonymous, loading: !demoMode });
  useEffect(() => {
    if (demoMode) return;
    const controller = new AbortController();
    request(sessionPath, { signal: controller.signal }).then(
      ({ user }) => {
        if (!controller.signal.aborted) setSession({ ...anonymous, user });
      },
      (error) => {
        if (!controller.signal.aborted) {
          setSession(error.status === 401 ? anonymous : { ...anonymous, error });
        }
      },
    );
    return () => controller.abort();
  }, [demoMode]);

  async function signIn(credentials) {
    if (demoMode) {
      setSession({ ...anonymous, user: { role: 'student' } });
      return;
    }
    try {
      const { user } = await request(sessionPath, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      setSession({ ...anonymous, user });
    } catch (error) {
      if (error.status === 401) throw new Error('Неверная почта или пароль.');
      if (error.status === 400) throw new Error('Проверьте почту и пароль.');
      throw error;
    }
  }

  async function signOut() {
    if (!demoMode) await request(sessionPath, { method: 'DELETE' });
    setSession(anonymous);
  }

  return { ...session, signIn, signOut };
}
