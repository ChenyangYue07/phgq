'use strict';

/**
 * Vercel Serverless Function: /api/ai
 * API Key 只从服务端环境变量读取，绝不返回给浏览器。
 */

const { answer, health } = require('../lib/ai-core');

const RATE = new Map();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 18;

function clientKey(req) {
  const forwarded = req.headers['x-forwarded-for'];
  const ip = Array.isArray(forwarded) ? forwarded[0] : (forwarded || '').split(',')[0].trim();
  return ip || req.socket?.remoteAddress || 'unknown';
}

function isRateLimited(req) {
  const now = Date.now();
  const key = clientKey(req);
  const bucket = RATE.get(key) || { count: 0, reset: now + WINDOW_MS };
  if (now > bucket.reset) {
    bucket.count = 0;
    bucket.reset = now + WINDOW_MS;
  }
  bucket.count += 1;
  RATE.set(key, bucket);
  if (RATE.size > 500) {
    for (const [entryKey, entry] of RATE) {
      if (now > entry.reset) RATE.delete(entryKey);
    }
  }
  return bucket.count > MAX_REQUESTS;
}

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(JSON.stringify(payload));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (req.body && typeof req.body === 'object') {
      resolve(req.body);
      return;
    }
    if (typeof req.body === 'string') {
      try {
        resolve(JSON.parse(req.body));
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
      return;
    }
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 32_000) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}

module.exports = async function handler(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method === 'GET') {
    try {
      send(res, 200, health());
    } catch (error) {
      send(res, 500, { ok: false, configured: false, message: '数据文件未能读取。' });
    }
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    send(res, 405, { ok: false, message: '仅支持 GET 或 POST。' });
    return;
  }

  if (isRateLimited(req)) {
    send(res, 429, { ok: false, message: '问得太快了，请稍等一分钟。' });
    return;
  }

  try {
    const body = await readBody(req);
    const mode = body.mode === 'qa' ? 'qa' : 'guide';
    const bridgeId = typeof body.bridgeId === 'string' ? body.bridgeId.slice(0, 80) : '';
    const question = typeof body.question === 'string' ? body.question.slice(0, 320) : '';
    if (mode === 'qa' && !question.trim()) {
      send(res, 400, { ok: false, message: '请输入一个问题。' });
      return;
    }
    const result = await answer({ mode, bridgeId, question });
    send(res, 200, { ok: true, ...result });
  } catch (error) {
    console.error('[api/ai]', error);
    const message = process.env.NODE_ENV === 'development' && error.message
      ? error.message
      : 'AI 服务暂时不可用，请稍后重试，或直接查看桥志引文。';
    send(res, 502, { ok: false, message });
  }
};
