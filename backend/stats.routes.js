const express = require('express');
const db = require('./db');

const router = express.Router();

// GET /stats/summary
// Считает суммарное время изучения и количество просмотров по дням.
router.get('/summary', (req, res) => {
  // Получаем user_id из JWT payload.
  const payload = req.jwt?.payload;
  const userId =
    payload?.user_id ??
    payload?.userId ??
    payload?.id ??
    payload?.sub ??
    null;

  if (userId === null || userId === undefined || String(userId).trim() === '') {
    // Если user_id отсутствует — возвращаем 401.
    return res.sendStatus(401);
  }

  const rows = db
    .prepare('SELECT viewed_at FROM view_events WHERE user_id = ? ORDER BY viewed_at ASC')
    .all(String(userId));

  const totalTimeMinutes = calculateTotalTimeMinutes(rows);
  const viewsByDay = calculateViewsByDay(rows);

  return res.status(200).json({
    total_time_minutes: totalTimeMinutes,
    views_by_day: viewsByDay,
  });
});

module.exports = router;

function calculateTotalTimeMinutes(rows) {
  // Общее время изучения считаем по разнице между соседними событиями.
  // Интервал больше 30 минут ограничиваем до 30 минут.
  // Интервал учитываем только если события в один календарный день.
  // Последний просмотр не учитываем (т.к. нет следующего события).
  const MAX_INTERVAL_MS = 30 * 60 * 1000;

  if (!Array.isArray(rows) || rows.length < 2) return 0;

  let totalMs = 0;

  for (let i = 0; i < rows.length - 1; i++) {
    const current = new Date(rows[i].viewed_at);
    const next = new Date(rows[i + 1].viewed_at);

    const currentMs = current.getTime();
    const nextMs = next.getTime();

    // Если даты не парсятся — пропускаем интервал.
    if (!Number.isFinite(currentMs) || !Number.isFinite(nextMs)) continue;

    const currentDay = current.toISOString().slice(0, 10);
    const nextDay = next.toISOString().slice(0, 10);
    if (currentDay !== nextDay) continue;

    const diffMs = Math.max(0, nextMs - currentMs);
    totalMs += Math.min(diffMs, MAX_INTERVAL_MS);
  }

  // Возвращаем целое число минут.
  return Math.floor(totalMs / 60000);
}

function calculateViewsByDay(rows) {
  // Группируем события по дате YYYY-MM-DD.
  const viewsByDay = {};

  for (const row of rows || []) {
    const dateKey = toDateKey(row.viewed_at);
    if (!dateKey) continue;

    viewsByDay[dateKey] = (viewsByDay[dateKey] || 0) + 1;
  }

  return viewsByDay;
}

function toDateKey(viewedAt) {
  if (typeof viewedAt !== 'string') return null;

  // Быстрый путь для ISO-строки.
  const slice = viewedAt.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(slice)) return slice;

  // Фоллбек: пробуем распарсить дату.
  const d = new Date(viewedAt);
  const ms = d.getTime();
  if (!Number.isFinite(ms)) return null;

  return d.toISOString().slice(0, 10);
}
