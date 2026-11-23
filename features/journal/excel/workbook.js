const ExcelJS = require('exceljs');
const yauzl = require('yauzl');
const { DateTime } = require('luxon');
const { fail } = require('../../academic/store');
const { scheduleZone: zone, parseScheduleInstant } = require('../scheduleTime');

const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const SHEET = 'Расписание';
const MAX_ROWS = 500;
const columns = [
  ['groupName', 'Группа', 25], ['courseId', 'Код курса', 13], ['courseTitle', 'Курс', 35],
  ['title', 'Тема', 45], ['startsAt', 'Начало', 32], ['durationMinutes', 'Минут', 11], ['room', 'Аудитория', 29], ['roomId', 'Код аудитории', 19], ['subgroup', 'Подгруппа', 14],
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
  return parseScheduleInstant(text);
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
  if (!sheet || columns.some(([, heading], index) => {
    const value = sheet.getCell(1, index + 1).value;
    return index < 7 ? value !== heading : value !== null && value !== heading;
  })) {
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
      courseId: integer(rowData.courseId), roomId: integer(rowData.roomId), subgroup: rowData.subgroup, startsAt: startsAt(dateValue), durationMinutes: integer(rowData.durationMinutes),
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

async function writeSchedule(meetings, assignments, rooms) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Семестр';
  addTable(workbook, SHEET, columns, meetings.map((meeting) => ({
    ...meeting, startsAt: DateTime.fromJSDate(meeting.startsAt, { zone }).toISO(),
  })));
  addTable(workbook, 'Назначения', columns.slice(0, 3).concat([['teacherEmail', 'Преподаватель', 38]]), assignments);
  addTable(workbook, 'Аудитории', [
    ['roomId', 'Код аудитории', 18], ['buildingName', 'Корпус', 26], ['room', 'Аудитория', 35],
    ['capacity', 'Мест', 10], ['equipment', 'Оборудование', 45],
  ], rooms.filter(({ enabled }) => enabled).map(({ id, label, ...room }) => ({ ...room, roomId: id, room: label })));
  const guide = workbook.addWorksheet('Инструкция');
  guide.getColumn(1).width = 100;
  guide.getColumn(1).font = { name: 'Arial', size: 10 };
  guide.addRows([
    ['ЗАПОЛНЕНИЕ РАСПИСАНИЯ'],
    ['Заполняйте лист «Расписание» со второй строки. Группу и код курса скопируйте из листа «Назначения».'],
    ['Название курса помогает читать файл. При импорте курс определяется по его коду.'],
    [`Начало как дата Excel или текст 2027-02-15 09:00. Часовой пояс: ${zone}.`],
    ['Код аудитории скопируйте с листа «Аудитории». Если код пуст, укажите точное название из справочника.'],
    ['Подгруппа: 1 или 2. Оставьте ячейку пустой для пары всей группы.'],
    [`Длительность — от 5 до 480 минут. Импорт — до ${MAX_ROWS} занятий за раз.`],
    ['Пример: ИТ-21 | 3 | Базы данных | Практика по SQL | 2027-02-15 09:00 | 90 | Корпус А / 203 | 12'],
  ]);
  guide.getCell('A1').font = { name: 'Arial', size: 12, bold: true };
  return workbook.xlsx.writeBuffer();
}

module.exports = { MIME, MAX_ROWS, zone, readSchedule, writeSchedule };
