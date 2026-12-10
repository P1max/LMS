const { DateTime } = require('luxon');
const { fail } = require('../../academic/store');
const { scheduleZone, parseScheduleInstant } = require('../scheduleTime');

const frequencies = ['cycle', 'weekly', 'odd', 'even', 'everyFour', 'monthly', 'monthlyLast'];

// Неделя семестра (с 1) и учебная неделя четырёхнедельного цикла (1–4), как в расписании БГУИР.
function termWeek(date, termStart) {
  return Math.round(date.startOf('week').diff(termStart.startOf('week'), 'weeks').weeks) + 1;
}
const cycleWeek = (date, termStart) => ((termWeek(date, termStart) - 1) % 4 + 4) % 4 + 1;

function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(value)) fail(400, 'Укажите календарную дату');
  const date = DateTime.fromISO(value, { zone: scheduleZone });
  if (!date.isValid) fail(400, 'Проверьте календарную дату');
  return date;
}

function includesDate(date, first, termStart, frequency, weeks) {
  if (frequency === 'monthly') return date.weekday === first.weekday &&
    Math.floor((date.day - 1) / 7) === Math.floor((first.day - 1) / 7);
  if (frequency === 'monthlyLast') return date.weekday === first.weekday && date.plus({ days: 7 }).month !== date.month;
  if (date.weekday !== first.weekday) return false;
  if (frequency === 'weekly') return true;
  if (frequency === 'cycle') return weeks.includes(cycleWeek(date, termStart));
  if (frequency === 'everyFour') return Math.round(date.diff(first, 'weeks').weeks) % 4 === 0;
  // A term's first week is the Monday–Sunday interval containing its start.
  return termWeek(date, termStart) % 2 === (frequency === 'odd' ? 1 : 0);
}

function expandRule(rule, term, exceptions) {
  const { frequency, startsAt } = rule;
  const weeks = frequency === 'cycle' ? rule.weeks : null;
  if (frequency === 'cycle' && (!Array.isArray(weeks) || !weeks.length || weeks.some((week) => ![1, 2, 3, 4].includes(week)))) {
    fail(400, 'Отметьте хотя бы одну учебную неделю цикла (1–4)');
  }
  if (!frequencies.includes(frequency) || typeof startsAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(startsAt)) {
    fail(400, 'Укажите начало первой пары и тип повтора');
  }
  const termStart = calendarDate(term.startsOn);
  const termEnd = calendarDate(term.endsOn);
  const first = calendarDate(startsAt.slice(0, 10));
  const end = calendarDate(rule.endsOn || term.endsOn);
  if (first < termStart || first > end || end > termEnd) fail(400, 'Даты повторяющихся пар должны входить в выбранный семестр');
  if (!parseScheduleInstant(startsAt)) fail(400, 'Выберите однозначное время начала');
  if (frequency === 'monthlyLast' && first.plus({ days: 7 }).month === first.month) {
    fail(400, 'Для повтора «последний день недели» выберите первую пару на последнем таком дне месяца');
  }

  const time = startsAt.slice(11);
  const result = [];
  for (let date = first; date <= end; date = date.plus({ days: 1 })) {
    if (!includesDate(date, first, termStart, frequency, weeks)) continue;
    const day = date.toISODate();
    const instant = parseScheduleInstant(`${day}T${time}`);
    result.push({ day, time, startsAt: instant, reason: exceptions.get(day) ?? null });
  }
  return result;
}

module.exports = { calendarDate, expandRule, cycleWeek };
