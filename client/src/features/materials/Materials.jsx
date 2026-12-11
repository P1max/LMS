import React, { useEffect, useReducer, useState } from 'react';
import PageBanner from '../../shared/PageBanner.jsx';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { getApiError, saveData } from '../../shared/api.js';
import { useResource } from '../../shared/useResource.js';
import LessonMaterial from '../learning/LessonMaterial.jsx';

const kinds = { text: 'Текст', code: 'Пример кода', practice: 'Практическое задание' };
const startPath = (groupId, courseId) => `/materials/groups/${groupId}/courses/${courseId}`;
const apiPath = (groupId, courseId) => `${startPath(groupId, courseId)}/lessons`;

export function Materials({ account }) {
  const { data, error, loading } = useResource('/materials/assignments', 0, account.id);
  return <main className="studio-container">
    <PageBanner title="Материалы занятий" description="Конспекты, примеры кода и задания, которые вы готовите для своих групп." />
    <p>Как это работает: откройте курс группы, добавьте занятие и наполните его блоками — текст, пример кода, практическое задание. Пока материал в черновике, студенты его не видят. После «Опубликовать» он появляется у студентов в программе курса, они отмечают его пройденным и задают вопросы в обсуждении группы.</p>
    {loading && <p role="status">Загружаем назначения…</p>}
    {error && <p role="alert">{error}</p>}
    {data?.length === 0 && <p>Назначений пока нет. Их добавляет администратор в разделе «Группы и доступ».</p>}
    {!!data?.length && <ul className="material-list">{data.map((item) => (
      <li key={`${item.groupId}:${item.courseId}`}>
        <div><strong>{item.courseTitle}</strong><p>{item.groupName}</p></div>
        <Link className="studio-outline" to={startPath(item.groupId, item.courseId)}>Открыть программу</Link>
      </li>
    ))}</ul>}
  </main>;
}

export function MaterialsProgram({ account }) {
  const { groupId, courseId } = useParams();
  const path = apiPath(groupId, courseId);
  const request = useResource(path, 0, account.id);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  async function addLesson() {
    setBusy(true);
    setError('');
    try {
      const { id } = await saveData(path, {}, 'post');
      navigate(`${path}/${id}`);
    } catch (requestError) {
      setError(getApiError(requestError));
    } finally {
      setBusy(false);
    }
  }

  return <main className="studio-container">
    <Link to="/materials">Все назначения</Link>
    <PageBanner title={request.data?.assignment.courseTitle || 'Программа группы'}
      description={request.data && `Группа ${request.data.assignment.groupName}`} />
    {(request.error || error) && <p className="studio-error" role="alert">{request.error || error}</p>}
    {request.loading && <p role="status">Загружаем программу…</p>}
    {request.data && <>
      <button className="studio-primary" disabled={busy} onClick={addLesson}>Добавить занятие</button>
      {request.data.lessons.length === 0 && <p className="workspace-heading">Добавьте первое занятие для этой группы.</p>}
      <ul className="material-list">{request.data.lessons.map((lesson) => (
        <li key={lesson.id}><div><strong>{lesson.title}</strong>
          <p>{lesson.publishedAt ? (lesson.hasChanges ? 'Опубликовано · есть новый черновик' : 'Опубликовано') : 'Черновик'}</p></div>
          <Link className="studio-outline" to={`${path}/${lesson.id}`}>Редактировать</Link>
        </li>
      ))}</ul>
    </>}
  </main>;
}

function copyDraft(draft) {
  return { title: draft.title, blocks: draft.blocks.map((block) => ({ ...block, key: crypto.randomUUID() })) };
}

function editDraft(state, action) {
  switch (action.type) {
    case 'title': return { ...state, title: action.title };
    case 'add': return { ...state, blocks: [...state.blocks, action.block] };
    case 'text': return { ...state, blocks: state.blocks.map((block) => block.key === action.key ? { ...block, text: action.text } : block) };
    case 'remove': return { ...state, blocks: state.blocks.filter((block) => block.key !== action.key) };
    case 'move': {
      const blocks = [...state.blocks];
      const index = blocks.findIndex((block) => block.key === action.key);
      const destination = index + action.delta;
      if (index < 0 || destination < 0 || destination >= blocks.length) return state;
      [blocks[index], blocks[destination]] = [blocks[destination], blocks[index]];
      return { ...state, blocks };
    }
    default: return state;
  }
}

const draftPayload = ({ title, blocks }) => ({ title, blocks: blocks.map(({ kind, text }) => ({ kind, text })) });
const canLeave = () => window.confirm('Покинуть редактор без сохранения черновика?');

function EditForm({ initial, path, programPath, reload }) {
  const [saved, setSaved] = useState(initial);
  const [draft, dispatch] = useReducer(editDraft, initial.draft, copyDraft);
  const [result, setResult] = useState({});
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [kind, setKind] = useState('text');
  const payload = draftPayload(draft);
  const dirty = JSON.stringify(payload) !== JSON.stringify(draftPayload(saved.draft));
  const characters = draft.blocks.reduce((total, block) => total + block.text.length, 0);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  async function write(action) {
    setBusy(true);
    setResult({});
    try {
      const next = await saveData(`${path}/${action}`, action === 'draft'
        ? { ...payload, title: payload.title.trim(), revision: saved.revision }
        : { revision: saved.revision }, 'put');
      setSaved(next);
      if (action === 'draft') dispatch({ type: 'title', title: next.draft.title });
      setResult({ message: action === 'draft' ? 'Черновик сохранён' : 'Материал опубликован для группы' });
    } catch (error) {
      setResult({ error: getApiError(error), conflict: error.response?.status === 409 });
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Link to={programPath} onClick={(event) => { if (dirty && !canLeave()) event.preventDefault(); }}>К программе группы</Link>
    <PageBanner title="Редактор занятия"
      description={saved.publishedAt ? (saved.publishedRevision === saved.revision ? 'Опубликовано' : 'Есть черновик поверх опубликованной версии') : 'Черновик'} />
    <section className="academic-panel material-editor">
      <form onSubmit={(event) => { event.preventDefault(); write('draft'); }}>
        <label>Название занятия<input value={draft.title} maxLength={120} disabled={busy} required onChange={(event) => dispatch({ type: 'title', title: event.target.value })} /></label>
        <div className="material-add">
          <label>Вид блока<select value={kind} disabled={busy} onChange={(event) => setKind(event.target.value)}>
            {Object.entries(kinds).map(([key, value]) => <option value={key} key={key}>{value}</option>)}
          </select></label>
          <button className="studio-outline" type="button" disabled={busy || draft.blocks.length >= 12}
            onClick={() => dispatch({ type: 'add', block: { kind, text: '', key: crypto.randomUUID() } })}>Добавить блок</button>
        </div>
        <p className="course-meta">{characters} из 16 000 символов</p>
        {draft.blocks.map((block, index) => <fieldset key={block.key} disabled={busy}>
          <legend>{index + 1}. {kinds[block.kind]}</legend>
          <label>Содержимое блока {index + 1}<textarea value={block.text} maxLength={12000} rows={block.kind === 'code' ? 6 : 4} required
            onChange={(event) => dispatch({ type: 'text', key: block.key, text: event.target.value })} /></label>
          <div className="meeting-actions">
            <button className="studio-outline" type="button" disabled={index === 0} onClick={() => dispatch({ type: 'move', key: block.key, delta: -1 })}>Выше</button>
            <button className="studio-outline" type="button" disabled={index + 1 === draft.blocks.length} onClick={() => dispatch({ type: 'move', key: block.key, delta: 1 })}>Ниже</button>
            <button className="studio-outline" type="button" onClick={() => dispatch({ type: 'remove', key: block.key })}>Удалить блок</button>
          </div>
        </fieldset>)}
        <div className="meeting-actions">
          <button className="studio-primary" disabled={busy || !dirty || characters > 16000}>Сохранить черновик</button>
          <button className="studio-outline" type="button" aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? 'Скрыть предпросмотр' : 'Предпросмотр'}</button>
          <button className="studio-outline" type="button" disabled={busy || dirty || !saved.revision || !draft.blocks.length || saved.publishedRevision === saved.revision}
            onClick={() => write('publication')}>Опубликовать для группы</button>
        </div>
      </form>
      {result.message && <p role="status">{result.message}</p>}
      {result.error && <p className="studio-error" role="alert">{result.error}</p>}
      {result.conflict && <button className="studio-outline" onClick={() => { if (!dirty || canLeave()) reload(); }}>Загрузить актуальную версию</button>}
    </section>
    {preview && <section className="lesson-content" aria-label="Предпросмотр">
      <h2>{draft.title || 'Занятие без названия'}</h2>
      <LessonMaterial blocks={draft.blocks} />
    </section>}
  </>;
}

export function MaterialsEditor({ account }) {
  const { groupId, courseId, lessonId } = useParams();
  const path = `${apiPath(groupId, courseId)}/${lessonId}`;
  const [reload, setReload] = useState(0);
  const request = useResource(path, reload, account.id);
  return <main className="studio-container">
    {request.loading && <p role="status">Загружаем черновик…</p>}
    {request.error && <p role="alert">{request.error}</p>}
    {request.data && !request.loading && <EditForm key={`${path}:${reload}`} initial={request.data} path={path} programPath={startPath(groupId, courseId)}
      reload={() => setReload((current) => current + 1)} />}
  </main>;
}
