'use strict';

/**
 * 桥见平湖 · 本地静态预览服务器
 * 无第三方依赖。仅用于本地打开网站，线上使用 GitHub Pages。
 *
 *   npm start
 *   http://localhost:4173
 */

const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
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
    fs.stat(filePath, (statError, fileStats) => {
      if (statError || !fileStats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end('<!doctype html><meta charset="utf-8"><title>404</title><body style="font-family:serif;padding:5vw"><h1>404 · 水面无桥</h1><p>路径不存在。<a href="/">回到首页</a></p></body>');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Frame-Options': 'SAMEORIGIN'
      };
      headers['Cache-Control'] = ext === '.html' || ext === '.json' || ext === '.csv'
        ? 'no-cache, must-revalidate'
        : 'public, max-age=300';
      if (ext === '.html') {
        headers['Content-Security-Policy'] = [
          "default-src 'self'",
          "img-src 'self' data:",
          "style-src 'self' 'unsafe-inline'",
          "script-src 'self'",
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
  console.log('');
  console.log('  桥见平湖 · 数字古桥志');
  console.log('  ─────────────────────────────');
  console.log(`  本地地址   http://localhost:${PORT}`);
  console.log('  数据文件   data/bridges.json');
  console.log('  线上版本   GitHub Pages');
  console.log('  停止服务   Ctrl + C');
  console.log('');
});
