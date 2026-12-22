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
  waterRoutes: [],
  triviaItems: [],
  triviaIndex: 0,
  lensPoints: [],
  lensPositions: new Map(),
  lensBuildTimer: null,
  lensExitTimer: null,
  lensMode: null,
  geometry: null,
  projection: null,
  filters: { q: '', era: 'all', type: 'all', level: 'all' },
  filtered: [],
  atlasMode: 'index',
  timelineEra: 'all',
  waterSystemFilter: null,
  selectedCounty: null,
  activeMapId: null,
  selectedMapId: null,
  mapPopover: null,
  mapFloat: null,
  mapInspector: null,
  mapView: { x: 0, y: 0, w: 900, h: 920 },
  mapRaf: null,
  trivia: []
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const numberFmt = new Intl.NumberFormat('zh-CN');

document.addEventListener('DOMContentLoaded', init);

async function init() {
  setupGlobalEvents();
  setupAtlasChrome();
  setupAtlasModes();
  setupMapEvents();
  try {
    await loadData();
    renderAll();
    handleRoute(true);
  } catch (error) {
    console.error(error);
    showFatal(error);
  }
}

async function loadData() {
  const [bridgeResponse, geoResponse] = await Promise.all([
    fetch('data/bridges.json', { cache: 'no-store' }),
    fetch('data/geo/jiaxing-boundary.json', { cache: 'force-cache' })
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
      bridge.county || bridge.location?.county || '',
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
  state.waterRoutes = buildWaterRoutes();
  state.triviaItems = state.bridges.flatMap((bridge) => (bridge.trivia || []).map((text) => ({ bridge, text })));
  state.lensPoints = state.bridges
    .filter((bridge) => bridge.mapVisible && bridge.location?.lng != null && bridge.location?.lat != null)
    .map((bridge) => {
      const [x, y] = state.projection.project(bridge.location.lng, bridge.location.lat);
      return { bridge, x, y };
    });
  const countyParam = new URLSearchParams(window.location.search).get('county');
  if (countyParam && findCountyFeature(countyParam)) state.selectedCounty = countyParam;
  const modeParam = new URLSearchParams(window.location.search).get('mode');
  if (['index', 'timeline', 'water', 'trivia'].includes(modeParam)) state.atlasMode = modeParam;
}

function keepMainland(geo) {
  const feature = geo?.features?.[0];
  const geometry = feature?.geometry;
  if (!geometry || geometry.type !== 'MultiPolygon' || !geometry.coordinates?.length) return geo;
  let largest = null;
  let largestArea = -1;
  geometry.coordinates.forEach((polygon) => {
    const ring = polygon[0] || [];
    let area = 0;
    for (let i = 0; i < ring.length - 1; i += 1) {
      area += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    }
    area = Math.abs(area);
    if (area > largestArea) {
      largestArea = area;
      largest = polygon;
    }
  });
  if (largest) feature.geometry = { ...geometry, coordinates: [largest] };
  return geo;
}

function renderAll() {
  renderGlobalMeta();
  renderHero();
  renderFilters();
  applyFilters(false);
  renderAtlasModes();
  renderMap();
  renderMapLiterature();
  setupRevealObserver();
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

function syncSceneProgress() {
  const home = $('#home-view');
  const scene = $('#scene');
  if (!home || home.hidden || !scene) return;
  const total = Math.max(1, scene.offsetHeight - window.innerHeight);
  const progress = Math.min(1, Math.max(0, window.scrollY / total));
  const reveal = Math.min(1, progress / 0.86);
  const entered = progress > 0.86;
  scene.style.setProperty('--hero-opacity', Math.max(0, 1 - progress * 1.12).toFixed(3));
  scene.style.setProperty('--hero-shift', `${(-progress * 26).toFixed(1)}px`);
  scene.style.setProperty('--map-opacity', Math.min(1, 0.94 + 0.06 * reveal).toFixed(3));
  scene.style.setProperty('--map-scale', (1.06 - 0.06 * reveal).toFixed(4));
  document.body.classList.toggle('scene-entered', entered);
  document.body.classList.toggle('atlas-active', entered);
  const header = $('#site-header');
  if (header) {
    header.classList.toggle('is-scrolled', window.scrollY > 22);
    const footer = $('.site-footer');
    const headerH = header.offsetHeight || 68;
    let inverted = entered;
    if (footer && footer.getBoundingClientRect().top <= headerH) inverted = true;
    header.classList.toggle('is-inverted', inverted);
  }
}

function setupGlobalEvents() {
  let ticking = false;
  const updateHeader = () => {
    syncSceneProgress();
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
  window.addEventListener('popstate', () => handleRoute(false));

  document.addEventListener('click', (event) => {
    const modeLink = event.target.closest('a[data-atlas-mode]');
    if (modeLink && !$('#home-view').hidden) {
      event.preventDefault();
      scrollToPage('#atlas', 'instant');
      window.history.pushState(null, '', '#atlas');
      openMapLens(modeLink.dataset.atlasMode);
      if (modeLink.hasAttribute('data-trivia-random')) window.setTimeout(randomTriviaCard, 220);
      return;
    }
    const link = event.target.closest('a[href]');
    if (!link || $('#home-view').hidden) return;
    const href = link.getAttribute('href');
    if (!PAGE_HASHES.includes(href)) return;
    event.preventDefault();
    scrollToPage(href, reducedMotion ? 'auto' : 'smooth');
    window.history.pushState(null, '', href);
  });

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-detail-map-expand]')) {
      openDetailMap();
      return;
    }
    if (event.target.closest('[data-detail-map-close]') || event.target.classList.contains('map-lightbox')) {
      closeDetailMap();
    }
  });

  let wheelLocked = false;
  let wheelTarget = null;
  let wheelStartedAt = 0;
  let lastWheelAt = 0;
  let wheelCooldownUntil = 0;
  let wheelCheckTimer = null;
  const unlockWheelWhenSettled = () => {
    if (!wheelLocked) return;
    const target = wheelTarget ? document.querySelector(wheelTarget) : null;
    const expectedTop = wheelTarget === '#top' ? 0 : 68;
    const atTarget = !target || Math.abs(target.getBoundingClientRect().top - expectedTop) <= 2;
    const quiet = performance.now() - lastWheelAt > 180;
    const elapsed = performance.now() - wheelStartedAt;
    if (elapsed > 1800 && target && !atTarget) {
      window.scrollTo({ top: wheelTarget === '#top' ? 0 : target.offsetTop - 68, behavior: 'auto' });
      wheelStartedAt = performance.now();
    }
    if (atTarget && quiet) {
      wheelLocked = false;
      wheelTarget = null;
      wheelCheckTimer = null;
      wheelCooldownUntil = performance.now() + 260;
      updateHeader();
      return;
    }
    wheelCheckTimer = window.setTimeout(unlockWheelWhenSettled, 60);
  };
  window.addEventListener('wheel', (event) => {
    if (!document.documentElement.classList.contains('snap-mode')) return;
    if (window.innerWidth <= 980 || $('#home-view').hidden) return;
    if (document.body.classList.contains('map-immersive')) return;
    if ($('#map-lens') && !$('#map-lens').hidden) return;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY) || Math.abs(event.deltaY) < 4) return;
    if (event.ctrlKey || event.metaKey) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;

    const direction = event.deltaY > 0 ? 1 : -1;
    const now = performance.now();
    lastWheelAt = now;
    if (wheelLocked || now < wheelCooldownUntil) {
      if (now < wheelCooldownUntil) wheelCooldownUntil = now + 260;
      event.preventDefault();
      return;
    }
    const list = event.target.closest('.bridge-list');
    if (list) {
      const canScroll = direction > 0
        ? list.scrollTop + list.clientHeight < list.scrollHeight - 2
        : list.scrollTop > 2;
      if (canScroll) return;
    }

    const index = getPageIndex();
    if ((direction > 0 && index === PAGE_HASHES.length - 1) || (direction < 0 && index === 0)) return;
    event.preventDefault();
    wheelLocked = true;
    wheelTarget = PAGE_HASHES[index + direction];
    wheelStartedAt = performance.now();
    goToPage(index + direction);
    window.clearTimeout(wheelCheckTimer);
    unlockWheelWhenSettled();
  }, { passive: false });

  document.addEventListener('keydown', (event) => {
    if (!document.documentElement.classList.contains('snap-mode')) return;
    if (window.innerWidth <= 980 || $('#home-view').hidden) return;
    if (document.body.classList.contains('map-immersive')) return;
    if ($('#map-lens') && !$('#map-lens').hidden) return;
    if (event.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (event.key !== 'PageDown' && event.key !== 'PageUp') return;
    const direction = event.key === 'PageDown' ? 1 : -1;
    const next = getPageIndex() + direction;
    if (next < 0 || next >= PAGE_HASHES.length) return;
    event.preventDefault();
    goToPage(next);
  });

  let resizeTimer;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (state.projection && !$('#home-view').hidden) renderMap();
      syncSceneProgress();
    }, 260);
  }, { passive: true });

  document.addEventListener('keydown', (event) => {
    const meta = event.metaKey || event.ctrlKey;
    if (meta && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (!$('#home-view').hidden) {
        scrollToPage('#atlas', reducedMotion ? 'auto' : 'smooth');
        closeMapLens();
        window.setTimeout(() => $('#bridge-search')?.focus({ preventScroll: true }), 120);
      }
    }
    if (event.key === 'Escape') {
      if ($('#map-lens') && !$('#map-lens').hidden) {
        closeMapLens();
        return;
      }
      closeMapPopover();
      closeMapInspector();
      closeDetailMap();
      setAtlasImmersive(false);
      hideMapTip();
    }
  });
}

function scrollToPage(hash, behavior = 'smooth') {
  const target = document.querySelector(hash);
  if (!target) return;
  if (hash !== '#atlas') {
    closeMapLens();
    if (document.body.classList.contains('map-immersive')) setAtlasImmersive(false);
  }
  let top;
  if (hash === '#top') {
    top = 0;
  } else if (hash === '#atlas' && $('#scene')) {
    top = Math.max(0, $('#scene').offsetHeight - window.innerHeight);
  } else {
    top = target.getBoundingClientRect().top + window.scrollY - 68;
  }
  window.scrollTo({ top: Math.max(0, top), behavior });
  setActivePage(hash);
  syncSceneProgress();
}

const PAGE_HASHES = ['#top', '#atlas'];

function getPageIndex() {
  const tops = PAGE_HASHES.map((hash, index) => {
    if (index === 0) return 0;
    const target = document.querySelector(hash);
    return target ? Math.max(0, target.offsetTop - 68) : Number.POSITIVE_INFINITY;
  });
  let current = 0;
  tops.forEach((top, index) => {
    if (window.scrollY >= top - 6) current = index;
  });
  return current;
}

function goToPage(index) {
  if (index < 0 || index >= PAGE_HASHES.length) return;
  scrollToPage(PAGE_HASHES[index], reducedMotion ? 'auto' : 'smooth');
  window.history.pushState(null, '', PAGE_HASHES[index]);
}

function setActivePage(hash) {
  $$('.desktop-nav a').forEach((link) => {
    const sameHash = link.getAttribute('href') === hash;
    link.classList.toggle('is-current', sameHash && (!link.dataset.atlasMode || hash !== '#atlas' || link.dataset.atlasMode === state.atlasMode));
  });
  $$('#page-rail a').forEach((link) => {
    link.classList.toggle('is-active', link.getAttribute('href') === hash);
  });
}

function closeMapLens(instant = false) {
  const lens = $('#map-lens');
  if (!lens || lens.hidden) return;
  const mode = state.lensMode;
  const finish = () => {
    if (state.lensExitTimer) window.clearTimeout(state.lensExitTimer);
    state.lensExitTimer = null;
    lens.hidden = true;
    document.body.removeAttribute('data-lens');
    const svg = $('#lens-svg');
    if (svg) svg.innerHTML = '';
    state.lensMode = null;
    const active = $(`.map-lens-button[data-lens="${state.atlasMode}"]`);
    active?.focus({ preventScroll: true });
  };
  if (!instant && mode && mode !== 'index' && state.lensPositions.size) {
    const targets = new Map(state.lensPoints.map((point) => [point.bridge.id, { x: point.x, y: point.y }]));
    if (state.lensBuildTimer) window.clearTimeout(state.lensBuildTimer);
    state.lensBuildTimer = null;
    animateLensDots(targets);
    state.lensExitTimer = window.setTimeout(finish, reducedMotion ? 0 : 460);
    return;
  }
  if (state.lensBuildTimer) window.clearTimeout(state.lensBuildTimer);
  state.lensBuildTimer = null;
  if (state.lensExitTimer) window.clearTimeout(state.lensExitTimer);
  state.lensExitTimer = null;
  finish();
}

function setAtlasImmersive(on) {
  const section = $('#atlas');
  const button = $('#map-immersive');
  if (!section) return;
  section.classList.toggle('is-immersive', on);
  document.body.classList.toggle('map-immersive', on);
  if (button) {
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', on ? '退出沉浸模式' : '沉浸模式');
    button.setAttribute('title', on ? '退出沉浸模式' : '沉浸模式');
    button.textContent = on ? '⤢' : '⛶';
  }
  if (on) closeMapLens();
}

function setupAtlasChrome() {
  const immersive = $('#map-immersive');
  immersive?.setAttribute('aria-pressed', 'false');
  immersive?.addEventListener('click', () => setAtlasImmersive(!document.body.classList.contains('map-immersive')));
}

function setPage(view) {
  const home = $('#home-view');
  const detail = $('#detail-view');
  if (view !== 'detail') closeDetailMap();
  home.hidden = view !== 'home';
  detail.hidden = view !== 'detail';
  document.documentElement.classList.remove('snap-mode');
  document.body.classList.remove('no-scroll');
  hideToast();
  $$('.desktop-nav a').forEach((link) => link.classList.remove('is-current'));
  if (view === 'home') {
    setActivePage('#top');
    syncSceneProgress();
  }
  if (view !== 'home') {
    document.body.classList.remove('atlas-active');
    document.body.classList.remove('scene-entered');
    state.selectedCounty = null;
    state.selectedMapId = null;
    closeMapPopover();
    closeMapInspector();
    resetMapView(false);
    renderMap();
    closeMapLens();
    setAtlasImmersive(false);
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
  setPage('home');
  document.title = '桥见平湖 · 数字古桥志';
  const target = hash && hash !== '#' ? document.querySelector(hash) : null;
  if (target) {
    window.setTimeout(() => {
      scrollToPage(hash, initial || reducedMotion ? 'instant' : 'smooth');
    }, 30);
  } else if (initial) {
    window.scrollTo(0, 0);
    setActivePage('#top');
  }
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
        <span><strong>${(stats.national || 0) + stats.provincial}</strong> 省保以上</span>
      </div>`;
  }

  const statValues = [
    [stats.total, '座桥入谱'],
    [stats.waterSystems, '条水脉'],
    [(stats.national || 0) + stats.provincial, '处省级以上文保'],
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
  if (level.includes('全国重点')) return 'national';
  if (level.includes('省级')) return 'provincial';
  if (level.includes('市级') || level.includes('县级')) return 'city';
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
  if (group === 'national') return '国保';
  if (group === 'provincial') return '省保';
  if (group === 'city') return (bridge.protection?.level || '').includes('县级') ? '县保' : '市保';
  if (group === 'point') return '文保点';
  return bridge.protection?.level === '已消失' ? '已消失' : (bridge.protection?.level === '文献存名' ? '存名' : '其他');
}

function levelClass(bridge) {
  const group = levelGroup(bridge);
  if (group === 'national') return 'p0';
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
    const aIndex = eraOrder.indexOf(a);
    const bIndex = eraOrder.indexOf(b);
    return (aIndex < 0 ? 99 : aIndex) - (bIndex < 0 ? 99 : bIndex);
  });
  const types = [
    ['arch', '石拱桥'],
    ['beam', '石梁桥'],
    ['other', '其他 / 待考']
  ];
  const levels = [
    ['national', '全国重点文保'],
    ['provincial', '省级文保'],
    ['city', '市级 / 县级文保'],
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
  $('#map-reset').addEventListener('click', () => {
    closeMapLens();
    resetFilters();
  });
}

function resetFilters() {
  state.filters = { q: '', era: 'all', type: 'all', level: 'all' };
  $('#bridge-search').value = '';
  $('#filter-era').value = 'all';
  $('#filter-type').value = 'all';
  $('#filter-level').value = 'all';
  state.selectedCounty = null;
  state.activeMapId = null;
  state.atlasMode = 'index';
  state.timelineEra = 'all';
  state.waterSystemFilter = null;
  applyFilters();
  if (document.body.classList.contains('atlas-active')) setActivePage('#atlas');
  showToast('已回到全部桥谱。');
}

const TIMELINE_ERAS = [
  { name: '元', years: '1271—1368' },
  { name: '明', years: '1368—1644' },
  { name: '清', years: '1644—1912' },
  { name: '民国', years: '1912—1949' },
  { name: '近现代', years: '1949—' },
  { name: '待考', years: '年代待考' },
];

const LENS_META = {
  index: { kicker: 'BRIDGE INDEX', title: '古桥图谱', hint: '' },
  timeline: { kicker: 'CHRONOLOGY', title: '桥的年轮', hint: '点一圈，选一个年代' },
  water: { kicker: 'WATERWAYS', title: '水脉谱', hint: '点一条水脉，和河流一起看' },
  trivia: { kicker: 'FIELD NOTES', title: '冷知识', hint: '点一颗星，读一条冷知识' },
};

const LENS_ERA_COLORS = {
  元: '#d7b37d',
  明: '#9db4a5',
  清: '#e4c58f',
  民国: '#b6a7c0',
  近现代: '#8fb4be',
  待考: '#7d8a83',
};

const LENS_RADII = {
  清: 326,
  待考: 266,
  民国: 208,
  明: 150,
  元: 92,
  近现代: 42,
};

function routeMapPoints(route) {
  return route.points.map(([lng, lat]) => state.projection.project(lng, lat));
}

function pointOnPolyline(points, t) {
  if (!points.length) return [450, 460];
  if (points.length === 1) return points[0];
  const lengths = [];
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const length = Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
    lengths.push(length);
    total += length;
  }
  let target = Math.max(0, Math.min(1, t)) * total;
  for (let index = 0; index < lengths.length; index += 1) {
    if (target <= lengths[index] || index === lengths.length - 1) {
      const start = points[index];
      const end = points[index + 1];
      const fraction = lengths[index] ? target / lengths[index] : 0;
      return [start[0] + (end[0] - start[0]) * fraction, start[1] + (end[1] - start[1]) * fraction];
    }
    target -= lengths[index];
  }
  return points[points.length - 1];
}

function smoothSvgPath(points) {
  if (!points.length) return '';
  let d = `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let index = 1; index < points.length - 1; index += 1) {
    const current = points[index];
    const next = points[index + 1];
    const mx = (current[0] + next[0]) / 2;
    const my = (current[1] + next[1]) / 2;
    d += ` Q${current[0].toFixed(1)} ${current[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` T${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
  return d;
}

function lensTargetsFor(mode) {
  const targets = new Map();
  if (mode === 'timeline') {
    const groups = new Map(TIMELINE_ERAS.map((era) => [era.name, []]));
    state.lensPoints.forEach((point) => {
      const era = point.bridge.era?.dynasty || '待考';
      if (!groups.has(era)) groups.set(era, []);
      groups.get(era).push(point);
    });
    groups.forEach((points, era) => {
      const sorted = points.slice().sort((a, b) => (a.bridge.era?.sortYear || 0) - (b.bridge.era?.sortYear || 0));
      const radius = LENS_RADII[era] || 150;
      sorted.forEach((point, index) => {
        const angle = -Math.PI / 2 + (sorted.length === 1 ? 0 : (index / sorted.length) * Math.PI * 2);
        const jitter = sorted.length > 1 ? Math.sin(index * 2.1) * 2.2 : 0;
        targets.set(point.bridge.id, {
          x: 450 + Math.cos(angle) * (radius + jitter),
          y: 460 + Math.sin(angle) * (radius + jitter),
        });
      });
    });
  } else if (mode === 'water') {
    const routes = new Map(state.waterRoutes.map((route) => [route.system.id, route]));
    state.waterSystems.forEach((system) => {
      const route = routes.get(system.id);
      if (!route) return;
      const points = routeMapPoints(route);
      const bridges = state.lensPoints
        .filter((point) => point.bridge.location?.waterSystem === system.id)
        .sort((a, b) => (a.bridge.era?.sortYear || 0) - (b.bridge.era?.sortYear || 0));
      bridges.forEach((point, index) => {
        const t = bridges.length === 1 ? 0.5 : (index + 0.5) / bridges.length;
        const [x, y] = pointOnPolyline(points, t);
        targets.set(point.bridge.id, { x, y });
      });
    });
  } else if (mode === 'trivia') {
    const golden = 2.399963229728653;
    state.lensPoints.forEach((point, index) => {
      const radius = 56 + 17 * Math.sqrt(index + 1);
      const angle = -Math.PI / 2 + index * golden;
      targets.set(point.bridge.id, {
        x: 450 + Math.cos(angle) * radius * 1.18,
        y: 460 + Math.sin(angle) * radius * 0.8,
      });
    });
  }
  return targets;
}

function lensGraphicsFor(mode, targets) {
  if (mode === 'timeline') {
    return `<g class="lens-rings">${TIMELINE_ERAS.map((era, index) => {
      const color = LENS_ERA_COLORS[era.name];
      return `<circle class="lens-ring" data-era="${escapeAttr(era.name)}" cx="450" cy="460" r="${LENS_RADII[era.name] || 150}" pathLength="1" stroke="${color}" style="--era-color:${color}; animation-delay:${index * 80}ms"></circle>`;
    }).join('')}</g>`;
  }
  if (mode === 'water') {
    const groups = state.waterRoutes.map((route, index) => {
      const points = routeMapPoints(route);
      const d = smoothSvgPath(points);
      const labelAt = points[Math.floor(points.length / 2)];
      return `<g class="lens-water-group" data-system="${escapeAttr(route.system.id)}">
        <path class="lens-water-route" data-system="${escapeAttr(route.system.id)}" d="${d}" pathLength="1" stroke="${escapeAttr(route.color)}" style="--route-color:${escapeAttr(route.color)}; animation-delay:${index * 55}ms"></path>
        <text class="lens-route-label" data-system="${escapeAttr(route.system.id)}" x="${(labelAt[0] + 7).toFixed(1)}" y="${(labelAt[1] - 6).toFixed(1)}" fill="${escapeAttr(route.color)}">${escapeHtml(route.label)}</text>
      </g>`;
    }).join('');
    return `<g class="lens-water-routes">${groups}</g>`;
  }
  if (mode === 'trivia') {
    const withNotes = state.lensPoints.filter((point) => point.bridge.trivia?.length);
    const points = withNotes.map((point) => targets.get(point.bridge.id)).filter(Boolean);
    const d = points.map((point, index) => `${index ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
    return `<path class="lens-star-line" d="${d}" pathLength="1"></path>`;
  }
  return '';
}

function lensDotsMarkup(mode) {
  return state.lensPoints.map((point) => {
    const bridge = point.bridge;
    const position = state.lensPositions.get(bridge.id) || { x: point.x, y: point.y };
    const era = bridge.era?.dynasty || '待考';
    const system = bridge.location?.waterSystem || '';
    const systemInfo = state.waterSystems.find((item) => item.id === system);
    const hasNote = Boolean(bridge.trivia?.length);
    let fill = '#d7b37d';
    let radius = 2.6;
    let extraClass = '';
    if (mode === 'timeline') {
      fill = LENS_ERA_COLORS[era] || '#d7b37d';
    } else if (mode === 'water') {
      fill = systemInfo?.color || '#8b9d90';
      radius = 2.5;
    } else if (mode === 'trivia') {
      fill = hasNote ? '#f0d7a9' : 'rgba(180, 205, 192, .3)';
      radius = hasNote ? 3.3 : 1.7;
      extraClass = hasNote ? ' has-note' : ' is-quiet';
    }
    return `<circle class="lens-dot${extraClass}" data-id="${escapeAttr(bridge.id)}" data-era="${escapeAttr(era)}" data-system="${escapeAttr(system)}" data-note="${hasNote ? '1' : '0'}" cx="0" cy="0" r="${radius}" fill="${fill}" style="transform:translate(${position.x.toFixed(1)}px,${position.y.toFixed(1)}px)"></circle>`;
  }).join('');
}

function animateLensDots(targets) {
  const svg = $('#lens-svg');
  if (!svg) return;
  const dots = $$('.lens-dot', svg);
  dots.forEach((node) => {
    const id = node.dataset.id;
    const target = targets.get(id);
    if (!target) return;
    node.style.transform = `translate(${target.x.toFixed(1)}px,${target.y.toFixed(1)}px)`;
    state.lensPositions.set(id, { ...target });
  });
}

function buildLensVisual(mode, duration = 900) {
  const svg = $('#lens-svg');
  if (!svg) return;
  if (mode === 'index') {
    svg.innerHTML = '';
    return;
  }
  const targets = lensTargetsFor(mode);
  svg.innerHTML = `${lensGraphicsFor(mode, targets)}<g class="lens-dots">${lensDotsMarkup(mode)}</g>`;
  updateLensHighlights();
  if (state.lensBuildTimer) window.clearTimeout(state.lensBuildTimer);
  state.lensBuildTimer = window.setTimeout(() => {
    state.lensBuildTimer = null;
    $$('.lens-ring, .lens-water-route, .lens-star-line', svg).forEach((node) => node.classList.add('is-drawn'));
    animateLensDots(targets);
  }, reducedMotion ? 0 : 34);
}

function updateLensHighlights() {
  const svg = $('#lens-svg');
  const lens = $('#map-lens');
  if (!svg || !lens || lens.hidden) return;
  const mode = state.atlasMode;
  const dots = $$('.lens-dot', svg);
  const rings = $$('.lens-ring', svg);
  const routes = $$('.lens-water-route', svg);
  const labels = $$('.lens-route-label', svg);
  dots.forEach((dot) => dot.classList.remove('is-active', 'is-dim'));
  rings.forEach((ring) => ring.classList.remove('is-active'));
  routes.forEach((route) => route.classList.remove('is-active', 'is-dim'));
  labels.forEach((label) => label.classList.remove('is-active', 'is-dim'));
  if (mode === 'timeline') {
    const selected = state.timelineEra;
    rings.forEach((ring) => ring.classList.toggle('is-active', ring.dataset.era === selected));
    dots.forEach((dot) => {
      const match = selected === 'all' || dot.dataset.era === selected;
      dot.classList.toggle('is-dim', selected !== 'all' && !match);
      dot.classList.toggle('is-active', selected !== 'all' && match);
    });
  } else if (mode === 'water') {
    const selected = state.waterSystemFilter;
    routes.forEach((route) => {
      const match = !selected || route.dataset.system === selected;
      route.classList.toggle('is-active', Boolean(selected) && route.dataset.system === selected);
      route.classList.toggle('is-dim', !match);
    });
    labels.forEach((label) => {
      const match = !selected || label.dataset.system === selected;
      label.classList.toggle('is-active', Boolean(selected) && label.dataset.system === selected);
      label.classList.toggle('is-dim', !match);
    });
    dots.forEach((dot) => {
      const match = !selected || dot.dataset.system === selected;
      dot.classList.toggle('is-dim', !match);
      dot.classList.toggle('is-active', Boolean(selected) && dot.dataset.system === selected);
    });
  } else if (mode === 'trivia') {
    const item = state.triviaItems[state.triviaIndex];
    dots.forEach((dot) => {
      dot.classList.toggle('is-active', Boolean(item) && dot.dataset.id === item.bridge.id);
    });
  }
}

function paneBridgeCard(bridge) {
  const thumb = bridge.image?.src
    ? `<img src="${escapeAttr(bridge.image.src)}" alt="${escapeAttr(bridge.image.alt || bridge.name)}" loading="lazy">`
    : `<span class="pbc-glyph">${miniBridgeGlyph(bridge)}</span>`;
  return `<button class="pane-bridge-card" type="button" data-pane-bridge="${escapeAttr(bridge.id)}">
    <span class="pbc-thumb">${thumb}</span>
    <span class="pbc-copy">
      <strong>${escapeHtml(bridge.name)}</strong>
      <small>${escapeHtml(bridge.county || '')} · ${escapeHtml(bridge.location?.town || '')} · ${escapeHtml(bridge.architecture?.type || '形制待考')}</small>
    </span>
    <span class="pbc-era">${escapeHtml(bridge.era?.dynasty || '待考')}</span>
  </button>`;
}

function renderYearRing(pool) {
  const host = $('#year-ring');
  if (!host) return;
  const colors = {
    元: '#d7b37d',
    明: '#9db4a5',
    清: '#e4c58f',
    民国: '#b6a7c0',
    近现代: '#8fb4be',
    待考: '#7d8a83',
  };
  const rings = TIMELINE_ERAS.map((era, index) => {
    const bridges = pool
      .filter((bridge) => (bridge.era?.dynasty || '待考') === era.name)
      .sort((a, b) => (a.era?.sortYear || 0) - (b.era?.sortYear || 0));
    const radius = 150 - index * 22;
    const count = bridges.length;
    const dots = bridges.map((bridge, bridgeIndex) => {
      const angle = -Math.PI / 2 + (count === 1 ? 0 : (bridgeIndex / count) * Math.PI * 2);
      const x = 180 + Math.cos(angle) * radius;
      const y = 180 + Math.sin(angle) * radius;
      return `<circle class="year-ring-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${count > 36 ? 1.35 : 1.8}" fill="${colors[era.name]}"></circle>`;
    }).join('');
    return `<g class="year-ring-group${state.timelineEra === era.name ? ' is-active' : ''}" data-era="${escapeAttr(era.name)}" tabindex="0" role="button" aria-label="${escapeAttr(era.name)}，${count} 座桥">
      <circle class="year-ring-hit" cx="180" cy="180" r="${radius}" stroke-width="18"></circle>
      <circle class="year-ring-line" cx="180" cy="180" r="${radius}" stroke="${colors[era.name]}"></circle>
      ${dots}
    </g>`;
  }).join('');
  const selected = state.timelineEra === 'all' ? null : TIMELINE_ERAS.find((era) => era.name === state.timelineEra);
  const selectedCount = selected
    ? pool.filter((bridge) => (bridge.era?.dynasty || '待考') === selected.name).length
    : pool.length;
  host.innerHTML = `<svg viewBox="0 0 360 360" role="img" aria-label="按朝代分层的年轮图">
    <circle class="year-ring-paper" cx="180" cy="180" r="160"></circle>
    ${rings}
    <text class="year-ring-center-label" x="180" y="174">${escapeHtml(selected ? selected.name : '全部')}</text>
    <text class="year-ring-center-count" x="180" y="199">${selectedCount} 座</text>
  </svg>`;
}

function renderTimelinePane() {
  const steps = $('#timeline-steps');
  if (!steps) return;
  const pool = state.filtered;
  const counts = new Map(TIMELINE_ERAS.map((era) => [era.name, 0]));
  pool.forEach((bridge) => {
    const dynasty = bridge.era?.dynasty || '待考';
    counts.set(dynasty, (counts.get(dynasty) || 0) + 1);
  });
  steps.innerHTML = [
    `<button class="era-filter ${state.timelineEra === 'all' ? 'is-active' : ''}" type="button" data-era="all"><strong>全部</strong><span>${pool.length} 座</span></button>`,
    ...TIMELINE_ERAS.map((era) => `<button class="era-filter ${state.timelineEra === era.name ? 'is-active' : ''}" type="button" data-era="${escapeAttr(era.name)}"><strong>${escapeHtml(era.name)}</strong><span>${counts.get(era.name) || 0} 座 · ${escapeHtml(era.years)}</span></button>`),
  ].join('');
}

function renderWaterPane() {
  const systemsHost = $('#water-system-list');
  const detail = $('#water-system-detail');
  if (!systemsHost) return;
  const pool = state.filtered;
  const counts = new Map();
  pool.forEach((bridge) => {
    const id = bridge.location?.waterSystem;
    counts.set(id, (counts.get(id) || 0) + 1);
  });
  systemsHost.innerHTML = [
    `<button class="lens-water-pill ${!state.waterSystemFilter ? 'is-active' : ''}" type="button" data-water-system="all" aria-pressed="${!state.waterSystemFilter}" title="全部水脉">
      <i style="--system-color:#8b9d90"></i><span>全部</span><em>${pool.length}</em>
    </button>`,
    ...state.waterSystems.map((system) => {
      const active = state.waterSystemFilter === system.id;
      return `<button class="lens-water-pill ${active ? 'is-active' : ''}" type="button" data-water-system="${escapeAttr(system.id)}" aria-pressed="${active}" title="${escapeAttr(system.name)}">
        <i style="--system-color:${escapeAttr(system.color)}"></i><span>${escapeHtml(waterSystemShortName(system.name))}</span><em>${counts.get(system.id) || 0}</em>
      </button>`;
    }),
  ].join('');
  const selected = state.waterSystems.find((system) => system.id === state.waterSystemFilter);
  if (detail) {
    detail.innerHTML = selected
      ? `<p class="water-detail-kicker">WATER SYSTEM / ${selected.bridgeCount || 0} BRIDGES</p>
         <h4>${escapeHtml(selected.name)}</h4>
         <p class="water-detail-sub">${escapeHtml(selected.subtitle || '')}</p>
         <p class="water-detail-desc">${escapeHtml(selected.description || '')}</p>`
      : '<p class="water-detail-empty">点一条水脉，看它串起哪些桥；地图会同步只留下这一条水脉。</p>';
  }
}

function renderTriviaPane() {
  const host = $('#trivia-active-card');
  if (!host) return;
  if (!state.triviaItems.length) {
    host.innerHTML = '<p class="water-detail-empty">还没有冷知识条目。</p>';
    return;
  }
  state.triviaIndex = ((state.triviaIndex % state.triviaItems.length) + state.triviaItems.length) % state.triviaItems.length;
  const item = state.triviaItems[state.triviaIndex];
  host.innerHTML = `<p class="lens-trivia-kicker">FIELD NOTE ${String(state.triviaIndex + 1).padStart(2, '0')} / ${state.triviaItems.length} · ${escapeHtml(item.bridge.county || '')} · ${escapeHtml(item.bridge.name)}</p>
    <blockquote>${escapeHtml(item.text)}</blockquote>
    <button class="lens-trivia-jump" type="button" data-lens-bridge="${escapeAttr(item.bridge.id)}">看这座桥 ↗</button>`;
}

function renderLensChips() {
  const strip = $('#lens-chip-strip');
  if (!strip) return;
  let bridges = [];
  if (state.atlasMode === 'timeline' && state.timelineEra !== 'all') {
    bridges = state.filtered.filter((bridge) => (bridge.era?.dynasty || '待考') === state.timelineEra);
  } else if (state.atlasMode === 'water' && state.waterSystemFilter) {
    bridges = state.filtered.filter((bridge) => bridge.location?.waterSystem === state.waterSystemFilter);
  }
  if (!bridges.length) {
    strip.hidden = true;
    strip.innerHTML = '';
    return;
  }
  const order = ['元', '明', '清', '民国', '近现代', '待考'];
  bridges = bridges.slice().sort((a, b) => {
    const da = order.indexOf(a.era?.dynasty || '待考');
    const db = order.indexOf(b.era?.dynasty || '待考');
    if (da !== db) return (da < 0 ? 99 : da) - (db < 0 ? 99 : db);
    return (a.era?.sortYear || 0) - (b.era?.sortYear || 0);
  });
  strip.hidden = false;
  strip.innerHTML = bridges.map((bridge) => `<button class="lens-chip" type="button" data-lens-bridge="${escapeAttr(bridge.id)}">
    <span>${escapeHtml(bridge.name)}</span><small>${escapeHtml(bridge.county || '')}</small>
  </button>`).join('');
}

function updateAtlasModeView() {
  const meta = LENS_META[state.atlasMode] || LENS_META.index;
  const isIndex = state.atlasMode === 'index';
  const lens = $('#map-lens');
  if ($('#map-lens-kicker')) $('#map-lens-kicker').textContent = meta.kicker;
  if ($('#map-lens-title-text')) $('#map-lens-title-text').textContent = meta.title;
  if ($('#lens-hud-kicker')) $('#lens-hud-kicker').textContent = meta.kicker;
  if ($('#lens-hud-title')) $('#lens-hud-title').textContent = meta.title;
  if ($('#lens-hud-hint')) $('#lens-hud-hint').textContent = meta.hint || '';
  if ($('#result-count')) $('#result-count').hidden = !isIndex;
  if (lens) lens.dataset.mode = state.atlasMode;
  if ($('#lens-hud')) $('#lens-hud').hidden = isIndex;
  if ($('#map-lens-card')) $('#map-lens-card').hidden = !isIndex;
  if ($('#lens-svg')) $('#lens-svg').hidden = isIndex;
  $$('[data-lens-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.lensPanel !== state.atlasMode;
  });
  $$('.map-lens-button').forEach((button) => {
    const active = button.dataset.lens === state.atlasMode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $$('.atlas-pane').forEach((pane) => {
    const active = pane.dataset.atlasPane === state.atlasMode;
    pane.classList.toggle('is-active', active);
    pane.hidden = !active;
  });
}

function renderAtlasModes() {
  renderTimelinePane();
  renderWaterPane();
  renderTriviaPane();
  renderLensChips();
  updateAtlasModeView();
  updateLensHighlights();
}

function setAtlasMode(mode, options = {}) {
  if (!['index', 'timeline', 'water', 'trivia'].includes(mode)) return;
  state.atlasMode = mode;
  if (mode !== 'timeline') state.timelineEra = 'all';
  if (mode !== 'water') state.waterSystemFilter = null;
  if (mode === 'water' && options.waterSystemId) state.waterSystemFilter = options.waterSystemId;
  closeMapPopover();
  closeMapInspector();
  renderAtlasModes();
  renderMap();
  if (window.location.hash === '#atlas' || document.body.classList.contains('atlas-active')) {
    setActivePage('#atlas');
  }
}

function openMapLens(mode, options = {}) {
  if (!LENS_META[mode]) return;
  const lens = $('#map-lens');
  if (!lens) return;
  const wasOpen = !lens.hidden;
  const previousMode = state.atlasMode;
  const fromMap = !wasOpen || previousMode === 'index';
  if (state.lensExitTimer) window.clearTimeout(state.lensExitTimer);
  if (state.lensBuildTimer) window.clearTimeout(state.lensBuildTimer);
  state.lensExitTimer = null;
  state.lensBuildTimer = null;
  setAtlasMode(mode, options);
  lens.hidden = false;
  lens.dataset.mode = mode;
  document.body.dataset.lens = mode;
  if (mode === 'index') {
    state.lensMode = 'index';
    const svg = $('#lens-svg');
    if (svg) svg.innerHTML = '';
  } else {
    if (fromMap || !state.lensPositions.size) {
      state.lensPositions = new Map(state.lensPoints.map((point) => [point.bridge.id, { x: point.x, y: point.y }]));
    }
    state.lensMode = mode;
    buildLensVisual(mode, 1000);
  }
  updateAtlasModeView();
  renderLensChips();
  const focusTarget = mode === 'index' ? $('#map-lens-close') : $('#lens-hud .lens-close');
  window.setTimeout(() => focusTarget?.focus({ preventScroll: true }), 80);
}

function previewBridgeOnMap(bridge) {
  if (!bridge) return;
  closeMapLens(true);
  if (bridge.location?.lat == null || bridge.location?.lng == null) {
    showToast('这座桥暂无可靠坐标，已打开桥志。');
    window.location.hash = `#bridge/${encodeURIComponent(bridge.id)}`;
    return;
  }
  state.selectedCounty = countyNameOf(bridge);
  closeMapPopover();
  closeMapInspector();
  state.selectedMapId = bridge.id;
  renderMap({ animate: true });
  openBridgeInspector(bridge);
  focusMapOnBridge(bridge);
  selectMapBridge(bridge.id);
}

function selectTimelineEra(era) {
  state.timelineEra = era || 'all';
  closeMapPopover();
  closeMapInspector();
  renderTimelinePane();
  renderLensChips();
  renderMap();
  updateLensHighlights();
}

function selectWaterSystem(id) {
  state.waterSystemFilter = id === 'all' || !id ? null : id;
  closeMapPopover();
  closeMapInspector();
  renderWaterPane();
  renderLensChips();
  renderMap();
  updateLensHighlights();
}

function randomTriviaCard() {
  if ($('#map-lens')?.hidden) openMapLens('trivia');
  if (!state.triviaItems.length) return;
  state.triviaIndex = Math.floor(Math.random() * state.triviaItems.length);
  renderTriviaPane();
  updateLensHighlights();
  showToast('从桥志里抽出一条冷知识。');
}

function stepTrivia(delta) {
  if (!state.triviaItems.length) return;
  state.triviaIndex = ((state.triviaIndex + delta) % state.triviaItems.length + state.triviaItems.length) % state.triviaItems.length;
  renderTriviaPane();
  updateLensHighlights();
}

function selectTriviaByBridge(bridgeId) {
  const index = state.triviaItems.findIndex((item) => item.bridge.id === bridgeId);
  if (index < 0) return;
  state.triviaIndex = index;
  renderTriviaPane();
  updateLensHighlights();
}

function setupAtlasModes() {
  $$('.map-lens-button').forEach((button) => {
    button.addEventListener('click', () => openMapLens(button.dataset.lens));
  });
  $$('[data-lens-close]').forEach((button) => {
    button.addEventListener('click', () => closeMapLens());
  });
  $('#map-lens-close')?.addEventListener('click', () => closeMapLens());
  $('#timeline-steps')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-era]');
    if (button) selectTimelineEra(button.dataset.era);
  });
  $('#water-system-list')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-water-system]');
    if (!button) return;
    selectWaterSystem(button.dataset.waterSystem);
  });
  $('#bridge-list')?.addEventListener('click', (event) => {
    if (event.target.closest('a[href^="#bridge/"]')) closeMapLens();
  });
  $('#lens-svg')?.addEventListener('click', (event) => {
    const dot = event.target.closest('.lens-dot');
    if (!dot?.dataset.id) return;
    if (state.atlasMode === 'trivia') {
      selectTriviaByBridge(dot.dataset.id);
    } else {
      previewBridgeOnMap(state.bridgeById.get(dot.dataset.id));
    }
  });
  $('#lens-chip-strip')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-lens-bridge]');
    if (button) previewBridgeOnMap(state.bridgeById.get(button.dataset.lensBridge));
  });
  $('#lens-hud')?.addEventListener('click', (event) => {
    const button = event.target.closest('[data-lens-bridge]');
    if (button) previewBridgeOnMap(state.bridgeById.get(button.dataset.lensBridge));
  });
  $('#trivia-prev')?.addEventListener('click', () => stepTrivia(-1));
  $('#trivia-next')?.addEventListener('click', () => stepTrivia(1));
  $('#trivia-random')?.addEventListener('click', randomTriviaCard);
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
  const query = state.filters.q.trim();
  if (renderMapToo && query && state.filtered.length) {
    const counties = new Set(state.filtered.map(countyNameOf).filter(Boolean));
    const hasMapped = state.filtered.some((bridge) => bridge.mapVisible && bridge.location?.lat != null);
    if (hasMapped && counties.size === 1) state.selectedCounty = [...counties][0];
  }
  renderBridgeList();
  renderAtlasModes();
  if (renderMapToo) {
    closeMapPopover();
    closeMapInspector();
    renderMap();
  }
  const count = state.filtered.length;
  $('#result-count').textContent = count;
  $('#list-foot-count').textContent = count;
  updateSearchFeedback(count);
  if (state.filters.q.trim()) $('#map-empty').hidden = true;
  if (renderMapToo && query && count === 1) {
    const bridge = state.filtered[0];
    if (bridge.mapVisible && bridge.location?.lat != null && bridge.location?.lng != null) {
      window.setTimeout(() => {
        if (state.filters.q.trim() === query) focusMapOnBridge(bridge);
      }, 180);
    }
  }
}

function updateSearchFeedback(count) {
  const feedback = $('#search-feedback');
  if (!feedback) return;
  const query = state.filters.q.trim();
  if (!query) {
    feedback.hidden = true;
    feedback.textContent = '';
    return;
  }
  const mapped = state.filtered.filter((bridge) => bridge.mapVisible && bridge.location?.lat != null).length;
  feedback.hidden = false;
  feedback.classList.toggle('is-empty', count === 0);
  if (count === 0) {
    feedback.textContent = `没有找到“${query}”相关古桥，试试“太平桥”或“南河头”`;
    return;
  }
  const names = state.filtered.slice(0, 3).map((bridge) => bridge.name).join('、');
  const suffix = count > 3 ? ' 等' : '';
  feedback.textContent = `找到 ${count} 座相关古桥${mapped < count ? '（部分未落图）' : ''}：${names}${suffix}`;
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
    const hasPhoto = Boolean(bridge.image?.src);
    return `
      <a class="bridge-row" href="#bridge/${encodeURIComponent(bridge.id)}" data-bridge-id="${bridge.id}" role="listitem">
        <span class="row-no">${String(index + 1).padStart(2, '0')}</span>
        <span class="row-main">
          <h4>${escapeHtml(bridge.name)}${mapped ? '' : '<span class="row-badge unmapped" title="暂无可靠坐标，未落图">未落图</span>'}${hasPhoto ? '' : '<span class="row-badge no-photo" title="暂无可靠实景照片，使用桥影示意">无实景</span>'}</h4>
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
  { name: '新埭塘', system: 'xindai', points: [[121.040, 30.855], [121.060, 30.820], [121.085, 30.785], [121.115, 30.760]] },
  { name: '山塘', system: 'shantang', points: [[121.130, 30.792], [121.175, 30.784], [121.225, 30.772]] },
  { name: '广陈塘', system: null, points: [[121.120, 30.790], [121.145, 30.762], [121.174, 30.735], [121.215, 30.710]] },
  { name: '平湖塘', system: 'fuzhen', points: [[120.960, 30.705], [121.000, 30.700], [121.040, 30.700], [121.080, 30.690], [121.120, 30.676]] },
  { name: '东湖', system: 'donghu', points: [[121.020, 30.720], [121.040, 30.706], [121.055, 30.695], [121.060, 30.680]] },
  { name: '曹桥港', system: 'caoqiao', points: [[120.955, 30.690], [120.985, 30.675], [121.015, 30.662], [121.045, 30.655]] },
  { name: '独山塘', system: 'dushan', points: [[121.075, 30.742], [121.089, 30.702], [121.097, 30.658], [121.113, 30.608], [121.150, 30.548]] },
  { name: '乍浦塘', system: null, points: [[121.050, 30.700], [121.095, 30.672], [121.125, 30.632], [121.160, 30.595]] }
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

function waterSystemShortName(name) {
  return String(name || '').split(/[—/]/)[0].replace('水系', '').trim();
}

function generatedWaterRoute(bridges) {
  const coords = bridges
    .filter((bridge) => bridge.location?.lng != null && bridge.location?.lat != null)
    .map((bridge) => [bridge.location.lng, bridge.location.lat]);
  if (!coords.length) return [];
  if (coords.length === 1) {
    const [lng, lat] = coords[0];
    return [[lng - 0.012, lat + 0.004], [lng + 0.012, lat - 0.004]];
  }
  const meanX = coords.reduce((sum, point) => sum + point[0], 0) / coords.length;
  const meanY = coords.reduce((sum, point) => sum + point[1], 0) / coords.length;
  let covXX = 0;
  let covYY = 0;
  let covXY = 0;
  coords.forEach(([x, y]) => {
    const dx = x - meanX;
    const dy = y - meanY;
    covXX += dx * dx;
    covYY += dy * dy;
    covXY += dx * dy;
  });
  const angle = 0.5 * Math.atan2(2 * covXY, covXX - covYY);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const sorted = coords.slice().sort((a, b) => (
    (a[0] - meanX) * ux + (a[1] - meanY) * uy
    - ((b[0] - meanX) * ux + (b[1] - meanY) * uy)
  ));
  const count = Math.min(8, Math.max(3, Math.round(sorted.length / 4) + 2));
  return Array.from({ length: count }, (_, index) => (
    sorted[Math.round((index * (sorted.length - 1)) / (count - 1))]
  ));
}

function buildWaterRoutes() {
  const manual = new Map(MAP_RIVERS.filter((river) => river.system).map((river) => [river.system, river]));
  return state.waterSystems.map((system) => {
    const bridges = state.bridges.filter((bridge) => bridge.location?.waterSystem === system.id);
    const manualRoute = manual.get(system.id);
    return {
      system,
      label: waterSystemShortName(system.name),
      color: system.color || '#8b9d90',
      points: manualRoute ? manualRoute.points : generatedWaterRoute(bridges),
      bridges,
      manual: Boolean(manualRoute),
    };
  }).filter((route) => route.points.length > 1);
}

function drawRivers(project) {
  return state.waterRoutes.map((route) => {
    const points = route.points.map(([lng, lat]) => project(lng, lat));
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
    return `<g class="map-river-group" data-water-system="${escapeAttr(route.system.id)}" tabindex="0" role="button" aria-label="${escapeAttr(route.system.name)}，打开水脉谱">
      <path class="map-river" d="${d}" style="stroke:${escapeAttr(route.color)}"></path><path class="map-river-flow" d="${d}"></path>
      <text class="map-river-label" x="${labelAt[0] + 7}" y="${labelAt[1] - 5}">${escapeHtml(route.label)}</text>
    </g>`;
  }).join('');
}

const FULL_MAP_VIEW = { x: 0, y: 0, w: 900, h: 920 };

function clampMapView(cx, cy, width) {
  const w = Math.max(900 / 4.2, Math.min(900, width));
  const h = (w * 920) / 900;
  const x = Math.min(Math.max(0, cx - w / 2), 900 - w);
  const y = Math.min(Math.max(0, cy - h / 2), 920 - h);
  return { x, y, w, h };
}

function applyMapView(view) {
  const svg = $('#bridge-map');
  if (!svg) return;
  state.mapView = view;
  svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.w} ${view.h}`);
  const level = $('#map-zoom-level');
  if (level) level.textContent = `${(900 / view.w).toFixed(1)}×`;
}

function animateMapView(target, duration = 700) {
  const svg = $('#bridge-map');
  if (!svg) return;
  if (reducedMotion || duration <= 0) {
    if (state.mapRaf) window.cancelAnimationFrame(state.mapRaf);
    state.mapRaf = null;
    applyMapView(target);
    return;
  }
  if (state.mapRaf) window.cancelAnimationFrame(state.mapRaf);
  const start = { ...state.mapView };
  const started = performance.now();
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const frame = (now) => {
    const t = Math.min(1, (now - started) / duration);
    const e = ease(t);
    applyMapView({
      x: start.x + (target.x - start.x) * e,
      y: start.y + (target.y - start.y) * e,
      w: start.w + (target.w - start.w) * e,
      h: start.h + (target.h - start.h) * e
    });
    if (t < 1) state.mapRaf = window.requestAnimationFrame(frame);
    else state.mapRaf = null;
  };
  state.mapRaf = window.requestAnimationFrame(frame);
}

function zoomMap(factor) {
  const current = state.mapView;
  const cx = current.x + current.w / 2;
  const cy = current.y + current.h / 2;
  animateMapView(clampMapView(cx, cy, current.w * factor), 480);
}

function focusMapOnPoint(x, y, zoom = 2.2) {
  animateMapView(clampMapView(x, y, 900 / zoom), 760);
}

function resetMapView(animate = true) {
  animateMapView({ ...FULL_MAP_VIEW }, animate ? 620 : 0);
}

function countyNameOf(bridge) {
  return bridge.county || bridge.location?.county || '';
}

function countyFeatures() {
  return state.geometry?.features || [];
}

function findCountyFeature(name) {
  return countyFeatures().find((feature) => feature.properties?.name === name);
}

function projectedBounds(geometry, project) {
  const xs = [];
  const ys = [];
  const walk = (node) => {
    if (!Array.isArray(node)) return;
    if (node.length >= 2 && typeof node[0] === 'number' && typeof node[1] === 'number') {
      const [x, y] = project(node[0], node[1]);
      xs.push(x);
      ys.push(y);
      return;
    }
    node.forEach(walk);
  };
  walk(geometry?.coordinates);
  if (!xs.length) return null;
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

function countyView(feature) {
  const bounds = projectedBounds(feature.geometry, state.projection.project);
  if (!bounds) return { ...FULL_MAP_VIEW };
  const spanW = Math.max(1, bounds.maxX - bounds.minX);
  const spanH = Math.max(1, bounds.maxY - bounds.minY);
  const aspect = 900 / 920;
  const pad = 44;
  let width = Math.max(spanW + pad * 2, (spanH + pad * 2) * aspect);
  width = Math.min(900, Math.max(900 / 3.2, width));
  return clampMapView((bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2, width);
}

function countyCenter(feature) {
  const center = feature.properties?.centroid || feature.properties?.center;
  if (Array.isArray(center) && center.length >= 2) return state.projection.project(center[0], center[1]);
  const bounds = projectedBounds(feature.geometry, state.projection.project);
  if (!bounds) return [450, 460];
  return [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
}

function countyMarker(feature, count) {
  const name = feature.properties?.name || '';
  const [x, y] = countyCenter(feature);
  return `<g class="map-county-marker" data-county="${escapeAttr(name)}" transform="translate(${x} ${y})"
      tabindex="0" role="button" aria-label="${escapeAttr(name)}，${count} 个落图桥点，点击进入">
    <circle class="county-hit" r="37"></circle>
    <circle class="county-halo" r="26"></circle>
    <circle class="county-core" r="18"></circle>
    <g class="county-bridge-icon" transform="translate(-10 -16) scale(.22)">
      ${miniBridgeGlyph({ architecture: { type: '石拱桥', arches: 1 } })}
    </g>
    <text class="county-count" y="10">${count}</text>
    <text class="county-name" y="41">${escapeHtml(name)}</text>
  </g>`;
}

function updateMapScope() {
  const title = $('#map-scope-title');
  const note = $('#map-scope-note');
  const back = $('#map-county-back');
  if (title) title.textContent = state.selectedCounty ? `${state.selectedCounty}古桥` : '嘉兴市域古桥分布';
  if (note) note.textContent = state.selectedCounty ? '点击桥点看桥志' : '点击县市进入';
  if (back) back.hidden = !state.selectedCounty;
  const chip = $('#map-mode-chip');
  if (chip) {
    let label = '';
    if (state.atlasMode === 'timeline') {
      label = `年轮 · ${state.timelineEra === 'all' ? '全部年代' : `${state.timelineEra}代`}`;
    } else if (state.atlasMode === 'water' && state.waterSystemFilter) {
      const system = state.waterSystems.find((item) => item.id === state.waterSystemFilter);
      label = `水脉 · ${system?.name || state.waterSystemFilter}`;
    } else if (state.atlasMode === 'water') {
      label = '水脉 · 全部';
    } else if (state.atlasMode === 'trivia') {
      label = '冷知识 · 点卡片看桥';
    }
    chip.hidden = !label;
    chip.textContent = label;
  }
}

function getMapBridges() {
  let list = state.filtered;
  if (state.atlasMode === 'timeline' && state.timelineEra !== 'all') {
    list = list.filter((bridge) => bridge.era?.dynasty === state.timelineEra);
  }
  if (state.atlasMode === 'water' && state.waterSystemFilter) {
    list = list.filter((bridge) => bridge.location?.waterSystem === state.waterSystemFilter);
  }
  return list;
}

function renderMap(options = {}) {
  const content = $('#map-content');
  if (!content || !state.projection) return;
  const project = state.projection.project;
  const features = countyFeatures();
  const selectedName = state.selectedCounty;
  const selectedFeature = findCountyFeature(selectedName);
  const mapped = getMapBridges().filter(
    (bridge) => bridge.mapVisible && bridge.location?.lat != null && bridge.location?.lng != null
  );
  const visible = selectedFeature
    ? mapped.filter((bridge) => countyNameOf(bridge) === selectedName)
    : [];
  const countyCounts = new Map();
  mapped.forEach((bridge) => {
    const name = countyNameOf(bridge);
    if (name) countyCounts.set(name, (countyCounts.get(name) || 0) + 1);
  });
  const countyPaths = features.map((feature) => {
    const name = feature.properties?.name || '';
    const path = geometryToPath(feature.geometry, project);
    const classes = ['map-county'];
    if (selectedName === name) classes.push('is-selected');
    if (selectedName && selectedName !== name) classes.push('is-muted');
    return `<path class="${classes.join(' ')}" data-county="${escapeAttr(name)}" d="${path}"></path>`;
  }).join('');
  const countyMarks = selectedFeature ? '' : features.map((feature) => {
    const name = feature.properties?.name || '';
    return countyMarker(feature, countyCounts.get(name) || 0);
  }).join('');
  const points = visible.map((bridge) => {
    const [x, y] = project(bridge.location.lng, bridge.location.lat);
    return { bridge, x, y };
  });
  const clusters = clusterPoints(points, 25);
  const markers = clusters.map((cluster) => (
    cluster.items.length === 1
      ? singleMarker(cluster.items[0], cluster.x, cluster.y)
      : clusterMarker(cluster)
  )).join('');
  const float = state.selectedMapId
    ? bridgeFloatMarkup(state.bridgeById.get(state.selectedMapId), selectedFeature)
    : '';
  content.innerHTML = `
    ${countyPaths}
    ${drawRivers(project)}
    ${countyMarks}
    ${markers}
    ${float}
    <text class="map-note" x="26" y="890">JIAXING / SCHEMATIC MAP · NOT FOR NAVIGATION</text>
  `;
  const searching = Boolean(state.filters.q.trim());
  if (searching) {
    $$('#map-content .map-marker, #map-content .map-cluster').forEach((node) => node.classList.add('is-search-hit'));
  }
  const empty = $('#map-empty');
  if (empty) {
    empty.hidden = !selectedFeature || searching || visible.length > 0;
    empty.textContent = selectedFeature
      ? '这个县市当前没有落图桥点'
      : '先点一个县市进入';
  }
  updateMapScope();
  if (state.mapRaf) window.cancelAnimationFrame(state.mapRaf);
  state.mapRaf = null;
  const target = selectedFeature ? countyView(selectedFeature) : { ...FULL_MAP_VIEW };
  if (options.animate) animateMapView(target, 660);
  else applyMapView(target);
}

function renderMapLiterature() {
  const host = $('#map-literature');
  if (!host) return;
  const picks = [];
  const add = (item) => {
    if (!item?.text || item.text.length < 6 || item.text.length > 50) return;
    if (picks.some((entry) => entry.text === item.text)) return;
    picks.push(item);
  };

  for (const bridge of state.bridges) {
    const couplet = (bridge.couplets || []).find((item) => item.text && item.text.length <= 68);
    if (couplet) {
      add({ type: '桥联', text: couplet.text, source: `${bridge.name} · 桥联` });
      break;
    }
  }
  for (const bridge of state.bridges) {
    const poem = (bridge.poems || [])[0];
    const line = poem?.lines?.[0];
    if (line) {
      add({ type: '题咏', text: line, source: `${poem.author || ''}《${poem.title || ''}》`.trim() });
      break;
    }
  }
  for (const bridge of state.bridges) {
    if (picks.length >= 6) break;
    const quote = (bridge.quotes || []).find((item) => item.text && item.text.length <= 68);
    if (quote) add({ type: '文献', text: quote.text, source: quote.source || bridge.name });
  }
  if (picks.length < 6) {
    state.bridges.forEach((bridge) => {
      (bridge.quotes || []).forEach((quote) => {
        if (picks.length < 6) add({ type: '文献', text: quote.text, source: quote.source || bridge.name });
      });
    });
  }
  host.innerHTML = picks.slice(0, 6).map((item, index) => `
    <figure class="map-quote map-quote-${index + 1}">
      <blockquote>${escapeHtml(item.text)}</blockquote>
      <figcaption><span>${item.type}</span>${escapeHtml(item.source)}</figcaption>
    </figure>`).join('');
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
  const coreRadius = mobile
    ? (group === 'national' || group === 'provincial' ? 6 : 5)
    : (group === 'national' || group === 'provincial' ? 4 : 3.1);
  const haloRadius = mobile ? 13 : 8;
  return `
    <g class="map-marker ${group === 'national' ? 'national' : group === 'provincial' ? 'provincial' : group === 'city' ? 'city' : 'other'}"
       data-id="${bridge.id}" data-x="${x}" data-y="${y}" transform="translate(${x} ${y})"
       tabindex="0" role="link" aria-label="${escapeAttr(bridge.name)}，${escapeAttr(bridge.era?.label || '')}">
      <circle class="marker-hit" r="18"></circle>
      <circle class="marker-halo" r="${haloRadius}"></circle>
      <circle class="marker-ripple ripple-1" r="${haloRadius}"></circle>
      <circle class="marker-ripple ripple-2" r="${haloRadius}"></circle>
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

function miniBridgeGlyph(bridge) {
  const type = bridge?.architecture?.type || '';
  const group = typeGroup(bridge || {});
  const spans = Math.max(1, Math.min(5, Number(bridge?.architecture?.arches) || 1));
  let lines = '';
  let deckTop = 34;
  if (group === 'beam') {
    lines += `<path class="glyph-line" pathLength="1" d="M6 37 H114" />`;
    lines += `<path class="glyph-line" pathLength="1" d="M8 37 V53" />`;
    lines += `<path class="glyph-line" pathLength="1" d="M112 37 V53" />`;
    const pierCount = Math.max(0, spans - 1);
    for (let i = 1; i <= pierCount; i += 1) {
      const x = 6 + (108 * i) / spans;
      lines += `<path class="glyph-line" pathLength="1" d="M${x.toFixed(1)} 37 V53" />`;
    }
  } else {
    deckTop = spans === 1 ? 5 : 18;
    lines += `<path class="glyph-line" pathLength="1" d="M6 36 Q60 ${deckTop} 114 36" />`;
    const cell = 102 / spans;
    for (let i = 0; i < spans; i += 1) {
      const cx = 9 + cell * (i + 0.5);
      const rx = Math.min(spans === 1 ? 31 : 15, cell * 0.36);
      const top = spans === 1 ? 18 : 31;
      lines += `<path class="glyph-line" pathLength="1" d="M${(cx - rx).toFixed(1)} 52 C${(cx - rx).toFixed(1)} ${top} ${(cx - rx * 0.42).toFixed(1)} ${top} ${cx.toFixed(1)} ${top} C${(cx + rx * 0.42).toFixed(1)} ${top} ${(cx + rx).toFixed(1)} ${top} ${(cx + rx).toFixed(1)} 52" />`;
      if (i < spans - 1) {
        const px = 9 + cell * (i + 1);
        lines += `<path class="glyph-line" pathLength="1" d="M${px.toFixed(1)} 38 V52" />`;
      }
    }
  }
  return `<g class="bridge-glyph" aria-hidden="true">
    ${lines}
    <path class="glyph-water" d="M2 56 Q14 53 26 56 T50 56 T74 56 T98 56 T118 56" />
  </g>`;
}

function bridgeFloatMarkup(bridge, selectedFeature) {
  if (!bridge || !selectedFeature || countyNameOf(bridge) !== selectedFeature.properties?.name) return '';
  if (bridge.location?.lat == null || bridge.location?.lng == null) return '';
  const [x, y] = state.projection.project(bridge.location.lng, bridge.location.lat);
  const cardW = 136;
  const cardH = 68;
  const placeLeft = x > 690;
  const dx = placeLeft ? -cardW - 18 : 18;
  const dy = y < 120 ? 16 : -cardH - 14;
  const clipId = `floatClip-${bridge.id}`;
  const photo = bridge.image?.src
    ? `<g clip-path="url(#${clipId})">
        <image href="${escapeAttr(bridge.image.src)}" x="6" y="6" width="42" height="42" preserveAspectRatio="xMidYMid slice"></image>
      </g>`
    : `<rect class="float-photo-bg" x="6" y="6" width="42" height="42" rx="4"></rect>
       <g transform="translate(8 9) scale(.32)">${miniBridgeGlyph(bridge)}</g>`;
  const clip = bridge.image?.src
    ? `<defs><clipPath id="${clipId}"><rect x="6" y="6" width="42" height="42" rx="4"></rect></clipPath></defs>`
    : '';
  return `<g class="bridge-float" data-float-id="${escapeAttr(bridge.id)}" transform="translate(${x + dx} ${y + dy})">
    ${clip}
    <rect class="float-card" width="${cardW}" height="${cardH}" rx="10"></rect>
    ${photo}
    <g class="float-photo-frame" transform="translate(6 6)"><rect x="0" y="0" width="42" height="42" rx="4" fill="none" stroke="rgba(242,238,228,.18)" stroke-width=".6"></rect></g>
    <g class="float-glyph" transform="translate(53 7) scale(.42)">${miniBridgeGlyph(bridge)}</g>
    <text class="float-name" x="53" y="47">${escapeHtml(bridge.name)}</text>
    <text class="float-meta" x="53" y="59">${escapeHtml(bridge.architecture?.type || '形制待考')}</text>
  </g>`;
}

function setupMapEvents() {
  const map = $('#bridge-map');
  const stage = $('#map-stage');
  if (!map || !stage) return;

  $('#map-zoom-in')?.addEventListener('click', () => zoomMap(0.78));
  $('#map-zoom-out')?.addEventListener('click', () => zoomMap(1.28));
  $('#map-zoom-reset')?.addEventListener('click', () => {
    closeMapPopover();
    closeMapInspector();
    returnToJiaxing();
  });
  $('#map-county-back')?.addEventListener('click', () => {
    closeMapPopover();
    closeMapInspector();
    returnToJiaxing();
  });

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
      const bridge = state.bridgeById.get(marker.dataset.id);
      if (bridge) {
        openBridgeInspector(bridge);
        focusMapOnBridge(bridge);
        selectMapBridge(bridge.id);
      }
      return;
    }
    const cluster = event.target.closest('.map-cluster');
    if (cluster) {
      showClusterPopover(cluster.dataset.ids.split(',').filter(Boolean));
      focusMapOnPoint(Number(cluster.dataset.x), Number(cluster.dataset.y), 1.55);
      return;
    }
    const river = event.target.closest('.map-river-group');
    if (river) {
      openMapLens('water', { waterSystemId: river.dataset.waterSystem || null });
      return;
    }
    const county = event.target.closest('[data-county]');
    if (county?.dataset.county) {
      selectCounty(county.dataset.county);
    }
  });
  map.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const marker = event.target.closest('.map-marker');
    if (marker?.dataset.id) {
      event.preventDefault();
      const bridge = state.bridgeById.get(marker.dataset.id);
      if (bridge) {
        openBridgeInspector(bridge);
        focusMapOnBridge(bridge);
        selectMapBridge(bridge.id);
      }
      return;
    }
    const cluster = event.target.closest('.map-cluster');
    if (cluster) {
      event.preventDefault();
      showClusterPopover(cluster.dataset.ids.split(',').filter(Boolean));
      return;
    }
    const river = event.target.closest('.map-river-group');
    if (river) {
      event.preventDefault();
      openMapLens('water', { waterSystemId: river.dataset.waterSystem || null });
      return;
    }
    const county = event.target.closest('.map-county-marker');
    if (county?.dataset.county) {
      event.preventDefault();
      selectCounty(county.dataset.county);
    }
  });
  stage.addEventListener('click', (event) => {
    if (event.target.closest('.map-popover-close')) closeMapPopover();
    if (event.target.closest('.map-inspector-close')) closeMapInspector();
    if (event.target.closest('.map-inspector-reset')) {
      closeMapInspector();
      returnToJiaxing();
    }
  });
}

function selectCounty(name) {
  if (!findCountyFeature(name)) return;
  state.selectedCounty = name;
  state.selectedMapId = null;
  closeMapPopover();
  closeMapInspector();
  renderMap({ animate: true });
}

function returnToJiaxing() {
  state.selectedCounty = null;
  state.timelineEra = 'all';
  state.waterSystemFilter = null;
  state.selectedMapId = null;
  closeMapPopover();
  closeMapInspector();
  renderMap({ animate: true });
}

function focusMapOnBridge(bridge) {
  if (bridge.location?.lat == null || bridge.location?.lng == null || !state.projection) return;
  const [x, y] = state.projection.project(bridge.location.lng, bridge.location.lat);
  const zoom = 1.9;
  const shift = Math.min(120, (900 / zoom) * 0.28) * (x > 690 ? -1 : 1);
  focusMapOnPoint(x + shift, y, zoom);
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
  if (state.mapInspector && id && state.mapInspector.dataset.bridgeId !== id) {
    closeMapInspector();
  }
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
  closeMapInspector();
  const stage = $('#map-stage');
  const bridges = ids.map((id) => state.bridgeById.get(id)).filter(Boolean);
  if (!stage || !bridges.length) return;
  const groupNames = [...new Set(bridges.map((bridge) => bridge.group).filter(Boolean))];
  const title = groupNames.length === 1 ? groupNames[0] : `${bridges.length} 座相邻古桥`;
  const photos = bridges.filter((bridge) => bridge.image?.src).slice(0, 3);
  const visualSet = photos.length ? photos : [bridges[0]];
  const popover = document.createElement('div');
  popover.className = 'map-popover map-popover-cluster';
  popover.innerHTML = `
    <button class="map-popover-close" type="button" aria-label="关闭桥群列表">×</button>
    <div class="cluster-visual" style="grid-template-columns:repeat(${visualSet.length}, 1fr)">
      ${visualSet.map((bridge) => `
        <figure class="cluster-photo">
          ${bridge.image?.src
            ? `<img src="${escapeAttr(bridge.image.src)}" alt="${escapeAttr(bridge.image.alt || bridge.name)}" loading="lazy">`
            : bridgeScene(bridge)}
          <figcaption>${escapeHtml(bridge.name)}</figcaption>
        </figure>`).join('')}
      <span class="cluster-photo-count">${photos.length ? `${photos.length} 张实景` : '桥影示意'} · ${bridges.length} 桥</span>
    </div>
    <p class="map-popover-label">BRIDGE CLUSTER</p>
    <h4>${escapeHtml(title)}</h4>
    <div class="map-popover-list">
      ${bridges.map((bridge) => `
        <a class="cluster-item" href="#bridge/${encodeURIComponent(bridge.id)}">
          <span class="cluster-thumb">${bridge.image?.src
            ? `<img src="${escapeAttr(bridge.image.src)}" alt="${escapeAttr(bridge.image.alt || bridge.name)}" loading="lazy">`
            : bridgeScene(bridge)}</span>
          <span class="cluster-item-text">
            <span>${escapeHtml(bridge.name)}</span>
            <small>${escapeHtml(bridge.era?.label || '年代待考')}</small>
          </span>
          <i>↗</i>
        </a>`).join('')}
    </div>`;
  stage.appendChild(popover);
  state.mapPopover = popover;
  const cluster = $$('#map-content .map-cluster').find((node) => node.dataset.ids === ids.join(','));
  cluster?.classList.add('is-open');
  popover.querySelector('.map-popover-close').focus({ preventScroll: true });
}

function closeMapPopover() {
  if (state.mapPopover) {
    state.mapPopover.remove();
    state.mapPopover = null;
  }
  $$('#map-content .map-cluster.is-open').forEach((cluster) => cluster.classList.remove('is-open'));
}

function openBridgeInspector(bridge) {
  const stage = $('#map-stage');
  if (!stage || !bridge) return;
  hideMapTip();
  closeMapPopover();
  closeMapInspector();
  const isImage = Boolean(bridge.image?.src);
  const card = document.createElement('div');
  card.className = 'map-inspector';
  card.setAttribute('role', 'region');
  card.setAttribute('aria-label', `${bridge.name}桥梁预览`);
  card.dataset.bridgeId = bridge.id;
  card.hidden = true;
  card.innerHTML = `
    <button class="map-inspector-close" type="button" aria-label="关闭桥梁预览">×</button>
    <div class="map-inspector-visual">
      ${isImage
        ? `<img src="${escapeAttr(bridge.image.src)}" alt="${escapeAttr(bridge.image.alt || bridge.name)}" loading="lazy">`
        : bridgeScene(bridge)}
      <span class="map-inspector-stamp">${isImage ? 'PHOTO / 实景' : 'SCHEMATIC / 桥影'}</span>
    </div>
    <div class="map-inspector-body">
      <p class="map-inspector-kicker">${escapeHtml(levelShort(bridge))} · ${escapeHtml(bridge.era?.label || '年代待考')}</p>
      <h4>${escapeHtml(bridge.name)}</h4>
      <p class="map-inspector-meta">${escapeHtml(bridge.architecture?.type || '形制待考')} · ${escapeHtml(bridge.location?.waterway || '河道待考')}</p>
      <div class="map-inspector-actions">
        <a href="#bridge/${encodeURIComponent(bridge.id)}">查看桥志 <span>↗</span></a>
        <button type="button" class="map-inspector-reset">回到全图</button>
      </div>
    </div>`;
  stage.appendChild(card);
  state.mapInspector = card;
  window.requestAnimationFrame(() => {
    card.hidden = false;
    card.classList.add('is-visible');
  });
  $('.map-inspector-close', card)?.focus({ preventScroll: true });
}

function closeMapInspector() {
  selectMapBridge(null);
  if (state.mapInspector) {
    state.mapInspector.remove();
    state.mapInspector = null;
  }
}

function selectMapBridge(id) {
  state.selectedMapId = id;
  $$('#map-content .map-marker').forEach((marker) => {
    marker.classList.toggle('is-selected', marker.dataset.id === id);
  });
  const content = $('#map-content');
  if (!content) return;
  content.querySelectorAll('.bridge-float').forEach((node) => node.remove());
  const bridge = id ? state.bridgeById.get(id) : null;
  const feature = bridge ? findCountyFeature(countyNameOf(bridge)) : null;
  if (bridge && feature) {
    content.insertAdjacentHTML('beforeend', bridgeFloatMarkup(bridge, feature));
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
  const rowHeight = Math.max(52, Math.min(72, 640 / state.waterSystems.length));
  const top = 70;
  const height = top + state.waterSystems.length * rowHeight + 24;
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const content = [];
  content.push(`<text class="water-note" x="32" y="37">${state.waterSystems.length} WATER SYSTEMS / 桥—水关系图</text>`);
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
    const systemParts = [];
    systemParts.push(`<path class="water-system-line-glow" d="${d}" stroke="${system.color}"></path>`);
    systemParts.push(`<path class="water-system-line" d="${d}" stroke="${system.color}"></path>`);
    systemParts.push(`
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
      systemParts.push(`
        <a href="#bridge/${encodeURIComponent(bridge.id)}" class="water-bridge ${status}" aria-label="${escapeAttr(bridge.name)}，${escapeAttr(system.name)}">
          <circle class="water-node-halo" cx="${x}" cy="${y}" r="11"></circle>
          <circle class="water-node" cx="${x}" cy="${y}" r="4"></circle>
          <text class="water-label" x="${x}" y="${labelY}" text-anchor="middle">${escapeHtml(bridge.name)}</text>
          <text class="water-year" x="${x}" y="${above ? labelY + 12 : labelY + 12}" text-anchor="middle">${bridge.era?.year || bridge.era?.dynasty || '待考'}</text>
        </a>`);
    });
    content.push(`<g class="water-system" data-system-id="${escapeAttr(system.id)}" data-system-index="${systemIndex}">${systemParts.join('')}</g>`);
  });
  content.push(`<text class="water-note" x="32" y="${height - 16}">SURFACE: 桥点按水脉归类 · 横向为阅读顺序，非实际地理流向 · 点击桥名进入桥志</text>`);
  svg.innerHTML = content.join('');
}

function setupWaterHover() {
  const svg = $('#water-map');
  if (!svg || svg.dataset.hoverBound === 'true') return;
  svg.dataset.hoverBound = 'true';
  const clear = () => $$('#water-map .water-system.is-flowing').forEach((group) => group.classList.remove('is-flowing'));
  const activate = (target) => {
    const bridge = target.closest?.('.water-bridge');
    clear();
    if (bridge) bridge.closest('.water-system')?.classList.add('is-flowing');
  };
  svg.addEventListener('pointerover', (event) => activate(event.target));
  svg.addEventListener('pointerout', (event) => {
    if (event.relatedTarget?.closest?.('.water-bridge')) return;
    clear();
  });
  svg.addEventListener('pointerleave', clear);
  svg.addEventListener('focusin', (event) => activate(event.target));
  svg.addEventListener('focusout', (event) => {
    if (event.relatedTarget?.closest?.('.water-bridge')) return;
    clear();
  });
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
      </aside>
    </div>

    <nav class="detail-pager" aria-label="相邻古桥">
      <a href="#bridge/${encodeURIComponent(prev.id)}"><span>← PREVIOUS</span><strong>${escapeHtml(prev.name)}</strong></a>
      <a href="#bridge/${encodeURIComponent(next.id)}"><span>NEXT →</span><strong>${escapeHtml(next.name)}</strong></a>
    </nav>

    <div class="map-lightbox" id="detail-map-lightbox" hidden>
      <div class="map-lightbox-card" role="dialog" aria-modal="true" aria-labelledby="detail-map-title">
        <button class="map-lightbox-close" type="button" data-detail-map-close aria-label="关闭放大的位置图">×</button>
        <div class="map-lightbox-head">
          <span>LOCATION / 位置示意</span>
          <h3 id="detail-map-title">${escapeHtml(bridge.name)} · 位置图</h3>
        </div>
        <div class="map-lightbox-map">${miniMapSVG(bridge, true)}</div>
        <p class="map-lightbox-note">${escapeHtml(bridge.location?.note || '地图为研究示意，非测绘成果。')}</p>
      </div>
    </div>`;
}

function renderTextSection(bridge) {
  const quotes = bridge.quotes || [];
  const couplets = bridge.couplets || [];
  const poems = bridge.poems || [];
  if (!quotes.length && !couplets.length && !poems.length && !bridge.coupletNote) return '';
  return `
    <section class="detail-section">
      <div class="detail-section-head"><span class="ds-index">03</span><h3>文献与题咏</h3><span class="ds-line"></span></div>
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
  return `<div class="mini-location">
    <button class="mini-map-expand" type="button" data-detail-map-expand aria-label="放大${escapeAttr(bridge.name)}位置图">
      <span aria-hidden="true">⤢</span><span>放大</span>
    </button>
    ${miniMapSVG(bridge)}
    <span class="mini-label">${escapeHtml(bridge.location?.town || '')} / SCHEMATIC</span>
  </div>`;
}

function miniMapSVG(bridge, focus = false) {
  if (!state.projection) return '';
  const selectedCounty = countyNameOf(bridge);
  const countyPaths = countyFeatures().map((feature) => {
    const name = feature.properties?.name || '';
    const active = name === selectedCounty;
    return `<path d="${geometryToPath(feature.geometry, state.projection.project)}"
      fill="${active ? 'rgba(215,179,125,.09)' : 'rgba(137,165,151,.045)'}"
      stroke="${active ? 'rgba(232,207,158,.82)' : 'rgba(200,216,204,.3)'}"
      stroke-width="${active ? 1.4 : .8}"></path>`;
  }).join('');
  let point = '';
  let focusX = null;
  let focusY = null;
  if (bridge.location?.lat != null) {
    const [x, y] = state.projection.project(bridge.location.lng, bridge.location.lat);
    focusX = x;
    focusY = y;
    point = `
      <line x1="${x}" y1="${y - 55}" x2="${x}" y2="${y - 13}" stroke="rgba(215,179,125,.7)" stroke-width=".8" stroke-dasharray="2 2"/>
      <circle cx="${x}" cy="${y}" r="11" fill="none" stroke="rgba(215,179,125,.5)"></circle>
      <circle cx="${x}" cy="${y}" r="4" fill="#d7b37d"></circle>
      <text x="${x + 16}" y="${y + 4}" fill="#d7b37d" font-size="9" font-family="serif">${escapeHtml(bridge.name)}</text>`;
  }
  let viewBox = '0 0 900 920';
  if (focus && focusX != null) {
    const zoomW = 480;
    const zoomH = (zoomW * 920) / 900;
    const vx = Math.min(Math.max(0, focusX - zoomW / 2), 900 - zoomW);
    const vy = Math.min(Math.max(0, focusY - zoomH / 2), 920 - zoomH);
    viewBox = `${vx} ${vy} ${zoomW} ${zoomH}`;
  }
  return `<svg viewBox="${viewBox}" role="img" aria-label="${escapeAttr(bridge.name)}位置示意">
    <rect width="900" height="920" fill="#172a27"></rect>
    ${countyPaths}
    ${point}
  </svg>`;
}

function openDetailMap() {
  const modal = $('#detail-map-lightbox');
  if (!modal) return;
  modal.hidden = false;
  document.body.classList.add('map-modal-open');
  window.requestAnimationFrame(() => {
    modal.classList.add('is-open');
    modal.querySelector('.map-lightbox-close')?.focus({ preventScroll: true });
  });
}

function closeDetailMap() {
  const modal = $('#detail-map-lightbox');
  if (!modal) return;
  modal.classList.remove('is-open');
  modal.hidden = true;
  document.body.classList.remove('map-modal-open');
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
  const pierCenters = [];
  for (let i = 1; i < arches; i += 1) {
    pierCenters.push(450 + (i - arches / 2) * 115);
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
        ${pierCenters.map((x) => `<rect x="${x - 8}" y="476" width="16" height="94" fill="${palette[2]}" opacity=".9"></rect>`).join('')}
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
      </g>
      <g fill="${palette[2]}" opacity=".5">
        <path d="M140 618h90l-13 14h-66Z"></path>
        <path d="M180 618l15-25 14 25"></path>
        <path d="M696 608c4-12 13-19 27-23-8 11-12 19-12 31-9 1-15-2-15-8Z"></path>
      </g>
      <g font-family="monospace" fill="${palette[2]}" opacity=".55">
        <text x="32" y="45" font-size="8" letter-spacing="3">${label}</text>
        <text x="32" y="62" font-size="7" letter-spacing="1">${escapeHtml(bridge.location?.waterway || bridge.county || 'JIAXING')}</text>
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
