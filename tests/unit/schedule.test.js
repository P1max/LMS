const { expandRule } = require('../../server/features/journal/planning/calendar');
const { sameGroupAudience, subgroupValue } = require('../../server/features/journal/subgroups');
const { scheduleCalendar } = require('../../server/features/journal/calendar');

const term = { startsOn: '2027-03-03', endsOn: '2027-05-31' };
const dates = (frequency, endsOn, startsAt = '2027-03-03T09:00') =>
  expandRule({ startsAt, endsOn, frequency }, term, new Map()).map(({ day }) => day);

describe('Правила повторения', () => {
  test.each([
    ['weekly', ['2027-03-03', '2027-03-10', '2027-03-17', '2027-03-24', '2027-03-31']],
    ['odd', ['2027-03-03', '2027-03-17', '2027-03-31']],
    ['even', ['2027-03-10', '2027-03-24']],
    ['everyFour', ['2027-03-03', '2027-03-31']],
  ])('%s учитывает границы семестра и календарные недели', (frequency, expected) => {
    expect(dates(frequency, '2027-03-31')).toEqual(expected);
  });

  test('четырёхнедельный цикл: пара только в отмеченные учебные недели', () => {
    const cycle = (weeks, startsAt = '2027-03-03T09:00') =>
      expandRule({ startsAt, frequency: 'cycle', weeks }, term, new Map()).map(({ day }) => day).slice(0, 4);
    expect(cycle([1, 3])).toEqual(['2027-03-03', '2027-03-17', '2027-03-31', '2027-04-14']);
    expect(cycle([2], '2027-03-10T09:00')).toEqual(['2027-03-10', '2027-04-07', '2027-05-05']);
    expect(() => cycle([])).toThrow('учебную неделю');
    expect(() => cycle([5])).toThrow('учебную неделю');
  });

  test('ежемесячный повтор сохраняет номер дня недели в месяце', () => {
    expect(dates('monthly', '2027-05-31')).toEqual(['2027-03-03', '2027-04-07', '2027-05-05']);
    expect(dates('monthly', '2027-05-31', '2027-03-31T09:00')).toEqual(['2027-03-31']);
    expect(dates('monthlyLast', '2027-05-31', '2027-03-31T09:00')).toEqual(['2027-03-31', '2027-04-28', '2027-05-26']);
  });

  test('праздник отмечается как пропуск в ту же дату', () => {
    const result = expandRule(
      { startsAt: '2027-03-03T09:00', frequency: 'weekly', endsOn: '2027-03-10' },
      term, new Map([['2027-03-10', 'Праздничный день']]),
    );
    expect(result).toMatchObject([
      { day: '2027-03-03', startsAt: '2027-03-03T06:00:00.000Z', reason: null },
      { day: '2027-03-10', reason: 'Праздничный день' },
    ]);
  });

  test('границы семестра и календарные даты валидируются', () => {
    expect(() => dates('weekly', '2027-06-01')).toThrow(/семестр/);
    expect(() => dates('weekly', '2027-04-31')).toThrow(/дату/);
    expect(() => dates('monthlyLast', '2027-04-30')).toThrow(/последний день недели/);
  });
});

describe('Подгруппы', () => {
  test.each([[null, 2, true], [1, 1, true], [1, 2, false]])(
    'аудитория группы %s и подгруппы %s пересекается — %s', (first, second, expected) => {
      expect(sameGroupAudience({ groupId: 42, subgroup: first }, { groupId: 42, subgroup: second })).toBe(expected);
      expect(sameGroupAudience({ groupId: 42, subgroup: first }, { groupId: 43, subgroup: second })).toBe(false);
    },
  );
  test('принимаются общая пара и две подгруппы', () => {
    expect(['', '1', 2].map(subgroupValue)).toEqual([null, 1, 2]);
    expect(() => subgroupValue(3)).toThrow(/подгруппу/);
  });
});

test('ICS хранит UTC, экранирует текст и переносит строки по байтам UTF-8', () => {
  const file = scheduleCalendar([{
    id: 1, startsAt: '2027-03-03T06:00:00.000Z', durationMinutes: 90,
    title: 'Тема, часть;\n' + 'Длинная строка '.repeat(10), courseTitle: 'Математика', room: 'Корпус / 302',
  }], new Date('2027-03-01T00:00:00Z'));
  expect(file).toContain('DTSTART:20270303T060000Z\r\nDTEND:20270303T073000Z');
  expect(file).toContain('SUMMARY:Тема\\, часть\\;\\n');
  expect(file.split('\r\n').every((line) => Buffer.byteLength(line, 'utf8') <= 75)).toBe(true);
  expect(file.replace(/\r\n /g, '')).toContain('Длинная строка '.repeat(10));
});
