const { DateTime } = require('luxon');
const { text, duration, statuses } = require('./constraints.json');

const required = [...Object.keys(text), 'durationHours'];
const fields = new Set([...required, 'status', 'startDate']);

function readCourseId(req, res, next) {
  const raw = req.params.id;
  if (!/^[1-9]\d{0,9}$/.test(raw) || Number(raw) > 2147483647) {
    return res.status(400).json({ error: 'Course ID must be a positive integer' });
  }
  res.locals.courseId = Number(raw);
  next();
}

function normalizeCourse(body, partial) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Request body must be a JSON object' };

  const names = Object.keys(body);
  if (names.some((name) => !fields.has(name))) return { error: 'Запрос содержит неизвестное поле курса' };
  if (partial && !names.length) return { error: 'Укажите поля для изменения' };

  if (!partial) {
    const missing = required.find((field) => body[field] == null);
    if (missing) return { error: `Field "${missing}" is required` };
  }

  const data = {};
  for (const [field, max] of Object.entries(text)) {
    if (!Object.hasOwn(body, field)) continue;
    if (typeof body[field] !== 'string' || !body[field].trim() || body[field].trim().length > max) {
      return { error: `Поле «${field}» должно содержать от 1 до ${max} символов` };
    }
    data[field] = body[field].trim();
  }
  if (Object.hasOwn(body, 'durationHours')) {
    const value = body.durationHours;
    if (!Number.isInteger(value) || value < duration.min || value > duration.max) {
      return { error: 'Количество часов должно быть целым числом от 1 до 10 000' };
    }
    data.durationHours = value;
  }
  if (Object.hasOwn(body, 'status')) {
    if (!statuses.includes(body.status)) return { error: `Field "status" must be one of: ${statuses.join(', ')}` };
    data.status = body.status;
  } else if (!partial) data.status = 'draft';
  if (Object.hasOwn(body, 'startDate')) {
    if (body.startDate === null) data.startDate = null;
    else {
      const value = body.startDate;
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.+)?$/.test(value)) {
        return { error: 'Field "startDate" must contain a valid ISO date' };
      }
      const date = DateTime.fromISO(value, { zone: 'utc' });
      if (!date.isValid) return { error: 'Field "startDate" must contain a valid ISO date' };
      data.startDate = date.toJSDate();
    }
  }
  return { data };
}

function readCourseBody(req, res, next) {
  const { data, error } = normalizeCourse(req.body, req.method === 'PATCH');
  if (error) return res.status(400).json({ error });
  res.locals.courseData = data;
  next();
}

module.exports = { readCourseId, readCourseBody };
