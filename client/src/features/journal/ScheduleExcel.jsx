import React, { useState } from 'react';
import { exportScheduleExcel, getApiError, importScheduleExcel } from '../../shared/api.js';
import { downloadFile } from '../../shared/downloadFile.js';
import { useResource } from '../../shared/useResource.js';

const labels = {
  ready: 'Будет добавлено', conflict: 'Пересечение', invalid: 'Ошибка', duplicate: 'Повтор в файле', existing: 'Уже в журнале',
};

async function readableError(error) {
  if (error.response?.data instanceof Blob) {
    try { return JSON.parse(await error.response.data.text()).error || getApiError(error); }
    catch { return getApiError(error); }
  }
  return getApiError(error);
}

export default function ScheduleExcel({ accountId, groups, onSaved }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const { data: options } = useResource(open ? '/journal/excel/options' : null, 0, accountId);
  const canImport = report && report.summary.ready > 0 && !(report.summary.invalid || report.summary.conflict);
  const visible = report?.entries.filter(({ status }) => !onlyProblems || status === 'invalid' || status === 'conflict');
  const dateFormat = report && new Intl.DateTimeFormat('ru', {
    dateStyle: 'short', timeStyle: 'short', timeZone: report.zone,
  });

  async function run(action) {
    setBusy(true);
    setFeedback(null);
    try { await action(); }
    catch (error) { setFeedback({ error: await readableError(error) }); }
    finally { setBusy(false); }
  }

  function selectFile(event) {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (!selected) return;
    setReport(null);
    setFeedback(null);
    setOnlyProblems(false);
    if (!selected.name.toLowerCase().endsWith('.xlsx') || selected.size > 2 * 1024 * 1024) {
      setFile(null);
      setFeedback({ error: 'Выберите файл .xlsx размером до 2 МБ' });
      return;
    }
    setFile(selected);
  }

  return <details className="academic-panel excel-schedule" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Расписание в Excel</summary>
    <div className="excel-forms">
      <section>
        <h2>Импорт</h2>
        <p>Скачайте шаблон со справочником назначений и заполните лист «Расписание».</p>
        {options && <p>Часовой пояс {options.zone}. До {options.maxRows} занятий за раз.</p>}
        <button className="studio-outline" disabled={busy} onClick={() => run(async () => {
          downloadFile(await exportScheduleExcel('template'), 'semester-schedule-template.xlsx');
        })}>Скачать шаблон</button>
        <form onSubmit={(event) => {
          event.preventDefault();
          if (!file) return;
          setReport(null);
          setOnlyProblems(false);
          run(async () => setReport(await importScheduleExcel(file)));
        }}>
          <label>Файл расписания<input type="file" accept=".xlsx" onChange={selectFile} disabled={busy} /></label>
          {file && <p className="excel-filename">Выбран файл «{file.name}»</p>}
          <button className="studio-primary" disabled={!file || busy}>Проверить файл</button>
        </form>
      </section>
      <section>
        <h2>Экспорт</h2>
        <p>Без дат выгружается ближайший месяц. Можно выбрать другую группу или период.</p>
        <form onSubmit={(event) => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          const params = Object.fromEntries(Object.entries(values).filter(([, value]) => value));
          run(async () => downloadFile(await exportScheduleExcel('export', params), 'semester-schedule.xlsx'));
        }}>
          <div className="excel-range">
            <label>С даты<input type="date" name="from" /></label>
            <label>По дату<input type="date" name="to" /></label>
          </div>
          <label>Группа для выгрузки<select name="groupId">
            <option value="">Все группы</option>
            {groups.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select></label>
          <button className="studio-outline" disabled={busy}>Скачать расписание</button>
        </form>
      </section>
    </div>
    {busy && <p role="status">Обрабатываем расписание…</p>}
    {feedback?.error && <p className="studio-error" role="alert">{feedback.error}</p>}
    {feedback?.message && <p role="status">{feedback.message}</p>}
    {report && <section className="excel-preview" aria-labelledby="excel-preview-title">
      <h2 id="excel-preview-title">Предпросмотр импорта</h2>
      <ul className="excel-summary">{Object.entries(report.summary).map(([status, count]) =>
        <li key={status} className={`excel-${status}`}>{labels[status]} <strong>{count}</strong></li>)}</ul>
      {(report.summary.invalid > 0 || report.summary.conflict > 0) && <>
        <p>Исправьте строки с ошибками и пересечениями в Excel, затем проверьте файл снова.</p>
        <label className="excel-problems"><input type="checkbox" checked={onlyProblems}
          onChange={(event) => setOnlyProblems(event.target.checked)} /> Только проблемные строки</label>
      </>}
      <div className="excel-preview-scroll">
        <table>
          <thead><tr><th scope="col">Строка</th><th scope="col">Занятие</th><th scope="col">Начало и аудитория</th><th scope="col">Результат</th></tr></thead>
          <tbody>{visible.map((entry) => <tr key={entry.number}>
            <th scope="row">{entry.number}</th>
            <td><strong>{entry.title || 'Без темы'}</strong><br />{[entry.groupName, entry.subgroup && `подгруппа ${entry.subgroup}`, entry.courseTitle, entry.teacherEmail].filter(Boolean).join(' · ')}</td>
            <td>{entry.startsAt && dateFormat.format(new Date(entry.startsAt))}{entry.durationMinutes && ` · ${entry.durationMinutes} мин.`}<br />{entry.room}</td>
            <td><strong className={`excel-${entry.status}`}>{labels[entry.status]}</strong>
              {!!entry.details.length && <ul>{entry.details.map((item) => <li key={item}>{item}</li>)}</ul>}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <button className="studio-primary" disabled={!canImport || busy} onClick={() => run(async () => {
        const { added } = await importScheduleExcel(file, report.preview);
        setReport(null);
        setFeedback({ message: `Занятий добавлено: ${added}` });
        onSaved();
      })}>Сохранить расписание</button>
    </section>}
  </details>;
}
