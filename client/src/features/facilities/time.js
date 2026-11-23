const formatters = new Map();

export function campusInputDate(instant, zone) {
  if (!instant) return '';
  if (!formatters.has(zone)) {
    formatters.set(zone, new Intl.DateTimeFormat('en-CA', {
      timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }));
  }
  const chunks = formatters.get(zone).formatToParts(new Date(instant));
  const local = Object.fromEntries(chunks.map(({ type, value }) => [type, value]));
  return `${local.year}-${local.month}-${local.day}T${local.hour}:${local.minute}`;
}
