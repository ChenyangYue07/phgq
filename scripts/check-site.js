#!/usr/bin/env node
'use strict';

/**
 * 项目自检：不依赖第三方包。
 * 检查数据完整性、来源引用、图片、密钥泄露与本地服务状态。
 *
 *   node scripts/check-site.js
 */

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const errors = [];
const warnings = [];
const checks = [];

function pass(message) { checks.push(`  ✓ ${message}`); }
function fail(message) { errors.push(message); }
function warn(message) { warnings.push(message); }
function readJson(relative) {
  const file = path.join(ROOT, relative);
  if (!fs.existsSync(file)) {
    fail(`缺少文件：${relative}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`${relative} 不是合法 JSON：${error.message}`);
    return null;
  }
}

function main() {
  const data = readJson('data/bridges.json');
  const sourcesDoc = readJson('data/sources.json');
  const geo = readJson('data/geo/jiaxing-boundary.json');
  if (!data || !sourcesDoc || !geo) return finish();

  const sourceIds = new Set((data.sources || []).map((source) => source.id));
  if (!sourceIds.size) fail('bridges.json 没有 sources 数组。');
  if (!Array.isArray(data.bridges) || !data.bridges.length) fail('bridges.json 没有桥梁记录。');

  const ids = new Set();
  const names = new Set();
  let mapped = 0;
  let withImages = 0;

  (data.bridges || []).forEach((bridge, index) => {
    const label = bridge.name || `第 ${index + 1} 条`;
    ['id', 'name', 'status', 'protection', 'era', 'location', 'architecture', 'summary'].forEach((field) => {
      if (bridge[field] === undefined || bridge[field] === null || bridge[field] === '') {
        fail(`${label} 缺少字段：${field}`);
      }
    });
    if (!bridge.id) return;
    if (ids.has(bridge.id)) fail(`重复 id：${bridge.id}`);
    ids.add(bridge.id);
    const nameKey = `${bridge.county || ''}|${bridge.name}`;
    if (names.has(nameKey)) warn(`同一县市出现同名桥：${bridge.county || ''} ${bridge.name}`);
    names.add(nameKey);

    if (!['extant', 'rebuilt', 'lost', 'uncertain'].includes(bridge.status)) {
      fail(`${label} 的 status 非法：${bridge.status}`);
    }
    const coords = bridge.location || {};
    if (coords.lat != null || coords.lng != null) {
      if (!(coords.lat >= 30.3 && coords.lat <= 31.25 && coords.lng >= 120.25 && coords.lng <= 121.35)) {
        fail(`${label} 的坐标超出嘉兴范围：${coords.lat}, ${coords.lng}`);
      }
      if (bridge.mapVisible) mapped += 1;
    }
    if (bridge.mapVisible && (coords.lat == null || coords.lng == null)) {
      fail(`${label} 标记为落图，但没有坐标。`);
    }
    (bridge.sources || []).forEach((sourceId) => {
      if (!sourceIds.has(sourceId)) fail(`${label} 引用了不存在的来源：${sourceId}`);
    });
    if (bridge.image) {
      withImages += 1;
      if (!fs.existsSync(path.join(ROOT, bridge.image.src))) {
        fail(`${label} 的图片不存在：${bridge.image.src}`);
      }
    }
  });

  if (data.sources.length !== sourcesDoc.sources.length) {
    warn('bridges.json 与 sources.json 的来源数量不一致（可能尚未重新运行提取脚本）。');
  }
  if (!geo.features?.length) fail('地图 GeoJSON 没有 features。');

  const files = [
    'index.html',
    'assets/css/styles.css',
    'assets/js/app.js',
    'assets/images/majiumiao.jpg',
    'assets/images/xindai-sisters.jpg',
    'data/bridges.csv',
    'data/extraction-report.json',
    'scripts/extract_bridges.py',
    'server.js',
    'README.md'
  ];
  files.forEach((file) => {
    if (!fs.existsSync(path.join(ROOT, file))) fail(`缺少交付文件：${file}`);
  });

  const frontendText = [
    fs.existsSync(path.join(ROOT, 'index.html')) ? fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8') : '',
    fs.existsSync(path.join(ROOT, 'assets/js/app.js')) ? fs.readFileSync(path.join(ROOT, 'assets/js/app.js'), 'utf8') : ''
  ].join('\n');
  if (/sk-[a-zA-Z0-9]{16,}/.test(frontendText)) fail('前端代码疑似包含密钥。');
  if (/api\/ai|AI_API_KEY|Netlify|Vercel/i.test(frontendText)) fail('前端仍包含 API 或部署平台引用。');
  if (!frontendText.includes("fetch('data/bridges.json'")) fail('前端没有从 data/bridges.json 读取数据。');

  const imageFiles = fs.existsSync(path.join(ROOT, 'assets/images'))
    ? fs.readdirSync(path.join(ROOT, 'assets/images'))
      .filter((file) => /\.(jpe?g|png|webp)$/i.test(file))
      .map((file) => path.join('assets/images', file))
    : [];
  const totalBytes = ['data/bridges.json', 'data/bridges.csv', ...imageFiles]
    .map((file) => path.join(ROOT, file))
    .filter((file) => fs.existsSync(file))
    .reduce((sum, file) => sum + fs.statSync(file).size, 0);
  if (totalBytes > 1024 * 1024 * 1024) fail('数据体积超过 1GB。');

  pass(`${data.bridges.length} 座桥，${mapped} 个落图点，${withImages} 张实景图`);
  pass(`${data.sources.length} 个来源，${Object.keys(data.meta?.stats?.dynasties || {}).length} 个年代组`);
  pass(`前端从 data/bridges.json 读取；已确认没有 API 或密钥引用`);
  pass(`数据与图片合计 ${(totalBytes / 1024).toFixed(0)} KB`);

  finish();
}

async function finish() {
  console.log('桥见嘉兴 · 项目自检');
  console.log('='.repeat(48));
  checks.forEach((line) => console.log(line));
  warnings.forEach((message) => console.log(`  ! ${message}`));
  if (errors.length) {
    console.log('');
    errors.forEach((message) => console.log(`  ✗ ${message}`));
    console.log('');
    console.log(`失败：${errors.length} 个问题。`);
    process.exitCode = 1;
    return;
  }
  try {
    const response = await fetch('http://127.0.0.1:4173/', { signal: AbortSignal.timeout(1200) });
    console.log(`  ✓ 本地静态服务在线（HTTP ${response.status}）`);
  } catch {
    console.log('  · 本地服务未启动（运行 npm start 后可访问 http://localhost:4173）');
  }
  console.log('');
  console.log('通过。');
}

main();
