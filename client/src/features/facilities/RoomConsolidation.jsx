import React, { useState } from 'react';
import { getApiError, saveData } from '../../shared/api.js';

export default function RoomConsolidation({ source, candidates, zone, onMerged }) {
  const [targetId, setTargetId] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const path = `/facilities/rooms/${source.id}/merge`;
  const formatter = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short', timeZone: zone });

  async function run(action) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (requestError) { setPreview(null); setError(getApiError(requestError)); }
    finally { setBusy(false); }
  }

  if (!candidates.length) return null;
  return <details className="student-panel facilities-finder">
    <summary>Объединить с записью справочника</summary>
    <p>Пары и закрытия аудитории «{source.label}» перейдут к выбранной записи. Прежний код продолжит работать в Excel.</p>
    <form className="facilities-merge-form" onSubmit={(event) => {
      event.preventDefault();
      run(async () => setPreview(await saveData(path + '/preview', { targetId: Number(targetId) })));
    }}>
      <label>Существующая аудитория<select required value={targetId} disabled={busy}
        onChange={(event) => { setTargetId(event.target.value); setPreview(null); setError(''); }}>
        <option value="">Выберите аудиторию</option>
        {candidates.map(({ id, label }) => <option value={id} key={id}>{label}</option>)}
      </select></label>
      <button className="studio-outline" disabled={busy}>Проверить объединение</button>
    </form>
    {error && <p role="alert" className="studio-error">{error}</p>}
    {preview && <>
      <p><strong>К переносу</strong> · пар: {preview.counts.meetings} · закрытий: {preview.counts.closures}</p>
      {preview.conflicts.length ? <>
        <p>Сначала устраните пересечения.</p>
        <ul>{preview.conflicts.map((conflict) => <li key={`${conflict.sourceKind}:${conflict.sourceEntryId}:${conflict.targetKind}:${conflict.targetEntryId}`}>
          <div><strong>{conflict.sourceTitle} / {conflict.targetTitle}</strong>
            <p>{formatter.format(new Date(conflict.startsAt))} — {formatter.format(new Date(conflict.endsAt))}</p></div>
        </li>)}</ul>
        {preview.more && <p>Показаны первые 12 пересечений.</p>}
      </> : <button className="studio-primary" disabled={busy} onClick={() => run(async () => {
        const result = await saveData(path, { targetId: Number(targetId), preview: preview.preview });
        onMerged(result);
      })}>Объединить аудитории</button>}
    </>}
  </details>;
}
