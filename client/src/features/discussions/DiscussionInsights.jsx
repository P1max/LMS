import React, { useState } from 'react';
import { useResource } from '../../shared/useResource.js';

export default function DiscussionInsights({ path, revision, accountId }) {
  const [open, setOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const { data, loading, error } = useResource(open ? path : null, revision + refresh, accountId);

  return <details className="discussion-insights" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Какие темы разобрать на паре</summary>
    <p>По каждому занятию курса: сколько студентов группы открыли и отметили материал пройденным и сколько вопросов по нему задали в этом обсуждении. Если материал прошли меньше половины, а вопросы пришли от двух и более студентов, тема помечается «Стоит разобрать».</p>
    <button className="studio-outline" onClick={() => setRefresh((current) => current + 1)} disabled={loading}>Пересчитать</button>
    {loading && !data && <p role="status">Собираем данные группы…</p>}
    {error && <p role="alert">{error}</p>}
    {data?.length === 0 && <p>Опубликованных занятий пока нет.</p>}
    {!!data?.length && <ul className="material-list">{data.map(({ id, title, enrolled, completed, questions, askers, needsReview }) => (
      <li key={id}>
        <div>
          <strong>{title}</strong>
          <p>Прошли материал: {completed} из {enrolled} · Вопросов в обсуждении: {questions} (от {askers} студентов)</p>
        </div>
        {needsReview && <span className="review-badge">Стоит разобрать</span>}
      </li>
    ))}</ul>}
  </details>;
}
