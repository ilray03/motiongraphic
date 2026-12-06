/* Deterministic 60fps Motion Design Runtime injected into Playwright scenes (1920x1080)
   Aesthetic: CRT scanlines, atmospheric volumetric beams, 2.5D UI cards, shattered-glass impacts,
   saffron highlights, and exact word-timestamp synchronization. */
window.MotionLib = (function () {
  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }
  function easeOutCubic(t) {
    var x = clamp01(t);
    return 1 - Math.pow(1 - x, 3);
  }
  function easeOutBack(t) {
    var x = clamp01(t);
    var c1 = 1.70158;
    var c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }
  function prng(seed) {
    var x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }
  function roundRect(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawBackdrop(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var g = ctx.createRadialGradient(w * 0.5, h * 0.42, 60, w * 0.5, h * 0.5, w * 0.75);
    g.addColorStop(0, opts.bg2 || '#171924');
    g.addColorStop(1, opts.bg || '#050508');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.strokeStyle = opts.gridColor || 'rgba(127,160,224,0.06)';
    ctx.lineWidth = 1;
    var step = 72;
    var drift = ((tMs / 1000) * 18) % step;
    for (var x = -step + drift; x < w + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (var y = -step + drift * 0.5; y < h + step; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    var b1 = ctx.createLinearGradient(0, 0, w * 0.65, h * 0.75);
    b1.addColorStop(0, 'rgba(127,160,224,0.09)');
    b1.addColorStop(1, 'transparent');
    ctx.fillStyle = b1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w * 0.45, 0);
    ctx.lineTo(w * 0.85, h);
    ctx.lineTo(w * 0.1, h);
    ctx.closePath();
    ctx.fill();

    var b2 = ctx.createRadialGradient(w * 0.82, h * 0.28, 10, w * 0.82, h * 0.28, 420);
    b2.addColorStop(0, 'rgba(243,178,27,0.12)');
    b2.addColorStop(1, 'transparent');
    ctx.fillStyle = b2;
    ctx.fillRect(0, 0, w, h);

    for (var i = 0; i < 18; i++) {
      var bx = prng(i * 17 + 2) * w + Math.sin(tMs * 0.0008 + i) * 24;
      var by = prng(i * 31 + 5) * h + Math.cos(tMs * 0.0006 + i) * 18;
      var br = 2 + prng(i * 7) * 5;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(243,178,27,0.22)' : 'rgba(127,160,224,0.2)';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCrtScanlines(ctx, w, h) {
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    for (var y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1.5);
    }
    var vig = ctx.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.72);
    vig.addColorStop(0, 'transparent');
    vig.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function drawGlassShatter(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var at = opts.atMs || 2800;
    if (tMs < at) return;
    var p = clamp01((tMs - at) / 1400);
    var ox = opts.x || w * 0.68;
    var oy = opts.y || h * 0.44;
    var alpha = Math.max(0.25, 1 - p * 0.65);

    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.75 * alpha) + ')';
    ctx.lineWidth = 2.5;
    for (var i = 0; i < 14; i++) {
      var ang = (i / 14) * Math.PI * 2 + prng(i) * 0.25;
      var len = (240 + prng(i * 9) * 520) * easeOutCubic(Math.min(1, p * 4));
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      var midX = ox + Math.cos(ang + 0.06) * (len * 0.5);
      var midY = oy + Math.sin(ang + 0.06) * (len * 0.5);
      ctx.lineTo(midX, midY);
      ctx.lineTo(ox + Math.cos(ang) * len, oy + Math.sin(ang) * len);
      ctx.stroke();
    }
    for (var r = 1; r <= 3; r++) {
      ctx.beginPath();
      ctx.arc(ox, oy, r * 95 * easeOutCubic(Math.min(1, p * 4)), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawKineticWords(ctx, w, h, tMs, wordTimestamps, opts) {
    if (!wordTimestamps || !wordTimestamps.length) return;
    opts = opts || {};
    var accent = opts.accent || '#F3B21B';
    var activeIdx = -1;
    for (var i = 0; i < wordTimestamps.length; i++) {
      if (tMs >= wordTimestamps[i].startMs) activeIdx = i;
    }
    if (activeIdx < 0) activeIdx = 0;

    var chunkSize = 6;
    var chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
    var visible = wordTimestamps.slice(chunkStart, chunkStart + chunkSize);

    ctx.save();
    var fontSize = opts.fontSize || 46;
    ctx.font = '600 ' + fontSize + 'px Geist, "Segoe UI", system-ui, sans-serif';

    var wordWidths = visible.map(function (wt) {
      return ctx.measureText(wt.word).width;
    });
    var spaceW = 20;
    var totalW =
      wordWidths.reduce(function (a, b) {
        return a + b;
      }, 0) +
      Math.max(0, visible.length - 1) * spaceW;

    var boxY = opts.y || h * 0.87;
    var padX = 32;
    var boxH = fontSize * 1.7;

    ctx.fillStyle = 'rgba(8,8,12,0.82)';
    roundRect(ctx, (w - totalW) / 2 - padX, boxY - boxH / 2, totalW + padX * 2, boxH, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    var curX = (w - totalW) / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    visible.forEach(function (wt, idx) {
      var ww = wordWidths[idx];
      var isCur = chunkStart + idx === activeIdx;
      var age = clamp01((tMs - wt.startMs) / 140);
      var pop = isCur ? 1 + 0.1 * Math.sin(age * Math.PI) : 1;
      ctx.save();
      ctx.translate(curX + ww / 2, boxY);
      ctx.scale(pop, pop);
      ctx.fillStyle = isCur ? accent : '#F4F4F6';
      ctx.fillText(wt.word, 0, 0);
      ctx.restore();
      curX += ww + spaceW;
    });
    ctx.restore();
  }

  function drawMountain(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var crackAt = opts.crackAtMs || 3500;
    var destroyAt = opts.destroyAtMs || 5200;
    var mx = opts.x || w * 0.72;
    var my = opts.y || h * 0.78;
    var mw = opts.w || 580;
    var mh = opts.h || 480;

    ctx.save();
    var sg = ctx.createRadialGradient(mx, my - mh * 0.5, 40, mx, my - mh * 0.4, 520);
    sg.addColorStop(0, 'rgba(255,140,48,0.28)');
    sg.addColorStop(0.5, 'rgba(168,85,247,0.12)');
    sg.addColorStop(1, 'transparent');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, w, h);

    if (tMs < destroyAt) {
      var shake = tMs >= crackAt ? Math.sin(tMs * 0.09) * 16 * (1 - clamp01((tMs - crackAt) / 900)) : 0;
      ctx.translate(shake, 0);
      var grad = ctx.createLinearGradient(mx, my - mh, mx, my);
      grad.addColorStop(0, '#6a729c');
      grad.addColorStop(0.35, '#2f344d');
      grad.addColorStop(1, '#141620');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(mx - mw / 2, my);
      ctx.lineTo(mx, my - mh);
      ctx.lineTo(mx + mw / 2, my);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(244,247,255,0.9)';
      ctx.beginPath();
      ctx.moveTo(mx, my - mh);
      ctx.lineTo(mx - mw * 0.14, my - mh * 0.68);
      ctx.lineTo(mx - mw * 0.03, my - mh * 0.74);
      ctx.lineTo(mx + mw * 0.14, my - mh * 0.68);
      ctx.closePath();
      ctx.fill();

      if (tMs >= crackAt) {
        ctx.strokeStyle = '#FFC84A';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(mx - 24, my - mh * 0.72);
        ctx.lineTo(mx + 14, my - mh * 0.48);
        ctx.lineTo(mx - 20, my - mh * 0.25);
        ctx.lineTo(mx + 26, my - mh * 0.05);
        ctx.stroke();
      }
    } else {
      var p = clamp01((tMs - destroyAt) / 1400);
      for (var i = 0; i < 32; i++) {
        var ang = prng(i * 7 + 1) * Math.PI * 2;
        var spd = 180 + prng(i * 11 + 3) * 540;
        var fx = mx + Math.cos(ang) * spd * p;
        var fy = my - mh * 0.45 + Math.sin(ang) * spd * p + p * p * 320;
        var sz = (22 + prng(i * 5) * 36) * (1 - p * 0.55);
        ctx.save();
        ctx.translate(fx, fy);
        ctx.rotate(p * 6 * (prng(i) - 0.5));
        ctx.globalAlpha = 1 - p;
        ctx.fillStyle = i % 3 === 0 ? '#FFC84A' : '#4a5070';
        ctx.beginPath();
        ctx.moveTo(-sz / 2, sz / 2);
        ctx.lineTo(0, -sz / 2);
        ctx.lineTo(sz / 2, sz / 2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawUnicornCat(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var cx = opts.x || w * 0.28;
    var cy = opts.y || h * 0.58;
    var fireStart = opts.fireStartMs || 900;
    var laserStart = opts.laserStartMs || 2100;
    var bob = Math.sin(tMs * 0.008) * 10;

    ctx.save();
    ctx.translate(cx, cy + bob);

    var mg = ctx.createRadialGradient(0, 145, 10, 0, 145, 290);
    mg.addColorStop(0, 'rgba(92,199,154,0.48)');
    mg.addColorStop(1, 'transparent');
    ctx.fillStyle = mg;
    ctx.fillRect(-320, 60, 640, 200);

    ctx.fillStyle = '#F7F7FC';
    ctx.beginPath();
    ctx.ellipse(0, 14, 125, 72, -0.35, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(102, -76, 44, 64, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(142, -112, 50, 32, 0.15, 0, Math.PI * 2);
    ctx.fill();

    ['#FF4FD8', '#FFC84A', '#F472B6', '#7FA0E0'].forEach(function (c, i) {
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.arc(64 - i * 16, -94 + i * 21, 20, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = '#FFC84A';
    ctx.beginPath();
    ctx.moveTo(146, -138);
    ctx.lineTo(188, -206);
    ctx.lineTo(164, -128);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#E67E22';
    ctx.beginPath();
    ctx.ellipse(-6, -68, 36, 46, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-2, -124, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-28, -142);
    ctx.lineTo(-22, -172);
    ctx.lineTo(-6, -148);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(6, -148);
    ctx.lineTo(22, -172);
    ctx.lineTo(24, -142);
    ctx.fill();
    ctx.fillStyle = tMs >= laserStart ? '#FF3D9A' : '#FFE066';
    ctx.beginPath();
    ctx.arc(10, -128, 5, 0, Math.PI * 2);
    ctx.arc(22, -126, 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#27272a';
    roundRect(ctx, 18, -92, 132, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#F3B21B';
    roundRect(ctx, 56, -70, 26, 30, 4);
    ctx.fill();

    if (tMs >= fireStart) {
      ctx.fillStyle = '#FFC84A';
      for (var b = 0; b < 7; b++) {
        var bx = 158 + (((tMs - fireStart) * 1.15 + b * 115) % 680);
        roundRect(ctx, bx, -86 + Math.sin(b * 3) * 8, 24, 6, 3);
        ctx.fill();
      }
    }

    if (tMs >= laserStart) {
      var lx = 18;
      var ly = -127;
      ctx.strokeStyle = '#FF3D9A';
      ctx.lineWidth = 11;
      ctx.shadowColor = '#FF3D9A';
      ctx.shadowBlur = 28;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + 960, ly + 72);
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    ctx.restore();
  }

  function drawWordCrash(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var at = opts.triggerMs || 2800;
    var hideAt = opts.hideAtMs || 999999;
    if (tMs < at || tMs >= hideAt) return;
    var p = clamp01((tMs - at) / 380);
    var scale = 2.8 - 1.8 * easeOutCubic(p);
    var x = opts.x || w * 0.68;
    var y = opts.y || h * 0.45;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.rotate(-0.06);
    ctx.font = '800 96px Geist, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillText((opts.word || 'IMPACT').toUpperCase(), 5, 7);
    ctx.fillStyle = opts.color || '#FFC84A';
    ctx.fillText((opts.word || 'IMPACT').toUpperCase(), 0, 0);
    ctx.restore();
  }

  function drawDustyNLE(ctx, w, h, tMs, opts) {
    opts = opts || {};
    ctx.save();
    var fw = w * 0.88;
    var fh = h * 0.82;
    var fx = (w - fw) / 2;
    var fy = (h - fh) / 2;
    ctx.fillStyle = '#121318';
    roundRect(ctx, fx, fy, fw, fh, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    roundRect(ctx, fx + 18, fy + 58, fw * 0.22, fh * 0.5, 10);
    ctx.fill();
    roundRect(ctx, fx + fw * 0.76, fy + 58, fw * 0.22, fh * 0.5, 10);
    ctx.fill();

    ctx.fillStyle = '#9ca3af';
    ctx.font = '500 20px "Geist Mono", monospace';
    ctx.fillText(opts.title || 'After Effects · Composition Final_v2', fx + 24, fy + 38);
    ctx.font = '400 16px "Geist Mono", monospace';
    ctx.fillStyle = '#6b7280';
    ['Projet', 'Final_v2.aep', 'Deep Glow', 'Turbulent', 'CC Bend It'].forEach(function (lbl, idx) {
      ctx.fillText(lbl, fx + 34, fy + 94 + idx * 34);
      ctx.fillText(lbl, fx + fw * 0.775, fy + 94 + idx * 34);
    });

    var tlY = fy + fh * 0.6;
    ctx.fillStyle = '#09090d';
    roundRect(ctx, fx + 18, tlY, fw - 36, fh * 0.36, 12);
    ctx.fill();

    var colors = ['#7FA0E0', '#5CC79A', '#F3B21B', '#F472B6'];
    for (var r = 0; r < 4; r++) {
      for (var c = 0; c < 6; c++) {
        ctx.fillStyle = colors[(r + c) % colors.length];
        ctx.globalAlpha = 0.55;
        roundRect(ctx, fx + 44 + c * 255, tlY + 20 + r * 48, 220, 30, 6);
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = '#FFC84A';
        ctx.beginPath();
        ctx.arc(fx + 62 + c * 255, tlY + 35 + r * 48, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = 'rgba(255,255,255,0.34)';
    ctx.lineWidth = 2;
    [fx, fx + fw].forEach(function (cornerX, side) {
      for (var i = 0; i < 6; i++) {
        var ang = side === 0 ? (i / 5) * (Math.PI / 2) : Math.PI / 2 + (i / 5) * (Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(cornerX, fy);
        ctx.lineTo(cornerX + Math.cos(ang) * 320, fy + Math.sin(ang) * 320);
        ctx.stroke();
      }
      for (var ring = 1; ring <= 4; ring++) {
        ctx.beginPath();
        ctx.arc(cornerX, fy, ring * 66, side === 0 ? 0 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI);
        ctx.stroke();
      }
    });

    var spY = fy + 50 + easeOutCubic(clamp01(tMs / 3000)) * 280;
    var spX = fx + fw - 130;
    ctx.beginPath();
    ctx.moveTo(spX, fy);
    ctx.lineTo(spX, spY);
    ctx.stroke();
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(spX, spY, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (var leg = -1; leg <= 1; leg += 2) {
      for (var k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(spX, spY);
        ctx.lineTo(spX + leg * (26 + k * 4), spY - 14 + k * 10);
        ctx.stroke();
      }
    }

    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    for (var d = 0; d < 30; d++) {
      var dx = fx + prng(d * 13) * fw + Math.sin(tMs * 0.001 + d) * 18;
      var dy = fy + prng(d * 29) * fh + Math.cos(tMs * 0.0008 + d) * 12;
      ctx.beginPath();
      ctx.arc(dx, dy, 2 + prng(d) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawNewspaperCharacter(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var cx = opts.x || w * 0.5;
    var cy = opts.y || h * 0.52;
    var panicAt = opts.panicAtMs || 1800;
    var panicking = tMs >= panicAt;
    var jiggle = panicking ? Math.sin(tMs * 0.045) * 12 : Math.sin(tMs * 0.005) * 3;

    ctx.save();
    var lamp = ctx.createRadialGradient(cx, cy - 20, 30, cx, cy, 380);
    lamp.addColorStop(0, panicking ? 'rgba(255,107,44,0.34)' : 'rgba(243,178,27,0.22)');
    lamp.addColorStop(1, 'transparent');
    ctx.fillStyle = lamp;
    ctx.fillRect(0, 0, w, h);

    ctx.translate(cx + jiggle, cy + (panicking ? Math.abs(Math.cos(tMs * 0.04)) * -14 : 0));

    ctx.fillStyle = '#E5DFD0';
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 4;
    roundRect(ctx, -105, -165, 210, 240, 28);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(20,20,20,0.18)';
    for (var l = 0; l < 6; l++) {
      ctx.fillRect(-82, -142 + l * 14, 164, 5);
    }

    ctx.fillStyle = '#23242c';
    roundRect(ctx, -160, 58, 320, 195, 48);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E5DFD0';
    ctx.beginPath();
    ctx.moveTo(-40, 58);
    ctx.lineTo(0, 155);
    ctx.lineTo(40, 58);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-38, -46, panicking ? 26 : 20, 0, Math.PI * 2);
    ctx.arc(38, -46, panicking ? 26 : 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(-38, -46, panicking ? 7 : 10, 0, Math.PI * 2);
    ctx.arc(38, -46, panicking ? 7 : 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#111';
    ctx.beginPath();
    var open = panicking ? 36 : 8 + Math.abs(Math.sin(tMs * 0.025)) * 18;
    ctx.ellipse(0, 18, 28, open, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#23242c';
    ctx.lineWidth = 30;
    ctx.lineCap = 'round';
    var armAng = panicking ? Math.sin(tMs * 0.04) * 0.65 - 0.95 : 0.2;
    ctx.beginPath();
    ctx.moveTo(-145, 92);
    ctx.lineTo(-235, 92 + Math.sin(armAng) * 120);
    ctx.moveTo(145, 92);
    ctx.lineTo(235, 92 - Math.sin(armAng) * 120);
    ctx.stroke();

    ctx.restore();
  }

  function drawFireParticles(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var igniteAt = opts.igniteAtMs || 1500;
    if (tMs < igniteAt) return;
    var ox = opts.originX || w * 0.5;
    var oy = opts.originY || h * 0.64;
    var age = (tMs - igniteAt) / 1000;
    var spread = Math.min(1, age * 0.9);

    ctx.save();
    for (var i = 0; i < 48; i++) {
      var life = ((age * (0.9 + prng(i) * 0.95) + prng(i * 3)) % 1);
      var px = ox + (prng(i * 19) - 0.5) * 360 * spread;
      var py = oy - life * 390 * spread;
      var r = (1 - life) * 56 * spread;
      ctx.globalAlpha = (1 - life) * 0.88;
      ctx.fillStyle = life < 0.35 ? '#FFE066' : life < 0.7 ? '#FF7A1A' : '#EF4444';
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2, r), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawCursor(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var startMs = opts.startMs || 100;
    var dropAtMs = opts.dropAtMs || 1500;
    var p = easeOutCubic(clamp01((tMs - startMs) / Math.max(100, dropAtMs - startMs)));
    var x = (opts.fromX || w * 0.15) + ((opts.toX || w * 0.5) - (opts.fromX || w * 0.15)) * p;
    var y = (opts.fromY || h * 0.82) + ((opts.toY || h * 0.45) - (opts.fromY || h * 0.82)) * p;

    ctx.save();
    if (opts.payload === 'flame' && tMs < dropAtMs) {
      ctx.fillStyle = 'rgba(20,20,26,0.9)';
      roundRect(ctx, x - 90, y + 36, 220, 40, 10);
      ctx.fill();
      ctx.strokeStyle = '#FF6B2C';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '500 16px "Geist Mono", monospace';
      ctx.fillText('flammes.mp4', x - 34, y + 61);
      ctx.fillStyle = '#FF6B2C';
      ctx.beginPath();
      ctx.arc(x - 62, y + 56, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + 42);
    ctx.lineTo(x + 14, y + 31);
    ctx.lineTo(x + 30, y + 31);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function drawRobotLoupe(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var cx = opts.x || w * 0.5;
    var cy = opts.y || h * 0.48;
    ctx.save();

    var tlY = h * 0.72;
    ctx.fillStyle = '#121319';
    roundRect(ctx, w * 0.1, tlY, w * 0.8, 118, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (var i = 0; i < 7; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#7FA0E0' : '#5CC79A';
      roundRect(ctx, w * 0.125 + i * 205, tlY + 24, 180, 68, 10);
      ctx.fill();
    }

    ctx.fillStyle = '#EAEAEF';
    roundRect(ctx, cx - 165, cy - 135, 330, 240, 96);
    ctx.fill();
    ctx.fillStyle = '#0B0C10';
    roundRect(ctx, cx - 122, cy - 78, 244, 108, 42);
    ctx.fill();

    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx - 56, cy - 28, 26, 0, Math.PI * 2);
    ctx.arc(cx + 56, cy - 28, 32, 0, Math.PI * 2);
    ctx.stroke();

    var pct = easeOutCubic(clamp01(tMs / 2600));
    ctx.fillStyle = '#F3B21B';
    roundRect(ctx, cx - 84, cy + 8, 168 * pct, 12, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 18px "Geist Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText((opts.visorLabel || 'motion.skill') + ' · ' + Math.round(pct * 100) + '%', cx, cy - 52);

    var gx = cx + Math.sin(tMs * 0.0028) * 210;
    var gy = cy + 135;
    ctx.strokeStyle = '#FFC84A';
    ctx.lineWidth = 11;
    ctx.fillStyle = 'rgba(127,160,224,0.22)';
    ctx.beginPath();
    ctx.arc(gx, gy, 82, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(gx + 58, gy + 58);
    ctx.lineTo(gx + 122, gy + 122);
    ctx.stroke();

    ctx.restore();
  }

  function drawCablesCloud(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var startMs = opts.connectStartMs || 900;
    if (tMs < startMs) return;
    var p = easeOutCubic(clamp01((tMs - startMs) / 1400));

    ctx.save();
    var cy = h * 0.14;
    var cg = ctx.createRadialGradient(w * 0.5, cy, 10, w * 0.5, cy, 220);
    cg.addColorStop(0, 'rgba(127,160,224,0.35)');
    cg.addColorStop(1, 'transparent');
    ctx.fillStyle = cg;
    ctx.fillRect(w * 0.3, 0, w * 0.4, 280);

    ctx.fillStyle = '#EEF2F8';
    ctx.beginPath();
    ctx.arc(w * 0.5 - 60, cy, 46, 0, Math.PI * 2);
    ctx.arc(w * 0.5, cy - 24, 58, 0, Math.PI * 2);
    ctx.arc(w * 0.5 + 62, cy, 46, 0, Math.PI * 2);
    ctx.fill();

    var count = opts.cableCount || 8;
    for (var i = 0; i < count; i++) {
      var sx = w * (0.24 + (i / (count - 1)) * 0.52);
      var sy = h * 0.52;
      ctx.strokeStyle = i % 2 === 0 ? '#FFC84A' : '#7FA0E0';
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.25 + 0.75 * p;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(w * 0.5, h * 0.32, w * 0.5 + (i - count / 2) * 12, cy + 28);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawChart(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var values = opts.values || [0.35, 0.52, 0.44, 0.72, 0.88, 1.0];
    var cw = w * 0.54;
    var ch = h * 0.42;
    var cx = (w - cw) / 2;
    var cy = h * 0.68;

    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy - ch);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + cw, cy);
    ctx.stroke();

    var gap = 28;
    var bw = (cw - gap * (values.length + 1)) / values.length;
    values.forEach(function (val, idx) {
      var bp = easeOutBack(clamp01((tMs - idx * 140) / 700));
      var bh = ch * 0.88 * val * bp;
      var bx = cx + gap + idx * (bw + gap);
      ctx.fillStyle = idx === values.length - 1 ? '#F3B21B' : '#7FA0E0';
      roundRect(ctx, bx, cy - bh, bw, Math.max(4, bh), 10);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawGlobe(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var cx = opts.cx || w * 0.5;
    var cy = opts.cy || h * 0.48;
    var r = opts.radius || 210;
    ctx.save();
    ctx.strokeStyle = '#7FA0E0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    for (var i = 0; i < 5; i++) {
      var phase = ((tMs / 1000) * 0.8 + (i * Math.PI) / 5) % Math.PI;
      ctx.strokeStyle = i === 0 ? '#F3B21B' : 'rgba(127,160,224,0.45)';
      ctx.beginPath();
      ctx.ellipse(cx, cy, Math.max(3, Math.abs(Math.cos(phase)) * r), r, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    [-0.5, 0, 0.5].forEach(function (lat) {
      var ry = cy + lat * r * 0.82;
      var rw = Math.sqrt(Math.max(0.05, 1 - lat * lat * 0.65)) * r;
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.beginPath();
      ctx.ellipse(cx, ry, rw, rw * 0.22, 0, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawGlitch(ctx, w, h, tMs, opts) {
    opts = opts || {};
    var startMs = opts.startMs || 0;
    var endMs = opts.endMs || 600;
    if (tMs < startMs || tMs > endMs) return;
    ctx.save();
    for (var i = 0; i < 10; i++) {
      var y = prng(i + Math.floor(tMs / 60)) * h;
      var sliceH = 10 + prng(i * 7) * 32;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,61,154,0.28)' : 'rgba(92,199,154,0.28)';
      ctx.fillRect(0, y, w, sliceH);
    }
    ctx.restore();
  }

  return {
    clamp01: clamp01,
    easeOutCubic: easeOutCubic,
    easeOutBack: easeOutBack,
    roundRect: roundRect,
    drawBackdrop: drawBackdrop,
    drawCrtScanlines: drawCrtScanlines,
    drawGlassShatter: drawGlassShatter,
    drawKineticWords: drawKineticWords,
    drawMountain: drawMountain,
    drawUnicornCat: drawUnicornCat,
    drawWordCrash: drawWordCrash,
    drawDustyNLE: drawDustyNLE,
    drawNewspaperCharacter: drawNewspaperCharacter,
    drawFireParticles: drawFireParticles,
    drawCursor: drawCursor,
    drawRobotLoupe: drawRobotLoupe,
    drawCablesCloud: drawCablesCloud,
    drawChart: drawChart,
    drawGlobe: drawGlobe,
    drawGlitch: drawGlitch,
  };
})();
