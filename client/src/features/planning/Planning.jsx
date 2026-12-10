import React, { useState } from 'react';
import PageBanner from '../../shared/PageBanner.jsx';
import { Link } from 'react-router-dom';
import { getApiError, getData, saveData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import SeriesBuilder from './SeriesBuilder.jsx';

const path = '/journal/planning';
const dateText = (value) => value ? value.split('-').reverse().join('.') : '';

function TermForm({ term, save, busy }) {
  return <form className="planning-form" onSubmit={(event) => {
    event.preventDefault();
    save(Object.fromEntries(new FormData(event.currentTarget)));
  }}>
    <label>Название семестра<input name="name" maxLength={100} defaultValue={term?.name} required /></label>
    <div className="planning-term-range">
      <label>Первый день<input name="startsOn" type="date" defaultValue={term?.startsOn} required /></label>
      <label>Последний день<input name="endsOn" type="date" defaultValue={term?.endsOn} required /></label>
    </div>
    <button className="studio-primary" disabled={busy}>{term ? 'Сохранить семестр' : 'Добавить семестр'}</button>
  </form>;
}

function HolidayImport({ term, onChange }) {
  const [state, setState] = useState(null);
  const [picked, setPicked] = useState(new Set());
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    try {
      const data = await getData(`${path}/terms/${term.id}/holidays?country=BY`);
      setPicked(new Set(data.holidays.filter(({ added }) => !added).map(({ date }) => date)));
      setState({ data });
    } catch (error) { setState({ error: getApiError(error) }); }
    finally { setBusy(false); }
  }
  async function save() {
    setBusy(true);
    try {
      const result = await saveData(`${path}/terms/${term.id}/holidays`, { country: 'BY', days: [...picked] });
      setState({ message: `Добавлено праздников: ${result.added}` });
      onChange();
    } catch (error) { setState((current) => ({ ...current, error: getApiError(error) })); }
    finally { setBusy(false); }
  }
  const holidays = state?.data?.holidays;
  return <div className="holiday-import">
    <button type="button" className="studio-outline" disabled={busy} onClick={load}>Загрузить праздники Беларуси</button>
    <p className="planning-hint">Даты приходят из открытого API <a href="https://date.nager.at" target="_blank" rel="noreferrer">Nager.Date</a>.</p>
    {busy && <p role="status">Запрашиваем внешний сервис…</p>}
    {state?.error && <p role="alert" className="studio-error">{state.error}</p>}
    {state?.message && <p role="status">{state.message}</p>}
    {holidays && !holidays.length && <p>В датах семестра государственных праздников нет.</p>}
    {!!holidays?.length && <>
      <ul className="holiday-list">{holidays.map(({ date, name, added }) => <li key={date}><label>
        <input type="checkbox" disabled={added || busy} checked={added || picked.has(date)} onChange={(event) => setPicked((current) => {
          const next = new Set(current);
          if (event.target.checked) next.add(date); else next.delete(date);
          return next;
        })} />
        <span><strong>{dateText(date)}</strong> {name}{added && ' · уже добавлен'}</span>
      </label></li>)}</ul>
      <button type="button" className="studio-primary" disabled={busy || !picked.size} onClick={save}>Добавить выбранные ({picked.size})</button>
    </>}
  </div>;
}

function CalendarExceptions({ term, entries, onChange }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const base = `${path}/terms/${term.id}/exceptions/`;
  async function update(day, body, method, message) {
    setBusy(true);
    setResult(null);
    try { await saveData(base + day, body, method); onChange(); setResult({ message }); return true; }
    catch (error) { setResult({ error: getApiError(error) }); return false; }
    finally { setBusy(false); }
  }

  return <section id="term-exceptions" className="planning-surface planning-exceptions">
    <h2>Исключения календаря</h2>
    <p className="planning-hint">В эти дни повторяющиеся пары не ставятся. Сохранённые занятия можно отменить в журнале.</p>
    <HolidayImport term={term} onChange={onChange} />
    <form className="planning-form" onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const { day, reason } = Object.fromEntries(new FormData(form));
      if (await update(day, { reason }, 'put', 'Пропуск добавлен')) form.reset();
    }}>
      <label>Дата пропуска<input name="day" type="date" min={term.startsOn} max={term.endsOn} required /></label>
      <label>Причина пропуска<input name="reason" maxLength={120} placeholder="Например, праздник" required /></label>
      <button className="studio-outline" disabled={busy}>Добавить пропуск</button>
    </form>
    {result?.error && <p role="alert" className="studio-error">{result.error}</p>}
    {result?.message && <p role="status">{result.message}</p>}
    {!!entries.length && <ul>{entries.map(({ day, reason }) => <li key={day}>
      <div><strong>{dateText(day)}</strong><p>{reason}</p></div>
      <button className="studio-outline" type="button" disabled={busy} onClick={() => update(day, undefined, 'delete', 'Пропуск снят')}>Снять пропуск</button>
    </li>)}</ul>}
  </section>;
}

function SavedSeries({ term, accountId, revision, onChange }) {
  const { data, loading, error } = useResource(`${path}/series?termId=${term.id}`, revision, accountId);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  async function cancel(series) {
    if (!window.confirm(`Отменить будущие пары «${series.name}»?`)) return;
    setBusy(true);
    setResult(null);
    try {
      const value = await saveData(`${path}/series/${series.id}/cancel-upcoming`);
      setResult({ message: `Отменено будущих пар: ${value.cancelled}` });
      onChange();
    } catch (requestError) { setResult({ error: getApiError(requestError) }); }
    finally { setBusy(false); }
  }

  return <section id="term-series" className="planning-surface planning-exceptions">
    <h2>Добавленные повторяющиеся пары</h2>
    {loading && !data && <p role="status">Загружаем…</p>}
    {(error || result?.error) && <p role="alert" className="studio-error">{error || result.error}</p>}
    {result?.message && <p role="status">{result.message}</p>}
    {data?.length === 0 && <p>Повторяющихся пар пока нет.</p>}
    {!!data?.length && <ul>{data.map((series) => <li key={series.id}>
      <div><strong>{series.name}</strong><p>{series.groupName} · всего {series.total}, предстоящих {series.upcoming}</p></div>
      {series.upcoming > 0 && <button className="studio-outline" disabled={busy}
        onClick={() => cancel(series)}>Отменить будущие</button>}
    </li>)}</ul>}
  </section>;
}

export default function Planning({ account }) {
  const [revision, setRevision] = useState(0);
  const [termId, setTermId] = useState(null);
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const planning = useResource(path, revision, account.id);
  const groups = useResource('/academic/groups', 0, account.id);
  const facilities = useResource('/facilities', 0, account.id);
  const courses = useResource('/learning/courses');
  const term = planning.data?.terms.find(({ id }) => id === termId) || planning.data?.terms[0];
  const refresh = () => setRevision((current) => current + 1);
  async function save(fields) {
    setBusy(true);
    setResult(null);
    try {
      const value = await saveData(editor === 'edit' ? `${path}/terms/${term.id}` : path + '/terms', fields, editor === 'edit' ? 'put' : 'post');
      setTermId(value.id);
      setEditor(null);
      setResult({ message: 'Семестр сохранён' });
      refresh();
    } catch (error) { setResult({ error: getApiError(error) }); }
    finally { setBusy(false); }
  }

  return <main className="studio-container planning-page">
    <PageBanner title="Планирование семестра" description="Учебный календарь и повторяющиеся занятия">
      <Link to="/journal">Журнал занятий</Link>
      {planning.data && <button type="button" disabled={busy} onClick={() => {
        setEditor('new');
        setResult(null);
        document.getElementById('term-calendar')?.scrollIntoView({ block: 'start' });
      }}>Новый семестр</button>}
    </PageBanner>
    {term && <nav className="page-shortcuts" aria-label="Разделы планирования">
      <a href="#term-calendar">Календарь</a>
      {groups.data && facilities.data && courses.data && <a href="#term-builder">Повторяющиеся пары</a>}
      <a href="#term-exceptions">Праздники</a>
      <a href="#term-series">Добавленные</a>
    </nav>}
    <div className="planning-grid">
      {planning.data && <section id="term-calendar" className="planning-surface">
          <h2>Учебный календарь</h2>
          {term ? <>
            <label>Выбранный семестр<select value={term.id} onChange={(event) => { setTermId(Number(event.target.value)); setEditor(null); }}>
              {planning.data.terms.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
            </select></label>
            <p>{dateText(term.startsOn)} — {dateText(term.endsOn)}</p>
            <button className="studio-outline" disabled={busy} onClick={() => { setEditor('edit'); setResult(null); }}>Изменить семестр</button>
          </> : <p>Добавьте семестр с датами начала и окончания.</p>}
          {editor && <TermForm key={`${editor}:${term?.id}`} term={editor === 'edit' ? term : null} save={save} busy={busy} />}
          {result?.error && <p role="alert" className="studio-error">{result.error}</p>}
          {result?.message && <p role="status">{result.message}</p>}
        </section>}
      <div className="planning-builder-region" id="term-builder">
        {(planning.error || groups.error || facilities.error || courses.error) &&
          <p role="alert" className="studio-error">{planning.error || groups.error || facilities.error || courses.error}</p>}
        {planning.loading && !planning.data && <p role="status">Загружаем календарь…</p>}
        {term && groups.data && facilities.data && courses.data && <SeriesBuilder key={term.id}
          term={term} groups={groups.data} catalogue={facilities.data} courses={courses.data} zone={planning.data.zone} onSaved={refresh} />}
      </div>
      {term && planning.data && <aside className="planning-side">
        <CalendarExceptions key={`exceptions:${term.id}`} term={term} entries={planning.data.exceptions.filter(({ termId: id }) => id === term.id)} onChange={refresh} />
        <SavedSeries key={`series:${term.id}`} term={term} accountId={account.id} revision={revision} onChange={refresh} />
      </aside>}
    </div>
  </main>;
}
