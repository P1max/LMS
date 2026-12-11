const { rosterEntries } = require('../../server/features/academic/roster');

test('список студентов принимает «ФИО почта» и просто почту, дубликаты схлопываются', () => {
  expect(rosterEntries(['Иванова Анна anna@bsuir.by', 'oleg@bsuir.by', 'Иванова Анна, ANNA@bsuir.by;'])).toEqual([
    { email: 'anna@bsuir.by', name: 'Иванова Анна' },
    { email: 'oleg@bsuir.by', name: '' },
  ]);
  expect(() => rosterEntries(['Без почты'])).toThrow('строке №1');
  expect(() => rosterEntries([])).toThrow();
});
