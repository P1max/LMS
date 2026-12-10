import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000',
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(undefined, (error) => {
  const token = localStorage.getItem('token');
  if (error.response?.status === 401 && token &&
      error.config?.headers?.Authorization === `Bearer ${token}` &&
      !error.config?.url?.startsWith('/auth/')) {
    window.dispatchEvent(new Event('lms:session-ended'));
  }
  return Promise.reject(error);
});

export function getApiError(error) {
  if (error.response?.data?.error) {
    return error.response.data.error;
  }

  if (error.code === 'ERR_CANCELED') {
    return 'Запрос отменён';
  }

  return 'Сервер недоступен. Проверьте, запущен ли API.';
}

export async function login(credentials) {
  const response = await api.post('/auth/login', credentials);
  return response.data;
}

export async function fetchCourses({ search = '', status = 'all', signal } = {}) {
  const params = {};

  if (search) {
    params.search = search;
  }

  if (status !== 'all') {
    params.status = status;
  }

  const response = await api.get('/courses', { params, signal });
  return response.data.data;
}

export async function addCourse(course) {
  const response = await api.post('/courses', course);
  return response.data.data;
}

export async function updateCourse(id, course, version) {
  const response = await api.patch(`/courses/${id}`, course, { headers: { 'If-Match': `"${version}"` } });
  return response.data.data;
}

export async function removeCourse(id, version) {
  await api.delete(`/courses/${id}`, { headers: { 'If-Match': `"${version}"` } });
}

export async function register(credentials) {
  await api.post('/auth/register', credentials);
}

export async function putLearningData(path) {
  return saveData(path, undefined, 'put');
}

export async function getData(path, signal) {
  const response = await api.get(path, { signal });
  return response.data.data;
}

export async function saveData(path, body, method = 'post') {
  const response = await api.request({ method, url: path, data: body });
  return response.data.data;
}

export async function getAvatar(signal) {
  const response = await api.get('/profile/avatar', { signal, responseType: 'blob' });
  return response.data;
}

export async function uploadAvatar(photo) {
  const response = await api.put('/profile/avatar', photo, { headers: { 'Content-Type': photo.type } });
  return response.data.data;
}

export async function getScheduleCalendar() {
  const response = await api.get('/journal/schedule/calendar.ics', { responseType: 'blob' });
  return response.data;
}

const scheduleExcelMime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export async function exportScheduleExcel(path, params) {
  const response = await api.get(`/journal/excel/${path}`, { params, responseType: 'blob' });
  return response.data;
}

export async function importScheduleExcel(file, preview) {
  const response = await api.post(`/journal/excel/${preview ? 'import' : 'preview'}`, file, {
    headers: { 'Content-Type': scheduleExcelMime, ...(preview ? { 'X-Schedule-Preview': preview } : {}) },
  });
  return response.data.data;
}

export async function getPersonAvatar(userId, signal) {
  const response = await api.get(`/people/${userId}/avatar`, { signal, responseType: 'blob' });
  return response.data;
}
