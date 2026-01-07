const crypto = require('crypto');
const db = require('./db');

// Middleware: после успешного ответа прокси фиксируем событие просмотра и обновляем статистику пользователя.
// Важно: обработчик срабатывает после завершения ответа (res.on('finish')).
module.exports = function viewTrackingMiddleware(req, res, next) {
  // Отслеживаем только GET-запросы
  if (req.method !== 'GET') return next();

  const match = matchTrackedPath(req.path);
  if (!match) return next();

  // Подписываемся на завершение ответа, чтобы писать в БД только после успешного ответа прокси.
  res.on('finish', () => {
    // Успешным считаем 2xx-ответ
    if (res.statusCode < 200 || res.statusCode >= 300) return;

    try {
      const userId = getUserId(req);
      const viewedAt = new Date().toISOString();

      const insertViewEvent = db.prepare(
        'INSERT INTO view_events (user_id, entity_type, entity_id, viewed_at) VALUES (?, ?, ?, ?)'
      );

      const upsertUserStats = db.prepare(`
        INSERT INTO user_stats (user_id, last_visited_at, view_count)
        VALUES (?, ?, 1)
        ON CONFLICT(user_id) DO UPDATE SET
          last_visited_at = excluded.last_visited_at,
          view_count = user_stats.view_count + 1
      `);

      const tx = db.transaction(() => {
        insertViewEvent.run(userId, match.entityType, match.entityId, viewedAt);
        upsertUserStats.run(userId, viewedAt);
      });

      tx();
    } catch (error) {
      // Ошибка логируется, но не ломает ответ клиенту (он уже отправлен).
      const message = error instanceof Error ? error.message : String(error);
      console.error('viewTrackingMiddleware error:', message);
    }
  });

  return next();
};

function matchTrackedPath(pathname) {
  // Отслеживаем строго:
  // /api/v1/goals/:id
  // /api/v1/duas/:id
  // /api/v1/allah-names/:id
  const patterns = [
    // Нормализуем entity_type до фиксированного набора значений.
    { entityType: 'goal', re: /^\/api\/v1\/goals\/([^/?#]+)$/ },
    { entityType: 'dua', re: /^\/api\/v1\/duas\/([^/?#]+)$/ },
    { entityType: 'allah_name', re: /^\/api\/v1\/allah-names\/([^/?#]+)$/ },
  ];

  for (const { entityType, re } of patterns) {
    const m = pathname.match(re);
    if (m) return { entityType, entityId: m[1] };
  }

  return null;
}

function getUserId(req) {
  // Пытаемся взять user_id из JWT payload.
  const payload = req.jwt?.payload;
  const payloadUserId =
    payload?.user_id ??
    payload?.userId ??
    payload?.id ??
    payload?.sub ??
    null;

  if (payloadUserId !== null && payloadUserId !== undefined && String(payloadUserId).trim() !== '') {
    return String(payloadUserId);
  }

  // Если user_id нет — используем стабильный хэш токена.
  const token = req.jwt?.token;
  if (!token) {
    // Если токена нет совсем, всё равно возвращаем стабильное значение.
    return 'anonymous';
  }

  return crypto.createHash('sha256').update(token).digest('hex');
}
