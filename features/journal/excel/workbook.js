const ExcelJS = require('exceljs');
const yauzl = require('yauzl');
const { DateTime, IANAZone } = require('luxon');
const { fail } = require('../../academic/store');

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SHEET = 'Расписание';
const MAX_ROWS = 500;
const zone = process.env.LMS_SCHEDULE_TIMEZONE || 'Europe/Minsk';
const columns = [
  ['groupName', 'Группа', 25], ['courseId', 'Код курса', 13], ['courseTitle', 'Курс', 35],
  ['title', 'Тема', 45], ['startsAt', 'Начало', 32], ['durationMinutes', 'Минут', 11], ['room', 'Аудитория', 25],
];

function verifyZip(buffer) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
      if (error) { reject(error); return; }
      let size = 0;
      const names = new Set();
      zip.once('error', reject);
      zip.once('end', resolve);
      zip.on('entry', (entry) => {
        size += entry.uncompressedSize;
        if (size > 12 * 1024 * 1024 || names.size >= 100 || names.has(entry.fileName) || /vbaProject|externalLinks/i.test(entry.fileName)) {
          zip.close();
          reject(new Error('Unsupported workbook archive'));
          return;
        }
        names.add(entry.fileName);
        zip.openReadStream(entry, (streamError, stream) => {
          if (streamError) { zip.close(); reject(streamError); return; }
          stream.once('error', (readError) => { zip.close(); reject(readError); });
          stream.once('end', () => zip.readEntry());
          stream.resume();
        });
      });
      zip.readEntry();
    });
  });
}

function startsAt(value) {
  const text = value instanceof Date
    ? DateTime.fromJSDate(value, { zone: 'UTC' }).toFormat('yyyy-MM-dd HH:mm:ss.SSS')
    : typeof value === 'string' ? value.trim() : '';
  if (/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(text)) {
    return DateTime.fromISO(text, { setZone: true }).toUTC().toISO();
  }
  const local = text.match(/^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{3}))?)?$/);
  if (!local) return null;
  const [, year, month, day, hour, minute, second = '00', millisecond = '000'] = local;
  const date = DateTime.fromObject({
    year: Number(year), month: Number(month), day: Number(day), hour: Number(hour), minute: Number(minute),
    second: Number(second), millisecond: Number(millisecond),
  }, { zone });
  if (!date.isValid || date.toFormat('yyyy-MM-dd HH:mm:ss.SSS') !== `${year}-${month}-${day} ${hour}:${minute}:${second}.${millisecond}` ||
      date.getPossibleOffsets().length !== 1) return null;
  return date.toUTC().toISO();
}

function integer(value) {
  return typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
}

async function readSchedule(buffer) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) fail(400, 'Выберите файл Excel .xlsx');
  const workbook = new ExcelJS.Workbook();
  try {
    await verifyZip(buffer);
    await workbook.xlsx.load(buffer);
  } catch {
    fail(400, 'Не удалось открыть книгу .xlsx. Проверьте файл, размер и отсутствие внешних связей');
  }
  const sheet = workbook.getWorksheet(SHEET);
  if (!sheet || columns.some(([, heading], index) => sheet.getCell(1, index + 1).value !== heading)) {
    fail(400, 'Нужен лист «Расписание» с заголовками из шаблона');
  }
  const drafts = [];
  sheet.eachRow((row, number) => {
    if (number === 1) return;
    const values = columns.map((_, index) => row.getCell(index + 1).value);
    if (values.every((value) => value === null || value === '')) return;
    if (drafts.length >= MAX_ROWS) fail(400, `За один раз можно проверить до ${MAX_ROWS} строк`);
    const [, , , , dateValue] = values;
    const rowData = Object.fromEntries(columns.map(([key], index) => [key, values[index]]));
    const unsafe = values.some((value) => value !== null && typeof value === 'object' && !(value instanceof Date));
    drafts.push({
      ...rowData, number, groupName: typeof rowData.groupName === 'string' ? rowData.groupName.trim() : '',
      courseId: integer(rowData.courseId), startsAt: startsAt(dateValue), durationMinutes: integer(rowData.durationMinutes),
      invalid: unsafe ? 'Замените формулы, ссылки и ошибки Excel обычными значениями' : null,
    });
  });
  if (!drafts.length) fail(400, 'В листе «Расписание» нет занятий');
  return drafts;
}

function addTable(workbook, name, fields, records) {
  const sheet = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = fields.map(([key, header, width]) => ({ key, header, width, style: { font: { name: 'Arial', size: 10 } } }));
  sheet.addRows(records);
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sheet.rowCount), column: fields.length } };
  sheet.getRow(1).height = 25;
  sheet.getRow(1).eachCell((cell) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF18374F' } };
    cell.alignment = { vertical: 'middle' };
  });
  return sheet;
}

async function writeSchedule(meetings, assignments) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Семестр';
  addTable(workbook, SHEET, columns, meetings.map((meeting) => ({
    ...meeting, startsAt: DateTime.fromJSDate(meeting.startsAt, { zone }).toISO(),
  })));
  addTable(workbook, 'Назначения', columns.slice(0, 3).concat([['teacherEmail', 'Преподаватель', 38]]), assignments);
  const guide = workbook.addWorksheet('Инструкция');
  guide.getColumn(1).width = 100;
  guide.getColumn(1).font = { name: 'Arial', size: 10 };
  guide.addRows([
    ['ЗАПОЛНЕНИЕ РАСПИСАНИЯ'],
    ['Заполняйте лист «Расписание» со второй строки. Группу и код курса скопируйте из листа «Назначения».'],
    ['Название курса помогает читать файл. При импорте курс определяется по его коду.'],
    [`Начало как дата Excel или текст 2027-02-15 09:00. Часовой пояс: ${zone}.`],
    ['Аудиторию указывайте одинаково во всех строках, включая корпус, если номера повторяются.'],
    [`Длительность — от 5 до 480 минут. Импорт — до ${MAX_ROWS} занятий за раз.`],
    ['Пример: ИТ-21 | 3 | Базы данных | Практика по SQL | 2027-02-15 09:00 | 90 | Корпус А, ауд. 203'],
  ]);
  guide.getCell('A1').font = { name: 'Arial', size: 12, bold: true };
  return workbook.xlsx.writeBuffer();
}

function validateTimeZone() {
  if (!IANAZone.isValidZone(zone)) throw new Error('LMS_SCHEDULE_TIMEZONE must be an IANA time zone');
}

module.exports = { MIME, MAX_ROWS, zone, readSchedule, writeSchedule, validateTimeZone };
