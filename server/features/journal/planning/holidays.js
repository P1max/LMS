const { fail } = require('../../academic/store');

// Сторонний API государственных праздников: https://date.nager.at (без ключа, JSON).
const holidaysApi = process.env.HOLIDAYS_API_URL || 'https://date.nager.at/api/v3';
const cache = new Map();
const cacheMs = 12 * 60 * 60 * 1000;

async function publicHolidays(year, country) {
  if (!/^\d{4}$/.test(String(year)) || year < 2000 || year > 2100) fail(400, 'Укажите год с 2000 по 2100');
  if (!/^[A-Z]{2}$/.test(country)) fail(400, 'Укажите код страны из двух латинских букв');
  const key = `${country}:${year}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.holidays;

  let response;
  try {
    response = await fetch(`${holidaysApi}/PublicHolidays/${year}/${country}`, { signal: AbortSignal.timeout(5000) });
  } catch {
    fail(502, 'Сервис праздничных дней недоступен. Добавьте даты вручную');
  }
  if (response.status === 404) fail(404, 'Для этой страны праздники не найдены');
  if (!response.ok) fail(502, 'Сервис праздничных дней ответил ошибкой');
  const body = await response.json().catch(() => null);
  if (!Array.isArray(body)) fail(502, 'Сервис праздничных дней вернул неожиданный ответ');

  // Одна дата может прийти дважды (например, 1 и 2 января) — склеиваем названия.
  const byDay = new Map();
  for (const item of body) {
    if (typeof item?.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(item.date)) continue;
    const name = String(item.localName || item.name || 'Праздник').slice(0, 100);
    byDay.set(item.date, byDay.has(item.date) && !byDay.get(item.date).includes(name) ? `${byDay.get(item.date)}; ${name}` : name);
  }
  const holidays = [...byDay].map(([date, name]) => ({ date, name: name.slice(0, 120) })).sort((a, b) => a.date.localeCompare(b.date));
  cache.set(key, { holidays, expires: Date.now() + cacheMs });
  return holidays;
}

module.exports = { publicHolidays, clearHolidayCache: () => cache.clear() };
