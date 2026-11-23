import React, { useState } from 'react';
import { getApiError, getScheduleCalendar } from '../../api.js';

export default function ScheduleExport() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function download() {
    setBusy(true);
    setError('');
    try {
      const calendar = await getScheduleCalendar();
      const url = URL.createObjectURL(calendar);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'semester-schedule.ics';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
