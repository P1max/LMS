import { useEffect, useState } from 'react';
import { getApiError, getLearningData } from '../../api.js';

export function useLearningData(path, revision = 0, identity = null) {
  const [request, setRequest] = useState(null);

  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    async function load() {
      try {
        const data = await getLearningData(path, controller.signal);
        if (!controller.signal.aborted) setRequest({ path, revision, identity, data });
      } catch (error) {
        if (!controller.signal.aborted) setRequest({ path, revision, identity, error: getApiError(error) });
      }
    }
    load();
    return () => controller.abort();
  }, [path, revision, identity]);

  if (!path) return {};
  if (request?.path !== path || request?.identity !== identity) return { loading: true };
  if (request.revision !== revision) return { data: request.data, loading: true };
  return request;
}
