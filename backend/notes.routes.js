const express = require('express');
const db = require('./db');

const router = express.Router();

// GET /notes/:entity_type/:entity_id
// Возвращает заметку пользователя по сущности.
router.get('/:entity_type/:entity_id', (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) return res.sendStatus(401);

  const { entity_type: entityType, entity_id: entityId } = req.params;

  const row = db
    .prepare('SELECT note FROM user_notes WHERE user_id = ? AND entity_type = ? AND entity_id = ? LIMIT 1')
    .get(userId, entityType, entityId);

  return res.status(200).json({ note: row ? row.note : null });
});

// POST /notes/:entity_type/:entity_id
// Создаёт или обновляет заметку пользователя по сущности.
router.post('/:entity_type/:entity_id', (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) return res.sendStatus(401);

  const { entity_type: entityType, entity_id: entityId } = req.params;
  const { note } = req.body || {};

  // Принимаем только строку.
  if (typeof note !== 'string') {
    return res.status(400).json({ error: true, message: 'Поле note должно быть строкой' });
  }

  const existing = db
    .prepare('SELECT id FROM user_notes WHERE user_id = ? AND entity_type = ? AND entity_id = ? LIMIT 1')
    .get(userId, entityType, entityId);

  if (existing) {
    db.prepare('UPDATE user_notes SET note = ? WHERE id = ?').run(note, existing.id);
  } else {
    db.prepare('INSERT INTO user_notes (user_id, entity_type, entity_id, note) VALUES (?, ?, ?, ?)').run(
      userId,
      entityType,
      entityId,
      note
    );
  }

  return res.status(200).json({ success: true });
});

module.exports = router;

function getUserIdFromRequest(req) {
  // Получаем user_id из JWT payload.
  const payload = req.jwt?.payload;
  const userId =
    payload?.user_id ??
    payload?.userId ??
    payload?.id ??
    payload?.sub ??
    null;

  if (userId === null || userId === undefined) return null;

  const asString = String(userId).trim();
  return asString ? asString : null;
}
