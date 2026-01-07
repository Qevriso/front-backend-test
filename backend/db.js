const path = require('path');
const Database = require('better-sqlite3');

// Файл базы по умолчанию лежит рядом с этим модулем.
// При необходимости путь можно переопределить через переменную окружения DB_PATH.
const dbPath = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(__dirname, 'app.sqlite');

// Открываем соединение (better-sqlite3 работает синхронно).
const db = new Database(dbPath);

// Создаём таблицы при старте (если их ещё нет).
db.exec(`
  CREATE TABLE IF NOT EXISTS view_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    viewed_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    note TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_stats (
    user_id TEXT PRIMARY KEY,
    last_visited_at TEXT,
    view_count INTEGER NOT NULL DEFAULT 0
  );
`);

module.exports = db;
