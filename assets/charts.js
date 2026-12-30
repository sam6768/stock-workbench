/* =========================================================
 * charts.js —— 零依赖 Canvas 图表库（折线 / 双向柱 / 直方图 / 环形 / 横向进度条）
 * 全部使用原生 Canvas 2D 绘制，无任何外部依赖
 * ======================================================= */
window.Charts = (function () {
  'use strict';

  var COLOR = {
    up: '#ff4d4f',
    down: '#2ecc71',
    accent: '#4f8cff',
    text: '#a9b7c9',
    muted: '#7b8a9e',
    grid: 'rgba(44, 56, 73, .75)',
    axis: 'rgba(44, 56, 73, 1)'
  };
  var PALETTE = ['#4f8cff', '#ff4d4f', '#2ecc71', '#ffb020', '#a06bff', '#22d3ee', '#ff7ab6', '#7f8cff', '#4dd0a5', '#ffa94d'];

  /* 初始化画布，按设备像素比放大，返回逻辑宽高上下文 */
  function setup(canvas) {
    if (!canvas) return null;
    var dpr = window.devicePixelRatio || 1;
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(1, Math.floor(rect.width || canvas.clientWidth || 320));
    var h = Math.max(1, Math.floor(rect.height || canvas.clientHeight || 200));
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx: ctx, w: w, h: h };
  }

  function fmtNum(v, digits) {
    if (v === null || v === undefined || isNaN(v)) return '--';
    var d = digits === undefined ? 2 : digits;
    return Number(v).toFixed(d);
  }

  function signed(v, digits) {
    var s = fmtNum(Math.abs(v), digits === undefined ? 2 : digits);
    return (v > 0 ? '+' : v < 0 ? '-' : '') + s;
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  /* ---------- 折线图 ---------- */
  function line(canvas, opts) {
    var env = setup(canvas);
    if (!env) return;
    var ctx = env.ctx, w = env.w, h = env.h;
    opts = opts || {};
    var series = opts.series || [];
    if (!series.length) return;
    var pad = { l: 46, r: 14, t: 16, b: 24 };
    var iw = Math.max(10, w - pad.l - pad.r);
    var ih = Math.max(10, h - pad.t - pad.b);

    var min = Infinity, max = -Infinity, i, j;
    for (i = 0; i < series.length; i++) {
      var arr = series[i].data || [];
      for (j = 0; j < arr.length; j++) {
        if (arr[j] < min) min = arr[j];
        if (arr[j] > max) max = arr[j];
      }
    }
    if (!isFinite(min) || !isFinite(max)) return;
    if (min === max) { min -= 1; max += 1; }
    var span = max - min;
    min -= span * 0.12;
    max += span * 0.12;
    var len = series[0].data.length;

    function xAt(idx) { return pad.l + (len <= 1 ? iw / 2 : (iw * idx) / (len - 1)); }
    function yAt(v) { return pad.t + ih - ((v - min) / (max - min)) * ih; }

    /* 网格与 Y 轴刻度 */
    ctx.font = '10px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    var ticks = 4;
    for (i = 0; i <= ticks; i++) {
      var y = pad.t + (ih * i) / ticks;
      var val = max - ((max - min) * i) / ticks;
      ctx.strokeStyle = COLOR.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.l, y + .5);
      ctx.lineTo(pad.l + iw, y + .5);
      ctx.stroke();
      ctx.fillStyle = COLOR.muted;
      ctx.fillText(fmtNum(val, opts.valueDigits === undefined ? 2 : opts.valueDigits), pad.l - 8, y);
    }

    /* 折线与面积 */
    for (i = 0; i < series.length; i++) {
      var s = series[i];
      var color = s.color || COLOR.accent;
      if (s.area !== false && series.length === 1) {
        var grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + ih);
        grad.addColorStop(0, hexA(color, .32));
        grad.addColorStop(1, hexA(color, 0));
        ctx.beginPath();
        ctx.moveTo(xAt(0), yAt(s.data[0]));
        for (j = 1; j < s.data.length; j++) ctx.lineTo(xAt(j), yAt(s.data[j]));
        ctx.lineTo(xAt(s.data.length - 1), pad.t + ih);
        ctx.lineTo(xAt(0), pad.t + ih);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }
      ctx.beginPath();
      ctx.lineWidth = s.width || 2;
      ctx.strokeStyle = color;
      ctx.lineJoin = 'round';
      for (j = 0; j < s.data.length; j++) {
        var px = xAt(j), py = yAt(s.data[j]);
        if (j === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      /* 末点高亮 */
      var lx = xAt(s.data.length - 1), ly = yAt(s.data[s.data.length - 1]);
      ctx.beginPath();
      ctx.arc(lx, ly, 3, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx, ly, 6, 0, Math.PI * 2);
      ctx.fillStyle = hexA(color, .18);
      ctx.fill();
    }

    /* X 轴首末标注 */
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = COLOR.muted;
    var labels = opts.labels || [];
    if (labels.length) {
      ctx.fillText(labels[0], pad.l, pad.t + ih + 8);
      ctx.textAlign = 'right';
      ctx.fillText(labels[labels.length - 1], pad.l + iw, pad.t + ih + 8);
    }

    /* 右上角数值 */
    if (opts.footer) {
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = opts.footerColor || COLOR.text;
      ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(opts.footer, pad.l + iw, 2);
    }
  }

  /* ---------- 迷你走势线 ---------- */
  function sparkline(canvas, data, color) {
    var env = setup(canvas);
    if (!env || !data || data.length < 2) return;
    var ctx = env.ctx, w = env.w, h = env.h;
    var min = Math.min.apply(null, data), max = Math.max.apply(null, data);
    if (min === max) { min -= 1; max += 1; }
    var pad = 4;
    function xAt(i) { return (w * i) / (data.length - 1); }
    function yAt(v) { return pad + (h - pad * 2) - ((v - min) / (max - min)) * (h - pad * 2); }
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, hexA(color, .3));
    grad.addColorStop(1, hexA(color, 0));
    ctx.beginPath();
    ctx.moveTo(xAt(0), yAt(data[0]));
    for (var i = 1; i < data.length; i++) ctx.lineTo(xAt(i), yAt(data[i]));
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(xAt(0), yAt(data[0]));
    for (var k = 1; k < data.length; k++) ctx.lineTo(xAt(k), yAt(data[k]));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  function hexA(hex, alpha) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
  }  /* ---------- 双向柱状图（横向，零轴居中） ---------- */
  function divergingRows(canvas, items, opts) {
    var env = setup(canvas);
    if (!env || !items || !items.length) return;
    var ctx = env.ctx, w = env.w, h = env.h;
    opts = opts || {};
    var labelW = opts.labelWidth || 76;
    var valueW = opts.valueWidth || 62;
    var barL = labelW, barR = w - valueW;
    var barW = Math.max(20, barR - barL);
    var zero = barL + barW / 2;
    var maxAbs = 0;
    items.forEach(function (it) { maxAbs = Math.max(maxAbs, Math.abs(it.value)); });
    if (maxAbs <= 0) maxAbs = 1;

    var rowH = h / items.length;
    var bh = Math.max(5, Math.min(rowH * 0.46, 16));

    ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
    /* 零轴 */
    ctx.strokeStyle = COLOR.axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(zero + .5, 2);
    ctx.lineTo(zero + .5, h - 2);
    ctx.stroke();

    items.forEach(function (it, idx) {
      var cy = rowH * idx + rowH / 2;
      var positive = it.value >= 0;
      var len = (Math.abs(it.value) / maxAbs) * (barW / 2 - 2);
      var color = it.color || (positive ? COLOR.up : COLOR.down);
      var x = positive ? zero : zero - len;

      /* 标签 */
      ctx.fillStyle = COLOR.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.label, 2, cy);

      /* 轨道 */
      ctx.strokeStyle = 'rgba(44,56,73,.45)';
      ctx.beginPath();
      ctx.moveTo(barL, cy + .5);
      ctx.lineTo(barR, cy + .5);
      ctx.stroke();

      /* 柱体 */
      var grad = ctx.createLinearGradient(positive ? zero : zero - len, 0, positive ? zero + len : zero, 0);
      grad.addColorStop(0, hexA(color, .55));
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      roundRect(ctx, x, cy - bh / 2, Math.max(2, len), bh, 3);
      ctx.fill();

      /* 数值 */
      ctx.fillStyle = color;
      ctx.textAlign = 'right';
      var txt = (positive ? '+' : '-') + Math.abs(it.value).toFixed(opts.digits === undefined ? 2 : opts.digits) + (opts.unit || '');
      ctx.fillText(txt, w - 2, cy);
    });
  }

  /* ---------- 直方图（涨跌分布） ---------- */
  function histogram(canvas, bins, opts) {
    var env = setup(canvas);
    if (!env || !bins || !bins.length) return;
    var ctx = env.ctx, w = env.w, h = env.h;
    opts = opts || {};
    var pad = { l: 34, r: 10, t: 16, b: 30 };
    var iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    var maxCount = 0;
    bins.forEach(function (b) { maxCount = Math.max(maxCount, b.count); });
    if (maxCount <= 0) maxCount = 1;

    /* 网格 + Y 轴 */
    ctx.font = '10px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    var ticks = 3;
    for (var t = 0; t <= ticks; t++) {
      var y = pad.t + (ih * t) / ticks;
      ctx.strokeStyle = COLOR.grid;
      ctx.beginPath();
      ctx.moveTo(pad.l, y + .5);
      ctx.lineTo(pad.l + iw, y + .5);
      ctx.stroke();
      ctx.fillStyle = COLOR.muted;
      ctx.fillText(String(Math.round(maxCount - (maxCount * t) / ticks)), pad.l - 6, y);
    }

    var step = iw / bins.length;
    var barW = Math.min(step * 0.66, 34);
    bins.forEach(function (b, i) {
      var cx = pad.l + step * i + step / 2;
      var bh = (b.count / maxCount) * ih;
      var color = b.dir === 'up' ? COLOR.up : b.dir === 'down' ? COLOR.down : COLOR.muted;
      var grad = ctx.createLinearGradient(0, pad.t + ih - bh, 0, pad.t + ih);
      grad.addColorStop(0, hexA(color, .95));
      grad.addColorStop(1, hexA(color, .35));
      ctx.fillStyle = grad;
      roundRect(ctx, cx - barW / 2, pad.t + ih - bh, barW, bh, 3);
      ctx.fill();

      /* 数量 */
      ctx.fillStyle = COLOR.text;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.font = '10px "PingFang SC", "Microsoft YaHei", sans-serif';
      if (barW > 20) ctx.fillText(String(b.count), cx, pad.t + ih - bh - 2);

      /* 区间标签 */
      ctx.fillStyle = COLOR.muted;
      ctx.textBaseline = 'top';
      if (step > 30) ctx.fillText(b.label, cx, pad.t + ih + 6);
    });
  }

  /* ---------- 环形图 ---------- */
  function donut(canvas, items, opts) {
    var env = setup(canvas);
    if (!env || !items || !items.length) return;
    var ctx = env.ctx, w = env.w, h = env.h;
    opts = opts || {};
    var total = 0;
    items.forEach(function (it) { total += Math.abs(it.value); });
    if (total <= 0) return;

    var cx = w / 2, cy = h / 2;
    var r = Math.min(w, h) * 0.40;
    var inner = r * (opts.innerRatio === undefined ? 0.62 : opts.innerRatio);
    var start = -Math.PI / 2;
    var gap = items.length > 1 ? 0.022 : 0;

    items.forEach(function (it, i) {
      var angle = (Math.abs(it.value) / total) * Math.PI * 2;
      var color = it.color || PALETTE[i % PALETTE.length];
      ctx.beginPath();
      ctx.arc(cx, cy, r, start + gap / 2, start + angle - gap / 2);
      ctx.arc(cx, cy, inner, start + angle - gap / 2, start + gap / 2, true);
      ctx.closePath();
      var grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      grad.addColorStop(0, hexA(color, .95));
      grad.addColorStop(1, hexA(color, .55));
      ctx.fillStyle = grad;
      ctx.fill();
      start += angle;
    });

    /* 中心文字 */
    if (opts.centerValue) {
      ctx.fillStyle = '#e7eef9';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = '600 17px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(opts.centerValue, cx, cy - 6);
      if (opts.centerLabel) {
        ctx.fillStyle = COLOR.muted;
        ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillText(opts.centerLabel, cx, cy + 14);
      }
    }
  }

  /* ---------- 横向进度条 ---------- */
  function hbar(canvas, items, opts) {
    var env = setup(canvas);
    if (!env || !items || !items.length) return;
    var ctx = env.ctx, w = env.w, h = env.h;
    opts = opts || {};
    var labelW = opts.labelWidth || 64;
    var valueW = opts.valueWidth || 58;
    var trackL = labelW, trackR = w - valueW;
    var trackW = Math.max(10, trackR - trackL);
    var max = opts.max || 0;
    if (!max) items.forEach(function (it) { max = Math.max(max, Math.abs(it.value)); });
    if (max <= 0) max = 1;
    var rowH = h / items.length;
    var bh = Math.max(5, Math.min(rowH * 0.42, 12));

    ctx.font = '11px "PingFang SC", "Microsoft YaHei", sans-serif';
    items.forEach(function (it, idx) {
      var cy = rowH * idx + rowH / 2;
      var color = it.color || COLOR.accent;
      var ratio = Math.min(1, Math.abs(it.value) / max);

      ctx.fillStyle = COLOR.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(it.label, 2, cy);

      ctx.fillStyle = 'rgba(33,43,57,.95)';
      roundRect(ctx, trackL, cy - bh / 2, trackW, bh, bh / 2);
      ctx.fill();

      var grad = ctx.createLinearGradient(trackL, 0, trackL + trackW * ratio, 0);
      grad.addColorStop(0, hexA(color, .6));
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      roundRect(ctx, trackL, cy - bh / 2, Math.max(3, trackW * ratio), bh, bh / 2);
      ctx.fill();

      ctx.fillStyle = color;
      ctx.textAlign = 'right';
      var txt = (it.display !== undefined) ? it.display : (it.value.toFixed(opts.digits === undefined ? 2 : opts.digits) + (opts.unit || ''));
      ctx.fillText(txt, w - 2, cy);
    });
  }

  return {
    COLOR: COLOR,
    PALETTE: PALETTE,
    line: line,
    sparkline: sparkline,
    divergingRows: divergingRows,
    histogram: histogram,
    donut: donut,
    hbar: hbar,
    hexA: hexA
  };
})();