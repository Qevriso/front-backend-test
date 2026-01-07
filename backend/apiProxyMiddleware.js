const axios = require('axios');

const UPSTREAM_ORIGIN = 'https://bot.e-replika.ru';
const UPSTREAM_PREFIX = '/api/v1';

// Middleware-прокси: все запросы /api/v1/* уводим на https://bot.e-replika.ru/api/v1/*
// и автоматически добавляем заголовок Authorization: Bearer <TOKEN_FROM_ENV>.
module.exports = async function apiV1ProxyMiddleware(req, res) {
  const token = process.env.TOKEN_FROM_ENV;

  if (!token) {
    return res.status(500).json({
      error: true,
      message: 'TOKEN_FROM_ENV is not set',
    });
  }

  // originalUrl содержит путь вместе с query string, что удобно для полного проксирования.
  const upstreamUrl = `${UPSTREAM_ORIGIN}${req.originalUrl}`;

  // Копируем заголовки клиента, но убираем те, которые нельзя/не нужно пробрасывать.
  const headers = { ...req.headers };
  delete headers.host;
  delete headers.connection;
  delete headers['content-length'];

  // Принудительно задаём Authorization, как требуется по задаче.
  headers.authorization = `Bearer ${token}`;

  try {
    const upstreamResponse = await axios.request({
      url: upstreamUrl,
      method: req.method,
      headers,
      data: req.body,
      // Важно: не считаем 4xx/5xx ошибкой axios — возвращаем ответ внешнего API как есть.
      validateStatus: () => true,
      // Возвращаем «сырые» данные, чтобы не менять формат ответа.
      responseType: 'arraybuffer',
      timeout: 30000,
    });

    // Отдаём статус и тело без изменений.
    // Заголовки пробрасываем максимально близко к оригиналу, исключая hop-by-hop.
    const hopByHop = new Set([
      'connection',
      'keep-alive',
      'proxy-authenticate',
      'proxy-authorization',
      'te',
      'trailer',
      'transfer-encoding',
      'upgrade',
    ]);

    if (upstreamResponse.headers) {
      for (const [key, value] of Object.entries(upstreamResponse.headers)) {
        const lowerKey = key.toLowerCase();
        if (hopByHop.has(lowerKey)) continue;
        // content-length пересчитаем на стороне Node автоматически, когда отправим Buffer.
        if (lowerKey === 'content-length') continue;
        if (value === undefined) continue;
        res.setHeader(key, value);
      }
    }

    return res.status(upstreamResponse.status).send(Buffer.from(upstreamResponse.data));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return res.status(502).json({ error: true, message });
  }
};
