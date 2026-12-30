/* =========================================================
 * app.js —— 状态驱动的交互逻辑
 * 首页行情渲染 + 动态自选股（股票池 / 推荐方案 / 8 类筛选 / 排序 / 分组 / 增删 / 对比 / 联动）
 * ======================================================= */
(function () {
  'use strict';

  var D = window.DASHBOARD_DATA;
  var C = window.Charts;

  var POOL_MAP = {};
  D.pools.forEach(function (p) { POOL_MAP[p.key] = p; });

  /* ---------------- 通用工具 ---------------- */
  function $(id) { return document.getElementById(id); }
  function fmt(v, d) {
    if (v === null || v === undefined || isNaN(v)) return '--';
    return Number(v).toFixed(d === undefined ? 2 : d);
  }
  function signed(v, d, unit) {
    if (v === null || v === undefined || isNaN(v)) return '--';
    var s = fmt(Math.abs(v), d === undefined ? 2 : d);
    return (v > 0 ? '+' : v < 0 ? '-' : '') + s + (unit || '');
  }
  function pctClass(v) { return v > 0 ? 'up' : v < 0 ? 'down' : 'flat'; }
  function esc(str) {
    return String(str === null || str === undefined ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms || 120);
    };
  }

  var toastTimer = null;
  function toast(msg) {
    var box = $('toast');
    box.textContent = msg;
    box.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { box.hidden = true; }, 2200);
  }

  /* ---------------- 全局状态 ---------------- */
  function emptyFilters() {
    return {
      changeMin: null, changeMax: null,
      volumeMin: null, turnoverMin: null, inflowMin: null,
      peMax: null, pbMax: null,
      patterns: [], instMin: null
    };
  }

  var state = {
    view: 'home',
    indexFocus: D.indices[0].code,
    pool: 'all',
    preset: null,
    industry: null,
    filters: emptyFilters(),
    sort: { key: 'changePct', dir: 'desc' },
    group: 'none',
    watch: [],
    compare: []
  };

  var STORAGE_KEY = 'stock_workbench_watchlist_v1';
  function loadWatch() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      var valid = {};
      D.stocks.forEach(function (s) { valid[s.code] = true; });
      return arr.filter(function (c) { return valid[c]; });
    } catch (e) { return []; }
  }
  function saveWatch() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state.watch));
    } catch (e) { /* 忽略隐私模式下的存储限制 */ }
  }
  function stockByCode(code) {
    for (var i = 0; i < D.stocks.length; i++) if (D.stocks[i].code === code) return D.stocks[i];
    return null;
  }  /* =====================================================
   * 首页：大盘概览 / 指数走势 / 涨跌分布
   * ===================================================== */
  function findIndex(code) {
    for (var i = 0; i < D.indices.length; i++) if (D.indices[i].code === code) return D.indices[i];
    return D.indices[0];
  }

  function renderMeta() {
    var m = D.meta;
    $('marketMeta').textContent = m.tradeDate + ' ' + m.updatedAt + ' 收盘 · 两市成交 ' + m.totalAmount;
    $('marketStatus').textContent = m.status;
  }

  function renderIndexCards() {
    var wrap = $('indexCards');
    wrap.innerHTML = '';
    D.indices.forEach(function (ix) {
      var card = document.createElement('div');
      card.className = 'index-card' + (ix.code === state.indexFocus ? ' is-focus' : '');
      card.innerHTML =
        '<div class="index-card-top">' +
          '<span class="index-name">' + esc(ix.name) + '</span>' +
          '<span class="index-code">' + esc(ix.code) + '</span>' +
        '</div>' +
        '<div class="index-value ' + pctClass(ix.changePct) + '">' + fmt(ix.value, 2) + '</div>' +
        '<div class="index-change ' + pctClass(ix.changePct) + '">' +
          signed(ix.change, 2) + '　' + signed(ix.changePct, 2, '%') +
          '　<span class="muted">成交 ' + esc(ix.amount) + '</span>' +
        '</div>' +
        '<canvas></canvas>';
      var cv = card.querySelector('canvas');
      card.addEventListener('click', function () {
        state.indexFocus = ix.code;
        renderIndexCards();
        renderIndexTrend();
      });
      wrap.appendChild(card);
      window.requestAnimationFrame(function () {
        C.sparkline(cv, ix.series, ix.changePct >= 0 ? C.COLOR.up : C.COLOR.down);
      });
    });
  }

  function renderIndexTrend() {
    var tabs = $('indexTrendTabs');
    tabs.innerHTML = '';
    D.indices.forEach(function (ix) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (ix.code === state.indexFocus ? ' is-active' : '');
      b.textContent = ix.name;
      b.addEventListener('click', function () {
        state.indexFocus = ix.code;
        renderIndexCards();
        renderIndexTrend();
      });
      tabs.appendChild(b);
    });

    var cur = findIndex(state.indexFocus);
    var color = cur.changePct >= 0 ? C.COLOR.up : C.COLOR.down;
    var curValues = cur.series;
    C.line($('indexTrendChart'), {
      series: [{ data: curValues, color: color }],
      footer: fmt(cur.value, 2) + '  ' + signed(cur.changePct, 2, '%'),
      footerColor: color,
      valueDigits: 0
    });
    var maxV = Math.max.apply(null, curValues);
    var minV = Math.min.apply(null, curValues);
    $('indexTrendLegend').innerHTML = '近 60 个交易日收盘走势 · 区间最高 <b class="up">' + fmt(maxV, 2) +
      '</b> / 最低 <b class="down">' + fmt(minV, 2) + '</b>';
  }

  function renderBreadth() {
    var b = D.breadth;
    C.histogram($('breadthChart'), b.distribution, {});
    $('breadthHint').textContent = '全市场 ' + b.total + ' 只个股';
    var ratio = (b.up / b.down).toFixed(2);
    $('breadthStats').innerHTML =
      '<div class="stat-box"><div class="k">上涨家数</div><div class="v up">' + b.up + '</div></div>' +
      '<div class="stat-box"><div class="k">下跌家数</div><div class="v down">' + b.down + '</div></div>' +
      '<div class="stat-box"><div class="k">涨停 / 跌停</div><div class="v"><span class="up">' + b.limitUp +
        '</span> / <span class="down">' + b.limitDown + '</span></div></div>' +
      '<div class="stat-box"><div class="k">涨跌比</div><div class="v">' + ratio + '</div></div>';
  }

  /* =====================================================
   * 首页：行业板块 / 资金流向 / 情报摘要
   * ===================================================== */
  function renderSectors() {
    var changeItems = D.sectors.map(function (s) {
      return { label: s.name, value: s.changePct, color: s.changePct >= 0 ? C.COLOR.up : C.COLOR.down };
    }).sort(function (a, b) { return b.value - a.value; });

    var flowItems = D.sectors.map(function (s) {
      return { label: s.name, value: s.netInflow, color: s.netInflow >= 0 ? C.COLOR.up : C.COLOR.down };
    }).sort(function (a, b) { return b.value - a.value; });

    C.divergingRows($('sectorChangeChart'), changeItems, { unit: '%', digits: 2, labelWidth: 70, valueWidth: 54 });
    C.divergingRows($('sectorFlowChart'), flowItems, { unit: '亿', digits: 1, labelWidth: 70, valueWidth: 58 });

    var table = $('sectorTable');
    var html =
      '<thead><tr>' +
        '<th class="t-left">行业板块</th>' +
        '<th>涨跌幅</th>' +
        '<th>主力净流入(亿)</th>' +
        '<th>成交额(亿)</th>' +
        '<th>涨/跌家数</th>' +
        '<th class="t-left">近 20 日趋势</th>' +
        '<th>操作</th>' +
      '</tr></thead><tbody>';
    D.sectors.forEach(function (s) {
      html +=
        '<tr class="sector-row" data-sector="' + esc(s.name) + '">' +
          '<td class="t-left">' + esc(s.name) + '</td>' +
          '<td class="' + pctClass(s.changePct) + '">' + signed(s.changePct, 2, '%') + '</td>' +
          '<td class="' + pctClass(s.netInflow) + '">' + signed(s.netInflow, 1) + '</td>' +
          '<td>' + fmt(s.amount, 1) + '</td>' +
          '<td><span class="up">' + s.upCount + '</span> / <span class="down">' + s.downCount + '</span></td>' +
          '<td class="t-left"><canvas class="sector-spark" style="width:110px;height:26px"></canvas></td>' +
          '<td><button type="button" class="link-btn" data-filter-sector="' + esc(s.name) + '">筛股票</button></td>' +
        '</tr>';
    });
    html += '</tbody>';
    table.innerHTML = html;

    var rows = table.querySelectorAll('tbody tr');
    Array.prototype.forEach.call(rows, function (tr, idx) {
      var cv = tr.querySelector('canvas');
      var s = D.sectors[idx];
      window.requestAnimationFrame(function () {
        C.sparkline(cv, s.series, s.changePct >= 0 ? C.COLOR.up : C.COLOR.down);
      });
      tr.addEventListener('click', function (e) {
        var t = e.target;
        if (t && t.getAttribute && t.getAttribute('data-filter-sector')) return;
        drillToIndustry(s.name);
      });
    });
    Array.prototype.forEach.call(table.querySelectorAll('[data-filter-sector]'), function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        drillToIndustry(btn.getAttribute('data-filter-sector'));
      });
    });
  }
  function ensureFlowBars() {
    if ($('flowBars')) return $('flowBars');
    var wrap = document.createElement('div');
    wrap.className = 'chart-wrap';
    wrap.id = 'flowBarsWrap';
    wrap.style.marginBottom = '10px';
    var cv = document.createElement('canvas');
    cv.id = 'flowBars';
    cv.className = 'chart';
    cv.style.height = '92px';
    wrap.appendChild(cv);
    var metrics = $('flowMetrics');
    metrics.parentNode.insertBefore(wrap, metrics.nextSibling);
    return cv;
  }

  function renderFlow() {
    var f = D.capitalFlow;
    $('flowMetrics').innerHTML =
      '<div class="stat-box"><div class="k">主力净流入</div><div class="v ' + pctClass(f.mainNet) + '">' +
        signed(f.mainNet, 2) + ' 亿</div></div>' +
      '<div class="stat-box"><div class="k">超大单</div><div class="v ' + pctClass(f.detail[0].value) + '">' +
        signed(f.detail[0].value, 2) + '</div></div>' +
      '<div class="stat-box"><div class="k">大单</div><div class="v ' + pctClass(f.detail[1].value) + '">' +
        signed(f.detail[1].value, 2) + '</div></div>' +
      '<div class="stat-box"><div class="k">北向资金</div><div class="v ' + pctClass(f.extra[0].value) + '">' +
        signed(f.extra[0].value, 2) + '</div></div>';

    var bars = ensureFlowBars();
    var maxAbs = 0;
    f.detail.forEach(function (d) { maxAbs = Math.max(maxAbs, Math.abs(d.value)); });
    C.hbar(bars, f.detail.map(function (d) {
      return {
        label: d.label,
        value: Math.abs(d.value),
        display: signed(d.value, 2),
        color: d.value >= 0 ? C.COLOR.up : C.COLOR.down
      };
    }), { max: maxAbs, labelWidth: 52, valueWidth: 56 });

    var total = 0;
    var donutItems = f.sectorTop.map(function (it, i) {
      total += it.value;
      return { label: it.name, value: it.value, color: C.PALETTE[i % C.PALETTE.length] };
    });
    C.donut($('flowDonut'), donutItems, {
      centerValue: '+' + fmt(total, 1) + ' 亿',
      centerLabel: '净流入行业合计'
    });

    var trendVals = f.trend.map(function (t) { return t.value; });
    C.line($('flowTrend'), {
      series: [{ data: trendVals, color: C.COLOR.accent }],
      labels: f.trend.map(function (t) { return t.date; }),
      footer: '近 5 日主力净流入',
      valueDigits: 0
    });

    $('flowLegend').innerHTML = donutItems.map(function (it) {
      return '<span><i class="dot" style="background:' + it.color + '"></i>' + esc(it.label) +
        ' ' + fmt(it.value, 1) + ' 亿</span>';
    }).join('');
  }

  function renderIntel() {
    $('intelHint').textContent = D.intel.length + ' 条 · 更新至 ' + D.meta.updatedAt;
    $('intelList').innerHTML = D.intel.map(function (it) {
      var cls = it.impact === '利好' ? 'impact-good' : it.impact === '利空' ? 'impact-bad' : '';
      var tagCls = it.impact === '利好' ? 'up-soft' : it.impact === '利空' ? 'down-soft' : 'accent';
      return '<article class="intel-item ' + cls + '">' +
        '<div class="intel-title">' +
          '<span class="tag">' + esc(it.tag) + '</span>' +
          '<span class="tag ' + tagCls + '">' + esc(it.impact) + '</span>' +
          '<span>' + esc(it.title) + '</span>' +
        '</div>' +
        '<div class="intel-meta"><span>' + esc(it.source) + '</span><span>' + esc(it.time) + '</span></div>' +
        '<div class="intel-summary">' + esc(it.summary) + '</div>' +
      '</article>';
    }).join('');
  }

  function renderHome() {
    renderMeta();
    renderIndexCards();
    renderIndexTrend();
    renderBreadth();
    renderSectors();
    renderFlow();
    renderIntel();
  }
  /* =====================================================
   * 动态自选股：筛选条件 / 推荐方案 / 股票池
   * ===================================================== */
  var FILTER_DEFS = [
    { key: 'change', title: '涨跌幅', unit: '%', type: 'range',
      a: { k: 'changeMin', ph: '下限 如 -3' }, b: { k: 'changeMax', ph: '上限 如 10' } },
    { key: 'volume', title: '成交量', unit: '万手', type: 'single', a: { k: 'volumeMin', ph: '不低于 如 30' } },
    { key: 'turnover', title: '换手率', unit: '%', type: 'single', a: { k: 'turnoverMin', ph: '不低于 如 3' } },
    { key: 'inflow', title: '资金净流入', unit: '亿元', type: 'single', a: { k: 'inflowMin', ph: '不低于 如 5' } },
    { key: 'pe', title: 'PE 估值', unit: '倍', type: 'single', a: { k: 'peMax', ph: '不高于 如 30' } },
    { key: 'pb', title: 'PB 估值', unit: '倍', type: 'single', a: { k: 'pbMax', ph: '不高于 如 3' } },
    { key: 'pattern', title: '技术形态', type: 'chips' },
    { key: 'inst', title: '机构持仓', unit: '%', type: 'single', a: { k: 'instMin', ph: '不低于 如 40' } }
  ];

  var PRESETS = [
    { key: 'momentum', name: '短线强势', desc: '涨幅 > 3%、换手率 > 3%、主力净流入 > 2 亿',
      filters: { changeMin: 3, turnoverMin: 3, inflowMin: 2 } },
    { key: 'capital', name: '资金抢筹', desc: '主力净流入 > 5 亿，成交量 > 20 万手',
      filters: { inflowMin: 5, volumeMin: 20 } },
    { key: 'value', name: '低估值蓝筹', desc: 'PE < 20、PB < 2、机构持仓 > 40%',
      filters: { peMax: 20, pbMax: 2, instMin: 40 } },
    { key: 'inst', name: '机构重仓', desc: '机构持仓 > 50%，排除空头排列形态',
      filters: { instMin: 50, patterns: ['多头排列', '均线粘合', '突破平台', '底部放量', '缩量回调'] } },
    { key: 'bottom', name: '底部启动', desc: '底部放量 / 突破平台，且当日涨幅 > 2%',
      filters: { patterns: ['底部放量', '突破平台'], changeMin: 2 } },
    { key: 'growth', name: '高弹性成长', desc: 'PE < 60、涨幅 > 1%、资金净流入 > 0',
      filters: { peMax: 60, changeMin: 1, inflowMin: 0 } }
  ];

  function buildFilterPanel() {
    var body = $('filterBody');
    body.innerHTML = '';
    FILTER_DEFS.forEach(function (def) {
      var g = document.createElement('div');
      g.className = 'filter-group';
      var html = '<div class="filter-label"><span>' + def.title + '</span>' +
        (def.unit ? '<span class="unit">' + def.unit + '</span>' : '') + '</div>';
      if (def.type === 'range') {
        html += '<div class="range-row">' +
          '<input type="number" data-filter="' + def.a.k + '" placeholder="' + def.a.ph + '" />' +
          '<span>~</span>' +
          '<input type="number" data-filter="' + def.b.k + '" placeholder="' + def.b.ph + '" />' +
        '</div>';
      } else if (def.type === 'single') {
        html += '<input type="number" data-filter="' + def.a.k + '" placeholder="' + def.a.ph + '" />';
      } else if (def.type === 'chips') {
        html += '<div class="chip-row">' + D.patterns.map(function (pt) {
          return '<button type="button" class="chip" data-pattern="' + pt + '">' + pt + '</button>';
        }).join('') + '</div>';
      }
      g.innerHTML = html;
      body.appendChild(g);
    });

    body.addEventListener('input', function (e) {
      var key = e.target && e.target.getAttribute ? e.target.getAttribute('data-filter') : null;
      if (!key) return;
      var raw = String(e.target.value).trim();
      var num = raw === '' ? null : parseFloat(raw);
      if (num !== null && isNaN(num)) num = null;
      state.filters[key] = num;
      state.preset = null;
      renderPresets();
      renderList();
    });

    body.addEventListener('click', function (e) {
      var btn = e.target && e.target.getAttribute && e.target.getAttribute('data-pattern');
      if (!btn) return;
      var idx = state.filters.patterns.indexOf(btn);
      if (idx >= 0) state.filters.patterns.splice(idx, 1);
      else state.filters.patterns.push(btn);
      state.preset = null;
      e.target.classList.toggle('is-active');
      renderPresets();
      renderList();
    });
  }

  function syncFilterInputs() {
    var body = $('filterBody');
    Array.prototype.forEach.call(body.querySelectorAll('[data-filter]'), function (inp) {
      var key = inp.getAttribute('data-filter');
      var v = state.filters[key];
      inp.value = (v === null || v === undefined) ? '' : v;
    });
    Array.prototype.forEach.call(body.querySelectorAll('[data-pattern]'), function (chip) {
      var pt = chip.getAttribute('data-pattern');
      chip.classList.toggle('is-active', state.filters.patterns.indexOf(pt) >= 0);
    });
  }

  function renderPresets() {
    var wrap = $('presetRow');
    wrap.innerHTML = '';
    PRESETS.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'preset-card' + (state.preset === p.key ? ' is-active' : '');
      b.innerHTML = '<div class="p-name">' + p.name +
        (state.preset === p.key ? ' <span class="tag accent">已套用</span>' : '') + '</div>' +
        '<div class="p-desc">' + p.desc + '</div>';
      b.addEventListener('click', function () { applyPreset(p); });
      wrap.appendChild(b);
    });
  }

  function applyPreset(p) {
    state.filters = emptyFilters();
    Object.keys(p.filters).forEach(function (k) {
      var v = p.filters[k];
      state.filters[k] = Array.isArray(v) ? v.slice() : v;
    });
    state.preset = p.key;
    syncFilterInputs();
    renderPresets();
    renderList();
    toast('已套用推荐方案：' + p.name);
  }

  function poolCount(key) {
    if (key === 'all') return D.stocks.length;
    return D.stocks.filter(function (s) { return s.pools.indexOf(key) >= 0; }).length;
  }

  function renderPoolTabs() {
    var wrap = $('poolTabs');
    wrap.innerHTML = '';
    var items = [{ key: 'all', label: '全部股票' }].concat(D.pools.map(function (p) {
      return { key: p.key, label: p.label };
    }));
    items.forEach(function (it) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pool-tab' + (state.pool === it.key ? ' is-active' : '');
      b.innerHTML = it.label + ' <span class="num">' + poolCount(it.key) + '</span>';
      b.addEventListener('click', function () {
        state.pool = it.key;
        renderPoolTabs();
        renderList();
      });
      wrap.appendChild(b);
    });
    var desc = state.pool === 'all' ? '当前展示全部内置模拟股票池' : POOL_MAP[state.pool].desc;
    $('poolHint').textContent = desc;
  }
  /* =====================================================
   * 动态自选股：联动筛选 / 排序 / 分组 / 表格
   * ===================================================== */
  function matchStock(s) {
    var f = state.filters;
    if (state.pool !== 'all' && s.pools.indexOf(state.pool) < 0) return false;
    if (state.industry && s.industry !== state.industry) return false;
    if (f.changeMin !== null && s.changePct < f.changeMin) return false;
    if (f.changeMax !== null && s.changePct > f.changeMax) return false;
    if (f.volumeMin !== null && s.volume < f.volumeMin) return false;
    if (f.turnoverMin !== null && s.turnover < f.turnoverMin) return false;
    if (f.inflowMin !== null && s.netInflow < f.inflowMin) return false;
    if (f.peMax !== null && s.pe > f.peMax) return false;
    if (f.pbMax !== null && s.pb > f.pbMax) return false;
    if (f.instMin !== null && s.instHolding < f.instMin) return false;
    if (f.patterns.length && f.patterns.indexOf(s.pattern) < 0) return false;
    return true;
  }

  function comparator(a, b) {
    var key = state.sort.key;
    var dir = state.sort.dir === 'asc' ? 1 : -1;
    var va = a[key], vb = b[key];
    if (typeof va === 'string' || typeof vb === 'string') {
      return String(va).localeCompare(String(vb), 'zh-Hans-CN') * dir;
    }
    return ((va || 0) - (vb || 0)) * dir;
  }

  var CHANGE_BANDS = [
    { key: 'limit', label: '涨停 / 涨幅 ≥ 9.8%', test: function (s) { return s.changePct >= 9.8; } },
    { key: 'strong', label: '强势上涨 3% ~ 9.8%', test: function (s) { return s.changePct >= 3 && s.changePct < 9.8; } },
    { key: 'up', label: '小幅上涨 0% ~ 3%', test: function (s) { return s.changePct > 0 && s.changePct < 3; } },
    { key: 'flat', label: '平盘', test: function (s) { return s.changePct === 0; } },
    { key: 'down', label: '小幅下跌 -3% ~ 0%', test: function (s) { return s.changePct < 0 && s.changePct > -3; } },
    { key: 'weak', label: '弱势下跌 ≤ -3%', test: function (s) { return s.changePct <= -3; } }
  ];

  function groupRows(rows) {
    var groups = [];
    if (state.group === 'none') {
      groups.push({ title: '', rows: rows });
      return groups;
    }
    if (state.group === 'industry') {
      var map = {};
      rows.forEach(function (s) {
        if (!map[s.industry]) { map[s.industry] = { title: s.industry, rows: [] }; groups.push(map[s.industry]); }
        map[s.industry].rows.push(s);
      });
      return groups;
    }
    if (state.group === 'pool') {
      var order = ['limit', 'hot', 'money', 'inst'];
      var byPool = {};
      rows.forEach(function (s) {
        var keys = s.pools.length ? s.pools : ['none'];
        keys.forEach(function (k) {
          if (!byPool[k]) byPool[k] = { title: k === 'none' ? '未入池股票' : POOL_MAP[k].label, rows: [] };
          byPool[k].rows.push(s);
        });
      });
      order.forEach(function (k) { if (byPool[k]) groups.push(byPool[k]); });
      if (byPool.none) groups.push(byPool.none);
      return groups;
    }
    /* 按涨跌幅区间 */
    CHANGE_BANDS.forEach(function (band) {
      var hit = rows.filter(band.test);
      if (hit.length) groups.push({ title: band.label, rows: hit });
    });
    return groups;
  }

  var COLUMNS = [
    { key: 'name', label: '股票', align: 'left', sortable: true },
    { key: 'industry', label: '行业', align: 'left', sortable: true },
    { key: 'price', label: '现价', sortable: true },
    { key: 'changePct', label: '涨跌幅', sortable: true },
    { key: 'volume', label: '成交量(万手)', sortable: true },
    { key: 'turnover', label: '换手率', sortable: true },
    { key: 'netInflow', label: '主力净流入(亿)', sortable: true },
    { key: 'pe', label: 'PE', sortable: true },
    { key: 'pb', label: 'PB', sortable: true },
    { key: 'pattern', label: '技术形态', sortable: true },
    { key: 'instHolding', label: '机构持仓', sortable: true },
    { key: 'pools', label: '所属股票池', sortable: false, align: 'left' },
    { key: 'op', label: '操作', sortable: false }
  ];

  function tableHeadHtml() {
    var html = '<thead><tr><th class="cell-check"><input type="checkbox" id="checkAllCompare" title="全选当前结果参与对比" /></th>';
    COLUMNS.forEach(function (col) {
      var cls = (col.align === 'left' ? 't-left ' : '') + (col.sortable ? 'sortable' : '');
      var arrow = '';
      if (state.sort.key === col.key) arrow = '<span class="sort-arrow">' + (state.sort.dir === 'asc' ? '▲' : '▼') + '</span>';
      html += '<th class="' + cls.trim() + '"' + (col.sortable ? ' data-sort="' + col.key + '"' : '') + '>' +
        col.label + arrow + '</th>';
    });
    html += '</tr></thead>';
    return html;
  }

  function rowHtml(s) {
    var checked = state.compare.indexOf(s.code) >= 0;
    var inWatch = state.watch.indexOf(s.code) >= 0;
    var poolTags = s.pools.length
      ? s.pools.map(function (k) {
          return '<span class="tag pool-' + k + '">' + POOL_MAP[k].label + '</span>';
        }).join(' ')
      : '<span class="muted">未入池</span>';
    var barW = Math.max(2, Math.min(100, s.instHolding));
    var barCls = s.instHolding >= 50 ? ' up' : '';
    return '<tr class="' + (checked ? 'is-selected' : '') + '" data-code="' + s.code + '">' +
      '<td class="cell-check"><input type="checkbox" data-compare="' + s.code + '"' + (checked ? ' checked' : '') + ' /></td>' +
      '<td class="t-left"><div class="cell-stock"><span class="name">' + esc(s.name) +
        '</span><span class="code">' + esc(s.code) + '</span></div></td>' +
      '<td class="t-left">' + esc(s.industry) + '</td>' +
      '<td>' + fmt(s.price, 2) + '</td>' +
      '<td class="' + pctClass(s.changePct) + '">' + signed(s.changePct, 2, '%') + '</td>' +
      '<td>' + fmt(s.volume, 1) + '</td>' +
      '<td>' + fmt(s.turnover, 2) + '</td>' +
      '<td class="' + pctClass(s.netInflow) + '">' + signed(s.netInflow, 2) + '</td>' +
      '<td>' + fmt(s.pe, 1) + '</td>' +
      '<td>' + fmt(s.pb, 2) + '</td>' +
      '<td><span class="tag">' + esc(s.pattern) + '</span></td>' +
      '<td><span class="mini-bar' + barCls + '"><span style="width:' + barW + '%"></span></span> ' + fmt(s.instHolding, 1) + '%</td>' +
      '<td class="t-left">' + poolTags + '</td>' +
      '<td><button type="button" class="link-btn" data-watch="' + s.code + '">' +
        (inWatch ? '移出自选' : '加入自选') + '</button></td>' +
    '</tr>';
  }
  function bindTableEvents(table) {
    Array.prototype.forEach.call(table.querySelectorAll('th[data-sort]'), function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        if (state.sort.key === key) state.sort.dir = state.sort.dir === 'desc' ? 'asc' : 'desc';
        else { state.sort.key = key; state.sort.dir = 'desc'; }
        renderList();
      });
    });

    Array.prototype.forEach.call(table.querySelectorAll('[data-compare]'), function (cb) {
      cb.addEventListener('change', function () {
        var code = cb.getAttribute('data-compare');
        var idx = state.compare.indexOf(code);
        if (cb.checked) {
          if (idx < 0) state.compare.push(code);
          if (state.compare.length > 4) {
            state.compare.splice(4);
            toast('最多同时对比 4 只股票');
          }
        } else if (idx >= 0) {
          state.compare.splice(idx, 1);
        }
        renderList();
        renderCompare();
      });
    });

    var all = $('checkAllCompare');
    if (all) {
      all.addEventListener('change', function () {
        if (all.checked) {
          var codes = [];
          Array.prototype.forEach.call(table.querySelectorAll('tbody tr[data-code]'), function (tr) {
            codes.push(tr.getAttribute('data-code'));
          });
          state.compare = codes.slice(0, 4);
          if (codes.length > 4) toast('已选取前 4 只股票参与对比');
        } else {
          state.compare = [];
        }
        renderList();
        renderCompare();
      });
    }

    Array.prototype.forEach.call(table.querySelectorAll('[data-watch]'), function (btn) {
      btn.addEventListener('click', function () { toggleWatch(btn.getAttribute('data-watch')); });
    });
  }

  function renderList() {
    var rows = D.stocks.filter(matchStock).sort(comparator);
    $('resultCount').textContent = rows.length + ' / ' + D.stocks.length + ' 只';

    var table = $('stockTable');
    var groups = groupRows(rows);
    var body = '<tbody>';
    if (!rows.length) {
      body += '<tr><td colspan="14"><div class="empty-state">当前条件下没有匹配的股票，试着放宽筛选条件或切换股票池</div></td></tr>';
    } else {
      groups.forEach(function (g) {
        if (g.title) {
          body += '<tr class="group-row"><td colspan="14">' + esc(g.title) + ' · ' + g.rows.length + ' 只</td></tr>';
        }
        g.rows.forEach(function (s) { body += rowHtml(s); });
      });
    }
    body += '</tbody>';
    table.innerHTML = tableHeadHtml() + body;
    bindTableEvents(table);

    renderActiveChips();
    renderFilterSummary(rows.length);
    renderWatchCount();
  }

  var CLEAR_MAP = {
    volume: 'volumeMin', turnover: 'turnoverMin', inflow: 'inflowMin',
    pe: 'peMax', pb: 'pbMax', inst: 'instMin'
  };

  function activeFilterList() {
    var f = state.filters, out = [];
    if (state.industry) out.push({ id: 'industry', text: '行业：' + state.industry });
    if (f.changeMin !== null || f.changeMax !== null) {
      out.push({
        id: 'change',
        text: '涨跌幅 ' + (f.changeMin === null ? '不限' : f.changeMin) + '% ~ ' +
          (f.changeMax === null ? '不限' : f.changeMax) + '%'
      });
    }
    if (f.volumeMin !== null) out.push({ id: 'volume', text: '成交量 ≥ ' + f.volumeMin + ' 万手' });
    if (f.turnoverMin !== null) out.push({ id: 'turnover', text: '换手率 ≥ ' + f.turnoverMin + '%' });
    if (f.inflowMin !== null) out.push({ id: 'inflow', text: '资金净流入 ≥ ' + f.inflowMin + ' 亿' });
    if (f.peMax !== null) out.push({ id: 'pe', text: 'PE ≤ ' + f.peMax });
    if (f.pbMax !== null) out.push({ id: 'pb', text: 'PB ≤ ' + f.pbMax });
    if (f.patterns.length) out.push({ id: 'pattern', text: '形态：' + f.patterns.join(' / ') });
    if (f.instMin !== null) out.push({ id: 'inst', text: '机构持仓 ≥ ' + f.instMin + '%' });
    return out;
  }

  function renderActiveChips() {
    var list = activeFilterList();
    var wrap = $('activeChips');
    wrap.innerHTML = list.map(function (it) {
      return '<span class="active-chip">' + esc(it.text) +
        '<button type="button" data-clear="' + it.id + '" title="移除该条件">×</button></span>';
    }).join('');

    Array.prototype.forEach.call(wrap.querySelectorAll('[data-clear]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-clear');
        if (id === 'industry') state.industry = null;
        else if (id === 'change') { state.filters.changeMin = null; state.filters.changeMax = null; }
        else if (id === 'pattern') state.filters.patterns = [];
        else if (CLEAR_MAP[id]) state.filters[CLEAR_MAP[id]] = null;
        state.preset = null;
        syncFilterInputs();
        renderPresets();
        renderList();
      });
    });
  }

  function renderFilterSummary(hit) {
    var list = activeFilterList();
    var poolText = state.pool === 'all' ? '全部股票' : POOL_MAP[state.pool].label;
    var sortLabel = state.sort.key;
    COLUMNS.forEach(function (c) { if (c.key === state.sort.key) sortLabel = c.label; });
    var sortText = '按 ' + sortLabel + (state.sort.dir === 'desc' ? ' 降序' : ' 升序');
    $('filterSummary').innerHTML =
      '股票池：<b>' + esc(poolText) + '</b><br />' +
      '命中：<b>' + hit + '</b> 只 · ' + esc(sortText) + '<br />' +
      (list.length ? '生效条件 ' + list.length + ' 项' : '未设置筛选条件');
  }

  function renderWatchCount() {
    var badge = $('navWatchCount');
    if (badge) badge.textContent = state.watch.length;
  }

  function toggleWatch(code) {
    var s = stockByCode(code);
    var idx = state.watch.indexOf(code);
    if (idx >= 0) {
      state.watch.splice(idx, 1);
      toast('已移出自选：' + (s ? s.name : code));
    } else {
      state.watch.push(code);
      toast('已加入自选：' + (s ? s.name : code));
    }
    saveWatch();
    renderList();
    renderPicks();
    renderWatchCount();
  }
  /* =====================================================
   * 多股对比 / 建议备选股 / 视图切换 / 联动
   * ===================================================== */
  var COMPARE_METRICS = [
    { key: 'price', label: '现价', digits: 2 },
    { key: 'changePct', label: '涨跌幅', digits: 2, pct: true, best: 'max' },
    { key: 'turnover', label: '换手率(%)', digits: 2, best: 'max' },
    { key: 'volume', label: '成交量(万手)', digits: 1, best: 'max' },
    { key: 'netInflow', label: '主力净流入(亿)', digits: 2, signed: true, best: 'max' },
    { key: 'pe', label: 'PE', digits: 1, best: 'min' },
    { key: 'pb', label: 'PB', digits: 2, best: 'min' },
    { key: 'instHolding', label: '机构持仓(%)', digits: 1, best: 'max' },
    { key: 'pattern', label: '技术形态' },
    { key: 'pools', label: '所属股票池' }
  ];

  function renderCompare() {
    var drawer = $('compareDrawer');
    var table = $('compareTable');
    var list = [];
    state.compare.forEach(function (code) {
      var s = stockByCode(code);
      if (s) list.push(s);
    });
    $('compareCount').textContent = list.length + ' / 4';
    if (!list.length) {
      drawer.hidden = true;
      table.innerHTML = '';
      return;
    }
    drawer.hidden = false;

    var head = '<thead><tr><th class="t-left">指标</th>' +
      list.map(function (s) {
        return '<th>' + esc(s.name) + '<br /><span class="muted">' + esc(s.code) + '</span></th>';
      }).join('') + '</tr></thead>';

    var body = '<tbody>';
    COMPARE_METRICS.forEach(function (m) {
      var vals = list.map(function (s) { return s[m.key]; });
      var bestIdx = -1;
      if (m.best) {
        var nums = [];
        vals.forEach(function (v) { if (typeof v === 'number' && isFinite(v)) nums.push(v); });
        if (nums.length) {
          var target = m.best === 'max' ? Math.max.apply(null, nums) : Math.min.apply(null, nums);
          var uniq = nums.filter(function (n) { return n === target; }).length === 1;
          if (uniq) bestIdx = vals.indexOf(target);
        }
      }
      body += '<tr><td class="t-left">' + m.label + '</td>';
      list.forEach(function (s, i) {
        var v = s[m.key], txt, cls = '';
        if (m.key === 'pools') {
          txt = v.length ? v.map(function (k) { return POOL_MAP[k].label; }).join(' / ') : '未入池';
        } else if (typeof v === 'number') {
          txt = m.pct ? signed(v, m.digits, '%') : m.signed ? signed(v, m.digits) : fmt(v, m.digits);
          if (m.pct || m.signed) cls = pctClass(v);
        } else {
          txt = esc(v);
        }
        if (i === bestIdx) cls = (cls + ' best').trim();
        body += '<td class="' + cls + '">' + txt + '</td>';
      });
      body += '</tr>';
    });
    body += '</tbody>';
    table.innerHTML = head + body;
  }

  function renderPicks() {
    var wrap = $('pickGrid');
    wrap.innerHTML = D.picks.map(function (p) {
      var inWatch = state.watch.indexOf(p.code) >= 0;
      return '<article class="pick-card">' +
        '<div class="pick-head">' +
          '<div><div class="pick-name">' + esc(p.name) + '</div>' +
          '<div class="pick-code">' + esc(p.code) + ' · ' + esc(p.industry) + '</div></div>' +
          '<div class="pick-price"><div class="val ' + pctClass(p.changePct) + '">' + fmt(p.price, 2) + '</div>' +
          '<div class="' + pctClass(p.changePct) + '">' + signed(p.changePct, 2, '%') + '</div></div>' +
        '</div>' +
        '<div class="pick-block"><b>备选原因：</b>' + esc(p.reason) + '</div>' +
        '<div class="pick-metrics">' +
          '<div class="pick-metric"><div class="k">潜在上涨空间</div><div class="v up">' + esc(p.upside) + '</div></div>' +
          '<div class="pick-metric"><div class="k">建议止损点</div><div class="v down">' + esc(p.stopLoss) + '</div></div>' +
          '<div class="pick-metric"><div class="k">信心 · 周期</div><div class="v">' + esc(p.confidence) +
            ' · ' + esc(p.horizon) + '</div></div>' +
        '</div>' +
        '<div class="risk-line">风险提示：' + esc(p.risk) + '</div>' +
        '<div class="pick-actions">' +
          '<button type="button" class="primary-btn" data-pick-watch="' + p.code + '">' +
            (inWatch ? '已在自选' : '加入自选') + '</button>' +
          '<button type="button" class="ghost-btn" data-pick-compare="' + p.code + '">加入对比</button>' +
        '</div>' +
      '</article>';
    }).join('');

    Array.prototype.forEach.call(wrap.querySelectorAll('[data-pick-watch]'), function (btn) {
      btn.addEventListener('click', function () { toggleWatch(btn.getAttribute('data-pick-watch')); });
    });
    Array.prototype.forEach.call(wrap.querySelectorAll('[data-pick-compare]'), function (btn) {
      btn.addEventListener('click', function () {
        var code = btn.getAttribute('data-pick-compare');
        if (state.compare.indexOf(code) >= 0) { toast('该股票已在对比列表中'); return; }
        if (state.compare.length >= 4) { toast('最多同时对比 4 只股票'); return; }
        state.compare.push(code);
        renderList();
        renderCompare();
      });
    });
  }

  function drillToIndustry(name) {
    state.industry = name;
    state.pool = 'all';
    state.filters = emptyFilters();
    state.preset = null;
    state.group = 'industry';
    syncFilterInputs();
    renderPresets();
    renderPoolTabs();
    $('groupSelect').value = state.group;
    renderList();
    switchView('watchlist');
    toast('已跳转自选股并带入行业条件：' + name);
  }

  function switchView(view) {
    state.view = view;
    Array.prototype.forEach.call(document.querySelectorAll('.view-btn'), function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-view') === view);
    });
    Array.prototype.forEach.call(document.querySelectorAll('.view'), function (s) {
      s.classList.toggle('is-active', s.id === 'view-' + view);
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (view === 'home') renderHome();
  }

  function resetAll() {
    state.filters = emptyFilters();
    state.pool = 'all';
    state.industry = null;
    state.preset = null;
    state.group = 'none';
    state.sort = { key: 'changePct', dir: 'desc' };
    state.compare = [];
    $('groupSelect').value = 'none';
    syncFilterInputs();
    renderPresets();
    renderPoolTabs();
    renderList();
    renderCompare();
    renderPicks();
    toast('已重置全部筛选与排序条件');
  }

  function bindGlobalEvents() {
    Array.prototype.forEach.call(document.querySelectorAll('.view-btn'), function (b) {
      b.addEventListener('click', function () { switchView(b.getAttribute('data-view')); });
    });
    $('resetAllBtn').addEventListener('click', resetAll);
    $('resetFilterBtn').addEventListener('click', function () {
      state.filters = emptyFilters();
      state.preset = null;
      syncFilterInputs();
      renderPresets();
      renderList();
      toast('已清空筛选条件');
    });
    $('groupSelect').addEventListener('change', function (e) {
      state.group = e.target.value;
      renderList();
    });
    $('clearCompareBtn').addEventListener('click', function () {
      state.compare = [];
      renderList();
      renderCompare();
      toast('已清空对比列表');
    });
    $('closeCompareBtn').addEventListener('click', function () {
      $('compareDrawer').hidden = true;
    });
    window.addEventListener('resize', debounce(function () {
      if (state.view === 'home') renderHome();
    }, 220));
  }

  function init() {
    state.watch = loadWatch();
    buildFilterPanel();
    renderPresets();
    renderPoolTabs();
    bindGlobalEvents();
    renderHome();
    renderList();
    renderPicks();
    renderCompare();
    renderWatchCount();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
