import { useEffect, useState } from 'react';
import { getApiError, getData } from './api.js';

// keep: пока грузится новый адрес, показывать прежние данные (листание недель без мигания и прыжка страницы).
export function useResource(path, revision = 0, identity = null, { keep = false } = {}) {
  const [request, setRequest] = useState(null);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    async function load() {
      try {
        const data = await getData(path, controller.signal);
        if (!controller.signal.aborted) setRequest({ path, revision, identity, data });
      } catch (error) {
        if (!controller.signal.aborted) setRequest({ path, revision, identity, error: getApiError(error) });
      }
    }
    load();
    return () => controller.abort();
  }, [path, revision, identity]);

  if (!path) return {};
  if (request?.path !== path || request?.identity !== identity) {
    return keep && request?.data && request.identity === identity ? { data: request.data, loading: true } : { loading: true };
  }
  if (request.revision !== revision) return { data: request.data, loading: true };
  return request;
}
