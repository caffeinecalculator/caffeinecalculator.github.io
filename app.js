'use strict';

/* ---------- Constants ---------- */

const STORE_KEY = 'caffeine.v2';
const LEGACY_KEY = 'caffeineCalculatorData';
const MIN = 60e3;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const KA = 5;            // absorption rate constant per hour, peak roughly 45 min after drinking
const SINGLE_DOSE = 200; // EFSA: single doses up to 200 mg are of no concern for healthy adults
const CUTOFF_DOSE = 100; // "another drink" size used for the cut-off tip

const CATS = [
  { id: 'all', label: 'All' },
  { id: 'recent', label: 'Recent' },
  { id: 'mine', label: 'My drinks', icon: '⭐' },
  { id: 'coffee', label: 'Coffee', icon: '☕' },
  { id: 'tea', label: 'Tea', icon: '🍵' },
  { id: 'energy', label: 'Energy', icon: '⚡' },
  { id: 'soft', label: 'Soft drinks', icon: '🥤' },
  { id: 'other', label: 'Other', icon: '💊' },
];
const ICON = Object.fromEntries(CATS.filter(c => c.icon).map(c => [c.id, c.icon]));

// Typical values. Sources: FSA/NHS guidance, manufacturer nutrition info. Real drinks vary.
const DRINKS = [
  ['coffee', 'Instant coffee', 'Mug', 100],
  ['coffee', 'Filter coffee', 'Mug', 140],
  ['coffee', 'Espresso', 'Single shot', 65],
  ['coffee', 'Double espresso', '2 shots', 130],
  ['coffee', 'Latte or cappuccino', 'Regular, 2 shots', 130],
  ['coffee', 'Flat white', '3 shots', 195],
  ['coffee', 'Americano', 'Regular, 2 shots', 130],
  ['coffee', 'Cold brew', '350 ml', 200],
  ['coffee', 'Decaf coffee', 'Mug', 3],
  ['coffee', 'Starbucks Pike Place', 'Grande, 473 ml', 310],
  ['coffee', 'Starbucks Blonde Roast', 'Grande, 473 ml', 360],
  ['coffee', 'Starbucks Caffè Americano', 'Grande, 473 ml', 225],
  ['coffee', 'Starbucks Caffè Latte', 'Grande, 473 ml', 150],
  ['coffee', 'Starbucks Flat White', 'Grande, 473 ml', 195],
  ['coffee', 'Costa Americano', 'Medium', 277],
  ['coffee', 'Costa Flat White', 'Regular', 185],
  ["coffee", "Dunkin' Coffee", 'Medium, 414 ml', 210],
  ["coffee", "Dunkin' Latte", 'Medium, 414 ml', 166],
  ['tea', 'Tea', 'Mug', 75],
  ['tea', 'Green tea', 'Cup', 30],
  ['tea', 'Matcha', '1 tsp, 2 g', 70],
  ['tea', 'Chai latte', 'Regular', 50],
  ['tea', 'Iced tea', '330 ml', 30],
  ['tea', 'Yerba mate', 'Cup', 80],
  ['energy', 'Red Bull', '250 ml can', 80],
  ['energy', 'Red Bull', '355 ml can', 114],
  ['energy', 'Red Bull', '473 ml can', 151],
  ['energy', 'Monster Energy', '500 ml can', 160],
  ['energy', 'Monster Ultra', '500 ml can', 150],
  ['energy', 'Relentless', '500 ml can', 160],
  ['energy', 'Rockstar', '500 ml can', 160],
  ['energy', 'Celsius', '355 ml can', 200],
  ['energy', 'Prime Energy (US)', '355 ml can', 200],
  ['energy', 'Bang', '473 ml can', 300],
  ['energy', 'Lucozade Energy', '380 ml bottle', 46],
  ['energy', '5-hour Energy', '57 ml shot', 200],
  ['soft', 'Coca-Cola', '330 ml can', 32],
  ['soft', 'Diet Coke', '330 ml can', 42],
  ['soft', 'Coca-Cola Zero', '330 ml can', 32],
  ['soft', 'Pepsi', '330 ml can', 34],
  ['soft', 'Pepsi Max', '330 ml can', 43],
  ['soft', 'Dr Pepper', '330 ml can', 33],
  ['soft', 'Irn-Bru', '330 ml can', 33],
  ['soft', 'Mountain Dew', '355 ml can', 54],
  ['other', 'Caffeine tablet', '50 mg', 50],
  ['other', 'Caffeine tablet', '100 mg', 100],
  ['other', 'Caffeine tablet', '200 mg', 200],
  ['other', 'Pre-workout', '1 scoop (typical)', 200],
  ['other', 'Dark chocolate', '50 g', 25],
  ['other', 'Milk chocolate', '50 g', 10],
  ['other', 'Hot chocolate', 'Mug', 5],
].map(([cat, name, size, mg], i) => ({ id: 'd' + i, cat, name, size, mg }));

const DEFAULT_SETTINGS = { bedtime: '23:00', limit: 400, sleepThr: 50, halfLife: 5, clock: 'auto' };

/* ---------- State ---------- */

let state = load();
const ui = { range: 24, cat: 'all', query: '', editing: null, form: null, undo: null };

function load() {
  const base = { entries: [], mine: [], settings: { ...DEFAULT_SETTINGS } };
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) return sanitise(JSON.parse(raw));
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy) {
      const old = JSON.parse(legacy);
      const entries = (old.drinks || []).map(d => {
        const qty = Number(d.quantity) || 1;
        return { id: uid(), name: String(d.name || 'Drink'), mg: (Number(d.totalCaffeine) || 0) / qty, qty, time: Number(d.time) || Date.now() };
      });
      const settings = { ...DEFAULT_SETTINGS };
      if (/^\d\d:\d\d$/.test(old.sleepTime || '')) settings.bedtime = old.sleepTime;
      const migrated = sanitise({ entries, mine: [], settings });
      localStorage.setItem(STORE_KEY, JSON.stringify(migrated));
      return migrated;
    }
  } catch (e) {
    console.error('Could not read saved data', e);
  }
  return base;
}

function sanitise(d) {
  const num = (v, lo, hi, dflt) => { v = Number(v); return Number.isFinite(v) && v >= lo && v <= hi ? v : dflt; };
  const s = { ...DEFAULT_SETTINGS, ...(d && d.settings) };
  return {
    entries: (Array.isArray(d && d.entries) ? d.entries : [])
      .filter(e => e && Number.isFinite(Number(e.time)))
      .map(e => ({
        id: String(e.id || uid()),
        name: String(e.name || 'Drink').slice(0, 60),
        mg: num(e.mg, 0, 2000, 0),
        qty: num(e.qty, 0.5, 20, 1),
        time: Number(e.time),
        cat: CATS.some(c => c.id === e.cat) ? e.cat : undefined,
      })),
    mine: (Array.isArray(d && d.mine) ? d.mine : [])
      .filter(m => m && m.name)
      .map(m => ({ id: String(m.id || uid()), name: String(m.name).slice(0, 60), mg: num(m.mg, 0, 2000, 0) })),
    settings: {
      bedtime: /^\d\d:\d\d$/.test(s.bedtime) ? s.bedtime : DEFAULT_SETTINGS.bedtime,
      limit: num(s.limit, 25, 2000, 400),
      sleepThr: num(s.sleepThr, 5, 400, 50),
      halfLife: num(s.halfLife, 2, 10, 5),
      clock: ['auto', '12', '24'].includes(s.clock) ? s.clock : 'auto',
    },
  };
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch (e) {
    toast('Could not save. Your browser storage may be full or disabled.');
  }
}

function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

/* ---------- Model ---------- */

function amountAt(e, t) {
  const h = (t - e.time) / HOUR;
  if (h <= 0) return 0;
  const dose = e.mg * e.qty;
  const ke = Math.LN2 / state.settings.halfLife;
  return dose * KA / (KA - ke) * (Math.exp(-ke * h) - Math.exp(-KA * h));
}

function levelAt(t) {
  let sum = 0;
  for (const e of state.entries) if (e.time < t && t - e.time < 7 * DAY) sum += amountAt(e, t);
  return sum;
}

function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
function addDays(t, n) { const d = new Date(t); d.setDate(d.getDate() + n); return d.getTime(); }

function totalBetween(a, b) {
  return state.entries.reduce((s, e) => (e.time >= a && e.time < b ? s + e.mg * e.qty : s), 0);
}

function nextBedtime(now) {
  // The upcoming bedtime, or one that passed under 3 hours ago (still up late).
  const [h, m] = state.settings.bedtime.split(':').map(Number);
  for (let i = -1; i <= 1; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() + i);
    d.setHours(h, m, 0, 0);
    if (d.getTime() >= now - 3 * HOUR) return d.getTime();
  }
  return now;
}

/** Last moment the level is above `thr`, scanning ahead from now. Returns null if never above. */
function lastAbove(thr, from, horizon = 3 * DAY) {
  const step = 5 * MIN;
  let last = null;
  for (let t = from; t <= from + horizon; t += step) if (levelAt(t) > thr) last = t;
  return last;
}

/** Find the peak ahead if the level is still rising. */
function upcomingPeak(now) {
  let best = levelAt(now), bestT = now;
  for (let t = now + 5 * MIN; t <= now + 6 * HOUR; t += 5 * MIN) {
    const v = levelAt(t);
    if (v > best) { best = v; bestT = t; }
  }
  return bestT > now + 5 * MIN && best - levelAt(now) >= 2 ? { t: bestT, v: best } : null;
}

function dailyStatus(total) {
  const l = state.settings.limit;
  return total > l ? 'bad' : total > l * 0.75 ? 'warn' : 'good';
}
function sleepStatus(v) {
  const t = state.settings.sleepThr;
  return v <= t ? 'good' : v <= t * 2 ? 'warn' : 'bad';
}

/* ---------- Formatting ---------- */

function hour12() {
  const c = state.settings.clock;
  if (c === '12') return true;
  if (c === '24') return false;
  return undefined;
}
function fmtTime(t) {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', hour12: hour12() }).format(t);
}
function fmtHourTick(t) {
  const h12 = hour12() ?? new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
  if (h12) {
    const h = new Date(t).getHours();
    return (h % 12 || 12) + (h < 12 ? 'am' : 'pm');
  }
  return String(new Date(t).getHours()).padStart(2, '0') + ':00';
}
function fmtDay(t, now = Date.now()) {
  const d0 = startOfDay(now), d = startOfDay(t);
  if (d === d0) return 'Today';
  if (d === addDays(d0, -1)) return 'Yesterday';
  if (d === addDays(d0, 1)) return 'Tomorrow';
  return new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'short' }).format(t);
}
function fmtWhen(t, now = Date.now()) {
  const day = startOfDay(t) === startOfDay(now) ? '' : fmtDay(t, now) + ', ';
  return day + fmtTime(t);
}
function mg(v) { return Math.round(v).toLocaleString(); }
function fmtQty(q) { return q === 0.5 ? '½' : Number.isInteger(q) ? String(q) : String(q).replace('.5', '½'); }
function toLocalInput(t) {
  const d = new Date(t);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
function fromLocalInput(v) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(v || '');
  if (!m) return NaN;
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime();
}
function iconFor(e) {
  if (e.cat && ICON[e.cat]) return ICON[e.cat];
  const n = e.name.toLowerCase();
  if (/tea|matcha|chai|mate/.test(n)) return ICON.tea;
  if (/bull|monster|energy|relentless|rockstar|celsius|prime|bang|lucozade/.test(n)) return ICON.energy;
  if (/cola|coke|pepsi|pepper|bru|dew|soda/.test(n)) return ICON.soft;
  if (/tablet|pill|pre-workout|chocolate|gum/.test(n)) return ICON.other;
  return ICON.coffee;
}

/* ---------- DOM helpers ---------- */

const $ = s => document.querySelector(s);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}
const SVGNS = 'http://www.w3.org/2000/svg';
function s(tag, attrs = {}, text) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  if (text != null) el.textContent = text;
  return el;
}

/* ---------- Rendering ---------- */

function render() {
  const now = Date.now();
  renderHero(now);
  renderQuick();
  renderChart(now);
  renderLog(now);
  renderHistory(now);
}

function renderHero(now) {
  const st = state.settings;
  const level = levelAt(now);
  $('#nowMg').textContent = mg(level);

  const todayStart = startOfDay(now);
  const today = totalBetween(todayStart, addDays(todayStart, 1));
  $('#todayMg').textContent = mg(today);
  $('#limitMg').textContent = mg(st.limit);
  const bar = $('#todayBar');
  const ds = dailyStatus(today);
  bar.className = 'bar ' + ds;
  bar.firstElementChild.style.width = Math.min(100, (today / st.limit) * 100) + '%';
  bar.setAttribute('aria-valuemax', st.limit);
  bar.setAttribute('aria-valuenow', Math.round(today));

  const bed = nextBedtime(now);
  const bedLevel = levelAt(bed);
  $('#bedLabel').textContent = '(' + (bed < now ? 'was ' : '') + fmtTime(bed) + ')';
  $('#bedMg').textContent = mg(bedLevel);
  const bs = sleepStatus(bedLevel);
  const chip = $('#bedChip');
  chip.className = 'chip ' + bs;
  chip.textContent = state.entries.length ? { good: 'Good', warn: 'High', bad: 'Too high' }[bs] : '';

  const last = lastAbove(st.sleepThr, now);
  $('#clearBy').textContent = last === null
    ? `Below ${st.sleepThr} mg now`
    : `Below ${st.sleepThr} mg from ${fmtWhen(last + 5 * MIN, now).replace(/^(Today|Tomorrow|Yesterday)/, w => w.toLowerCase())}`;

  // Trend line
  const trend = $('#trend');
  if (!state.entries.length) {
    trend.textContent = 'Nothing logged yet. Add a drink to get started.';
  } else {
    const peak = upcomingPeak(now);
    if (peak) trend.textContent = `Rising. Peaks at about ${mg(peak.v)} mg around ${fmtTime(peak.t)}.`;
    else if (level < 1) trend.textContent = 'All clear. No caffeine left in your system.';
    else {
      const halfGone = now + st.halfLife * HOUR;
      trend.textContent = `Falling. About ${mg(levelAt(halfGone))} mg left by ${fmtTime(halfGone)}.`;
    }
  }

  // Tip
  const tip = $('#cutoff');
  tip.className = 'tip';
  if (today > st.limit) {
    tip.classList.add('bad');
    tip.textContent = `You're ${mg(today - st.limit)} mg over your daily limit of ${mg(st.limit)} mg.`;
  } else if (bed < now) {
    tip.textContent = '';
  } else {
    const room = st.sleepThr - bedLevel;
    if (room <= 0) {
      tip.textContent = `You'll still have about ${mg(bedLevel)} mg in you at bedtime. Best to skip any more caffeine today.`;
    } else {
      // Conservative: assume the next drink is absorbed straight away.
      const hoursBefore = room >= CUTOFF_DOSE ? 0 : st.halfLife * Math.log2(CUTOFF_DOSE / room);
      const cutoff = bed - hoursBefore * HOUR;
      if (cutoff <= now) tip.textContent = `Another ${CUTOFF_DOSE} mg drink now would put you over ${st.sleepThr} mg at bedtime.`;
      else if (hoursBefore < 1) tip.textContent = `You've got room for another ${CUTOFF_DOSE} mg drink and still be under ${st.sleepThr} mg at bedtime.`;
      else tip.textContent = `Have your last ${CUTOFF_DOSE} mg drink (about a mug of coffee) by ${fmtTime(cutoff)} to be under ${st.sleepThr} mg at bedtime.`;
    }
  }
  $('#thrLegend').textContent = `Sleep level (${st.sleepThr} mg)`;
}

function recentDrinks(n) {
  const seen = new Set(), out = [];
  for (const e of [...state.entries].sort((a, b) => b.time - a.time)) {
    const key = e.name + '|' + e.mg;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ name: e.name, mg: e.mg, cat: e.cat, size: e.size });
    if (out.length >= n) break;
  }
  return out;
}

function renderQuick() {
  const list = recentDrinks(6);
  $('#quickCard').hidden = !list.length;
  $('#quick').replaceChildren(...list.map(d => h('button', {
    type: 'button',
    'aria-label': `Add ${d.name}, ${mg(d.mg)} mg, now`,
    onclick: () => addEntry({ name: d.name, mg: d.mg, qty: 1, time: Date.now(), cat: d.cat, size: d.size }),
  }, iconFor(d) + ' ', h('span', {}, d.name), h('em', {}, mg(d.mg) + ' mg'))));
}

function renderLog(now) {
  const a = startOfDay(now), b = addDays(a, 1);
  const todays = state.entries.filter(e => e.time >= a && e.time < b).sort((x, y) => y.time - x.time);
  const future = state.entries.filter(e => e.time >= b).sort((x, y) => x.time - y.time);
  const items = [...future, ...todays];
  $('#log').replaceChildren(...items.map(e => logItem(e, now)));
  $('#logEmpty').hidden = items.length > 0;
  $('#logCount').textContent = todays.length ? `${todays.length} drink${todays.length > 1 ? 's' : ''}` : '';
}

function logItem(e, now) {
  const total = e.mg * e.qty;
  const left = levelAt(now) > 0 ? amountAt(e, now) : 0;
  const planned = e.time > now;
  return h('li', {}, h('button', { type: 'button', onclick: () => openForm({ entry: e }), 'aria-label': `Edit ${e.name}` },
    h('span', { class: 'ico', 'aria-hidden': 'true' }, iconFor(e)),
    h('span', { style: 'min-width:0' },
      h('span', { class: 'name' }, (e.qty !== 1 ? fmtQty(e.qty) + ' × ' : '') + e.name),
      h('span', { class: 'meta' }, fmtWhen(e.time, now), planned ? h('span', { class: 'planned' }, 'planned') : null)),
    h('span', { class: 'mg' }, mg(total) + ' mg', !planned && left >= 1 ? h('small', {}, mg(left) + ' left') : null)));
}

function renderHistory(now) {
  const st = state.settings;
  const d0 = startOfDay(now);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const a = addDays(d0, -i), b = addDays(a, 1);
    const entries = state.entries.filter(e => e.time >= a && e.time < b).sort((x, y) => y.time - x.time);
    days.push({ a, total: totalBetween(a, b), entries, today: i === 0 });
  }
  const max = Math.max(st.limit * 1.15, ...days.map(d => d.total));
  const week = $('#week');
  const chartH = 82; // see .week sizing in styles.css
  week.replaceChildren(
    ...days.map(d => h('div', { class: 'day' + (d.today ? ' today' : '') },
      h('span', { class: 'v' }, d.total ? mg(d.total) : ''),
      h('span', {
        class: 'col-bar ' + (d.total ? dailyStatus(d.total) : 'zero'),
        style: `height:${Math.max(3, (d.total / max) * chartH)}px`,
        title: `${fmtDay(d.a, now)}: ${mg(d.total)} mg`,
      }),
      h('span', { class: 'd' }, new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(d.a)))),
    h('div', { class: 'limit', style: `bottom:${22 + (st.limit / max) * chartH}px` }, h('span', {}, mg(st.limit)))
  );
  const logged = days.filter(d => d.total > 0);
  $('#weekAvg').textContent = logged.length ? `avg ${mg(logged.reduce((s, d) => s + d.total, 0) / logged.length)} mg/day` : '';
  const past = days.filter(d => !d.today && d.entries.length).reverse();
  $('#days').replaceChildren(...past.map(d => h('details', {},
    h('summary', {}, h('span', {}, fmtDay(d.a, now)), h('span', { class: 'muted' }, mg(d.total) + ' mg')),
    h('ul', { class: 'log' }, d.entries.map(e => logItem(e, now))))));
}

/* ---------- Chart ---------- */

const chart = { geom: null };

function renderChart(now) {
  const svg = $('#chart');
  const wrap = $('#chartWrap');
  const W = wrap.clientWidth, H = wrap.clientHeight;
  if (!W || !H) return;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const pad = { l: 42, r: 10, t: 22, b: 26 };
  const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
  const span = ui.range * HOUR;
  const before = ui.range === 24 ? 6 * HOUR : 12 * HOUR;
  const start = Math.floor((now - before) / HOUR) * HOUR;
  const end = start + span;
  const st = state.settings;

  const N = Math.min(400, Math.max(120, Math.round(iw / 2)));
  const pts = [];
  let vmax = 0;
  for (let i = 0; i <= N; i++) {
    const t = start + (span * i) / N;
    const v = levelAt(t);
    pts.push([t, v]);
    if (v > vmax) vmax = v;
  }
  const top = Math.max(vmax * 1.15, st.sleepThr * 2, 100);
  const stepY = [25, 50, 100, 200, 250, 500, 1000].find(sz => top / sz <= 5) || 1000;
  const yMax = Math.ceil(top / stepY) * stepY;
  const x = t => pad.l + ((t - start) / span) * iw;
  const y = v => pad.t + ih - (v / yMax) * ih;

  const g = [];
  // Y grid
  for (let v = 0; v <= yMax; v += stepY) {
    g.push(s('line', { class: 'grid', x1: pad.l, x2: W - pad.r, y1: y(v), y2: y(v) }));
    g.push(s('text', { class: 'axis', x: pad.l - 6, y: y(v) + 4, 'text-anchor': 'end' }, String(v)));
  }
  g.push(s('text', { class: 'axis', x: pad.l - 6, y: pad.t - 10, 'text-anchor': 'end' }, 'mg'));
  // X ticks
  const tickEvery = (ui.range === 24 ? 3 : 6) * HOUR;
  const minLabelGap = 44;
  let lastLabelX = -Infinity;
  for (let t = Math.ceil(start / HOUR) * HOUR; t <= end; t += HOUR) {
    const d = new Date(t);
    const isMidnight = d.getHours() === 0;
    if (!isMidnight && d.getHours() % (tickEvery / HOUR) !== 0) continue;
    const xx = x(t);
    if (isMidnight) g.push(s('line', { class: 'grid', x1: xx, x2: xx, y1: pad.t, y2: pad.t + ih }));
    if (xx - lastLabelX < minLabelGap || xx > W - 14) continue;
    const label = isMidnight ? new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(t) : fmtHourTick(t);
    g.push(s('text', { class: 'axis' + (isMidnight ? ' day' : ''), x: xx, y: H - 6, 'text-anchor': 'middle' }, label));
    lastLabelX = xx;
  }
  // Sleep threshold
  g.push(s('line', { class: 'thr', x1: pad.l, x2: W - pad.r, y1: y(st.sleepThr), y2: y(st.sleepThr) }));

  // Area + lines (solid for past, dashed for future)
  const path = arr => arr.map(([t, v], i) => (i ? 'L' : 'M') + x(t).toFixed(1) + ' ' + y(v).toFixed(1)).join('');
  g.push(s('path', { class: 'area', d: path(pts) + `L${x(end)} ${y(0)}L${x(start)} ${y(0)}Z` }));
  const past = pts.filter(([t]) => t <= now);
  const fut = pts.filter(([t]) => t >= now);
  if (past.length) past.push([now, levelAt(now)]);
  if (fut.length) fut.unshift([now, levelAt(now)]);
  if (past.length > 1) g.push(s('path', { class: 'line', d: path(past) }));
  if (fut.length > 1) g.push(s('path', { class: 'line future', d: path(fut) }));

  // Bedtime markers in range
  const [bh, bm] = st.bedtime.split(':').map(Number);
  for (let d = startOfDay(start); d <= end; d = addDays(d, 1)) {
    const b = new Date(d); b.setHours(bh, bm, 0, 0);
    const bt = b.getTime();
    if (bt < start || bt > end) continue;
    const xx = x(bt);
    g.push(s('line', { class: 'bed', x1: xx, x2: xx, y1: pad.t, y2: pad.t + ih }));
    g.push(s('text', { class: 'tag bed', x: xx, y: pad.t - 6, 'text-anchor': 'middle' }, 'Bed'));
  }
  // Now marker
  const nx = x(now);
  g.push(s('line', { class: 'now', x1: nx, x2: nx, y1: pad.t, y2: pad.t + ih }));
  g.push(s('text', { class: 'tag now', x: nx, y: pad.t - 6, 'text-anchor': 'middle' }, 'Now'));

  // Drink markers along the baseline
  for (const e of state.entries) {
    if (e.time < start || e.time > end) continue;
    const c = s('circle', { class: 'marker', cx: x(e.time), cy: y(0), r: 4.5 });
    c.append(s('title', {}, `${e.name}, ${mg(e.mg * e.qty)} mg at ${fmtTime(e.time)}`));
    g.push(c);
  }

  // Cursor
  const cursor = s('line', { class: 'cursor', x1: 0, x2: 0, y1: pad.t, y2: pad.t + ih, visibility: 'hidden' });
  const dot = s('circle', { class: 'cursor-dot', r: 5, cx: 0, cy: 0, visibility: 'hidden' });
  g.push(cursor, dot);

  svg.replaceChildren(...g);
  chart.geom = { start, span, pad, iw, W, x, y, cursor, dot };
  svg.setAttribute('aria-label', `Caffeine level over the ${ui.range} hours from ${fmtWhen(start, now)}. Now ${mg(levelAt(now))} mg, peak ${mg(vmax)} mg.`);
}

function chartPointer(ev) {
  const gm = chart.geom;
  if (!gm) return;
  const rect = $('#chart').getBoundingClientRect();
  const px = ((ev.clientX - rect.left) / rect.width) * gm.W;
  const frac = Math.min(1, Math.max(0, (px - gm.pad.l) / gm.iw));
  const t = gm.start + frac * gm.span;
  const v = levelAt(t);
  const xx = gm.x(t);
  gm.cursor.setAttribute('x1', xx); gm.cursor.setAttribute('x2', xx);
  gm.cursor.setAttribute('visibility', 'visible');
  gm.dot.setAttribute('cx', xx); gm.dot.setAttribute('cy', gm.y(v));
  gm.dot.setAttribute('visibility', 'visible');
  const tip = $('#chartTip');
  tip.hidden = false;
  tip.textContent = `${fmtWhen(t)} · ${mg(v)} mg`;
  const half = tip.offsetWidth / 2;
  const left = (xx / gm.W) * rect.width;
  tip.style.left = Math.min(rect.width - half, Math.max(half, left)) + 'px';
}
function chartLeave() {
  const gm = chart.geom;
  if (!gm) return;
  gm.cursor.setAttribute('visibility', 'hidden');
  gm.dot.setAttribute('visibility', 'hidden');
  $('#chartTip').hidden = true;
}

/* ---------- Entries ---------- */

function addEntry(e, { silent = false } = {}) {
  const entry = { id: uid(), ...e };
  state.entries.push(entry);
  save();
  render();
  if (!silent) {
    const total = entry.mg * entry.qty;
    const warn = total > SINGLE_DOSE ? ` That's more than ${SINGLE_DOSE} mg in one go.` : '';
    toast(`Added ${entry.name} (${mg(total)} mg).${warn}`, () => {
      state.entries = state.entries.filter(x => x.id !== entry.id);
      save(); render();
    });
  }
}

function deleteEntry(id) {
  const idx = state.entries.findIndex(e => e.id === id);
  if (idx < 0) return;
  const [removed] = state.entries.splice(idx, 1);
  save(); render();
  toast(`Deleted ${removed.name}.`, () => { state.entries.push(removed); save(); render(); });
}

/* ---------- Picker ---------- */

function allPickable() {
  const mine = state.mine.map(m => ({ id: 'm:' + m.id, mineId: m.id, cat: 'mine', name: m.name, size: 'My drink', mg: m.mg }));
  return { mine, db: DRINKS };
}

function renderCats() {
  const hasMine = state.mine.length > 0;
  const hasRecent = state.entries.length > 0;
  $('#cats').replaceChildren(...CATS
    .filter(c => (c.id !== 'mine' || hasMine) && (c.id !== 'recent' || hasRecent))
    .map(c => h('button', {
      type: 'button', role: 'tab', 'aria-selected': String(ui.cat === c.id),
      onclick: () => { ui.cat = c.id; renderCats(); renderDrinks(); },
    }, (c.icon ? c.icon + ' ' : '') + c.label)));
}

function renderDrinks() {
  const q = ui.query.trim().toLowerCase();
  const { mine, db } = allPickable();
  let groups;
  const match = d => !q || (d.name + ' ' + d.size).toLowerCase().includes(q);
  if (q) {
    groups = [{ title: null, items: [...mine, ...db].filter(match) }];
  } else if (ui.cat === 'all') {
    groups = [];
    if (mine.length) groups.push({ title: 'My drinks', items: mine });
    for (const c of CATS.filter(c => ICON[c.id] && c.id !== 'mine')) groups.push({ title: c.label, items: db.filter(d => d.cat === c.id) });
  } else if (ui.cat === 'recent') {
    groups = [{ title: null, items: recentDrinks(15).map((d, i) => ({ ...d, id: 'r' + i, size: d.size || 'Recent' })) }];
  } else if (ui.cat === 'mine') {
    groups = [{ title: null, items: mine }];
  } else {
    groups = [{ title: null, items: db.filter(d => d.cat === ui.cat) }];
  }
  const rows = [];
  for (const gr of groups) {
    if (!gr.items.length) continue;
    if (gr.title) rows.push(h('li', { class: 'group-title' }, gr.title));
    for (const d of gr.items) {
      rows.push(h('li', {},
        h('button', { type: 'button', class: 'pick', onclick: () => openForm({ drink: d }) },
          h('span', { class: 'ico', 'aria-hidden': 'true' }, iconFor(d)),
          h('span', { style: 'min-width:0' }, h('span', { class: 'name' }, d.name), h('span', { class: 'size' }, d.size)),
          h('span', { class: 'mg' }, mg(d.mg) + ' mg')),
        d.mineId ? h('button', {
          type: 'button', class: 'icon-btn del', 'aria-label': `Remove ${d.name} from My drinks`,
          onclick: () => {
            state.mine = state.mine.filter(m => m.id !== d.mineId);
            save();
            if (!state.mine.length && ui.cat === 'mine') ui.cat = 'all';
            renderCats(); renderDrinks();
          },
        }, '✕') : null));
    }
  }
  $('#drinks').replaceChildren(...rows);
  $('#drinksEmpty').hidden = rows.length > 0;
}

/* ---------- Entry dialog ---------- */

const dlg = $('#entryDialog');

function openPicker() {
  ui.editing = null;
  ui.query = '';
  $('#search').value = '';
  if (ui.cat === 'mine' && !state.mine.length) ui.cat = 'all';
  showView('pick');
  renderCats();
  renderDrinks();
  openDialog(dlg);
  $('#drinks').scrollTop = 0;
}

function showView(v) {
  $('#pickView').hidden = v !== 'pick';
  $('#formView').hidden = v !== 'form';
  $('#entryBack').hidden = !(v === 'form' && !ui.editing);
}

/** opts: { drink } from the list, { entry } to edit, or { custom: true } */
function openForm(opts) {
  const e = opts.entry;
  const d = opts.drink;
  ui.editing = e || null;
  ui.form = { cat: e ? e.cat : d ? (d.cat === 'mine' ? undefined : d.cat) : undefined, size: d && d.size };
  $('#entryTitle').textContent = e ? 'Edit drink' : 'Add a drink';
  $('#fName').value = e ? e.name : d ? d.name : '';
  $('#fMg').value = e ? round1(e.mg) : d ? d.mg : '';
  setQty(e ? e.qty : 1);
  setTime(e ? e.time : Date.now(), e ? null : 0);
  $('#saveMineRow').hidden = !!e || (d && d.cat === 'mine');
  $('#fSaveMine').checked = !!opts.custom;
  $('#fDelete').hidden = !e;
  $('#fSubmit').textContent = e ? 'Save' : 'Add';
  $('#fError').hidden = true;
  showView('form');
  updateFormTotal();
  if (!dlg.open) openDialog(dlg);
  if (opts.custom) setTimeout(() => $('#fName').focus(), 50);
  else $('#formView').scrollTop = 0;
}

function round1(v) { return Math.round(v * 10) / 10; }

function setQty(q) {
  q = Math.min(20, Math.max(0.5, Math.round(q * 2) / 2));
  $('#fQty').value = q;
  $('#fQty').textContent = fmtQty(q);
  $('#fQty').dataset.q = q;
  $('#qtyMinus').disabled = q <= 0.5;
  updateFormTotal();
}
function getQty() { return Number($('#fQty').dataset.q) || 1; }

function setTime(t, agoChip) {
  $('#fTime').value = toLocalInput(t);
  document.querySelectorAll('#whenChips button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.ago) === agoChip)));
}

function updateFormTotal() {
  const per = Number($('#fMg').value) || 0;
  const total = per * getQty();
  $('#fTotal').textContent = mg(total) + ' mg';
  const warn = $('#fWarn');
  if (total > SINGLE_DOSE) {
    warn.hidden = false;
    warn.textContent = `That's more than ${SINGLE_DOSE} mg in one go, which is above the single-dose guidance for most adults.`;
  } else warn.hidden = true;
}

function submitForm(ev) {
  ev.preventDefault();
  const name = $('#fName').value.trim();
  const per = Number($('#fMg').value);
  const time = fromLocalInput($('#fTime').value);
  const err = $('#fError');
  const fail = (msg, el) => { err.textContent = msg; err.hidden = false; el.focus(); };
  if (!name) return fail('Give the drink a name.', $('#fName'));
  if (!Number.isFinite(per) || per < 0 || per > 2000 || $('#fMg').value === '') return fail('Enter the caffeine in mg (0 to 2000).', $('#fMg'));
  if (!Number.isFinite(time)) return fail('Pick a valid date and time.', $('#fTime'));
  if (time > Date.now() + 2 * DAY) return fail('That time is more than 2 days ahead.', $('#fTime'));
  const qty = getQty();

  if (ui.editing) {
    const e = state.entries.find(x => x.id === ui.editing.id);
    if (e) Object.assign(e, { name, mg: per, qty, time });
    save(); render();
    toast('Saved.');
  } else {
    if ($('#fSaveMine').checked && !$('#saveMineRow').hidden) {
      const existing = state.mine.find(m => m.name.toLowerCase() === name.toLowerCase());
      if (existing) existing.mg = per;
      else state.mine.push({ id: uid(), name, mg: per });
    }
    addEntry({ name, mg: per, qty, time, cat: ui.form.cat, size: ui.form.size });
  }
  closeDialog(dlg);
}

/* ---------- Settings ---------- */

const sdlg = $('#settingsDialog');

function openSettings() {
  const st = state.settings;
  $('#sBed').value = st.bedtime;
  $('#sLimit').value = st.limit;
  $('#sThr').value = st.sleepThr;
  $('#sHl').value = st.halfLife;
  syncSettingsUI();
  openDialog(sdlg);
}

function syncSettingsUI() {
  const st = state.settings;
  $('#hlOut').textContent = (st.halfLife % 1 ? st.halfLife.toFixed(1) : st.halfLife) + ' h';
  document.querySelectorAll('#limitChips button').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.limit) === st.limit)));
  document.querySelectorAll('#clockSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.clock === st.clock)));
}

function updateSetting(key, value) {
  state.settings[key] = value;
  state = sanitise(state);
  save();
  syncSettingsUI();
  render();
}

function exportData() {
  const blob = new Blob([JSON.stringify({ app: 'caffeine-calculator', version: 2, exported: new Date().toISOString(), ...state }, null, 2)], { type: 'application/json' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `caffeine-backup-${toLocalInput(Date.now()).slice(0, 10)}.json` });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || !Array.isArray(data.entries)) throw new Error('bad file');
      const incoming = sanitise(data);
      if (!confirm(`Import ${incoming.entries.length} drinks? This replaces what's on this device.`)) return;
      state = incoming;
      save();
      openSettings();
      render();
      toast('Backup imported.');
    } catch {
      toast("That file doesn't look like a Caffeine Calculator backup.");
    }
  };
  reader.readAsText(file);
}

/* ---------- Dialog + toast helpers ---------- */

function openDialog(d) {
  if (!d.open) d.showModal();
  $('#fab').classList.add('away');
}
function closeDialog(d) {
  if (d.open) d.close();
}
document.querySelectorAll('dialog').forEach(d => {
  d.addEventListener('close', () => {
    if (!document.querySelector('dialog[open]')) $('#fab').classList.remove('away');
  });
  d.addEventListener('click', ev => { if (ev.target === d) d.close(); });
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
});

let toastTimer;
function toast(msg, undo) {
  const el = $('#toast');
  // Keep the toast above any open modal dialog
  const host = document.querySelector('dialog[open]') || document.body;
  if (el.parentElement !== host) host.append(el);
  $('#toastMsg').textContent = msg;
  const btn = $('#toastUndo');
  btn.hidden = !undo;
  ui.undo = undo || null;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; ui.undo = null; }, undo ? 6000 : 3000);
}
$('#toastUndo').addEventListener('click', () => {
  if (ui.undo) ui.undo();
  ui.undo = null;
  $('#toast').hidden = true;
});

/* ---------- Wiring ---------- */

$('#openAdd').addEventListener('click', openPicker);
$('#fab').addEventListener('click', openPicker);
$('#openSettings').addEventListener('click', openSettings);
$('#openAbout').addEventListener('click', ev => { ev.preventDefault(); openDialog($('#aboutDialog')); });
$('#customBtn').addEventListener('click', () => openForm({ custom: true }));
$('#entryBack').addEventListener('click', () => { showView('pick'); $('#search').focus({ preventScroll: true }); });
$('#search').addEventListener('input', ev => { ui.query = ev.target.value; renderDrinks(); });
$('#search').addEventListener('keydown', ev => {
  if (ev.key === 'Enter') { ev.preventDefault(); const first = $('#drinks .pick'); if (first) first.click(); }
});
$('#formView').addEventListener('submit', submitForm);
$('#fMg').addEventListener('input', updateFormTotal);
$('#qtyMinus').addEventListener('click', () => setQty(getQty() - (getQty() <= 1 ? 0.5 : 1)));
$('#qtyPlus').addEventListener('click', () => setQty(getQty() < 1 ? 1 : getQty() + 1));
$('#whenChips').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  const ago = Number(b.dataset.ago);
  setTime(Date.now() - ago * MIN, ago);
});
$('#fTime').addEventListener('input', () => document.querySelectorAll('#whenChips button').forEach(b => b.setAttribute('aria-pressed', 'false')));
$('#fDelete').addEventListener('click', () => {
  if (!ui.editing) return;
  const id = ui.editing.id;
  closeDialog(dlg);
  deleteEntry(id);
});

document.querySelectorAll('[data-range]').forEach(b => b.addEventListener('click', () => {
  ui.range = Number(b.dataset.range);
  document.querySelectorAll('[data-range]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  renderChart(Date.now());
}));

const chartEl = $('#chart');
chartEl.addEventListener('pointermove', chartPointer);
chartEl.addEventListener('pointerdown', chartPointer);
chartEl.addEventListener('pointerleave', chartLeave);
chartEl.addEventListener('pointercancel', chartLeave);

$('#sBed').addEventListener('change', ev => { if (ev.target.value) updateSetting('bedtime', ev.target.value); });
$('#sLimit').addEventListener('change', ev => { const v = Number(ev.target.value); if (v >= 25) updateSetting('limit', v); else ev.target.value = state.settings.limit; });
$('#sThr').addEventListener('change', ev => { const v = Number(ev.target.value); if (v >= 5) updateSetting('sleepThr', v); else ev.target.value = state.settings.sleepThr; });
$('#sHl').addEventListener('input', ev => updateSetting('halfLife', Number(ev.target.value)));
$('#limitChips').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  $('#sLimit').value = b.dataset.limit;
  updateSetting('limit', Number(b.dataset.limit));
});
$('#clockSeg').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) updateSetting('clock', b.dataset.clock); });
$('#exportBtn').addEventListener('click', exportData);
$('#importBtn').addEventListener('click', () => $('#importFile').click());
$('#importFile').addEventListener('change', ev => { const f = ev.target.files[0]; if (f) importData(f); ev.target.value = ''; });
$('#clearBtn').addEventListener('click', () => {
  if (!confirm('Delete all your drinks, saved drinks and settings from this device? This cannot be undone.')) return;
  state = sanitise({});
  save();
  closeDialog(sdlg);
  render();
  toast('All data deleted.');
});

// Keep the history card at the bottom on phones and in the left column on wide screens
const wide = window.matchMedia('(min-width: 900px)');
function placeHistory() { $(wide.matches ? '#historySlotA' : '#historySlotB').append($('#historyCard')); }
wide.addEventListener('change', placeHistory);
placeHistory();

// Redraw chart on resize
let resizeRaf;
new ResizeObserver(() => { cancelAnimationFrame(resizeRaf); resizeRaf = requestAnimationFrame(() => renderChart(Date.now())); }).observe($('#chartWrap'));

// Sync across tabs
window.addEventListener('storage', ev => { if (ev.key === STORE_KEY) { state = load(); render(); } });

// Live updates
setInterval(render, 30e3);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

// Only show the floating Add button once the main one has scrolled out of view
new IntersectionObserver(([en]) => $('#fab').classList.toggle('hidden-by-hero', en.isIntersecting)).observe($('#openAdd'));

render();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
