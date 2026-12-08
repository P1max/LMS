function formatDate(date) {
  return new Date(date).toISOString().replace(/[-:]|\.\d{3}/g, '');
}

function escapeText(value) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\\/g, '\\\\').replace(/\r\n|[\r\n]/g, '\\n').replace(/[;,]/g, '\\$&');
}

// RFC 5545 counts UTF-8 octets, and the continuation space uses one octet.
function fold(line) {
  let current = '';
  let bytes = 0;
  const parts = [];
  for (const character of line) {
    const length = Buffer.byteLength(character);
    if (bytes + length > 75) {
      parts.push(current);
      current = ' ';
      bytes = 1;
    }
    current += character;
    bytes += length;
  }
  parts.push(current);
  return parts.join('\r\n');
}

function scheduleCalendar(meetings, stamp = new Date()) {
  const hostname = process.env.APP_ORIGIN ? new URL(process.env.APP_ORIGIN).hostname : 'semester.local';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Semestr LMS//Student Schedule//RU', 'CALSCALE:GREGORIAN'];
  for (const meeting of meetings) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:meeting-${meeting.id}@${hostname}`,
      `DTSTAMP:${formatDate(stamp)}`,
      `DTSTART:${formatDate(meeting.startsAt)}`,
      `DTEND:${formatDate(new Date(meeting.startsAt).getTime() + meeting.durationMinutes * 60000)}`,
      `SUMMARY:${escapeText(meeting.title)}`,
      `DESCRIPTION:${escapeText(meeting.courseTitle)}`,
      `LOCATION:${escapeText(meeting.room)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(fold).join('\r\n') + '\r\n';
}

module.exports = { scheduleCalendar };
