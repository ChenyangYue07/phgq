'use strict';

/**
 * 桥见平湖 · 本地开发服务器
 * 无第三方依赖。提供静态网站与 /api/ai 代理，API Key 只留服务端。
 *
 *   npm start
 *   http://localhost:4173
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const { answer, health } = require('./lib/ai-core');

const ROOT = __dirname;
loadEnv();
const PORT = Number(process.env.PORT) || 4173;
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const index = trimmed.indexOf('=');
    if (index < 1) continue;
    const key = trimmed.slice(0, index).trim();
    let value = trimmed.slice(index + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

const RATE = new Map();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 24;

function isRateLimited(req) {
  const now = Date.now();
  const key = req.socket.remoteAddress || 'local';
  const bucket = RATE.get(key) || { count: 0, reset: now + WINDOW_MS };
  if (now > bucket.reset) {
    bucket.count = 0;
    bucket.reset = now + WINDOW_MS;
  }
  bucket.count += 1;
  RATE.set(key, bucket);
  return bucket.count > MAX_REQUESTS;
}

function sendJson(res, status, payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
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

async function handleApi(req, res) {
  if (req.method === 'GET') {
    sendJson(res, 200, health());
    return;
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { ok: false, message: '仅支持 GET 或 POST。' });
    return;
  }
  if (isRateLimited(req)) {
    sendJson(res, 429, { ok: false, message: '问得太快了，请稍等一分钟。' });
    return;
  }
  try {
    const body = await readJsonBody(req);
    const mode = body.mode === 'qa' ? 'qa' : 'guide';
    const bridgeId = typeof body.bridgeId === 'string' ? body.bridgeId.slice(0, 80) : '';
    const question = typeof body.question === 'string' ? body.question.slice(0, 320) : '';
    if (mode === 'qa' && !question.trim()) {
      sendJson(res, 400, { ok: false, message: '请输入一个问题。' });
      return;
    }
    const started = Date.now();
    const result = await answer({ mode, bridgeId, question });
    console.log(`[AI] ${mode} · ${bridgeId} · ${result.model} · ${Date.now() - started}ms`);
    sendJson(res, 200, { ok: true, ...result });
  } catch (error) {
    console.error('[AI]', error);
    sendJson(res, 502, {
      ok: false,
      message: process.env.NODE_ENV === 'development' && error.message
        ? error.message
        : 'AI 服务暂时不可用，请稍后重试，或直接查看桥志引文。'
    });
  }
}

function safePath(urlPath) {
  let decoded = '/';
  try {
    decoded = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  const clean = decoded.split('?')[0].split('#')[0];
  const relative = clean.replace(/^\/+/, '');
  const resolved = path.resolve(ROOT, relative || 'index.html');
  if (resolved !== ROOT && !resolved.startsWith(ROOT + path.sep)) return null;
  return resolved;
}

function serveStatic(req, res, pathname) {
  let filePath = safePath(pathname);
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403');
    return;
  }

  fs.stat(filePath, (error, stats) => {
    if (!error && stats.isDirectory()) filePath = path.join(filePath, 'index.html');
    if (error || !stats) {
      // Client-side hash routes all use index.html, so unknown paths get a real 404.
      res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>404</title><body style="font-family:serif;padding:5vw"><h1>404 · 水面无桥</h1><p>路径不存在。<a href="/">回到首页</a></p></body>');
      return;
    }
    fs.stat(filePath, (statError, fileStats) => {
      if (statError || !fileStats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Frame-Options': 'SAMEORIGIN'
      };
      if (ext === '.html' || ext === '.json' || ext === '.csv') {
        headers['Cache-Control'] = 'no-cache, must-revalidate';
      } else {
        headers['Cache-Control'] = 'public, max-age=300';
      }
      if (ext === '.html') {
        headers['Content-Security-Policy'] = [
          "default-src 'self'",
          "img-src 'self' data:",
          "style-src 'self' 'unsafe-inline'",
          "script-src 'self'",
          "connect-src 'self'",
          "font-src 'self'",
          "frame-ancestors 'self'"
        ].join('; ');
      }
      res.writeHead(200, headers);
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      stream.pipe(res);
    });
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname === '/api/ai') {
    handleApi(req, res);
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('405');
    return;
  }
  serveStatic(req, res, url.pathname === '/' ? '/index.html' : url.pathname);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${PORT} 已被占用。请设置 PORT=4174 后重试。`);
  } else {
    console.error(error);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const configured = Boolean(process.env.AI_API_KEY || process.env.DEEPSEEK_API_KEY || process.env.DASHSCOPE_API_KEY);
  console.log('');
  console.log('  桥见平湖 · 数字古桥志');
  console.log('  ─────────────────────────────');
  console.log(`  本地地址   http://localhost:${PORT}`);
  console.log(`  AI 状态    ${configured ? '已配置大模型 API' : '未配置密钥 · 本地演示模式'}`);
  console.log(`  数据文件   data/bridges.json`);
  console.log('  停止服务   Ctrl + C');
  console.log('');
});
