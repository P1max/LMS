import React, { useState } from 'react';
import { downloadFile } from '../../shared/downloadFile.js';
import { getApiError, getScheduleCalendar } from '../../shared/api.js';

export default function ScheduleExport() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function download() {
    setBusy(true);
    setError('');
    try {
      downloadFile(await getScheduleCalendar(), 'semester-schedule.ics');
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }
  return <div className="schedule-export">
    <button type="button" className="studio-outline" disabled={busy} onClick={download}>Скачать календарь .ics</button>
    {error && <p className="studio-error" role="alert">{error}</p>}
  </div>;
}
