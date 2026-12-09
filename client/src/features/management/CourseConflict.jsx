import React, { useState } from 'react';

const labels = {
  title: 'Название', description: 'Описание', teacher: 'Преподаватель', durationHours: 'Часы', status: 'Статус', startDate: 'Дата начала',
};

export default function CourseConflict({ conflicts, onResolve }) {
  const [choices, setChoices] = useState({});
  return <section className="course-conflict" aria-labelledby="course-conflict-title">
    <h3 id="course-conflict-title">Курс изменился во время редактирования</h3>
    <p>Выберите значение для каждого спорного поля. Остальные правки будут объединены.</p>
    {conflicts.map(({ key, saved, draft }) => (
      <fieldset key={key}>
        <legend>{labels[key]}</legend>
        <label><input type="radio" name={key} checked={choices[key] === 'saved'}
          onChange={() => setChoices((previous) => ({ ...previous, [key]: 'saved' }))} /> В базе — {saved || 'не указано'}</label>
        <label><input type="radio" name={key} checked={choices[key] === 'draft'}
          onChange={() => setChoices((previous) => ({ ...previous, [key]: 'draft' }))} /> Ваше — {draft || 'не указано'}</label>
      </fieldset>
    ))}
    <button type="button" disabled={conflicts.some(({ key }) => !choices[key])} onClick={() => onResolve(choices)}>
      Применить выбранные значения
    </button>
  </section>;
}
