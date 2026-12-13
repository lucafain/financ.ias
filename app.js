/* Finanzas: app simple de gastos e ingresos. Todo se guarda en este dispositivo. */
(() => {
  'use strict';

  // ---------- Categorías (orden fijo = color fijo) ----------
  const CATS = {
    gasto: [
      { id: 'comida',     name: 'Comida',     emoji: '🍔', color: '#257de0' },
      { id: 'super',      name: 'Súper',      emoji: '🛒', color: '#f47230' },
      { id: 'transporte', name: 'Transporte', emoji: '🚌', color: '#00b894' },
      { id: 'casa',       name: 'Casa',       emoji: '🏠', color: '#f2a600' },
      { id: 'salud',      name: 'Salud',      emoji: '💊', color: '#ee7fac' },
      { id: 'ocio',       name: 'Salidas',    emoji: '🎉', color: '#008a17' },
      { id: 'compras',    name: 'Compras',    emoji: '🛍️', color: '#6a4ce2' },
      { id: 'otros',      name: 'Otros',      emoji: '📦', color: '#8e949c' },
    ],
    ingreso: [
      { id: 'sueldo',     name: 'Sueldo',     emoji: '💼', color: '#2b2f36' },
      { id: 'extra',      name: 'Trabajo extra', emoji: '💻', color: '#2b2f36' },
      { id: 'ventas',     name: 'Ventas',     emoji: '🏷️', color: '#2b2f36' },
      { id: 'regalo',     name: 'Regalo',     emoji: '🎁', color: '#2b2f36' },
      { id: 'inversion',  name: 'Inversiones', emoji: '📈', color: '#2b2f36' },
      { id: 'otros',      name: 'Otros',      emoji: '➕', color: '#2b2f36' },
    ],
  };
  const catOf = (type, id) => CATS[type].find(c => c.id === id) || CATS[type][CATS[type].length - 1];

  // ---------- Estado ----------
  const STORE_KEY = 'financias:v1';
  const state = load();
  const now = new Date();
  let cursor = { y: now.getFullYear(), m: now.getMonth() }; // mes visible
  let view = 'home';
  let listFilter = 'all';
  let query = '';
  let editing = null;       // id del movimiento que se edita
  let sheetType = 'gasto';
  let sheetCat = null;

  function load() {
    const base = {
      tx: [],
      settings: { currency: 'ARS', name: '', updated: 0 },
      // user: cuenta dueña de estos datos · dirty: ids pendientes de subir · cursor: último cambio bajado
      sync: { user: null, email: '', dirty: [], cursor: null, profileDirty: false, skip: false, last: 0 },
    };
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY));
      if (raw && Array.isArray(raw.tx)) return { tx: raw.tx, settings: { ...base.settings, ...raw.settings }, sync: { ...base.sync, ...raw.sync } };
    } catch (e) { /* datos dañados: empezamos de cero */ }
    return base;
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) { toast('No se pudo guardar'); }
  }
  // Guarda en el teléfono y programa la subida a la nube
  function markDirty(id) { if (!state.sync.dirty.includes(id)) state.sync.dirty.push(id); }
  function commit() { save(); scheduleSync(); }

  // ---------- Utilidades ----------
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const pad = n => String(n).padStart(2, '0');
  const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const monthKey = (y, m) => `${y}-${pad(m + 1)}`;
  const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

  let fmtCache = {};
  function fmt(n, opts = {}) {
    const cur = state.settings.currency;
    const key = cur + JSON.stringify(opts);
    if (!fmtCache[key]) {
      const noDecimals = ['ARS', 'CLP', 'COP', 'UYU'].includes(cur);
      fmtCache[key] = new Intl.NumberFormat('es-AR', {
        style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol',
        maximumFractionDigits: noDecimals ? 0 : 2, minimumFractionDigits: 0, ...opts,
      });
    }
    return fmtCache[key].format(n);
  }
  const fmtCompact = n => fmt(n, { notation: 'compact', maximumFractionDigits: 1 });
  function currencySymbol() {
    const parts = new Intl.NumberFormat('es-AR', { style: 'currency', currency: state.settings.currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0);
    return (parts.find(p => p.type === 'currency') || {}).value || '$';
  }
  const monthName = (y, m, style = 'long') => new Date(y, m, 1).toLocaleDateString('es-AR', { month: style });
  function monthLabel(y, m) {
    const name = monthName(y, m);
    return y === now.getFullYear() ? name : `${monthName(y, m, 'short').replace('.', '')} ${y}`;
  }
  function dayLabel(iso) {
    const d = parseISO(iso);
    const today = isoDate(new Date());
    const yest = new Date(); yest.setDate(yest.getDate() - 1);
    if (iso === today) return 'Hoy';
    if (iso === isoDate(yest)) return 'Ayer';
    return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' });
  }

  function txOfMonth(y, m) {
    const k = monthKey(y, m);
    return state.tx.filter(t => !t.deleted && t.date.startsWith(k));
  }
  function totals(list) {
    let inc = 0, exp = 0;
    for (const t of list) t.type === 'ingreso' ? (inc += t.amount) : (exp += t.amount);
    return { inc, exp, bal: inc - exp };
  }
  function byCategory(list) {
    const sums = new Map();
    for (const t of list) if (t.type === 'gasto') sums.set(t.cat, (sums.get(t.cat) || 0) + t.amount);
    // orden fijo de categorías: el color sigue a la categoría, no al ranking
    return CATS.gasto.map(c => ({ ...c, value: sums.get(c.id) || 0 })).filter(c => c.value > 0);
  }
  const sortTx = list => [...list].sort((a, b) => (b.date.localeCompare(a.date)) || (b.created - a.created));

  // ---------- Render general ----------
  function render() {
    $('#monthLabel').textContent = monthLabel(cursor.y, cursor.m);
    $('#monthPicker').classList.toggle('hidden', view === 'settings');
    const name = state.settings.name.trim();
    const h = new Date().getHours();
    const saludo = h < 6 ? 'Buenas noches' : h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
    $('#greeting').textContent = name ? `${saludo}, ${name}` : saludo;
    if (view === 'home') renderHome();
    if (view === 'list') renderList();
    if (view === 'charts') renderCharts();
    if (view === 'settings') renderAccount();
  }

  // ---------- Inicio ----------
  function renderHome() {
    const list = txOfMonth(cursor.y, cursor.m);
    const { inc, exp, bal } = totals(list);
    $('#heroBalance').textContent = fmt(bal);
    const fit = n => (fmt(n).length > 10 ? fmtCompact(n) : fmt(n));
    $('#heroIncome').textContent = fit(inc);
    $('#heroExpense').textContent = fit(exp);

    const meter = $('#heroMeter');
    const pct = inc > 0 ? exp / inc : (exp > 0 ? 1.01 : 0);
    meter.style.width = Math.min(100, pct * 100) + '%';
    meter.classList.toggle('over', pct > 1);
    $('#heroMeterText').textContent = !list.length
      ? 'Todavía no cargaste nada este mes.'
      : inc === 0
        ? 'Cargá tus ingresos para ver cuánto te queda.'
        : pct > 1
          ? `Gastaste ${fmt(exp - inc)} más de lo que ingresó.`
          : `Gastaste el ${Math.round(pct * 100)}% de lo que ingresó. Te queda ${fmt(bal)}.`;

    const cats = byCategory(list);
    const row = $('#homeDonutRow');
    if (!cats.length) {
      row.style.display = 'block';
      row.innerHTML = `<p class="empty"><span class="big">🍩</span>Cuando cargues gastos vas a ver en qué se te va la plata.</p>`;
    } else {
      if (!$('#homeDonut')) row.innerHTML = `<div class="donut-wrap small" id="homeDonut"></div><ul class="legend" id="homeLegend"></ul>`;
      row.style.display = '';
      drawDonut($('#homeDonut'), cats, 'Gastos');
      const sorted = [...cats].sort((a, b) => b.value - a.value);
      const top = sorted.slice(0, 4);
      const rest = sorted.slice(4).reduce((s, c) => s + c.value, 0);
      $('#homeLegend').innerHTML = top.map(c =>
        `<li><span class="swatch" style="background:${c.color}"></span><span class="name">${c.emoji} ${c.name}</span><span class="val">${fmtCompact(c.value)}</span></li>`
      ).join('') + (rest ? `<li><span class="swatch" style="background:transparent;border:1px solid var(--ink-3)"></span><span class="name">+${sorted.length - 4} más</span><span class="val">${fmtCompact(rest)}</span></li>` : '');
    }

    const recent = sortTx(list).slice(0, 5);
    $('#homeRecent').innerHTML = recent.length
      ? recent.map(txRow).join('')
      : `<li class="empty"><span class="big">✍️</span>Tocá el <b>+</b> para cargar tu primer gasto o ingreso.</li>`;
  }

  function txRow(t) {
    const c = catOf(t.type, t.cat);
    const title = t.note ? esc(t.note) : c.name;
    const sub = t.note ? `${c.name} · ${dayLabel(t.date)}` : dayLabel(t.date);
    const dot = t.type === 'gasto' ? `<i style="background:${c.color}"></i>` : '';
    return `<li class="tx" data-id="${t.id}" role="button" tabindex="0">
      <span class="tx-icon">${c.emoji}${dot}</span>
      <div class="tx-main"><p class="tx-title">${title}</p><p class="tx-sub">${sub}</p></div>
      <span class="tx-amt ${t.type === 'ingreso' ? 'in' : ''}">${t.type === 'ingreso' ? '+' : '−'}${fmt(t.amount)}</span>
    </li>`;
  }

  // ---------- Movimientos ----------
  function renderList() {
    let list = txOfMonth(cursor.y, cursor.m);
    if (listFilter !== 'all') list = list.filter(t => t.type === listFilter);
    if (query) {
      const q = query.toLowerCase();
      list = list.filter(t => (t.note || '').toLowerCase().includes(q) || catOf(t.type, t.cat).name.toLowerCase().includes(q));
    }
    const wrap = $('#groupedList');
    if (!list.length) {
      wrap.innerHTML = `<div class="card glass empty"><span class="big">🗂️</span>${query ? 'No encontramos nada con esa búsqueda.' : 'No hay movimientos en este mes.'}</div>`;
      return;
    }
    const groups = new Map();
    for (const t of sortTx(list)) {
      if (!groups.has(t.date)) groups.set(t.date, []);
      groups.get(t.date).push(t);
    }
    let html = '';
    for (const [date, items] of groups) {
      const { bal } = totals(items);
      html += `<div class="day-group glass">
        <div class="day-head"><span>${dayLabel(date)}</span><span>${bal >= 0 ? '+' : '−'}${fmt(Math.abs(bal))}</span></div>
        <ul class="tx-list">${items.map(txRow).join('')}</ul>
      </div>`;
    }
    wrap.innerHTML = html;
  }

  // ---------- Gráficos ----------
  function renderCharts() {
    const list = txOfMonth(cursor.y, cursor.m);
    const { inc, exp, bal } = totals(list);

    // stats
    const isCurrent = cursor.y === now.getFullYear() && cursor.m === now.getMonth();
    const days = isCurrent ? now.getDate() : new Date(cursor.y, cursor.m + 1, 0).getDate();
    $('#statDaily').textContent = exp ? fmt(exp / days) : '—';
    const biggest = list.filter(t => t.type === 'gasto').sort((a, b) => b.amount - a.amount)[0];
    $('#statMax').textContent = biggest ? fmt(biggest.amount) : '—';
    $('#statMaxSub').textContent = biggest ? (biggest.note || catOf('gasto', biggest.cat).name) : '';
    $('#statSave').textContent = inc ? `${Math.round((bal / inc) * 100)}%` : '—';

    drawBars($('#barChart'));

    const cats = byCategory(list);
    $('#donutMonthSub').textContent = monthLabel(cursor.y, cursor.m);
    const donutEl = $('#bigDonut');
    const tbody = $('#catTable tbody');
    if (!cats.length) {
      donutEl.style.display = 'none';
      $('#catTable').style.display = 'none';
      if (!$('#noCats')) donutEl.insertAdjacentHTML('afterend', `<p class="empty" id="noCats"><span class="big">🍩</span>Sin gastos en este mes.</p>`);
      return;
    }
    $('#noCats')?.remove();
    donutEl.style.display = '';
    $('#catTable').style.display = '';
    drawDonut(donutEl, cats, 'Total gastado');
    const total = cats.reduce((s, c) => s + c.value, 0);
    tbody.innerHTML = [...cats].sort((a, b) => b.value - a.value).map(c => {
      const p = (c.value / total) * 100;
      return `<tr data-cat="${c.id}"><td><div class="cname"><span class="swatch" style="background:${c.color}"></span>${c.emoji} ${c.name}</div>
        <div class="pbar"><i style="width:${p}%;background:${c.color}"></i></div></td>
        <td>${p < 1 ? '<1' : Math.round(p)}%</td><td>${fmt(c.value)}</td></tr>`;
    }).join('');
  }

  // Dona SVG con separación de 2px entre porciones
  function drawDonut(el, cats, centerLabel) {
    const size = 200, cx = 100, cy = 100, rO = 98, rI = 70;
    const total = cats.reduce((s, c) => s + c.value, 0);
    let a = -Math.PI / 2;
    let paths = '';
    const p = (r, ang) => `${(cx + r * Math.cos(ang)).toFixed(2)} ${(cy + r * Math.sin(ang)).toFixed(2)}`;
    for (const c of cats) {
      const sweep = (c.value / total) * Math.PI * 2;
      if (cats.length === 1) {
        paths += `<path data-cat="${c.id}" fill="${c.color}" fill-rule="evenodd" d="M${cx + rO} ${cy}A${rO} ${rO} 0 1 1 ${cx - rO} ${cy}A${rO} ${rO} 0 1 1 ${cx + rO} ${cy}ZM${cx + rI} ${cy}A${rI} ${rI} 0 1 0 ${cx - rI} ${cy}A${rI} ${rI} 0 1 0 ${cx + rI} ${cy}Z"/>`;
      } else {
        // hueco de 2px parejo: medio hueco de 1px en cada borde, en ambos radios
        const a0 = a + 1 / rO, a1 = a + sweep - 1 / rO;
        const b0 = a + 1 / rI, b1 = a + sweep - 1 / rI;
        if (b1 > b0) {
          const lo = a1 - a0 > Math.PI ? 1 : 0, li = b1 - b0 > Math.PI ? 1 : 0;
          paths += `<path data-cat="${c.id}" fill="${c.color}" d="M${p(rO, a0)}A${rO} ${rO} 0 ${lo} 1 ${p(rO, a1)}L${p(rI, b1)}A${rI} ${rI} 0 ${li} 0 ${p(rI, b0)}Z"/>`;
        }
      }
      a += sweep;
    }
    el.innerHTML = `<svg viewBox="0 0 ${size} ${size}" role="img" aria-label="Gastos por categoría">${paths}</svg>
      <div class="donut-center"><span class="dc-label">${centerLabel}</span><span class="dc-value">${fmtCompact(total)}</span></div>`;
    el.classList.remove('has-focus');

    const label = $('.dc-label', el), value = $('.dc-value', el);
    const reset = () => { el.classList.remove('has-focus'); $$('path', el).forEach(x => x.classList.remove('focus')); label.textContent = centerLabel; value.textContent = fmtCompact(total); };
    $$('path', el).forEach(path => {
      path.addEventListener('click', e => {
        e.stopPropagation();
        const c = cats.find(x => x.id === path.dataset.cat);
        if (path.classList.contains('focus')) return reset();
        $$('path', el).forEach(x => x.classList.toggle('focus', x === path));
        el.classList.add('has-focus');
        label.textContent = `${c.emoji} ${c.name} · ${Math.round((c.value / total) * 100)}%`;
        value.textContent = fmtCompact(c.value);
      });
    });
    el.addEventListener('click', reset);
  }

  // Barras agrupadas: ingresos vs gastos, últimos 6 meses hasta el mes visible
  function drawBars(el) {
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(cursor.y, cursor.m - i, 1);
      const t = totals(txOfMonth(d.getFullYear(), d.getMonth()));
      months.push({ y: d.getFullYear(), m: d.getMonth(), ...t });
    }
    const W = Math.max(260, el.clientWidth || 320), H = el.clientHeight || 210;
    const padL = 44, padR = 4, padT = 8, padB = 24;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const maxV = Math.max(1, ...months.map(m => Math.max(m.inc, m.exp)));
    const step = niceStep(maxV / 3);
    const top = Math.ceil(maxV / step) * step;
    const y = v => padT + plotH - (v / top) * plotH;

    let grid = '';
    for (let v = 0; v <= top + 1e-9; v += step) {
      const yy = y(v).toFixed(1);
      grid += v === 0
        ? `<line class="baseline" x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}"/>`
        : `<line class="gridline" x1="${padL}" x2="${W - padR}" y1="${yy}" y2="${yy}"/>`;
      grid += `<text class="tick" x="${padL - 8}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${esc(compactNum(v))}</text>`;
    }

    const colW = plotW / months.length;
    const barW = Math.min(18, (colW - 14) / 2);
    let cols = '';
    months.forEach((mo, i) => {
      const cx = padL + colW * i + colW / 2;
      const isCur = mo.y === cursor.y && mo.m === cursor.m;
      const bar = (v, x, color) => {
        if (v <= 0) return '';
        const h = Math.max(2, (v / top) * plotH);
        const yy = padT + plotH - h, r = Math.min(4, h / 2, barW / 2);
        return `<path fill="${color}" d="M${x} ${padT + plotH}V${yy + r}Q${x} ${yy} ${x + r} ${yy}H${x + barW - r}Q${x + barW} ${yy} ${x + barW} ${yy + r}V${padT + plotH}Z"/>`;
      };
      cols += `<g class="col${isCur ? ' current' : ''}" data-i="${i}">
        <rect class="hit" x="${padL + colW * i}" y="${padT}" width="${colW}" height="${plotH + padB}" rx="8"/>
        ${bar(mo.inc, cx - barW - 1, 'var(--income)')}
        ${bar(mo.exp, cx + 1, 'var(--expense)')}
        <text class="tick" x="${cx}" y="${H - 6}" text-anchor="middle">${esc(monthName(mo.y, mo.m, 'short').replace('.', ''))}</text>
      </g>`;
    });

    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ingresos y gastos de los últimos 6 meses">${grid}${cols}</svg>`;

    const tip = $('#tooltip');
    $$('.col', el).forEach(g => {
      const show = () => {
        const mo = months[+g.dataset.i];
        $$('.col', el).forEach(x => x.classList.toggle('active', x === g));
        tip.innerHTML = `<b>${monthName(mo.y, mo.m)} ${mo.y}</b>
          <div class="tt-row"><span><i class="swatch" style="background:var(--income)"></i>Ingresos</span><span>${fmt(mo.inc)}</span></div>
          <div class="tt-row"><span><i class="swatch" style="background:var(--expense)"></i>Gastos</span><span>${fmt(mo.exp)}</span></div>
          <div class="tt-row"><span>Saldo</span><span>${fmt(mo.bal)}</span></div>`;
        tip.hidden = false;
        const r = g.querySelector('.hit').getBoundingClientRect();
        const half = tip.offsetWidth / 2 + 8;
        const x = Math.min(window.innerWidth - half, Math.max(half, r.left + r.width / 2));
        tip.style.left = x + 'px';
        tip.style.top = (r.top + 6) + 'px';
      };
      g.addEventListener('mouseenter', show);
      g.addEventListener('click', e => { e.stopPropagation(); show(); });
      g.addEventListener('mouseleave', hideTip);
    });
  }
  function hideTip() { $('#tooltip').hidden = true; $$('.bars .col').forEach(x => x.classList.remove('active')); }
  function niceStep(raw) {
    const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
  }
  const compactNum = v => new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 }).format(v);

  // ---------- Hoja de carga ----------
  function openSheet(tx = null) {
    editing = tx ? tx.id : null;
    sheetType = tx ? tx.type : 'gasto';
    sheetCat = tx ? tx.cat : null;
    $('#sheetTitle').textContent = tx ? 'Editar movimiento' : 'Nuevo movimiento';
    $('#amount').value = tx ? String(tx.amount).replace('.', ',') : '';
    $('#note').value = tx ? tx.note || '' : '';
    const defDate = (cursor.y === now.getFullYear() && cursor.m === now.getMonth())
      ? isoDate(new Date()) : isoDate(new Date(cursor.y, cursor.m + 1, 0));
    $('#date').value = tx ? tx.date : defDate;
    $('#sheetDelete').hidden = !tx;
    $('#amountSymbol').textContent = currencySymbol();
    syncType();

    const sheet = $('#sheet'), bd = $('#sheetBackdrop');
    sheet.hidden = false; bd.hidden = false;
    requestAnimationFrame(() => { sheet.classList.add('show'); bd.classList.add('show'); });
    if (!tx) setTimeout(() => $('#amount').focus({ preventScroll: true }), 320);
  }
  function closeSheet() {
    const sheet = $('#sheet'), bd = $('#sheetBackdrop');
    document.activeElement?.blur();
    sheet.classList.remove('show'); bd.classList.remove('show');
    setTimeout(() => { sheet.hidden = true; bd.hidden = true; sheet.style.transform = ''; }, 320);
  }
  function syncType() {
    $$('#typeSwitch button').forEach(b => b.classList.toggle('active', b.dataset.type === sheetType));
    if (sheetCat && !CATS[sheetType].some(c => c.id === sheetCat)) sheetCat = null;
    $('#catChips').innerHTML = CATS[sheetType].map(c =>
      `<button type="button" class="chip${c.id === sheetCat ? ' active' : ''}" data-cat="${c.id}" role="radio" aria-checked="${c.id === sheetCat}">
        <span class="em">${c.emoji}</span>${c.name}${sheetType === 'gasto' ? `<span class="dot" style="background:${c.color}"></span>` : ''}
      </button>`).join('');
  }
  function parseAmount(s) {
    s = String(s).trim().replace(/\s|\$/g, '');
    if (!s) return NaN;
    // "1.234,56" o "1234,56" o "1234.56"
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s);
    return isFinite(n) ? Math.round(n * 100) / 100 : NaN;
  }
  function submitSheet(e) {
    e.preventDefault();
    const amount = parseAmount($('#amount').value);
    if (!(amount > 0)) { shake('.amount'); $('#amount').focus(); return; }
    if (!sheetCat) { shake('#catChips'); toast('Elegí una categoría'); return; }
    const date = $('#date').value || isoDate(new Date());
    const data = { type: sheetType, amount, cat: sheetCat, note: $('#note').value.trim(), date };
    const stamp = Date.now();
    if (editing) {
      const t = state.tx.find(x => x.id === editing);
      Object.assign(t, data, { updated: stamp });
      markDirty(t.id);
      toast('Cambios guardados');
    } else {
      const t = { id: uid(), created: stamp, updated: stamp, deleted: false, ...data };
      state.tx.push(t);
      markDirty(t.id);
      toast(sheetType === 'gasto' ? 'Gasto agregado' : 'Ingreso agregado');
    }
    commit();
    // si el movimiento es de otro mes, saltamos a ese mes
    const d = parseISO(date);
    cursor = { y: d.getFullYear(), m: d.getMonth() };
    closeSheet();
    render();
  }
  function shake(sel) {
    const el = $(sel);
    el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
    navigator.vibrate?.(30);
  }

  // ---------- Toast ----------
  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---------- Navegación ----------
  function go(v) {
    view = v;
    $$('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
    $$('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
    $('#viewTitle').textContent = $('#view-' + v).dataset.title;
    hideTip();
    window.scrollTo({ top: 0 });
    render();
  }

  // ---------- Datos de ejemplo ----------
  function demoData() {
    const out = [];
    const rnd = (a, b) => Math.round((a + Math.random() * (b - a)) / 100) * 100;
    const items = [
      ['comida', 'Almuerzo', 6000, 15000, 7], ['super', 'Supermercado', 25000, 70000, 4],
      ['transporte', 'SUBE', 5000, 12000, 3], ['casa', 'Alquiler', 280000, 280000, 1],
      ['casa', 'Luz y gas', 30000, 45000, 1], ['salud', 'Farmacia', 8000, 25000, 1],
      ['ocio', 'Salida con amigos', 15000, 40000, 2], ['compras', 'Ropa', 30000, 80000, 1],
      ['otros', 'Regalo', 10000, 30000, 1],
    ];
    for (let i = 5; i >= 0; i--) {
      const base = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const lastDay = i === 0 ? now.getDate() : new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
      const day = n => isoDate(new Date(base.getFullYear(), base.getMonth(), Math.min(n, lastDay)));
      out.push({ id: uid(), created: Date.now(), updated: Date.now(), type: 'ingreso', cat: 'sueldo', amount: 850000 + (5 - i) * 40000, note: 'Sueldo', date: day(1) });
      if (Math.random() > 0.4) out.push({ id: uid(), created: Date.now(), updated: Date.now(), type: 'ingreso', cat: 'extra', amount: rnd(60000, 180000), note: 'Trabajo freelance', date: day(15) });
      for (const [cat, note, a, b, times] of items) {
        for (let k = 0; k < times; k++) {
          out.push({ id: uid(), created: Date.now() + k, updated: Date.now(), type: 'gasto', cat, note, amount: rnd(a, b), date: day(1 + Math.floor(Math.random() * lastDay)) });
        }
      }
    }
    return out;
  }

  // ---------- Eventos ----------
  function bind() {
    $$('.tabbar button').forEach(b => b.addEventListener('click', () => go(b.dataset.view)));
    $$('[data-goto]').forEach(b => b.addEventListener('click', () => go(b.dataset.goto)));
    $('#prevMonth').addEventListener('click', () => { const d = new Date(cursor.y, cursor.m - 1, 1); cursor = { y: d.getFullYear(), m: d.getMonth() }; render(); });
    $('#nextMonth').addEventListener('click', () => { const d = new Date(cursor.y, cursor.m + 1, 1); cursor = { y: d.getFullYear(), m: d.getMonth() }; render(); });
    $('#fab').addEventListener('click', () => openSheet());

    // abrir un movimiento para editar
    document.addEventListener('click', e => {
      const row = e.target.closest('.tx[data-id]');
      if (row) { const t = state.tx.find(x => x.id === row.dataset.id); if (t) openSheet(t); }
      if (!e.target.closest('.bars')) hideTip();
    });
    document.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tx[data-id]')) { e.preventDefault(); e.target.click(); }
      if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
    });

    $('#sheet').addEventListener('submit', submitSheet);
    $('#sheetCancel').addEventListener('click', closeSheet);
    $('#sheetBackdrop').addEventListener('click', closeSheet);
    $('#typeSwitch').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      sheetType = b.dataset.type; syncType();
    });
    $('#catChips').addEventListener('click', e => {
      const b = e.target.closest('.chip'); if (!b) return;
      sheetCat = b.dataset.cat;
      $$('.chip').forEach(c => { c.classList.toggle('active', c === b); c.setAttribute('aria-checked', c === b); });
    });
    $('#amount').addEventListener('input', e => { e.target.value = e.target.value.replace(/[^\d.,]/g, ''); });
    $('#sheetDelete').addEventListener('click', () => {
      if (!confirm('¿Eliminar este movimiento?')) return;
      const t = state.tx.find(x => x.id === editing);
      if (t) { t.deleted = true; t.updated = Date.now(); markDirty(t.id); }
      commit(); closeSheet(); render(); toast('Movimiento eliminado');
    });

    // deslizar hacia abajo para cerrar la hoja
    let startY = null;
    const sheet = $('#sheet');
    sheet.addEventListener('touchstart', e => { if (sheet.scrollTop <= 0 && e.target.closest('.grabber, .sheet-head')) startY = e.touches[0].clientY; }, { passive: true });
    sheet.addEventListener('touchmove', e => {
      if (startY == null) return;
      const dy = Math.max(0, e.touches[0].clientY - startY);
      sheet.style.transition = 'none'; sheet.style.transform = `translateY(${dy}px)`;
    }, { passive: true });
    sheet.addEventListener('touchend', e => {
      if (startY == null) return;
      const dy = e.changedTouches[0].clientY - startY;
      startY = null; sheet.style.transition = '';
      if (dy > 90) closeSheet(); else sheet.style.transform = '';
    });

    // filtros de la lista
    $('#listFilter').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      listFilter = b.dataset.filter;
      $$('#listFilter button').forEach(x => x.classList.toggle('active', x === b));
      renderList();
    });
    $('#search').addEventListener('input', e => { query = e.target.value.trim(); renderList(); });

    // ajustes
    $('#setName').value = state.settings.name;
    $('#setCurrency').value = state.settings.currency;
    const profileChanged = () => { state.settings.updated = Date.now(); state.sync.profileDirty = true; commit(); };
    $('#setName').addEventListener('input', e => { state.settings.name = e.target.value; profileChanged(); render(); });
    $('#setCurrency').addEventListener('change', e => { state.settings.currency = e.target.value; fmtCache = {}; profileChanged(); toast('Moneda actualizada'); });
    $('#btnExport').addEventListener('click', exportData);
    $('#fileImport').addEventListener('change', importData);
    $('#btnDemo').addEventListener('click', () => {
      if (state.tx.length && !confirm('Esto agrega movimientos de ejemplo a los tuyos. ¿Seguimos?')) return;
      for (const t of demoData()) { state.tx.push(t); markDirty(t.id); }
      commit(); toast('Datos de ejemplo cargados'); go('home');
    });
    $('#btnReset').addEventListener('click', () => {
      if (!confirm('Se van a borrar todos tus movimientos. Esta acción no se puede deshacer.')) return;
      const stamp = Date.now();
      for (const t of state.tx) if (!t.deleted) { t.deleted = true; t.updated = stamp; markDirty(t.id); }
      commit(); toast('Listo, empezamos de cero'); go('home');
    });

    let rt;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => view === 'charts' && drawBars($('#barChart')), 150); });
    window.addEventListener('scroll', hideTip, { passive: true });
  }

  async function exportData() {
    const tx = state.tx.filter(t => !t.deleted).map(({ id, created, type, amount, cat, note, date }) => ({ id, created, type, amount, cat, note, date }));
    const json = JSON.stringify({ app: 'financias', version: 1, exported: new Date().toISOString(), tx, settings: { name: state.settings.name, currency: state.settings.currency } }, null, 2);
    const name = `finanzas-${isoDate(new Date())}.json`;
    const file = new File([json], name, { type: 'application/json' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Copia de Finanzas' }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function importData(e) {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(r.result);
        if (!Array.isArray(data.tx)) throw new Error('formato');
        const valid = data.tx.filter(t => t && t.id && (t.type === 'gasto' || t.type === 'ingreso') && t.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(t.date));
        if (!confirm(`Se van a reemplazar tus datos por ${valid.length} movimientos de la copia. ¿Seguimos?`)) return;
        const stamp = Date.now();
        // lo actual se marca como borrado (así también se borra en la nube) y se reemplaza por la copia
        for (const t of state.tx) if (!t.deleted) { t.deleted = true; t.updated = stamp; markDirty(t.id); }
        for (const r of valid) {
          const t = { id: String(r.id).slice(0, 64), created: +r.created || stamp, updated: stamp, deleted: false, type: r.type, amount: Math.round(+r.amount * 100) / 100, cat: String(r.cat).slice(0, 20), note: String(r.note || '').slice(0, 60), date: r.date };
          const i = state.tx.findIndex(x => x.id === t.id);
          if (i >= 0) state.tx[i] = t; else state.tx.push(t);
          markDirty(t.id);
        }
        if (data.settings) {
          const { name, currency } = data.settings;
          if (typeof name === 'string') state.settings.name = name.slice(0, 24);
          if (/^[A-Z]{3}$/.test(currency || '')) state.settings.currency = currency;
          state.settings.updated = stamp; state.sync.profileDirty = true; fmtCache = {};
        }
        commit(); $('#setName').value = state.settings.name; $('#setCurrency').value = state.settings.currency;
        toast('Copia restaurada'); go('home');
      } catch (err) { toast('Ese archivo no es una copia válida'); }
      e.target.value = '';
    };
    r.readAsText(f);
  }

  // ---------- Nube (Supabase) ----------
  const SB_URL = 'https://dhbsqlnwnxkdlagwqinj.supabase.co';
  const SB_KEY = 'sb_publishable_lR-g4yFNY2yWpvs_KS2YsQ_VGmb9r4-'; // clave pública: los datos los protegen las reglas de la base
  const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'financias-auth' },
  }) : null;
  let session = null;
  let syncing = false, syncAgain = false, syncError = '', syncTimer;

  function scheduleSync(delay = 700) {
    if (!session) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, delay);
  }

  const toRow = t => ({
    user_id: session.user.id, id: t.id, type: t.type, amount: t.amount, cat: t.cat,
    note: t.note || '', date: t.date, created: t.created || Date.now(), updated: t.updated || t.created || Date.now(), deleted: !!t.deleted,
  });

  async function sync() {
    if (!sb || !session) return;
    if (syncing) { syncAgain = true; return; }
    if (!navigator.onLine) { syncError = 'offline'; renderAccount(); return; }
    syncing = true; syncError = ''; renderAccount();
    let changed = false;
    try {
      // 1) subir lo pendiente
      const pending = state.sync.dirty.map(id => state.tx.find(t => t.id === id)).filter(Boolean);
      for (let i = 0; i < pending.length; i += 400) {
        const chunk = pending.slice(i, i + 400);
        const sent = chunk.map(t => [t.id, t.updated]);
        const { error } = await sb.from('transactions').upsert(chunk.map(toRow), { onConflict: 'user_id,id' });
        if (error) throw error;
        // solo se da por subido si no se editó mientras tanto
        for (const [id, upd] of sent) {
          const t = state.tx.find(x => x.id === id);
          if (!t || t.updated === upd) state.sync.dirty = state.sync.dirty.filter(x => x !== id);
        }
      }
      state.sync.dirty = state.sync.dirty.filter(id => state.tx.some(t => t.id === id));
      const before = state.tx.length;
      state.tx = state.tx.filter(t => !(t.deleted && !state.sync.dirty.includes(t.id))); // borrados ya subidos
      if (state.tx.length !== before) changed = true;
      save();

      // 2) preferencias (nombre y moneda)
      const { data: prof, error: pErr } = await sb.from('profiles').select('name,currency,updated').maybeSingle();
      if (pErr) throw pErr;
      if (prof && !state.sync.profileDirty && prof.updated > (state.settings.updated || 0)) {
        state.settings.name = prof.name; state.settings.currency = prof.currency; state.settings.updated = prof.updated;
        fmtCache = {}; $('#setName').value = prof.name; $('#setCurrency').value = prof.currency; changed = true;
      } else if (!prof || state.sync.profileDirty) {
        const { error } = await sb.from('profiles').upsert({ user_id: session.user.id, name: state.settings.name || '', currency: state.settings.currency, updated: state.settings.updated || Date.now() });
        if (error) throw error;
        state.sync.profileDirty = false;
      }

      // 3) bajar lo que cambió en otros dispositivos
      for (;;) {
        let q = sb.from('transactions')
          .select('id,type,amount,cat,note,date,created,updated,deleted,server_updated')
          .order('server_updated', { ascending: true }).order('id', { ascending: true }).limit(1000);
        const c = state.sync.cursor;
        if (c) q = q.or(`server_updated.gt."${c.ts}",and(server_updated.eq."${c.ts}",id.gt."${c.id}")`);
        const { data, error } = await q;
        if (error) throw error;
        for (const r of data) {
          const i = state.tx.findIndex(t => t.id === r.id);
          const local = i >= 0 ? state.tx[i] : null;
          if (local && state.sync.dirty.includes(r.id) && local.updated > r.updated) continue; // gana lo local, se sube después
          if (r.deleted) { if (i >= 0) { state.tx.splice(i, 1); changed = true; } continue; }
          const t = { id: r.id, type: r.type, amount: Number(r.amount), cat: r.cat, note: r.note, date: r.date, created: Number(r.created), updated: Number(r.updated), deleted: false };
          if (i >= 0) state.tx[i] = t; else state.tx.push(t);
          changed = true;
        }
        if (data.length) state.sync.cursor = { ts: data[data.length - 1].server_updated, id: data[data.length - 1].id };
        if (data.length < 1000) break;
      }
      state.sync.last = Date.now();
      save();
    } catch (e) {
      syncError = navigator.onLine ? (e.message || 'error') : 'offline';
      console.warn('sync', e);
    } finally {
      syncing = false;
      renderAccount();
      if (changed) render();
      if (syncAgain) { syncAgain = false; scheduleSync(50); }
    }
  }

  // Cuando entra una cuenta: si los datos locales eran de otra cuenta, se descartan;
  // si eran "sin cuenta", se suben a esta.
  function adoptUser(user) {
    if (state.sync.user && state.sync.user !== user.id) {
      state.tx = []; state.sync.dirty = [];
      state.settings = { currency: 'ARS', name: '', updated: 0 };
    } else if (!state.sync.user) {
      state.sync.dirty = state.tx.map(t => t.id);
      state.sync.profileDirty = !!(state.settings.name || state.settings.currency !== 'ARS');
    }
    state.sync.user = user.id; state.sync.email = user.email || ''; state.sync.cursor = null; state.sync.skip = false;
    save();
  }

  async function signOut() {
    if (!confirm('Se cierra la sesión en este teléfono. Tus datos quedan guardados en tu cuenta.')) return;
    await sync();
    if (state.sync.dirty.length && !confirm('Hay cambios que todavía no se subieron (¿estás sin internet?). Si cerrás sesión ahora se pierden. ¿Cerrar igual?')) return;
    await sb.auth.signOut({ scope: 'local' }).catch(() => {});
    state.tx = [];
    state.settings = { currency: 'ARS', name: '', updated: 0 };
    state.sync = { user: null, email: '', dirty: [], cursor: null, profileDirty: false, skip: false, last: 0 };
    fmtCache = {}; save();
    $('#setName').value = ''; $('#setCurrency').value = 'ARS';
    go('home'); showAuth();
  }

  // ---------- Pantalla de cuenta ----------
  let authMode = 'login';
  function showAuth() {
    const el = $('#auth');
    el.hidden = false;
    requestAnimationFrame(() => el.classList.add('show'));
    $('#authError').textContent = '';
    setAuthMode(authMode);
  }
  function hideAuth() {
    const el = $('#auth');
    el.classList.remove('show');
    setTimeout(() => { el.hidden = true; }, 250);
  }
  function setAuthMode(m) {
    authMode = m;
    $$('#authMode button').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
    $('#authSubmit').textContent = m === 'login' ? 'Entrar' : 'Crear cuenta';
    $('#authPass').setAttribute('autocomplete', m === 'login' ? 'current-password' : 'new-password');
    $('#authError').textContent = '';
  }
  function authMessage(e) {
    const m = (e && e.message || '').toLowerCase();
    if (!navigator.onLine || m.includes('fetch')) return 'No hay conexión. Probá de nuevo cuando tengas internet.';
    if (m.includes('invalid login')) return 'Email o contraseña incorrectos.';
    if (m.includes('already registered') || m.includes('already been registered')) return 'Ya existe una cuenta con ese email. Entrá con tu contraseña.';
    if (m.includes('password') && (m.includes('6') || m.includes('short') || m.includes('weak'))) return 'La contraseña tiene que tener al menos 6 caracteres.';
    if (m.includes('email') && m.includes('invalid')) return 'Revisá el email, parece que no es válido.';
    if (m.includes('rate') || m.includes('too many')) return 'Demasiados intentos. Esperá un minuto y probá de nuevo.';
    return 'No se pudo. ' + (e && e.message ? e.message : '');
  }
  async function submitAuth(e) {
    e.preventDefault();
    if (!sb) { $('#authError').textContent = 'No se pudo cargar la conexión a la nube.'; return; }
    const email = $('#authEmail').value.trim(), password = $('#authPass').value;
    if (!email || !password) { $('#authError').textContent = 'Completá email y contraseña.'; return; }
    const btn = $('#authSubmit');
    btn.disabled = true; btn.textContent = 'Un momento…'; $('#authError').textContent = '';
    try {
      if (authMode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) {
          const r = await sb.auth.signInWithPassword({ email, password });
          if (r.error) throw r.error;
        }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      $('#authPass').value = '';
    } catch (err) {
      $('#authError').textContent = authMessage(err);
    } finally {
      btn.disabled = false; btn.textContent = authMode === 'login' ? 'Entrar' : 'Crear cuenta';
    }
  }

  function ago(ms) {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 60) return 'recién';
    if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
    return `hace ${Math.round(s / 86400)} d`;
  }
  function renderAccount() {
    const logged = !!session;
    $('#accountIn').hidden = !logged;
    $('#accountOut').hidden = logged;
    $('#storageNote').textContent = logged
      ? 'Tus datos se guardan en tu cuenta y en este teléfono, así funciona también sin internet.'
      : 'Sin cuenta, tus datos se guardan solo en este teléfono. Creá una cuenta para no perderlos.';
    if (!logged) return;
    $('#accEmail').textContent = session.user.email || state.sync.email;
    const pend = state.sync.dirty.length;
    let txt;
    if (syncing) txt = 'Sincronizando…';
    else if (syncError === 'offline') txt = pend ? `Sin internet · ${pend} cambio${pend > 1 ? 's' : ''} por subir` : 'Sin internet';
    else if (syncError) txt = 'Error al sincronizar';
    else if (pend) txt = `${pend} cambio${pend > 1 ? 's' : ''} por subir`;
    else txt = state.sync.last ? `Al día · ${ago(state.sync.last)}` : 'Al día';
    $('#accStatus').textContent = txt;
    $('#accDot').className = 'sync-dot ' + (syncing ? 'busy' : syncError ? 'warn' : pend ? 'busy' : 'ok');
  }

  function bindCloud() {
    $('#authForm').addEventListener('submit', submitAuth);
    $('#authMode').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setAuthMode(b.dataset.mode); });
    $('#authSkip').addEventListener('click', () => { state.sync.skip = true; save(); hideAuth(); });
    $('#btnLogin').addEventListener('click', showAuth);
    $('#btnLogout').addEventListener('click', signOut);
    $('#btnSync').addEventListener('click', () => sync());
    window.addEventListener('online', () => { syncError = ''; scheduleSync(100); });
    window.addEventListener('offline', () => { syncError = 'offline'; renderAccount(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') scheduleSync(100); });
    setInterval(() => { if (document.visibilityState === 'visible') scheduleSync(0); }, 60000);

    if (!sb) { renderAccount(); return; }
    sb.auth.onAuthStateChange((event, s) => {
      session = s;
      if (s) {
        if (state.sync.user !== s.user.id) { adoptUser(s.user); render(); }
        hideAuth();
        // fuera del callback, como recomienda Supabase
        setTimeout(() => sync(), 0);
      } else if ((event === 'INITIAL_SESSION' || event === 'SIGNED_OUT') && !state.sync.skip) {
        showAuth();
      }
      renderAccount();
    });
  }

  // ---------- Inicio ----------
  bind();
  bindCloud();
  go('home');
  navigator.storage?.persist?.();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
})();
