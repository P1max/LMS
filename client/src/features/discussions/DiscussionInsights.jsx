import React, { useState } from 'react';
import { useResource } from '../../shared/useResource.js';

export default function DiscussionInsights({ path, revision, accountId }) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const { data, loading, error } = useResource(open ? path : null, revision + refresh, accountId);

  return <details className="discussion-insights" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Прогресс и вопросы группы</summary>
    <p>Метка «Требует внимания» появляется, если записались минимум три студента, занятие прошли меньше половины, а вопросы задали минимум два разных студента. Показатель помогает выбрать тему для разбора.</p>
    <button className="studio-outline" onClick={() => setRefresh((current) => current + 1)} disabled={loading}>Обновить аналитику</button>
    {loading && !data && <p role="status">Собираем данные группы…</p>}
    {error && <p role="alert">{error}</p>}
    {data?.length === 0 && <p>Опубликованных занятий пока нет.</p>}
    {!!data?.length && <ul className="material-list">{data.map(({ id, title, enrolled, completed, questions, askers, needsReview }) => (
      <li key={id}>
        <div>
          <strong>{title}</strong>
          <p>Прошли {completed} из {enrolled} записавшихся · Вопросов: {questions} · Авторов: {askers}</p>
        </div>
        {needsReview && <span className="review-badge">Требует внимания</span>}
      </li>
    ))}</ul>}
  </details>;
}
