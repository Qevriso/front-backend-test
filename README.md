# Тестовое задание: Backend proxy + пользовательская статистика

## Обзор
Это тестовое приложение из двух частей:

- **Frontend**: минимальный SPA на React (без роутера и UI-библиотек).
- **Backend**: Node.js сервер на Express, который:
  - проксирует реальные запросы во **внешний API** `https://bot.e-replika.ru` (без моков);
  - хранит локально пользовательские **заметки** и **статистику просмотров** в SQLite.

Backend слушает `http://localhost:3001`.

## Архитектура

### Общая схема

`Frontend (React)` → `Backend (Express)` → `Внешний API (bot.e-replika.ru)`

- Frontend **не ходит** во внешний API напрямую — все запросы идут в Backend.
- Backend выполняет роль прокси для `/api/v1/*` и дополнительно предоставляет локальные эндпоинты статистики и заметок.

### Почему proxy-подход
Proxy позволяет:

- централизованно добавлять `Authorization` для внешнего API;
- отделить внешний API-токен от пользовательского токена;
- собирать локальные события просмотров и хранить их в SQLite.

### Где и какие данные хранятся локально
SQLite находится на стороне backend (файл `backend/app.sqlite` по умолчанию).

Таблицы:

- `view_events` — события просмотров сущностей пользователем.
- `user_stats` — агрегированная статистика пользователя (`last_visited_at`, `view_count`).
- `user_notes` — пользовательские заметки по сущностям.

## Аутентификация и токены
В проекте **два разных токена** с разными задачами.

### 1) TOKEN_FROM_ENV (backend → внешний API)
- Источник: `process.env.TOKEN_FROM_ENV`.
- Используется **только** backend-ом при проксировании запросов `/api/v1/*` во внешний API.
- При проксировании backend добавляет заголовок:

```http
Authorization: Bearer <TOKEN_FROM_ENV>
```

- Если `TOKEN_FROM_ENV` не задан — backend возвращает `500` с JSON:

```json
{ "error": true, "message": "TOKEN_FROM_ENV is not set" }
```

### 2) auth_token (frontend → backend)
- Источник: `localStorage` браузера, ключ: `auth_token`.
- Frontend добавляет этот токен в `Authorization: Bearer <token>` **только** для запросов в backend.
- Backend декодирует JWT payload **без проверки подписи** (без секрета) и использует payload **только для идентификации пользователя** в:
  - `/stats/summary`
  - `/notes/*`
  - трекинге просмотров.

Важно: auth_token **не используется** backend-ом для внешнего API.

### Почему токены разделены
- `TOKEN_FROM_ENV` — сервисный токен для доступа backend-а к внешнему API.
- `auth_token` — токен пользователя (идентификация для статистики/заметок).

Такое разделение исключает смешивание ролей и упрощает контроль доступа.

## Backend

### Стек
- Node.js
- Express
- axios (для proxy)
- better-sqlite3 (SQLite)
- cors
- dotenv

### Основные эндпоинты
- `GET /health` — health-check.
- `ANY /api/v1/*` — proxy во внешний API `https://bot.e-replika.ru/api/v1/*`.
- `GET /stats/summary` — статистика пользователя (требует `Authorization`).
- `GET /notes/:entity_type/:entity_id` — получить заметку (требует `Authorization`).
- `POST /notes/:entity_type/:entity_id` — сохранить заметку (требует `Authorization`).

### Proxy-логика
- Все запросы на `/api/v1/*` отправляются во внешний API `https://bot.e-replika.ru`.
- Заголовок `Authorization` для внешнего API формируется **только** из `TOKEN_FROM_ENV`.
- Ответ внешнего API возвращается клиенту **без изменения тела** (статус и payload сохраняются).
- При сетевой/внутренней ошибке proxy возвращает JSON:

```json
{ "error": true, "message": "..." }
```

### JWT middleware (decode без валидации)
- Backend читает `Authorization: Bearer <token>`.
- Пытается декодировать JWT payload (без проверки подписи).
- Результат кладётся в `req.jwt = { token, payload }`.
- Для тестового сценария: если токен не является валидным JWT, backend использует значение токена как `user_id`.

Требования авторизации:
- `/stats` и `/notes` возвращают `401`, если `user_id` отсутствует.

### Хранение статистики и заметок
- Данные хранятся в SQLite (better-sqlite3).
- Файл БД по умолчанию: `backend/app.sqlite`.

### Трекинг просмотров
Backend фиксирует просмотр **после успешного ответа proxy** (через `res.on('finish')`) только для `2xx`.

Отслеживаются GET-запросы к:
- `/api/v1/goals/:id` → `entity_type = goal`
- `/api/v1/duas/:id` → `entity_type = dua`
- `/api/v1/allah-names/:id` → `entity_type = allah_name`

Запись делается в `view_events`, а в `user_stats` обновляются:
- `last_visited_at`
- `view_count` (инкремент)

## Frontend

### Стек
- Vite + React
- axios

### Что отображается
- Слева: список целей (id + заголовок, если присутствует `title`/`name`/`label`).
- Справа: детали выбранной цели (JSON) и textarea для заметки.
- Блок Stats:
  - `total_time_minutes`
  - список `views_by_day`.

### Как работает взаимодействие с backend
- Base URL берётся из `import.meta.env.VITE_API_BASE`.
- Для каждого запроса добавляется `Authorization: Bearer <auth_token>`, если токен есть в `localStorage`.
- Загрузка при старте:
  - `GET /api/v1/goals`
  - `GET /stats/summary`
- При клике по цели:
  - `GET /api/v1/goals/:id`
  - `GET /notes/goal/:id`
- Сохранение заметки:
  - `POST /notes/goal/:id` с `{ "note": "..." }`.

Если `/stats/summary` возвращает `401`, UI показывает подсказку: `Set auth_token in localStorage`.

## Подсчёт статистики

### total_time_minutes
Считается по событиям `view_events` пользователя, отсортированным по `viewed_at ASC`:

- берётся разница между каждой парой соседних событий;
- интервал **учитывается только если** оба события попали в один календарный день (`YYYY-MM-DD`);
- если интервал больше 30 минут — берётся 30 минут;
- последний просмотр не учитывается (нет следующего события);
- результат возвращается в минутах (целое число).

### views_by_day
- события группируются по дате (`YYYY-MM-DD`);
- значение — количество просмотров за день.

## Переменные окружения

### backend/.env
Файл: `backend/.env`

```env
TOKEN_FROM_ENV=test_token_123
# (опционально) DB_PATH=./app.sqlite
```

### frontend/.env
Файл: `frontend/.env`

```env
VITE_API_BASE=http://localhost:3001
```

## Запуск проекта локально

### 1) Backend

```bash
cd backend
npm install
node server.js
```

Проверка:

```bash
curl http://localhost:3001/health
```

### 2) Frontend

```bash
cd frontend
npm install
npm run dev
```

### 3) Настроить токен в браузере (auth_token)
В DevTools Console:

```js
localStorage.setItem('auth_token', 'test_token_123')
```

После этого:
- `/stats/summary` и `/notes/*` должны отвечать без `401`.

## Примечания
- Внешний API используется **реальный** (`bot.e-replika.ru`), без моков.
- JWT payload декодируется без валидации подписи (тестовый режим).
- Для упрощения тестового сценария, если `Authorization` не является валидным JWT, backend использует строку токена как `user_id`.
- UI намеренно минималистичный: без роутинга и без дополнительных компонентов.

## Вывод
Проект собран и готов к проверке: backend проксирует внешний API, сохраняет локальную статистику/заметки в SQLite, frontend отображает цели, статистику и позволяет редактировать заметки.
