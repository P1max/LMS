import { campusInputDate } from '../facilities/time.js';

const minuteMs = 60_000;
const dayStart = 'T00:00:00Z';
export const dateFromDay = (day) => new Date(day + dayStart);
export const addDays = (day, amount) => new Date(+dateFromDay(day) + amount * 86_400_000).toISOString().slice(0, 10);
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
