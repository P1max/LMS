import { useEffect, useState } from 'react';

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
    const body = await response.json().catch(() => null);
    throw Object.assign(new Error(message), { status: response.status, details: body?.error });
  }
  if (response.status === 204) return null;
  return response.json();
}

export async function loadCourses(signal) {
  return (await request('/api/v1/courses', { signal })).data;
}

export async function loadCourse(signal, id) {
  return (await request('/api/v1/courses/' + encodeURIComponent(id), { signal })).data;
}

export async function saveCourse(id, course) {
  return (await request('/api/v1/courses/' + encodeURIComponent(id), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(course),
  })).data;
}

export async function deleteCourse(id) {
  await request('/api/v1/courses/' + encodeURIComponent(id), { method: 'DELETE' });
}

export function useCatalogRequest(load, id) {
  const [result, setResult] = useState({ data: null, error: null });
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal, id).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ data, error: null });
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ data: null, error });
      },
    );
    return () => controller.abort();
  }, [load, id]);
  return result;
}

const sessionPath = '/auth/session';
const anonymous = { user: null, error: null, loading: false };

export function useSession() {
  const [session, setSession] = useState({ ...anonymous, loading: true });
  useEffect(() => {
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
  }, []);

  async function signIn(credentials) {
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

  async function signUp(credentials) {
    try {
      const { data: user } = await request('/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(credentials),
      });
      setSession({ ...anonymous, user });
    } catch (error) {
      if (error.status === 400) throw new Error('Не удалось зарегистрироваться. Проверьте введённые данные');
      throw error;
    }
  }

  async function signOut() {
    await request(sessionPath, { method: 'DELETE' });
    setSession(anonymous);
  }

  return { ...session, signIn, signUp, signOut };
}
