export const attendanceLabels = {
  present: 'Присутствовал', absent: 'Н · отсутствовал', late: 'Опоздал', excused: 'Уважительная причина',
};

const dateFormatters = new Map();

export function showDate(value, zone) {
  if (!dateFormatters.has(zone)) {
    dateFormatters.set(zone, new Intl.DateTimeFormat('ru', { dateStyle: 'long', timeStyle: 'short', timeZone: zone }));
  }
  return dateFormatters.get(zone).format(new Date(value));
}
