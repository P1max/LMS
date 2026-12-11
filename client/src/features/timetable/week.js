import { campusInputDate } from '../facilities/time.js';

const minuteMs = 60_000;
const dayStart = 'T00:00:00Z';
export const dateFromDay = (day) => new Date(day + dayStart);
export const addDays = (day, amount) => new Date(+dateFromDay(day) + amount * 86_400_000).toISOString().slice(0, 10);
export function weekAnchor(day) {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day < '1900-01-01' || day > '9998-12-31') return day;
  const date = dateFromDay(day);
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== day) return day;
  return addDays(day, -((date.getUTCDay() + 6) % 7));
}

export function canOpenMeetingJournal(account, meeting) {
  return account.role === 'admin' || (account.role === 'teacher' && account.id === meeting.teacherId) ||
    (account.isGroupLeader && account.groupId === meeting.groupId);
}

// Звонки БГУИР: пара 1 ч 25 мин, перетаскивание прилипает к началу ближайшей пары.
export const pairStarts = [510, 605, 720, 815, 930, 1025, 1140, 1235];
export const pairMinutes = 85;
export const nearestPair = (minute) => pairStarts.reduce((best, start) => Math.abs(start - minute) < Math.abs(best - minute) ? start : best);

export const clock = (minute) => [Math.floor(minute / 60), minute % 60].map((part) => String(part).padStart(2, '0')).join(':');
const minuteOf = (local) => Number(local.slice(11, 13)) * 60 + Number(local.slice(14, 16));

export function layoutWeek(days, meetings, zone) {
  const ranges = meetings.map((meeting) => {
    const endInstant = +new Date(meeting.startsAt) + meeting.durationMinutes * minuteMs;
    return { meeting, start: campusInputDate(meeting.startsAt, zone), end: campusInputDate(endInstant, zone) };
  });

  return days.map((day) => {
    const cards = ranges.flatMap(({ meeting, start, end }) => {
      const beginDay = start.slice(0, 10);
      const endDay = end.slice(0, 10);
      if (day < beginDay || day > endDay || (day !== beginDay && end === day + 'T00:00')) return [];
      const from = day === beginDay ? minuteOf(start) : 0;
      const until = day === endDay ? minuteOf(end) : 1440;
      // Repeated clock hours can make the local end earlier than the local start.
      const visualEnd = Math.min(1440, Math.max(from + 30, until > from ? until : from + meeting.durationMinutes));
      return [{ meeting, from, visualEnd, continuation: day !== beginDay }];
    }).sort((a, b) => a.from - b.from || b.visualEnd - a.visualEnd);

    const laneEnds = [];
    for (const card of cards) {
      const free = laneEnds.findIndex((end) => end <= card.from);
      card.lane = free === -1 ? laneEnds.length : free;
      laneEnds[card.lane] = card.visualEnd;
    }
    return { day, cards, lanes: Math.max(1, laneEnds.length) };
  });
}
