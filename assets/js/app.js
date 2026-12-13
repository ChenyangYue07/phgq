/* =========================================================
   桥见平湖 · application
   Vanilla JavaScript. All bridge facts come from data/bridges.json.
   ========================================================= */
'use strict';

const state = {
  data: null,
  bridges: [],
  bridgeById: new Map(),
  sources: [],
  sourceById: new Map(),
  waterSystems: [],
  geometry: null,
  projection: null,
  filters: { q: '', era: 'all', type: 'all', level: 'all' },
  filtered: [],
  activeMapId: null,
  mapPopover: null,
  trivia: [],
  triviaIndex: 0,
  ai: {
    mode: 'guide',
    bridgeId: null,
    busy: false,
    configured: false,
    model: 'LOCAL DEMO',
    messages: []
  },
  pendingAI: null
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const numberFmt = new Intl.NumberFormat('zh-CN');

document.addEventListener('DOMContentLoaded', init);

async function init() {
  setupHeader();
  setupGlobalEvents();
  setupAI();
  try {
    await loadData();
    renderAll();
    initApiStatus();
    handleRoute(true);
  } catch (error) {
    console.error(error);
    showFatal(error);
  }
}

async function loadData() {
  const [bridgeResponse, geoResponse] = await Promise.all([
    fetch('data/bridges.json', { cache: 'no-store' }),
    fetch('data/geo/pinghu-boundary.json', { cache: 'force-cache' })
  ]);
  if (!bridgeResponse.ok) throw new Error(`古桥数据读取失败（HTTP ${bridgeResponse.status}）`);
  if (!geoResponse.ok) throw new Error(`地图边界读取失败（HTTP ${geoResponse.status}）`);

  const data = await bridgeResponse.json();
  state.data = data;
  state.bridges = data.bridges.map((bridge) => ({
    ...bridge,
    searchText: [
      bridge.name,
      ...(bridge.aliases || []),
      bridge.group || '',
      bridge.era?.dynasty || '',
      bridge.era?.label || '',
      bridge.location?.town || '',
      bridge.location?.village || '',
      bridge.location?.waterway || '',
      bridge.architecture?.type || '',
      ...(bridge.tags || [])
    ].join(' ').toLowerCase()
  }));
  state.bridgeById = new Map(state.bridges.map((bridge) => [bridge.id, bridge]));
  state.sources = data.sources || [];
  state.sourceById = new Map(state.sources.map((source) => [source.id, source]));
  state.waterSystems = data.meta?.waterSystems || [];
  state.geometry = await geoResponse.json();
  state.projection = makeProjection(state.geometry);
  state.filtered = state.bridges.slice();
  state.ai.bridgeId = state.bridges.find((bridge) => bridge.featured)?.id || state.bridges[0]?.id;
}

function renderAll() {
  renderGlobalMeta();
  renderHero();
  renderFilters();
  applyFilters(false);
  renderMap();
  renderTimeline();
  renderWaterMap();
  renderTrivia();
  populateAIBridges();
  renderAbout();
  setupRevealObserver();
  if (state.pendingAI) {
    setAIBridge(state.pendingAI);
    state.pendingAI = null;
  }
}

/* ---------------------------------------------------------
   Header / navigation
   --------------------------------------------------------- */

function setupHeader() {
  const toggle = $('#nav-toggle');
  const mobileNav = $('#mobile-nav');
  if (!toggle || !mobileNav) return;

  const setMenu = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    mobileNav.hidden = !open;
    document.body.classList.toggle('nav-open', open);
  };

  toggle.addEventListener('click', () => {
    setMenu(toggle.getAttribute('aria-expanded') !== 'true');
  });
  mobileNav.addEventListener('click', (event) => {
    if (event.target.closest('a')) setMenu(false);
  });
  window.addEventListener('hashchange', () => setMenu(false));
}

function setupGlobalEvents() {
  let ticking = false;
  const updateHeader = () => {
    const header = $('#site-header');
    header.classList.toggle('is-scrolled', window.scrollY > 22);
    const darkSection = $('.water-section');
    const footer = $('.site-footer');
    let inverted = false;
    if (darkSection && !$('#home-view').hidden) {
      const rect = darkSection.getBoundingClientRect();
      inverted = rect.top < 76 && rect.bottom > 0;
    }
    if (footer) {
      const rect = footer.getBoundingClientRect();
      if (rect.top < 76) inverted = true;
    }
    if (!$('#home-view').hidden) header.classList.toggle('is-inverted', inverted);
    else header.classList.remove('is-inverted');
    ticking = false;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) {
      window.requestAnimationFrame(updateHeader);
      ticking = true;
    }
  }, { passive: true });
  updateHeader();

  window.addEventListener('hashchange', () => handleRoute(false));

  let resizeTimer;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (state.projection && !$('#home-view').hidden) renderMap();
    }, 260);
  }, { passive: true });

  document.addEventListener('keydown', (event) => {
    const meta = event.metaKey || event.ctrlKey;
    if (meta && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (!$('#home-view').hidden) {
        $('#bridge-search')?.focus();
        $('#atlas')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
      }
    }
    if (event.key === 'Escape') {
      closeMapPopover();
      hideMapTip();
      if ($('#nav-toggle')?.getAttribute('aria-expanded') === 'true') {
        $('#nav-toggle').click();
      }
    }
  });

  const navObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const id = entry.target.id;
      $$('.desktop-nav a').forEach((link) => {
        link.classList.toggle('is-current', link.getAttribute('href') === `#${id}`);
      });
    });
  }, { rootMargin: '-30% 0px -55% 0px', threshold: 0.01 });
  $$('#home-view > section[id]').forEach((section) => navObserver.observe(section));
}

function setPage(view) {
  const home = $('#home-view');
  const detail = $('#detail-view');
  const about = $('#about-view');
  home.hidden = view !== 'home';
  detail.hidden = view !== 'detail';
  about.hidden = view !== 'about';
  document.body.classList.remove('no-scroll');
  hideToast();
  $$('.desktop-nav a').forEach((link) => link.classList.remove('is-current'));
  if (view !== 'home') {
    $('#site-header').classList.remove('is-inverted');
  }
}

function handleRoute(initial = false) {
  const hash = decodeURIComponent(window.location.hash || '');
  if (hash.startsWith('#bridge/')) {
    const id = hash.slice('#bridge/'.length);
    showDetail(id);
    return;
  }
  if (hash === '#about') {
    showAbout();
    return;
  }
  setPage('home');
  document.title = '桥见平湖 · 数字古桥志';
  const target = hash && hash !== '#' ? document.querySelector(hash) : null;
  if (target) {
    window.setTimeout(() => {
      target.scrollIntoView({ behavior: initial || reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }, 30);
  } else if (initial) {
    window.scrollTo(0, 0);
  }
}

function showAbout() {
  setPage('about');
  renderAbout();
  document.title = '数据与方法 · 桥见平湖';
  window.scrollTo({ top: 0, behavior: 'auto' });
  $('#about-view h1')?.focus({ preventScroll: true });
}

function showDetail(id, options = {}) {
  const bridge = state.bridgeById.get(id);
  if (!bridge) {
    showToast('没有找到这座桥，已返回桥谱。');
    window.location.hash = '#atlas';
    return;
  }
  setPage('detail');
  renderDetail(bridge);
  document.title = `${bridge.name} · 桥见平湖`;
  window.scrollTo({ top: 0, behavior: 'auto' });
  if (!options.silent) {
    $('#detail-view h1')?.focus({ preventScroll: true });
  }
}

/* ---------------------------------------------------------
   Global metadata / hero
   --------------------------------------------------------- */

function renderGlobalMeta() {
  const stats = state.data.meta.stats;
  $('#header-count').textContent = `${stats.total} 桥 · ${stats.waterSystems} 水脉`;
  $('#footer-hash').textContent = `DATASET / ${state.data.meta.datasetHash}`;
  $('#panel-hash').textContent = `DATA / ${state.data.meta.datasetHash.slice(0, 8)}`;
  const panelNote = $('#panel-note');
  if (panelNote) {
    panelNote.innerHTML = `
      <p class="panel-quote">“桥不是散点，<br>而是水系的关节。”</p>
      <div class="panel-note-meta">
        <span><strong>${stats.mapped}</strong> 落图</span>
        <span><strong>${stats.lostOrUncertain}</strong> 纸上</span>
        <span><strong>${stats.provincial}</strong> 省保</span>
      </div>`;
  }

  const statValues = [
    [stats.total, '座桥入谱'],
    [stats.waterSystems, '条水脉'],
    [stats.provincial, '处省级文保'],
    [stats.lostOrUncertain, '座纸上桥影']
  ];
  $('#hero-stats').innerHTML = statValues.map(([value, label]) => (
    `<div><strong>${numberFmt.format(value)}</strong><span>${label}</span></div>`
  )).join('');

  const note = $('.hero-note');
  if (note) {
    note.textContent = `收录 ${stats.total} 座有文献线索的古桥 · ${stats.waterSystems} 条水脉 · ${stats.couplets} 副桥联 · ${stats.trivia} 则冷知识`;
  }
}

function renderHero() {
  const candidates = [];
  state.bridges.forEach((bridge) => {
    (bridge.poems || []).forEach((poem) => {
      candidates.push({
        text: poem.lines.slice(0, 2).join(''),
        bridge,
        author: poem.author || ''
      });
    });
    (bridge.couplets || []).forEach((couplet) => {
      const [first, second] = couplet.text.split('，');
      if (first && second) {
        candidates.push({
          text: `${first}，${second}。`,
          bridge,
          author: '桥柱联'
        });
      }
    });
  });
  const chosen = candidates.find((item) => item.bridge.id === 'lvgong-qiao') || candidates[0];
  if (!chosen) return;
  $('#hero-quote').textContent = chosen.text;
  const footer = $('#hero-quote-bridge').parentElement;
  footer.innerHTML = `<span>${escapeHtml(chosen.bridge.name)}</span><span>·</span><span>${escapeHtml(chosen.author)}</span>`;
}

/* ---------------------------------------------------------
   Filters / index
   --------------------------------------------------------- */

function levelGroup(bridge) {
  const level = bridge.protection?.level || '';
  if (level.includes('省级')) return 'provincial';
  if (level.includes('市级')) return 'city';
  if (level.includes('文物保护点')) return 'point';
  return 'other';
}

function typeGroup(bridge) {
  const type = bridge.architecture?.type || '';
  if (type.startsWith('公路桥')) return 'other';
  if (type.includes('石拱')) return 'arch';
  if (type.includes('石梁') || type.includes('梁式') || type.includes('石板') || type.includes('平板')) return 'beam';
  return 'other';
}

function levelShort(bridge) {
  const group = levelGroup(bridge);
  if (group === 'provincial') return '省保';
  if (group === 'city') return '市保';
  if (group === 'point') return '文保点';
  return bridge.protection?.level === '已消失' ? '已消失' : (bridge.protection?.level === '文献存名' ? '存名' : '其他');
}

function levelClass(bridge) {
  const group = levelGroup(bridge);
  if (group === 'provincial') return 'p1';
  if (group === 'city') return 'p2';
  if (group === 'point') return 'p3';
  return 'p4';
}

function eraGroup(bridge) {
  return bridge.era?.dynasty || '待考';
}

function renderFilters() {
  const eraSelect = $('#filter-era');
  const typeSelect = $('#filter-type');
  const levelSelect = $('#filter-level');
  const eraOrder = ['元', '明', '清', '民国', '近现代'];
  const eras = [...new Set(state.bridges.map(eraGroup))].sort((a, b) => {
    const ai = eraOrder.indexOf(a);
    const bi = eraOrder.indexOf(b);
    return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
  });
  const types = [
    ['arch', '石拱桥'],
    ['beam', '石梁桥'],
    ['other', '其他 / 待考']
  ];
  const levels = [
    ['provincial', '省级文保'],
    ['city', '市级文保'],
    ['point', '文物保护点'],
    ['other', '其他 / 未定级']
  ];
  eraSelect.innerHTML = '<option value="all">全部年代</option>' + eras.map((era) => (
    `<option value="${escapeAttr(era)}">${escapeHtml(era)}</option>`
  )).join('');
  typeSelect.innerHTML = '<option value="all">全部桥型</option>' + types.map(([value, label]) => (
    `<option value="${value}">${label}</option>`
  )).join('');
  levelSelect.innerHTML = '<option value="all">全部级别</option>' + levels.map(([value, label]) => (
    `<option value="${value}">${label}</option>`
  )).join('');

  let searchTimer;
  $('#bridge-search').addEventListener('input', (event) => {
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => {
      state.filters.q = event.target.value;
      applyFilters();
    }, 90);
  });
  [eraSelect, typeSelect, levelSelect].forEach((select) => {
    select.addEventListener('change', () => {
      state.filters.era = eraSelect.value;
      state.filters.type = typeSelect.value;
      state.filters.level = levelSelect.value;
      applyFilters();
    });
  });
  $('#filter-reset').addEventListener('click', resetFilters);
  $('#map-reset').addEventListener('click', resetFilters);
}

function resetFilters() {
  state.filters = { q: '', era: 'all', type: 'all', level: 'all' };
  $('#bridge-search').value = '';
  $('#filter-era').value = 'all';
  $('#filter-type').value = 'all';
  $('#filter-level').value = 'all';
  state.activeMapId = null;
  applyFilters();
  showToast('已回到全部桥谱。');
}

function getFilteredBridges() {
  const { q, era, type, level } = state.filters;
  const needle = q.trim().toLowerCase();
  return state.bridges.filter((bridge) => {
    if (needle && !bridge.searchText.includes(needle)) return false;
    if (era !== 'all' && eraGroup(bridge) !== era) return false;
    if (type !== 'all' && typeGroup(bridge) !== type) return false;
    if (level !== 'all' && levelGroup(bridge) !== level) return false;
    return true;
  });
}

function applyFilters(renderMapToo = true) {
  state.filtered = getFilteredBridges();
  renderBridgeList();
  if (renderMapToo) {
    closeMapPopover();
    renderMap();
  }
  const count = state.filtered.length;
  $('#result-count').textContent = count;
  $('#list-foot-count').textContent = count;
}

function renderBridgeList() {
  const list = $('#bridge-list');
  if (!list) return;
  if (!state.filtered.length) {
    list.innerHTML = '<div class="list-empty">水面空空。<br>换一个词，或清除筛选。</div>';
    return;
  }
  list.innerHTML = state.filtered.map((bridge, index) => {
    const mapped = bridge.mapVisible && bridge.location?.lat != null;
    return `
      <a class="bridge-row" href="#bridge/${encodeURIComponent(bridge.id)}" data-bridge-id="${bridge.id}" role="listitem">
        <span class="row-no">${String(index + 1).padStart(2, '0')}</span>
        <span class="row-main">
          <h4>${escapeHtml(bridge.name)}${mapped ? '' : '<span class="row-badge unmapped">未落图</span>'}</h4>
          <p>${escapeHtml(bridge.era?.label || '年代待考')} · ${escapeHtml(bridge.location?.town || '')} · ${escapeHtml(bridge.architecture?.type || '形制待考')}</p>
        </span>
        <span class="row-side">
          <i class="row-level ${levelClass(bridge)}" aria-hidden="true"></i>
          <span class="row-arrow" aria-hidden="true">↗</span>
        </span>
      </a>`;
  }).join('');

  list.querySelectorAll('[data-bridge-id]').forEach((row) => {
    row.addEventListener('mouseenter', () => highlightMapForBridge(row.dataset.bridgeId));
    row.addEventListener('mouseleave', () => highlightMapForBridge(null));
    row.addEventListener('focus', () => highlightMapForBridge(row.dataset.bridgeId));
    row.addEventListener('blur', () => highlightMapForBridge(null));
  });
}

/* ---------------------------------------------------------
   Map
   --------------------------------------------------------- */

const TOWNS = [
  { name: '当湖', lng: 121.0147, lat: 30.6989, major: true },
  { name: '曹桥', lng: 120.9692, lat: 30.6709 },
  { name: '新埭', lng: 121.0765, lat: 30.8218 },
  { name: '新仓', lng: 121.1864, lat: 30.7244 },
  { name: '林埭', lng: 121.0937, lat: 30.6547 },
  { name: '钟埭', lng: 120.9943, lat: 30.7079 },
  { name: '广陈', lng: 121.1500, lat: 30.7550 },
  { name: '乍浦', lng: 121.1000, lat: 30.6000 },
  { name: '独山港', lng: 121.2350, lat: 30.6350 }
];

const MAP_RIVERS = [
  { name: '新埭塘', points: [[121.040, 30.855], [121.060, 30.820], [121.085, 30.785], [121.115, 30.760]] },
  { name: '山塘', points: [[121.130, 30.792], [121.175, 30.784], [121.225, 30.772]] },
  { name: '广陈塘', points: [[121.120, 30.790], [121.145, 30.762], [121.174, 30.735], [121.215, 30.710]] },
  { name: '平湖塘', points: [[120.960, 30.705], [121.000, 30.700], [121.040, 30.700], [121.080, 30.690], [121.120, 30.676]] },
  { name: '东湖', points: [[121.020, 30.720], [121.040, 30.706], [121.055, 30.695], [121.060, 30.680]] },
  { name: '曹桥港', points: [[120.955, 30.690], [120.985, 30.675], [121.015, 30.662], [121.045, 30.655]] },
  { name: '独山塘', points: [[121.075, 30.742], [121.089, 30.702], [121.097, 30.658], [121.113, 30.608], [121.150, 30.548]] },
  { name: '乍浦塘', points: [[121.050, 30.700], [121.095, 30.672], [121.125, 30.632], [121.160, 30.595]] }
];

function makeProjection(geo) {
  const coords = [];
  const walk = (node) => {
    if (!Array.isArray(node)) return;
    if (node.length >= 2 && typeof node[0] === 'number' && typeof node[1] === 'number') {
      coords.push(node);
      return;
    }
    node.forEach(walk);
  };
  if (geo.type === 'FeatureCollection') {
    geo.features.forEach((feature) => walk(feature.geometry?.coordinates));
  } else if (geo.type === 'Feature') {
    walk(geo.geometry?.coordinates);
  } else {
    walk(geo.coordinates);
  }
  const lngs = coords.map((point) => point[0]);
  const lats = coords.map((point) => point[1]);
  const bbox = {
    minLng: Math.min(...lngs),
    maxLng: Math.max(...lngs),
    minLat: Math.min(...lats),
    maxLat: Math.max(...lats)
  };
  const width = 900;
  const height = 920;
  const pad = 42;
  const midLat = (bbox.minLat + bbox.maxLat) / 2;
  const cos = Math.cos((midLat * Math.PI) / 180);
  const spanX = (bbox.maxLng - bbox.minLng) * cos;
  const spanY = bbox.maxLat - bbox.minLat;
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const usedW = spanX * scale;
  const usedH = spanY * scale;
  const offsetX = (width - usedW) / 2;
  const offsetY = (height - usedH) / 2;
  const project = (lng, lat) => [
    offsetX + (lng - bbox.minLng) * cos * scale,
    offsetY + (bbox.maxLat - lat) * scale
  ];
  return { bbox, width, height, project, path: geometryToPath };
}

function geometryToPath(geometry, project) {
  if (!geometry) return '';
  const ringToPath = (ring) => ring.map(([lng, lat], index) => {
    const [x, y] = project(lng, lat);
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ') + ' Z';
  if (geometry.type === 'Polygon') {
    return geometry.coordinates.map(ringToPath).join(' ');
  }
  if (geometry.type === 'MultiPolygon') {
    return geometry.coordinates.flatMap((polygon) => polygon.map(ringToPath)).join(' ');
  }
  return '';
}

function drawRivers(project) {
  return MAP_RIVERS.map((river) => {
    const points = river.points.map(([lng, lat]) => project(lng, lat));
    let d = `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
    for (let i = 1; i < points.length - 1; i += 1) {
      const current = points[i];
      const next = points[i + 1];
      const mx = (current[0] + next[0]) / 2;
      const my = (current[1] + next[1]) / 2;
      d += ` Q${current[0].toFixed(1)} ${current[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const last = points[points.length - 1];
    d += ` T${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
    const labelAt = points[Math.floor(points.length / 2)];
    return `<path class="map-river" d="${d}"></path><text class="map-river-label" x="${labelAt[0] + 7}" y="${labelAt[1] - 5}">${escapeHtml(river.name)}</text>`;
  }).join('');
}

function renderMap() {
  const content = $('#map-content');
  if (!content || !state.projection) return;
  const project = state.projection.project;
  const boundaryPath = geometryToPath(
    state.geometry.features ? state.geometry.features[0].geometry : state.geometry.geometry,
    project
  );
  const visible = state.filtered.filter(
    (bridge) => bridge.mapVisible && bridge.location?.lat != null && bridge.location?.lng != null
  );
  const points = visible.map((bridge) => {
    const [x, y] = project(bridge.location.lng, bridge.location.lat);
    return { bridge, x, y };
  });
  const clusters = clusterPoints(points, 25);
  const townMarks = TOWNS.map((town) => {
    const [x, y] = project(town.lng, town.lat);
    return `<g><circle class="map-town-dot" cx="${x}" cy="${y}" r="${town.major ? 2.3 : 1.4}"></circle>
      <text class="map-town-label ${town.major ? 'is-major' : ''}" x="${x + 6}" y="${y + 4}">${town.name}</text></g>`;
  }).join('');

  const markers = clusters.map((cluster) => {
    if (cluster.items.length === 1) {
      return singleMarker(cluster.items[0], cluster.x, cluster.y);
    }
    return clusterMarker(cluster);
  }).join('');

  content.innerHTML = `
    <defs>
      <clipPath id="pinghuClip"><path d="${boundaryPath}"></path></clipPath>
    </defs>
    <g clip-path="url(#pinghuClip)">
      <g transform="rotate(-8 450 460)">
        ${[0, 1, 2, 3, 4, 5].map((i) => `<ellipse class="map-contour" cx="460" cy="450" rx="${110 + i * 78}" ry="${72 + i * 60}" transform="rotate(${i * 4 - 8} 450 460)"></ellipse>`).join('')}
      </g>
      ${drawRivers(project)}
    </g>
    <path class="map-boundary" d="${boundaryPath}"></path>
    <path class="map-boundary-inner" d="${boundaryPath}" transform="translate(450 460) scale(.965) translate(-450 -460)"></path>
    ${townMarks}
    ${markers}
    <text class="map-note" x="26" y="890">PINGHU / SCHEMATIC MAP · NOT FOR NAVIGATION</text>
  `;
  $('#map-empty').hidden = visible.length > 0;
  $('#map-empty').textContent = state.filtered.length
    ? '当前筛选下没有落图桥点'
    : '水面空空，试试清除筛选';
}

function clusterPoints(points, threshold) {
  const clusters = [];
  points.forEach((point) => {
    let target = null;
    for (const cluster of clusters) {
      if (Math.hypot(cluster.x - point.x, cluster.y - point.y) < threshold) {
        target = cluster;
        break;
      }
    }
    if (target) {
      target.items.push(point.bridge);
      target.x = (target.x * (target.items.length - 1) + point.x) / target.items.length;
      target.y = (target.y * (target.items.length - 1) + point.y) / target.items.length;
    } else {
      clusters.push({ x: point.x, y: point.y, items: [point.bridge] });
    }
  });
  return clusters;
}

function singleMarker(bridge, x, y) {
  const group = levelGroup(bridge);
  const mobile = window.innerWidth < 760;
  const anchor = x > 735 ? 'end' : 'start';
  const dx = x > 735 ? -9 : 9;
  const coreRadius = mobile ? (group === 'provincial' ? 6 : 5) : (group === 'provincial' ? 4 : 3.1);
  const haloRadius = mobile ? 13 : 8;
  return `
    <g class="map-marker ${group === 'provincial' ? 'provincial' : group === 'city' ? 'city' : 'other'}"
       data-id="${bridge.id}" data-x="${x}" data-y="${y}" transform="translate(${x} ${y})"
       tabindex="0" role="link" aria-label="${escapeAttr(bridge.name)}，${escapeAttr(bridge.era?.label || '')}">
      <circle class="marker-hit" r="18"></circle>
      <circle class="marker-halo" r="${haloRadius}"></circle>
      <circle class="marker-core" r="${coreRadius}"></circle>
      <line class="marker-stem" x1="0" y1="0" x2="0" y2="-18"></line>
      <text class="marker-name" x="${dx}" y="-10" text-anchor="${anchor}">${escapeHtml(bridge.name)}</text>
    </g>`;
}

function clusterMarker(cluster) {
  const mobile = window.innerWidth < 760;
  const groups = new Set(cluster.items.map(levelGroup));
  const towns = new Set(cluster.items.map((item) => item.location?.town));
  const groupNames = new Set(cluster.items.map((item) => item.group).filter(Boolean));
  let label = '相邻桥点';
  const singleGroup = groupNames.size === 1 ? [...groupNames][0] : null;
  const allInGroup = singleGroup && cluster.items.every((item) => item.group === singleGroup);
  if (allInGroup) label = singleGroup;
  else if (towns.size === 1) label = `${[...towns][0]}桥群`;
  const ids = cluster.items.map((item) => item.id).join(',');
  return `
    <g class="map-cluster" data-ids="${escapeAttr(ids)}" data-x="${cluster.x}" data-y="${cluster.y}"
       transform="translate(${cluster.x} ${cluster.y})" tabindex="0" role="button"
       aria-label="${escapeAttr(label)}，共${cluster.items.length}座桥，点击展开">
      <circle class="cluster-ring-2" r="${mobile ? 32 : 21}"></circle>
      <circle class="cluster-ring" r="${mobile ? 23 : 15}"></circle>
      <text y="1" style="font-size:${mobile ? 17 : 10}px">${cluster.items.length}</text>
      <text class="cluster-label" y="${mobile ? 49 : 34}" style="font-size:${mobile ? 15 : 9}px">${escapeHtml(label)}</text>
    </g>`;
}

function setupMapEvents() {
  const map = $('#bridge-map');
  const stage = $('#map-stage');
  if (!map || !stage) return;

  map.addEventListener('pointerover', (event) => {
    const marker = event.target.closest('.map-marker');
    if (!marker) return;
    const bridge = state.bridgeById.get(marker.dataset.id);
    if (!bridge) return;
    highlightMapForBridge(bridge.id);
    showMapTip(bridge, Number(marker.dataset.x), Number(marker.dataset.y));
  });
  map.addEventListener('pointerout', (event) => {
    if (event.target.closest('.map-marker') && !event.relatedTarget?.closest?.('.map-marker')) {
      hideMapTip();
      highlightMapForBridge(null);
    }
  });
  map.addEventListener('focusin', (event) => {
    const marker = event.target.closest('.map-marker');
    if (!marker) return;
    const bridge = state.bridgeById.get(marker.dataset.id);
    if (bridge) {
      highlightMapForBridge(bridge.id);
      showMapTip(bridge, Number(marker.dataset.x), Number(marker.dataset.y));
    }
  });
  map.addEventListener('focusout', (event) => {
    if (event.target.closest('.map-marker')) hideMapTip();
  });
  map.addEventListener('click', (event) => {
    const marker = event.target.closest('.map-marker');
    if (marker?.dataset.id) {
      window.location.hash = `#bridge/${encodeURIComponent(marker.dataset.id)}`;
      return;
    }
    const cluster = event.target.closest('.map-cluster');
    if (cluster) showClusterPopover(cluster.dataset.ids.split(',').filter(Boolean));
  });
  map.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const marker = event.target.closest('.map-marker');
    if (marker?.dataset.id) {
      event.preventDefault();
      window.location.hash = `#bridge/${encodeURIComponent(marker.dataset.id)}`;
      return;
    }
    const cluster = event.target.closest('.map-cluster');
    if (cluster) {
      event.preventDefault();
      showClusterPopover(cluster.dataset.ids.split(',').filter(Boolean));
    }
  });
  stage.addEventListener('click', (event) => {
    if (event.target.closest('.map-popover-close')) closeMapPopover();
  });
}

function showMapTip(bridge, x, y) {
  const tip = $('#map-tip');
  const stage = $('#map-stage');
  const svg = $('#bridge-map');
  if (!tip || !stage || !svg) return;
  const screenPoint = svg.createSVGPoint();
  screenPoint.x = x;
  screenPoint.y = y;
  const matrix = svg.getScreenCTM();
  if (!matrix) return;
  const screen = screenPoint.matrixTransform(matrix);
  const stageRect = stage.getBoundingClientRect();
  let left = screen.x - stageRect.left;
  const top = screen.y - stageRect.top;
  left = Math.max(105, Math.min(stageRect.width - 105, left));
  tip.style.left = `${left}px`;
  tip.style.top = `${Math.max(110, top)}px`;
  tip.innerHTML = `<strong>${escapeHtml(bridge.name)}</strong>
    <span>${escapeHtml(bridge.era?.label || '年代待考')} · ${escapeHtml(bridge.architecture?.type || '形制待考')}</span>
    <small>${escapeHtml(levelShort(bridge))} · 点击进入桥志</small>`;
  tip.hidden = false;
}

function hideMapTip() {
  const tip = $('#map-tip');
  if (tip) tip.hidden = true;
}

function highlightMapForBridge(id) {
  state.activeMapId = id;
  $$('#map-content .map-marker').forEach((marker) => {
    marker.classList.toggle('is-active', marker.dataset.id === id);
  });
  $$('#map-content .map-cluster').forEach((cluster) => {
    const ids = (cluster.dataset.ids || '').split(',');
    cluster.classList.toggle('is-active', Boolean(id && ids.includes(id)));
  });
  $$('.bridge-row').forEach((row) => row.classList.toggle('is-active', row.dataset.bridgeId === id));
}

function showClusterPopover(ids) {
  closeMapPopover();
  const stage = $('#map-stage');
  const bridges = ids.map((id) => state.bridgeById.get(id)).filter(Boolean);
  if (!stage || !bridges.length) return;
  const groupNames = [...new Set(bridges.map((bridge) => bridge.group).filter(Boolean))];
  const title = groupNames.length === 1 ? groupNames[0] : `${bridges.length} 座相邻古桥`;
  const popover = document.createElement('div');
  popover.className = 'map-popover';
  popover.innerHTML = `
    <button class="map-popover-close" type="button" aria-label="关闭桥群列表">×</button>
    <p class="map-popover-label">BRIDGE CLUSTER</p>
    <h4>${escapeHtml(title)}</h4>
    <div class="map-popover-list">
      ${bridges.map((bridge) => `
        <a href="#bridge/${encodeURIComponent(bridge.id)}">
          <span>${escapeHtml(bridge.name)}</span>
          <small>${escapeHtml(bridge.era?.label || '年代待考')}</small>
          <i>↗</i>
        </a>`).join('')}
    </div>`;
  stage.appendChild(popover);
  state.mapPopover = popover;
  popover.querySelector('.map-popover-close').focus({ preventScroll: true });
}

function closeMapPopover() {
  if (state.mapPopover) {
    state.mapPopover.remove();
    state.mapPopover = null;
  }
}

function sampleRiverPath(points) {
  return points.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
}

/* ---------------------------------------------------------
   Timeline
   --------------------------------------------------------- */

function renderTimeline() {
  const rails = $('#timeline-rails');
  if (!rails) return;
  const eras = [
    { name: '元', years: '1271—1368', note: '文献中的开端' },
    { name: '明', years: '1368—1644', note: '筑城与石桥' },
    { name: '清', years: '1644—1912', note: '重建的黄金期' },
    { name: '民国', years: '1912—1949', note: '最后的石拱' },
    { name: '近现代', years: '1949—', note: '旧构件的重生' }
  ];
  rails.innerHTML = eras.map((era) => {
    const bridges = state.bridges
      .filter((bridge) => bridge.era?.dynasty === era.name)
      .sort((a, b) => (a.era.sortYear || 0) - (b.era.sortYear || 0));
    if (!bridges.length) return '';
    return `
      <div class="era-lane">
        <div class="era-label">
          <span class="era-name">${era.name}</span>
          <span class="era-years">${era.years}</span>
          <span class="era-count">${String(bridges.length).padStart(2, '0')} BRIDGES · ${era.note}</span>
        </div>
        <div class="era-track" aria-label="${era.name}代古桥">
          ${bridges.map((bridge) => timeCard(bridge)).join('')}
        </div>
      </div>`;
  }).join('');
}

function timeCard(bridge) {
  const year = bridge.era?.year ? String(bridge.era.year) : (bridge.era?.label || '年代待考');
  const statusClass = bridge.status === 'rebuilt' ? 'is-rebuilt' : bridge.status === 'lost' || bridge.status === 'uncertain' ? 'is-uncertain' : '';
  return `
    <a class="time-card ${statusClass}" href="#bridge/${encodeURIComponent(bridge.id)}">
      <span class="time-year">${escapeHtml(year)}</span>
      <h4>${escapeHtml(bridge.name)}</h4>
      <p class="time-meta">${escapeHtml(bridge.architecture?.type || '形制待考')} · ${escapeHtml(bridge.location?.waterway || '河道待考')}</p>
      <div class="time-tags">
        <span>${escapeHtml(bridge.location?.town || '位置待考')}</span>
        <em>${bridge.status === 'uncertain' ? '待考' : escapeHtml(levelShort(bridge))}</em>
      </div>
    </a>`;
}

/* ---------------------------------------------------------
   Waterway diagram
   --------------------------------------------------------- */

function renderWaterMap() {
  const svg = $('#water-map');
  if (!svg || !state.waterSystems.length) return;
  const width = 1280;
  const rowHeight = 104;
  const top = 93;
  const height = top + state.waterSystems.length * rowHeight + 42;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const content = [];
  content.push(`<text class="water-note" x="32" y="37">EIGHT WATER SYSTEMS / 桥—水关系图</text>`);
  content.push(`<line x1="32" y1="53" x2="1248" y2="53" stroke="rgba(242,238,228,.15)" />`);

  state.waterSystems.forEach((system, systemIndex) => {
    const baseY = top + systemIndex * rowHeight;
    const bridges = (system.bridgeIds || [])
      .map((id) => state.bridgeById.get(id))
      .filter(Boolean)
      .sort((a, b) => (a.era.sortYear || 0) - (b.era.sortYear || 0));
    const startX = 335;
    const endX = 1218;
    const step = bridges.length > 1 ? (endX - startX) / (bridges.length - 1) : 0;
    const pathPoints = [];
    for (let i = 0; i <= 60; i += 1) {
      const x = 240 + ((endX - 200) * i) / 60;
      const y = baseY + Math.sin(i / 4.7 + systemIndex * 1.1) * 5;
      pathPoints.push([x, y]);
    }
    const d = sampleRiverPath(pathPoints);
    content.push(`<path class="water-system-line-glow" d="${d}" stroke="${system.color}"></path>`);
    content.push(`<path class="water-system-line" d="${d}" stroke="${system.color}"></path>`);
    content.push(`
      <text class="water-system-count" x="32" y="${baseY - 23}">${String(systemIndex + 1).padStart(2, '0')}</text>
      <text class="water-system-label" x="32" y="${baseY - 3}">${escapeHtml(system.name)}</text>
      <text class="water-system-sub" x="32" y="${baseY + 15}">${escapeHtml(system.subtitle)}</text>
      <text class="water-system-count" x="32" y="${baseY + 32}">${bridges.length} BRIDGES</text>`);
    bridges.forEach((bridge, index) => {
      const x = bridges.length === 1 ? startX + 110 : startX + step * index;
      const y = baseY + Math.sin((x - 240) / 155 + systemIndex * 1.1) * 4;
      const above = index % 2 === 0;
      const labelY = above ? y - 17 : y + 25;
      const level = levelGroup(bridge);
      const status = bridge.status === 'uncertain' ? 'uncertain' : level === 'provincial' ? 'provincial' : '';
      content.push(`
        <a href="#bridge/${encodeURIComponent(bridge.id)}" class="water-bridge ${status}" aria-label="${escapeAttr(bridge.name)}，${escapeAttr(system.name)}">
          <circle class="water-node-halo" cx="${x}" cy="${y}" r="11"></circle>
          <circle class="water-node" cx="${x}" cy="${y}" r="4"></circle>
          <text class="water-label" x="${x}" y="${labelY}" text-anchor="middle">${escapeHtml(bridge.name)}</text>
          <text class="water-year" x="${x}" y="${above ? labelY + 12 : labelY + 12}" text-anchor="middle">${bridge.era?.year || '约'}</text>
        </a>`);
    });
  });
  content.push(`<text class="water-note" x="32" y="${height - 16}">SURFACE: 桥点按水脉归类 · 横向为阅读顺序，非实际地理流向 · 点击桥名进入桥志</text>`);
  svg.innerHTML = content.join('');
}

/* ---------------------------------------------------------
   Trivia
   --------------------------------------------------------- */

function renderTrivia() {
  const rail = $('#trivia-rail');
  if (!rail) return;
  const pool = [];
  state.bridges.forEach((bridge) => {
    (bridge.trivia || []).forEach((text) => {
      pool.push({ text, bridge });
    });
  });
  const selected = [];
  const stride = Math.max(1, Math.floor(pool.length / 14));
  for (let i = 0; i < pool.length && selected.length < 14; i += stride) selected.push(pool[i]);
  if (selected.length < 10) {
    pool.forEach((item) => {
      if (selected.length < 14 && !selected.includes(item)) selected.push(item);
    });
  }
  state.trivia = selected;
  rail.innerHTML = selected.map((item, index) => {
    const source = state.sourceById.get(item.bridge.sources?.[0]);
    return `
      <article class="trivia-card">
        <div class="trivia-card-top"><span>FIELD NOTE / ${String(index + 1).padStart(2, '0')}</span><span>${escapeHtml(item.bridge.location?.waterway || '平湖')}</span></div>
        <span class="trivia-topic">${escapeHtml(item.bridge.tags?.[0] || '桥的细节')}</span>
        <p>${escapeHtml(item.text)}</p>
        <div class="trivia-card-foot">
          <div>
            <strong>${escapeHtml(item.bridge.name)}</strong>
            <small>${escapeHtml(source?.title || '本站桥志')}</small>
          </div>
          <a class="trivia-open" href="#bridge/${encodeURIComponent(item.bridge.id)}" aria-label="打开${escapeAttr(item.bridge.name)}桥志">↗</a>
        </div>
      </article>`;
  }).join('');

  const prev = $('#trivia-prev');
  const next = $('#trivia-next');
  prev?.addEventListener('click', () => scrollTrivia(-1));
  next?.addEventListener('click', () => scrollTrivia(1));
  $('#trivia-shuffle')?.addEventListener('click', () => {
    const random = Math.floor(Math.random() * state.trivia.length);
    scrollTriviaTo(random);
    showToast('从桥志里抽出一条冷知识。');
  });
  rail.addEventListener('scroll', updateTriviaProgress, { passive: true });
  updateTriviaProgress();
}

function scrollTrivia(direction) {
  const rail = $('#trivia-rail');
  const card = rail?.querySelector('.trivia-card');
  if (!rail || !card) return;
  const width = card.getBoundingClientRect().width + 18;
  rail.scrollBy({ left: direction * width, behavior: reducedMotion ? 'auto' : 'smooth' });
}

function scrollTriviaTo(index) {
  const rail = $('#trivia-rail');
  const card = rail?.querySelectorAll('.trivia-card')[index];
  if (rail && card) rail.scrollTo({ left: card.offsetLeft - rail.offsetLeft, behavior: reducedMotion ? 'auto' : 'smooth' });
}

function updateTriviaProgress() {
  const rail = $('#trivia-rail');
  const bar = $('#trivia-progress-bar');
  if (!rail || !bar) return;
  const max = rail.scrollWidth - rail.clientWidth;
  const ratio = max > 0 ? rail.scrollLeft / max : 0;
  bar.style.width = `${Math.max(8, ratio * 100)}%`;
}

/* ---------------------------------------------------------
   Detail view
   --------------------------------------------------------- */

function renderDetail(bridge) {
  const view = $('#detail-view');
  if (!view) return;
  const all = state.bridges;
  const index = all.findIndex((item) => item.id === bridge.id);
  const prev = all[(index - 1 + all.length) % all.length];
  const next = all[(index + 1) % all.length];
  const sourceLinks = [...new Set(bridge.sources || [])]
    .map((id) => state.sourceById.get(id))
    .filter(Boolean);
  const verification = bridge.verification || {};
  const verifyLabel = verification.articleMatched
    ? '官方词条已核验'
    : verification.municipalMatched
      ? '官方市保名录已匹配'
      : verification.planMatched
        ? '保护规划已著录'
      : '据人工校注来源';
  const isImage = Boolean(bridge.image);

  view.innerHTML = `
    <a class="detail-back" href="#atlas">← 回到古桥图谱</a>
    <header class="detail-hero">
      <div class="detail-title-block">
        <div class="detail-badges">
          <span class="detail-badge is-seal">${escapeHtml(bridge.protection?.level || '待考')}</span>
          <span class="detail-badge ${bridge.status === 'uncertain' || bridge.status === 'lost' ? 'is-warn' : ''}">${escapeHtml(bridge.statusLabel || '')}</span>
          ${bridge.group ? `<span class="detail-badge">${escapeHtml(bridge.group)}</span>` : ''}
          <span class="detail-badge">${escapeHtml(verifyLabel)}</span>
        </div>
        <h1 class="detail-title" tabindex="-1">${escapeHtml(bridge.name)}</h1>
        <p class="detail-aliases">${bridge.aliases?.length ? `又名 ${bridge.aliases.map(escapeHtml).join(' / ')}` : '无别名记录'} · ${escapeHtml(bridge.era?.label || '年代待考')}</p>
        <p class="detail-summary">${escapeHtml(bridge.summary)}</p>
        <div class="detail-facts">
          <div class="detail-fact"><span>ERA / 年代</span><strong>${escapeHtml(bridge.era?.label || '待考')}</strong></div>
          <div class="detail-fact"><span>PLACE / 位置</span><strong>${escapeHtml(bridge.location?.town || '待考')} ${escapeHtml(bridge.location?.village || '')}</strong></div>
          <div class="detail-fact"><span>WATER / 河道</span><strong>${escapeHtml(bridge.location?.waterway || '待考')}</strong></div>
          <div class="detail-fact"><span>FORM / 桥型</span><strong>${escapeHtml(bridge.architecture?.type || '待考')}${bridge.architecture?.arches ? ` · ${bridge.architecture.arches}孔` : ''}</strong></div>
          <div class="detail-fact"><span>PROTECTION / 级别</span><strong>${escapeHtml(bridge.protection?.level || '待考')}</strong></div>
          <div class="detail-fact"><span>SOURCE / 核验</span><strong>${escapeHtml(verifyLabel)}</strong></div>
        </div>
      </div>
      <figure class="detail-visual">
        <div class="${isImage ? 'detail-image-frame' : 'bridge-art'}">
          ${isImage
            ? `<img src="${escapeAttr(bridge.image.src)}" alt="${escapeAttr(bridge.image.alt || bridge.name)}" loading="eager">`
            : bridgeScene(bridge)}
          ${bridge.location?.lat != null ? `<span class="detail-coordinate">${formatCoords(bridge)}</span>` : ''}
        </div>
        <figcaption>
          <span>${isImage ? escapeHtml(bridge.image.credit || '') : '暂无实景图 · 依据桥型数据生成的桥影示意'}</span>
          <span>${isImage ? 'IMAGE / SOURCE' : 'GENERATED / SVG'}</span>
        </figcaption>
      </figure>
    </header>

    <div class="detail-layout">
      <div class="detail-main">
        <section class="detail-section">
          <div class="detail-section-head"><span class="ds-index">01</span><h3>桥的尺度</h3><span class="ds-line"></span></div>
          <figure class="architecture-figure">
            ${architectureDiagram(bridge)}
            <figcaption class="arch-caption"><span>依据桥型、孔数与尺寸数据生成 · 非测绘图</span><span>${escapeHtml(bridge.architecture?.note || '')}</span></figcaption>
          </figure>
          ${archData(bridge)}
        </section>

        <section class="detail-section">
          <div class="detail-section-head"><span class="ds-index">02</span><h3>沿革</h3><span class="ds-line"></span></div>
          <ol class="history-list">${(bridge.history || []).map((paragraph) => `<li>${escapeHtml(paragraph)}</li>`).join('')}</ol>
        </section>

        ${renderTextSection(bridge)}

        <section class="detail-section">
          <div class="detail-section-head"><span class="ds-index">04</span><h3>冷知识</h3><span class="ds-line"></span></div>
          <div class="trivia-tags">${(bridge.trivia || []).map((text) => `<span>${escapeHtml(text)}</span>`).join('')}</div>
        </section>
      </div>

      <aside class="detail-side">
        <div class="detail-aside-block">
          <h4>AT A GLANCE / 一眼</h4>
          <dl class="aside-meta">
            <div><dt>保护级别</dt><dd>${escapeHtml(bridge.protection?.level || '待考')}</dd></div>
            <div><dt>公布年份</dt><dd>${bridge.protection?.year || '—'}</dd></div>
            <div><dt>坐标精度</dt><dd>${escapeHtml(precisionLabel(bridge.location?.precision))}</dd></div>
            <div><dt>资料来源</dt><dd>${sourceLinks.length} 种</dd></div>
          </dl>
        </div>
        <div class="detail-aside-block">
          <h4>LOCATION / 位置</h4>
          ${miniMap(bridge)}
          <p class="location-note">${escapeHtml(bridge.location?.note || '位置信息待考。')}</p>
        </div>
        <div class="detail-aside-block">
          <h4>SOURCES / 来源</h4>
          <div class="detail-source-list">
            ${sourceLinks.map((source, i) => `<a href="${escapeAttr(source.url)}" target="_blank" rel="noopener noreferrer"><span>${String(i + 1).padStart(2, '0')}</span>${escapeHtml(source.title)}</a>`).join('')}
          </div>
        </div>
        <div class="detail-ai-cta">
          <p class="micro-label">ASK THE BRIDGE</p>
          <h4>让 AI 细读<br>${escapeHtml(bridge.name)}</h4>
          <p>以本站桥志为上下文，生成一段有出处的讲解。</p>
          <button type="button" data-ai-bridge="${bridge.id}">开始讲解 <span>↗</span></button>
        </div>
      </aside>
    </div>

    <nav class="detail-pager" aria-label="相邻古桥">
      <a href="#bridge/${encodeURIComponent(prev.id)}"><span>← PREVIOUS</span><strong>${escapeHtml(prev.name)}</strong></a>
      <a href="#bridge/${encodeURIComponent(next.id)}"><span>NEXT →</span><strong>${escapeHtml(next.name)}</strong></a>
    </nav>`;
}

function renderTextSection(bridge) {
  const quotes = bridge.quotes || [];
  const couplets = bridge.couplets || [];
  const poems = bridge.poems || [];
  if (!quotes.length && !couplets.length && !poems.length && !bridge.coupletNote) return '';
  return `
    <section class="detail-section">
      <div class="detail-section-head"><span class="ds-index">03</span><h3>石上的文字</h3><span class="ds-line"></span></div>
      ${quotes.length ? `<div class="quote-stack">${quotes.map((quote) => `
        <article class="quote-card">
          <blockquote>${escapeHtml(quote.text)}</blockquote>
          <cite>${escapeHtml(quote.source || '')}</cite>
        </article>`).join('')}</div>` : ''}
      ${couplets.length ? `<div class="couplet-grid" style="margin-top:12px">${couplets.map((couplet) => `
        <article class="couplet-card">
          <span class="couplet-side">${escapeHtml(couplet.side || '桥联')}</span>
          <p>${escapeHtml(couplet.text)}</p>
          ${couplet.reading ? `<small>${escapeHtml(couplet.reading)}</small>` : ''}
        </article>`).join('')}</div>` : ''}
      ${bridge.coupletNote ? `<p class="couplet-note">${escapeHtml(bridge.coupletNote)}</p>` : ''}
      ${poems.length ? poems.map((poem) => `
        <article class="poem-card" style="margin-top:12px">
          <h4>${escapeHtml(poem.title)}</h4>
          <p class="poem-author">${escapeHtml(poem.author || '')}</p>
          <div class="poem-lines">${poem.lines.map((line) => `<div>${escapeHtml(line)}</div>`).join('')}</div>
          ${poem.note ? `<p class="poem-note">${escapeHtml(poem.note)}</p>` : ''}
        </article>`).join('') : ''}
    </section>`;
}

function archData(bridge) {
  const a = bridge.architecture || {};
  const values = [];
  if (a.arches) values.push(`<span><strong>${a.arches}</strong> 孔</span>`);
  if (a.lengthM) values.push(`<span>全长 <strong>${a.lengthM}</strong> m</span>`);
  if (a.widthM) values.push(`<span>桥宽 <strong>${a.widthM}</strong> m</span>`);
  if (a.riseM) values.push(`<span>矢高 <strong>${a.riseM}</strong> m</span>`);
  if (a.middleSpanM) values.push(`<span>中孔跨 <strong>${a.middleSpanM}</strong> m</span>`);
  if (a.steps) values.push(`<span><strong>${a.steps}</strong> 级石阶</span>`);
  if (a.features?.length) values.push(`<span>特征：<strong>${escapeHtml(a.features.slice(0, 3).join('、'))}</strong></span>`);
  return values.length ? `<div class="arch-data">${values.join('')}</div>` : '';
}

function precisionLabel(precision) {
  const labels = {
    exact: '公开坐标 · 实测',
    village: '村域位置 · 示意',
    town: '镇域位置 · 示意',
    approximate: '方位推算 · 示意',
    unknown: '无可靠坐标'
  };
  return labels[precision] || '示意';
}

function formatCoords(bridge) {
  if (bridge.location?.lat == null) return 'NO COORDINATE';
  const lat = Number(bridge.location.lat).toFixed(5);
  const lng = Number(bridge.location.lng).toFixed(5);
  return `${lat}°N / ${lng}°E`;
}

function miniMap(bridge) {
  if (!state.projection) return '';
  const path = geometryToPath(
    state.geometry.features ? state.geometry.features[0].geometry : state.geometry.geometry,
    state.projection.project
  );
  let point = '';
  if (bridge.location?.lat != null) {
    const [x, y] = state.projection.project(bridge.location.lng, bridge.location.lat);
    point = `
      <line x1="${x}" y1="${y - 55}" x2="${x}" y2="${y - 13}" stroke="rgba(215,179,125,.7)" stroke-width=".8" stroke-dasharray="2 2"/>
      <circle cx="${x}" cy="${y}" r="11" fill="none" stroke="rgba(215,179,125,.5)"></circle>
      <circle cx="${x}" cy="${y}" r="4" fill="#d7b37d"></circle>
      <text x="${x + 16}" y="${y + 4}" fill="#d7b37d" font-size="9" font-family="serif">${escapeHtml(bridge.name)}</text>`;
  }
  return `<div class="mini-location">
    <svg viewBox="0 0 900 920" role="img" aria-label="${escapeAttr(bridge.name)}位置示意">
      <rect width="900" height="920" fill="#172a27"></rect>
      <path d="${path}" fill="rgba(137,165,151,.1)" stroke="rgba(200,216,204,.42)" stroke-width="1.2"></path>
      ${point}
    </svg>
    <span class="mini-label">${escapeHtml(bridge.location?.town || '')} / SCHEMATIC</span>
  </div>`;
}

/* ---------------------------------------------------------
   Generated bridge drawings
   --------------------------------------------------------- */

function hashString(value) {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0;
  return Math.abs(hash);
}

function bridgeScene(bridge) {
  const seed = hashString(bridge.id);
  const palettes = [
    ['#d8ddcd', '#809b8b', '#2b4540', '#f2eee4'],
    ['#d9d3c0', '#9d9273', '#33413a', '#f2eee4'],
    ['#ccd8d0', '#6f9187', '#223b37', '#eef1e8'],
    ['#d9d6c8', '#8a9b92', '#28413e', '#f2eee4']
  ];
  const palette = palettes[seed % palettes.length];
  const arches = bridge.architecture?.arches || 1;
  const isBeam = (bridge.architecture?.type || '').includes('石梁') || (bridge.architecture?.type || '').includes('梁式');
  const archCenters = [];
  if (arches > 1) {
    for (let i = 0; i < arches; i += 1) {
      archCenters.push(450 + (i - (arches - 1) / 2) * 115);
    }
  } else {
    archCenters.push(450);
  }
  const bodyPath = 'M90 500 C215 488 293 454 363 405 C422 365 481 361 541 362 C600 363 659 389 710 430 C748 460 778 483 810 500 L810 570 L90 570 Z';
  const archesMarkup = archCenters.map((x, index) => {
    const edge = arches > 2 && (index === 0 || index === arches - 1);
    return `<ellipse cx="${x}" cy="580" rx="${arches === 1 ? 68 : edge ? 39 : 52}" ry="${arches === 1 ? 112 : edge ? 76 : 96}"></ellipse>`;
  }).join('');
  const bridgeShape = isBeam
    ? `<g>
        <rect x="120" y="459" width="660" height="17" fill="${palette[2]}" opacity=".92"></rect>
        <rect x="120" y="476" width="660" height="4" fill="${palette[3]}" opacity=".28"></rect>
        ${archCenters.map((x) => `<rect x="${x - 8}" y="476" width="16" height="94" fill="${palette[2]}" opacity=".9"></rect>`).join('')}
      </g>`
    : `<g mask="url(#sceneMask-${bridge.id})">
        <path d="${bodyPath}" fill="${palette[2]}" opacity=".93"></path>
        <path d="${bodyPath}" fill="none" stroke="${palette[3]}" stroke-width="1.4" opacity=".35"></path>
      </g>`;
  const label = bridge.status === 'uncertain' || bridge.status === 'lost' ? 'A BRIDGE IN WORDS' : 'A BRIDGE IN WATER';
  return `
    <svg viewBox="0 0 900 700" role="img" aria-label="${escapeAttr(bridge.name)}桥影示意">
      <defs>
        <linearGradient id="sceneSky-${bridge.id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="${palette[0]}"></stop>
          <stop offset=".66" stop-color="${palette[0]}"></stop>
          <stop offset="1" stop-color="${palette[1]}"></stop>
        </linearGradient>
        <filter id="sceneBlur-${bridge.id}"><feGaussianBlur stdDeviation="8"></feGaussianBlur></filter>
        <mask id="sceneMask-${bridge.id}">
          <rect width="900" height="700" fill="#000"></rect>
          <path d="${bodyPath}" fill="#fff"></path>
          <g fill="#000">${archesMarkup}</g>
        </mask>
      </defs>
      <rect width="900" height="700" fill="url(#sceneSky-${bridge.id})"></rect>
      <rect y="570" width="900" height="130" fill="${palette[1]}" opacity=".28"></rect>
      <circle cx="${700 - (seed % 80)}" cy="${155 + (seed % 40)}" r="82" fill="#e8d9b8" opacity=".55"></circle>
      <path d="M0 375C150 285 276 342 395 300c127-44 212-113 330-87 80 17 125 55 205 40v410H0Z" fill="${palette[1]}" opacity=".25" filter="url(#sceneBlur-${bridge.id})"></path>
      <path d="M0 437c146-86 251-36 386-67 127-29 215-74 332-44 75 19 117 46 212 30v315H0Z" fill="${palette[2]}" opacity=".16" filter="url(#sceneBlur-${bridge.id})"></path>
      <g stroke="${palette[2]}" stroke-width="1" opacity=".18" fill="none">
        <path d="M0 528c168-14 253 9 401-3 177-14 276 4 499-8"></path>
        <path d="M0 552c191-5 265 13 449-3 161-14 271 8 451-4"></path>
        <path d="M0 590c126-8 265 10 391-2 196-19 346 10 509-4"></path>
      </g>
      <g opacity=".92">
        ${bridgeShape}
        <g stroke="${palette[2]}" stroke-width="2" opacity=".7">
          <line x1="180" y1="486" x2="180" y2="570"></line>
          <line x1="278" y1="468" x2="278" y2="570"></line>
          <line x1="628" y1="478" x2="628" y2="570"></line>
          <line x1="734" y1="493" x2="734" y2="570"></line>
        </g>
      </g>
      <g fill="${palette[2]}" opacity=".5">
        <path d="M140 618h90l-13 14h-66Z"></path>
        <path d="M180 618l15-25 14 25"></path>
        <path d="M696 608c4-12 13-19 27-23-8 11-12 19-12 31-9 1-15-2-15-8Z"></path>
      </g>
      <g font-family="monospace" fill="${palette[2]}" opacity=".55">
        <text x="32" y="45" font-size="8" letter-spacing="3">${label}</text>
        <text x="32" y="62" font-size="7" letter-spacing="1">${escapeHtml(bridge.location?.waterway || 'PINGHU')}</text>
        <text x="868" y="670" font-size="7" text-anchor="end">${escapeHtml(bridge.name)} / ${bridge.era?.year || '—'}</text>
      </g>
    </svg>`;
}

function architectureDiagram(bridge) {
  const a = bridge.architecture || {};
  const type = a.type || '';
  const isBeam = type.includes('石梁') || type.includes('梁式') || type.includes('石板') || type.includes('平板');
  const arches = Number(a.arches) || 0;
  const width = 760;
  const height = 310;
  const seed = hashString(bridge.id);
  const stone = bridge.status === 'uncertain' || bridge.status === 'lost' ? '#8d958b' : '#a6ab99';
  const stroke = '#334a44';

  if (isBeam) {
    const openings = Math.max(1, arches || 3);
    const left = 105;
    const right = 655;
    const gap = (right - left) / openings;
    const piers = Array.from({ length: openings - 1 }, (_, i) => left + gap * (i + 1));
    return `
      <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeAttr(bridge.name)}桥梁立面示意">
        <rect width="${width}" height="${height}" fill="none"></rect>
        <line x1="35" y1="241" x2="725" y2="241" stroke="#93aba4" stroke-width=".8" stroke-dasharray="3 4"></line>
        <rect x="${left}" y="155" width="${right - left}" height="15" fill="${stone}" stroke="${stroke}" stroke-width="1.4"></rect>
        ${piers.map((x) => `<rect x="${x - 7}" y="170" width="14" height="91" fill="${stone}" stroke="${stroke}" stroke-width="1.3"></rect>`).join('')}
        <g stroke="${stroke}" stroke-width="1" opacity=".55">
          ${Array.from({ length: openings }, (_, i) => `<path d="M${left + gap * i + 5} 152h${gap - 10}" />`).join('')}
          <path d="M${left} 145h${right - left}" stroke-dasharray="2 4"></path>
        </g>
        <g fill="${stroke}" font-family="monospace" font-size="8" opacity=".7">
          <text x="${left}" y="133">DECK / 石梁桥面</text>
          <text x="${right}" y="285" text-anchor="end">WATERLINE</text>
        </g>
        ${dimensionLine(left, 86, right, 86, a.lengthM ? `${a.lengthM} m` : 'longitudinal section')}
        ${piers.map((x, i) => `<text x="${x}" y="278" font-family="monospace" font-size="7" fill="${stroke}" opacity=".55" text-anchor="middle">P${i + 1}</text>`).join('')}
        <text x="35" y="32" font-family="serif" font-size="14" fill="${stroke}">${escapeHtml(bridge.name)} · ${escapeHtml(type)}</text>
        <text x="725" y="32" text-anchor="end" font-family="monospace" font-size="7" fill="${stroke}" opacity=".55">ELEVATION / NOT TO SCALE</text>
      </svg>`;
  }

  const bodyTop = 112;
  const base = 242;
  const body = `M70 ${base} C100 218 235 125 380 104 C525 125 660 218 690 ${base} L690 252 L70 252 Z`;
  const centers = [];
  if (arches >= 2) {
    for (let i = 0; i < arches; i += 1) {
      centers.push(380 + (i - (arches - 1) / 2) * (arches > 4 ? 105 : 135));
    }
  } else {
    centers.push(380);
  }
  const holes = centers.map((x, i) => {
    const edge = arches > 2 && (i === 0 || i === arches - 1);
    const rx = arches === 1 ? 64 : edge ? 38 : 48;
    const ry = arches === 1 ? 104 : edge ? 71 : 88;
    return `<ellipse cx="${x}" cy="${base + 18}" rx="${rx}" ry="${ry}" fill="#000"></ellipse>`;
  }).join('');
  const maskId = `archMask-${bridge.id.replace(/[^a-z0-9-]/gi, '')}-${seed}`;
  const lengthLabel = a.lengthM ? `${a.lengthM} m` : 'length / n.a.';
  const riseLabel = a.riseM ? `rise ${a.riseM} m` : 'rise / n.a.';
  return `
    <svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeAttr(bridge.name)}石拱桥立面示意">
      <defs>
        <mask id="${maskId}">
          <rect width="${width}" height="${height}" fill="#fff"></rect>
          ${holes}
        </mask>
      </defs>
      <line x1="35" y1="${base}" x2="725" y2="${base}" stroke="#93aba4" stroke-width=".8" stroke-dasharray="3 4"></line>
      <g mask="url(#${maskId})">
        <path d="${body}" fill="${stone}" stroke="${stroke}" stroke-width="1.4"></path>
        <path d="${body}" fill="none" stroke="${stroke}" stroke-width=".7" transform="translate(0 6)" opacity=".35"></path>
        <g stroke="${stroke}" stroke-width=".55" opacity=".38">
          ${Array.from({ length: 7 }, (_, i) => `<path d="M${150 + i * 65} 216 Q${180 + i * 60} 170 ${205 + i * 55} 142"></path>`).join('')}
        </g>
      </g>
      <g stroke="${stroke}" stroke-width="1" opacity=".5">
        <path d="M70 252h620" stroke-dasharray="2 4"></path>
      </g>
      ${dimensionLine(70, 72, 690, 72, lengthLabel)}
      ${centers.map((x) => `<line x1="${x}" y1="${base + 17}" x2="${x}" y2="275" stroke="${stroke}" stroke-width=".7" stroke-dasharray="2 3" opacity=".5"></line>`).join('')}
      <g fill="${stroke}" font-family="monospace" font-size="8" opacity=".68">
        <text x="35" y="31" font-family="serif" font-size="14">${escapeHtml(bridge.name)} · ${escapeHtml(type)}</text>
        <text x="725" y="31" text-anchor="end">${escapeHtml(riseLabel)}</text>
        <text x="35" y="286">${escapeHtml(a.features?.[0] || '拱券')}</text>
        <text x="725" y="286" text-anchor="end">${arches || '—'} ARCHES / ELEVATION</text>
      </g>
      <g transform="translate(699 154)" opacity=".6">
        <line x1="0" y1="0" x2="0" y2="88" stroke="${stroke}" stroke-width=".7"></line>
        <line x1="-4" y1="0" x2="4" y2="0" stroke="${stroke}"></line>
        <line x1="-4" y1="88" x2="4" y2="88" stroke="${stroke}"></line>
      </g>
    </svg>`;
}

function dimensionLine(x1, y, x2, y2, label) {
  return `
    <g stroke="#334a44" stroke-width=".7" opacity=".55">
      <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y2}"></line>
      <line x1="${x1}" y1="${y - 4}" x2="${x1}" y2="${y + 4}"></line>
      <line x1="${x2}" y1="${y - 4}" x2="${x2}" y2="${y + 4}"></line>
      <text x="${(x1 + x2) / 2}" y="${y - 8}" text-anchor="middle" fill="#334a44" font-family="monospace" font-size="8" stroke="none">${escapeHtml(label)}</text>
    </g>`;
}

/* ---------------------------------------------------------
   About / method
   --------------------------------------------------------- */

function renderAbout() {
  const view = $('#about-view');
  if (!view || !state.data) return;
  const stats = state.data.meta.stats;
  const sources = state.sources;
  const sourceRows = sources.map((source, index) => `
    <tr>
      <td>${String(index + 1).padStart(2, '0')}</td>
      <td><a href="${escapeAttr(source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.title)}</a><span class="src-pub">${escapeHtml(source.publisher || '')}</span></td>
      <td><span class="source-quality">${escapeHtml(source.quality || source.type || '来源')}</span></td>
      <td>${escapeHtml(source.published || state.data.meta.accessed || '—')}</td>
    </tr>`).join('');
  const names = state.data.meta.gazetteerNames || [];

  view.innerHTML = `
    <header class="about-hero">
      <div>
        <p class="section-index">DATA / METHOD / HONESTY</p>
        <h1 tabindex="-1">这不是一张<br>桥的清单。</h1>
        <p>它是一套可以被检查、被反驳、被继续补充的地方知识基础设施。数据从政府网站的 CMS 接口与页面出发，落到本地 JSON/CSV，再由地图、时间线、水脉谱和 AI 读取。</p>
      </div>
      <div class="about-stats">
        <div class="about-stat"><strong>${stats.total}</strong><span>BRIDGES / 入谱桥</span></div>
        <div class="about-stat"><strong>${stats.mapped}</strong><span>MAPPED / 落图点</span></div>
        <div class="about-stat"><strong>${sources.length}</strong><span>SOURCES / 来源</span></div>
        <div class="about-stat"><strong>${stats.couplets}</strong><span>COUPLETS / 桥联</span></div>
      </div>
    </header>

    <section class="about-section">
      <div class="about-section-head">
        <span class="as-index">01 / PIPELINE</span>
        <div><h2>提取 → 储存 → 读取</h2><p>源数据不是前端硬编码。前端只认识同一份 <code>data/bridges.json</code>；抓取与合并由脚本完成，原始页面留有快照，任何一次生成都有数据集指纹。</p></div>
      </div>
      <div class="about-pipeline">
        <article class="ap-step">
          <span class="ap-num">STEP 01</span>
          <h3>提取</h3>
          <p>抓取嘉兴市政府省级文保栏目与平湖市政府县市级文保名录，识别平湖古桥词条，保存 HTML/JSON 快照。</p>
          <code>python scripts/extract_bridges.py --refresh</code>
        </article>
        <article class="ap-step">
          <span class="ap-num">STEP 02</span>
          <h3>储存</h3>
          <p>将抓取结果与 <code>data/curated/bridges.seed.json</code> 的人工校注合并，校验桥名、坐标、来源和文保级别，输出 JSON、CSV 与提取报告。</p>
          <code>data/bridges.json · data/bridges.csv</code>
        </article>
        <article class="ap-step">
          <span class="ap-num">STEP 03</span>
          <h3>读取</h3>
          <p>地图、时间线、水脉图、冷知识卡与 AI 上下文都从 JSON 生成。增删桥梁不需要改任何前端模板。</p>
          <code>fetch('data/bridges.json')</code>
        </article>
      </div>
    </section>

    <section class="about-section">
      <div class="about-section-head">
        <span class="as-index">02 / MANIFEST</span>
        <div><h2>项目里有什么</h2><p>所有可提交、可复核的原料和中间产物都在仓库中。<code>.env</code> 与密钥不进版本库。</p></div>
      </div>
      <div class="manifest">
        <article class="manifest-block">
          <h3>数据与脚本</h3>
          <p>源数据、采集脚本、原始快照、边界地理数据、提取报告，构成完整证据链。</p>
          <pre class="file-tree">data/
├─ bridges.json          ← 网站读取
├─ bridges.csv           ← 课程提交
├─ sources.json          ← 来源清单
├─ extraction-report.json
├─ curated/
│  └─ bridges.seed.json  ← 人工校注底稿
├─ geo/pinghu-boundary.json
└─ raw/                  ← 原始页面快照
scripts/
└─ extract_bridges.py</pre>
        </article>
        <article class="manifest-block">
          <h3>网站与 AI</h3>
          <p>纯 HTML/CSS/JS，无前端框架；本地 Node 服务器与 Vercel Function 共用同一套受控 AI 逻辑。</p>
          <pre class="file-tree">index.html
assets/
├─ css/styles.css
├─ js/app.js
└─ images/
server.js                ← 本地开发
api/ai.js                ← Vercel Function
lib/ai-core.js           ← 提示词与上下文
.env.example             ← 只填变量名</pre>
        </article>
      </div>
    </section>

    <section class="about-section">
      <div class="about-section-head">
        <span class="as-index">03 / SOURCES</span>
        <div><h2>每一条说法，都有来处</h2><p>官方名录用于核对名称、时代、地址与保护级别；建筑尺寸、桥联、历史细节来自方志、地方文史或公开报道，并在桥志内逐条列出。民间整理与官方记录并置，不把“据说”伪装成定论。</p></div>
      </div>
      <table class="source-table">
        <thead><tr><th>#</th><th>来源</th><th>类型</th><th>日期</th></tr></thead>
        <tbody>${sourceRows}</tbody>
      </table>
    </section>

    <section class="about-section">
      <div class="about-section-head">
        <span class="as-index">04 / HOW TO EDIT</span>
        <div><h2>怎么增删一座桥</h2><p>只改源数据，不改页面。推荐编辑 <code>data/curated/bridges.seed.json</code>，再重新运行脚本；这样人工校注与官方抓取会重新合并。</p></div>
      </div>
      <div class="howto">
        <article class="howto-card">
          <h3>新增一座桥</h3>
          <p>复制一条现有记录，至少填写 <code>id, name, status, protection, era, location, architecture, summary, history, sources</code>。坐标不确定时，把 <code>mapVisible</code> 设为 <code>false</code>，不要让桥“假装”有坐标。</p>
          <pre class="code-block">{
  "id": "my-new-bridge",
  "name": "某某桥",
  "status": "extant",
  "mapVisible": true,
  "location": {
    "town": "当湖街道",
    "waterway": "市河",
    "waterSystem": "danghu",
    "lat": 30.7000,
    "lng": 121.0100,
    "precision": "approximate"
  },
  "sources": ["ph-city-list"]
}</pre>
        </article>
        <article class="howto-card">
          <h3>改完后重新生成</h3>
          <p>脚本会检查重复 ID、坐标越界、来源是否存在、地图点是否有坐标，并重新计算统计量。若有错误，它会停下且不覆盖输出。</p>
          <pre class="code-block"># 使用缓存，快速重建
python scripts/extract_bridges.py

# 重新抓取政府网站
python scripts/extract_bridges.py --refresh

# 打开本地网站
npm start</pre>
        </article>
      </div>
    </section>

    <section class="about-section">
      <div class="about-section-head">
        <span class="as-index">05 / LIMITS</span>
        <div><h2>保留不确定性</h2><p>数字人文不是把所有东西做成漂亮图，而是让材料的来路、断裂和矛盾仍然可见。</p></div>
      </div>
      <div class="limit-grid">
        <article class="limit-card"><span>01 / COORDINATES</span><h3>桥点是示意，不是测绘</h3><p>除个别公开坐标外，桥点按村、镇位置推算。地图用来理解分布关系，不能用于导航、考古定位或文物保护范围判断。</p></article>
        <article class="limit-card"><span>02 / CHRONOLOGY</span><h3>“年代”不等于“现存桥体”</h3><p>方志记载、始建年代、重建年代和现存构件可能相隔数百年。时间线优先使用“现存桥体的重建/始建年”，并在桥志中说明原始记载。</p></article>
        <article class="limit-card"><span>03 / CONFLICT</span><h3>“最早”需要统计口径</h3><p>沈庄桥被地方报道称为“平湖最早石拱桥”，但秀源桥始建于明嘉靖。本站保留这条矛盾，不替它选择一个漂亮答案。</p></article>
        <article class="limit-card"><span>04 / AI</span><h3>AI 是讲解员，不是史料</h3><p>AI 只接收本站上下文，但生成仍可能出错。回答下方给出资料来源；涉及年代、尺寸、桥联时请回到桥志原文。</p></article>
      </div>
    </section>

    <section class="about-section">
      <div class="about-section-head">
        <span class="as-index">06 / NAME WALL</span>
        <div><h2>纸上桥名</h2><p>${escapeHtml(state.data.meta.gazetteerNote || '')} 这些桥名来自方志与地方文史，部分桥体已消失或尚待查证。</p></div>
      </div>
      <div class="gazetteer-wall">${names.map((name) => `<span>${escapeHtml(name)}</span>`).join('')}</div>
    </section>

    <section class="about-section">
      <div class="about-section-head">
        <span class="as-index">07 / DEMO</span>
        <div><h2>课堂演示，一条路径</h2><p>不需要背稿：让数据、地图和引文自己说话。</p></div>
      </div>
      <ol class="presentation-list">
        <li><div><strong>先打开“数据方法”</strong><p>说明提取、储存、读取三步，指出 JSON/CSV、脚本与原始快照。</p></div></li>
        <li><div><strong>在桥谱里筛选“省级 + 石拱”</strong><p>解释为什么地图上有些桥是聚合圆：南河头五桥距离太近。</p></div></li>
        <li><div><strong>打开马厩庙大桥</strong><p>从立面图、尺寸、四副桥联讲到糯米汁与铁构件。</p></div></li>
        <li><div><strong>把沈庄桥的“最早”矛盾讲出来</strong><p>展示本站如何保留冲突，而不是删掉一条。</p></div></li>
        <li><div><strong>问 AI，再核对引文</strong><p>让 AI 讲一座桥，然后点开来源，展示“生成”与“史料”的边界。</p></div></li>
      </ol>
    </section>

    <div class="about-callout">
      <div><h2>水还在流，桥谱还没写完。</h2><p>数据集版本 ${escapeHtml(state.data.meta.version)} · 指纹 ${escapeHtml(state.data.meta.datasetHash)} · 生成于 ${escapeHtml(state.data.meta.generatedAt)}</p></div>
      <a class="button button-light" href="#atlas">回到桥谱 <span>↗</span></a>
    </div>
  `;
}

/* ---------------------------------------------------------
   AI
   --------------------------------------------------------- */

function setupAI() {
  $('#ai-form')?.addEventListener('submit', (event) => {
    event.preventDefault();
    runAI();
  });
  $('#ai-bridge-select')?.addEventListener('change', (event) => {
    state.ai.bridgeId = event.target.value;
    renderAISuggestions();
  });
  $$('.mode-switch [data-mode]').forEach((button) => {
    button.addEventListener('click', () => setAIMode(button.dataset.mode));
  });
  setupMapEvents();
  document.addEventListener('click', (event) => {
    const bridgeButton = event.target.closest('[data-ai-bridge]');
    if (bridgeButton) {
      jumpToAI(bridgeButton.dataset.aiBridge);
      return;
    }
    const jump = event.target.closest('[data-ai-jump]');
    if (jump) {
      event.preventDefault();
      const random = state.bridges[Math.floor(Math.random() * state.bridges.length)];
      jumpToAI(random?.id || null);
    }
  });
}

function populateAIBridges() {
  const select = $('#ai-bridge-select');
  if (!select) return;
  select.innerHTML = state.bridges.map((bridge) => (
    `<option value="${bridge.id}">${escapeHtml(bridge.name)} · ${escapeHtml(bridge.era?.dynasty || '')}</option>`
  )).join('');
  if (state.ai.bridgeId) select.value = state.ai.bridgeId;
  state.ai.bridgeId = select.value;
  renderAISuggestions();
}

function setAIBridge(id) {
  if (!state.bridgeById.has(id)) return;
  state.ai.bridgeId = id;
  const select = $('#ai-bridge-select');
  if (select) select.value = id;
  renderAISuggestions();
  const label = state.bridgeById.get(id);
  if (label) showToast(`已选择：${label.name}`);
}

function setAIMode(mode) {
  state.ai.mode = mode === 'qa' ? 'qa' : 'guide';
  $$('.mode-switch [data-mode]').forEach((button) => {
    const active = button.dataset.mode === state.ai.mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-selected', String(active));
  });
  const input = $('#ai-question');
  if (input) {
    input.placeholder = state.ai.mode === 'guide'
      ? '想重点听什么？可留空，直接生成讲解'
      : '例如：马厩庙大桥的桥联写了什么？';
  }
  renderAISuggestions();
}

function renderAISuggestions() {
  const wrap = $('#ai-suggestions');
  if (!wrap) return;
  const bridge = state.bridgeById.get(state.ai.bridgeId);
  const suggestions = state.ai.mode === 'guide'
    ? [
        '从形制与尺寸讲起',
        '把桥联读给我听',
        '它和这条水脉有什么关系'
      ]
    : [
        `${bridge?.name || '这座桥'}是哪年建的？`,
        '南河头有哪几座古桥？',
        '平湖哪座桥的楹联最多？'
      ];
  wrap.innerHTML = suggestions.map((text) => `<button type="button" class="suggestion">${escapeHtml(text)}</button>`).join('');
  wrap.querySelectorAll('.suggestion').forEach((button) => {
    button.addEventListener('click', () => {
      if (state.ai.mode === 'guide') {
        runAI(button.textContent);
      } else {
        const input = $('#ai-question');
        input.value = button.textContent;
        runAI();
      }
    });
  });
}

function jumpToAI(id) {
  if (id) state.pendingAI = id;
  if (window.location.hash === '#ai') {
    if (id) setAIBridge(id);
    $('#ai')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    return;
  }
  window.location.hash = '#ai';
  window.setTimeout(() => {
    if (id) setAIBridge(id);
    $('#ai')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
    $('#ai-question')?.focus({ preventScroll: true });
  }, 80);
}

async function runAI(presetQuestion = '') {
  if (state.ai.busy) return;
  const bridge = state.bridgeById.get(state.ai.bridgeId) || state.bridges[0];
  if (!bridge) return;
  const input = $('#ai-question');
  const question = (presetQuestion || input?.value || '').trim();
  if (state.ai.mode === 'qa' && !question) {
    showToast('请先输入一个问题。');
    input?.focus();
    return;
  }
  state.ai.busy = true;
  const submit = $('#ai-submit');
  if (submit) submit.disabled = true;
  if (input) input.value = '';
  const userText = state.ai.mode === 'guide'
    ? (question ? `请讲解「${bridge.name}」，重点：${question}` : `请讲解「${bridge.name}」。`)
    : question;
  appendMessage('user', escapeHtml(userText), '你');
  const loading = appendLoading();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 65000);
  try {
    const response = await fetch('api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        mode: state.ai.mode,
        bridgeId: bridge.id,
        question
      }),
      signal: controller.signal
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.message || `AI 服务返回 ${response.status}`);
    }
    loading.remove();
    const text = payload.text || '我没有得到可用的回答。';
    const demo = Boolean(payload.demo);
    if (demo) {
      state.ai.model = 'LOCAL DEMO';
      setApiStatus('demo');
    }
    const citations = payload.citations || [];
    const message = appendMessage('assistant', '', demo ? '本地演示' : (payload.model || state.ai.model), 'bridge');
    typeInto(message.querySelector('.message-body'), text, () => {
      if (citations.length) {
        const cite = document.createElement('div');
        cite.className = 'message-citations';
        cite.innerHTML = `参考：${citations.map((item) => item.url
          ? `<a href="${escapeAttr(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.title)}</a>`
          : escapeHtml(item.title)).join(' · ')}`;
        message.appendChild(cite);
      }
      updateAICitations(citations);
    });
  } catch (error) {
    loading.remove();
    const message = appendMessage('assistant', '', '本地演示', 'bridge');
    const fallback = state.ai.mode === 'guide' ? localGuide(bridge) : localAnswer(question, bridge);
    typeInto(message.querySelector('.message-body'), fallback, () => {
      const note = document.createElement('p');
      note.className = 'message-error';
      note.textContent = error.name === 'AbortError'
        ? '（AI 服务超时，以上为本站数据的本地备用讲解。）'
        : `（AI 服务暂不可用，以上为本站数据的本地备用内容。）`;
      message.appendChild(note);
    });
    setApiStatus('demo');
  } finally {
    window.clearTimeout(timeout);
    state.ai.busy = false;
    if (submit) submit.disabled = false;
  }
}

function appendMessage(role, html, meta, kind = '') {
  const log = $('#console-messages');
  if (!log) return document.createElement('div');
  const item = document.createElement('div');
  item.className = `message ${role} ${kind}`;
  item.innerHTML = `<div class="message-meta"><span>${escapeHtml(meta || '')}</span><span>${new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}</span></div><div class="message-body">${html}</div>`;
  log.appendChild(item);
  log.scrollTop = log.scrollHeight;
  return item;
}

function appendLoading() {
  const log = $('#console-messages');
  const item = document.createElement('div');
  item.className = 'message assistant loading';
  item.innerHTML = `<div class="message-meta"><span>桥见 AI</span><span>检索桥志中</span></div><div class="message-body"><span class="loading-dots"><i></i><i></i><i></i></span><span>正在从本地桥志组织回答…</span></div>`;
  log.appendChild(item);
  log.scrollTop = log.scrollHeight;
  return item;
}

function typeInto(element, text, done) {
  const finalHtml = renderAIText(text);
  if (reducedMotion) {
    element.innerHTML = finalHtml;
    done?.();
    return;
  }
  const plain = text.replace(/[*#`]/g, '');
  let index = 0;
  const step = Math.max(2, Math.ceil(plain.length / 140));
  const interval = window.setInterval(() => {
    index = Math.min(plain.length, index + step);
    element.textContent = plain.slice(0, index) + (index < plain.length ? '▌' : '');
    const log = $('#console-messages');
    if (log) log.scrollTop = log.scrollHeight;
    if (index >= plain.length) {
      window.clearInterval(interval);
      element.innerHTML = finalHtml;
      done?.();
      const logEnd = $('#console-messages');
      if (logEnd) logEnd.scrollTop = logEnd.scrollHeight;
    }
  }, 14);
}

function renderAIText(text) {
  const escaped = escapeHtml(text.trim());
  const inline = (value) => value
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
  const lines = escaped.split(/\n/);
  let html = '';
  let inList = false;
  lines.forEach((rawLine) => {
    const line = rawLine.replace(/^#{1,4}\s*/, '').trim();
    if (!line) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      return;
    }
    const bullet = line.match(/^[-•]\s+(.+)$/);
    const numbered = line.match(/^\d+[.、]\s*(.+)$/);
    if (bullet || numbered) {
      if (!inList) {
        html += '<ul>';
        inList = true;
      }
      html += `<li>${inline((bullet || numbered)[1])}</li>`;
      return;
    }
    if (inList) {
      html += '</ul>';
      inList = false;
    }
    html += `<p>${inline(line)}</p>`;
  });
  if (inList) html += '</ul>';
  return html;
}

function updateAICitations(citations) {
  const wrap = $('#ai-citations');
  if (!wrap) return;
  wrap.textContent = citations?.length ? `参考 ${citations.length} 条来源` : '';
}

function localGuide(bridge) {
  const a = bridge.architecture || {};
  const parts = [
    `${bridge.name}，${bridge.era?.label || '年代待考'}，在${bridge.location?.town || '平湖'}${bridge.location?.village || ''}，跨${bridge.location?.waterway || '一条水'}。`,
    a.arches ? `它是一座${a.arches}孔${a.type || '石桥'}${a.lengthM ? `，全长${a.lengthM}米` : ''}${a.widthM ? `，桥宽${a.widthM}米` : ''}。` : '',
    bridge.history?.[0] || '',
    bridge.couplets?.length ? `桥上有${bridge.couplets.length}副桥联。${bridge.couplets[0].text}。` : (bridge.quotes?.[0]?.text || ''),
    '这段讲解由本站桥志数据即时组织；若要引用，请回到桥志中的来源与原文。'
  ];
  return parts.filter(Boolean).join('\n\n');
}

function localAnswer(question, bridge) {
  const compact = String(question || '').replace(/[？?，,。.\s]/g, '');
  const named = state.bridges.find((item) => (
    compact.includes(item.name) || (item.aliases || []).some((alias) => compact.includes(alias))
  ));
  const target = named || bridge;
  const history = (target.history || []).join('');
  const sentences = history.split('。').filter(Boolean);
  const pick = (words) => sentences.find((sentence) => words.some((word) => sentence.includes(word)));
  const note = '\n\n（本地演示：未连接大模型，以上由桥志数据直接组织。）';

  if (/南河头/.test(compact) && /(哪|几|哪些)/.test(compact)) {
    const group = state.bridges.filter((item) => item.group === '南河头古桥群');
    return `${group.map((item) => item.name).join('、')}，共 ${group.length} 座。${group.map((item) => `${item.name}${item.architecture?.arches ? `为${item.architecture.arches}孔` : ''}${item.architecture?.type || ''}`).join('；')}。${note}`;
  }
  if (/楹联|桥联|对联/.test(compact) && !named) {
    const withCouplets = state.bridges.filter((item) => (item.couplets || []).length);
    if (withCouplets.length) {
      return `本站明确收录桥联最多的是马厩庙大桥，共4副；${withCouplets.map((item) => `${item.name}${item.couplets.length}副`).join('、')}。${note}`;
    }
  }
  if (/题记|铭文|刻着|刻了/.test(compact)) {
    const sentence = pick(['题记', '刻']);
    if (sentence) return `${target.name}：${sentence}。${target.quotes?.[0]?.text ? `\n\n另见桥志原文：“${target.quotes[0].text}”` : ''}${note}`;
  }
  if (/楹联|桥联|对联/.test(compact)) {
    if ((target.couplets || []).length) {
      return `${target.name}现存${target.couplets.length}副桥联：\n\n${target.couplets.map((item) => `【${item.side}】${item.text}`).join('\n')}${note}`;
    }
    return `${target.name}的桥联资料：${target.coupletNote || '本站桥志未载完整联文。'}${note}`;
  }
  if (/哪年|年代|何时|建于|始建|重建|修缮/.test(compact)) {
    return `${target.name}：${target.era?.label || '年代待考'}。${target.era?.note || ''}${note}`;
  }
  if (/几孔|孔数|桥型|什么桥|拱桥|梁桥/.test(compact)) {
    const a = target.architecture || {};
    return `${target.name}为${a.arches ? `${a.arches}孔` : ''}${a.type || '形制待考'}${a.lengthM ? `，全长${a.lengthM}米` : ''}${a.widthM ? `，桥宽${a.widthM}米` : ''}。${a.note || ''}${note}`;
  }
  if (/在哪|哪里|位置|地址/.test(compact)) {
    return `${target.name}位于${target.location?.address || `${target.location?.town || ''}${target.location?.village || ''}`}。${target.location?.note || ''}${note}`;
  }
  if (/多长|多宽|多高|尺寸|全长|桥宽|矢高/.test(compact)) {
    const a = target.architecture || {};
    return `${target.name}：${a.lengthM ? `全长${a.lengthM}米，` : ''}${a.widthM ? `宽${a.widthM}米，` : ''}${a.riseM ? `矢高${a.riseM}米，` : ''}${a.middleSpanM ? `中孔跨${a.middleSpanM}米。` : ''}${a.note || ''}${note}`;
  }

  const tokens = [...new Set(compact.split('').filter((char) => /[\u4e00-\u9fa5]/.test(char)))];
  const ranked = state.bridges.map((item) => {
    const haystack = item.searchText + (item.history || []).join('') + (item.quotes || []).map((quote) => quote.text).join('');
    const score = tokens.reduce((sum, char) => sum + (haystack.includes(char) ? 1 : 0), 0);
    return { item, score };
  }).sort((a, b) => b.score - a.score);
  const best = ranked[0]?.score > 0 ? ranked.slice(0, 3).map((entry) => entry.item) : [bridge];
  if (best.length === 1) {
    return `${best[0].summary}\n\n${best[0].quotes?.[0]?.text || ''}${note}`;
  }
  return best.map((item) => `${item.name}：${item.summary}`).join('\n\n') + note;
}

async function initApiStatus() {
  try {
    const response = await fetch('api/ai', { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('no endpoint');
    const payload = await response.json();
    state.ai.configured = Boolean(payload.configured);
    state.ai.model = payload.model || (payload.configured ? 'LLM READY' : 'LOCAL DEMO');
    setApiStatus(payload.configured ? 'ready' : 'demo', payload);
  } catch {
    state.ai.configured = false;
    state.ai.model = 'LOCAL DEMO';
    setApiStatus('demo');
  }
}

function setApiStatus(mode, payload = {}) {
  const wrap = $('#api-status');
  const model = $('#console-model');
  if (!wrap) return;
  wrap.classList.toggle('is-ready', mode === 'ready');
  wrap.classList.toggle('is-demo', mode === 'demo');
  wrap.querySelector('span:last-child').textContent = mode === 'ready'
    ? `API 已配置 · ${payload.model || state.ai.model}`
    : '未配置密钥 · 本地演示模式';
  if (model) {
    model.textContent = mode === 'ready' ? (payload.model || 'LLM CONFIGURED') : 'LOCAL DEMO';
    model.classList.toggle('is-live', mode === 'ready');
  }
}

/* ---------------------------------------------------------
   Reveal / utility
   --------------------------------------------------------- */

function setupRevealObserver() {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  $$('.reveal').forEach((element) => observer.observe(element));
}

function showToast(message) {
  const toast = $('#toast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => { toast.hidden = true; }, 2800);
}

function hideToast() {
  const toast = $('#toast');
  if (!toast) return;
  window.clearTimeout(showToast.timer);
  toast.hidden = true;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, '&#96;');
}

function showFatal(error) {
  const app = $('#app');
  if (!app) return;
  app.innerHTML = `
    <section style="max-width:760px;margin:0 auto;padding:150px 28px 100px;text-align:center">
      <p style="font-family:monospace;font-size:10px;letter-spacing:.2em;color:#a84734">DATA ERROR</p>
      <h1 style="margin-top:20px;font-family:var(--serif);font-size:clamp(42px,7vw,72px);font-weight:400;line-height:1.15">水面暂时读不到数据。</h1>
      <p style="margin-top:20px;color:#6f7b73;font-size:13px;line-height:1.9">${escapeHtml(error.message || '未知错误')}<br>请通过本地服务器打开网站，而不是直接双击 index.html；然后运行 <code>npm start</code>。</p>
      <pre style="margin-top:24px;padding:16px;background:#172624;color:#d7e2d8;text-align:left;font-size:11px;overflow:auto">python scripts/extract_bridges.py\nnpm start\n# http://localhost:4173</pre>
    </section>`;
}
