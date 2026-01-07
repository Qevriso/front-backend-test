require('dotenv').config();

const express = require('express');
const cors = require('cors');
const proxyMiddleware = require('./apiProxyMiddleware');
const viewTrackingMiddleware = require('./viewTrackingMiddleware');
const statsRoutes = require('./stats.routes');
const notesRoutes = require('./notes.routes');

const app = express();

app.use(cors());
app.use(express.json());

// Middleware: читаем JWT из заголовка Authorization и декодируем только payload.
// ВАЖНО: подпись НЕ проверяем и секрет НЕ используем — это НЕ является валидацией токена.
app.use((req, res, next) => {
  const authHeader = req.headers.authorization;

  // По умолчанию считаем, что токена нет.
  req.jwt = {
    token: null,
    payload: null,
  };

  if (!authHeader) return next();

  // Поддерживаем формат: "Bearer <token>" (без строгой привязки к регистру)
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const token = match ? match[1].trim() : null;
  if (!token) return next();

  req.jwt.token = token;

  try {
    req.jwt.payload = decodeJwtPayload(token);
  } catch (error) {
    // Если токен не является JWT (или payload не декодируется),
    // используем токен как user_id. Это упрощает тестовый сценарий без полноценного JWT.
    req.jwt.payload = { user_id: token };
  }

  return next();
});

// Роуты статистики.
app.use('/stats', statsRoutes);

// Роуты заметок.
app.use('/notes', notesRoutes);

// Middleware трекинга просмотров (срабатывает ПОСЛЕ ответа, через res.on('finish')).
app.use(viewTrackingMiddleware);

// Прокси для /api/v1/* -> https://bot.e-replika.ru/api/v1/*
app.use('/api/v1', proxyMiddleware);

// Базовый health-check
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

const PORT = 3001;
app.listen(PORT, () => {
  // Лог на старте, чтобы было видно что сервер поднялся
  console.log(`Server listening on port ${PORT}`);
});

function decodeJwtPayload(token) {
  // JWT обычно выглядит так: header.payload.signature
  const parts = token.split('.');
  if (parts.length < 2) {
    throw new Error('Некорректный JWT: недостаточно частей');
  }

  const payloadPart = parts[1];
  const payloadJson = base64UrlDecodeToString(payloadPart);

  try {
    return JSON.parse(payloadJson);
  } catch {
    throw new Error('Некорректный JWT: payload не является валидным JSON');
  }
}

function base64UrlDecodeToString(base64Url) {
  // Base64URL -> Base64 (замена символов) + выравнивание padding
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');

  return Buffer.from(padded, 'base64').toString('utf8');
}
