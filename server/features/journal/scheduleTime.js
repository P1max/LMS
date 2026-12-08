const { DateTime, IANAZone } = require('luxon');

const scheduleZone = process.env.LMS_SCHEDULE_TIMEZONE || 'Europe/Minsk';

function validateTimeZone() {
  if (!IANAZone.isValidZone(scheduleZone)) throw new Error('LMS_SCHEDULE_TIMEZONE must be an IANA time zone');
}

function parseScheduleInstant(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(text)) {
    return DateTime.fromISO(text, { setZone: true }).toUTC().toISO();
  }
  const local = text.match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{3}))?)?$/);
  if (!local) return null;
  const [, year, month, day, hour, minute, second = '00', millisecond = '000'] = local;
  const date = DateTime.fromObject({
    year: Number(year), month: Number(month), day: Number(day), hour: Number(hour), minute: Number(minute),
    second: Number(second), millisecond: Number(millisecond),
  }, { zone: scheduleZone });
  if (!date.isValid || date.toFormat('yyyy-MM-dd HH:mm:ss.SSS') !== `${year}-${month}-${day} ${hour}:${minute}:${second}.${millisecond}` ||
      date.getPossibleOffsets().length !== 1) return null;
  return date.toUTC().toISO();
}

module.exports = { scheduleZone, validateTimeZone, parseScheduleInstant };
