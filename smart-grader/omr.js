// محرك الورقة: رسم نموذج الإجابة وقراءته من الصورة. كل شيء يعمل داخل المتصفح.
const OMR = (() => {
  const W = 210, H = 297;                       // A4 بالمليمتر
  const CORNERS = [[12, 12], [198, 12], [198, 285], [12, 285]];
  const TRACK = [];                             // علامات جانبية صغيرة لتصحيح انحناء الورقة
  for (let k = 1; k <= 12; k++) for (const x of [12, 198]) TRACK.push([x, 12 + k * 21]);
  const QRBOX = { x: 18, y: 18, s: 28, n: 25 };
  const IDG = { x0: 48, y0: 59.5, dx: 5.9, dy: 7, r: 2.35, n: 4 };

  // ---------- QR (إصدار 2، مستوى تصحيح M، قناع 0) ----------
  const EXP = [], LOG = [];
  for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
  const mul = (a, b) => a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0;
  function rs(data, n) {
    let g = [1];
    for (let i = 0; i < n; i++) { const r = Array(g.length + 1).fill(0); g.forEach((c, j) => { r[j] ^= c; r[j + 1] ^= mul(c, EXP[i]); }); g = r; }
    const m = data.concat(Array(n).fill(0));
    for (let i = 0; i < data.length; i++) { const c = m[i]; if (c) g.forEach((v, j) => { m[i + j] ^= mul(v, c); }); }
    return m.slice(data.length);
  }
  function qr(text) {
    const N = 25, M = Array.from({ length: N }, () => Array(N).fill(null));
    const bits = []; const push = (v, l) => { for (let i = l - 1; i >= 0; i--) bits.push(v >> i & 1); };
    push(4, 4); push(text.length, 8); for (const c of text) push(c.charCodeAt(0), 8); push(0, 4);
    while (bits.length % 8) bits.push(0);
    const d = []; for (let i = 0; i < bits.length; i += 8) d.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let p = 236; d.length < 28; p = p === 236 ? 17 : 236) d.push(p);
    const all = d.concat(rs(d, 16));
    const finder = (r, c) => { for (let i = -1; i < 8; i++) for (let j = -1; j < 8; j++) { const y = r + i, x = c + j; if (y < 0 || x < 0 || y >= N || x >= N) continue; M[y][x] = i >= 0 && i < 7 && j >= 0 && j < 7 && (i % 6 === 0 || j % 6 === 0 || (i > 1 && i < 5 && j > 1 && j < 5)) ? 1 : 0; } };
    finder(0, 0); finder(0, 18); finder(18, 0);
    for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) M[18 + i][18 + j] = Math.max(Math.abs(i), Math.abs(j)) !== 1 ? 1 : 0;
    for (let i = 8; i < 17; i++) M[6][i] = M[i][6] = i % 2 ? 0 : 1;
    const F = 0b101010000010010;                 // M + قناع 0
    for (let i = 0; i < 15; i++) {
      const b = F >> i & 1;
      if (i < 6) M[i][8] = b; else if (i < 8) M[i + 1][8] = b; else M[N - 15 + i][8] = b;
      if (i < 8) M[8][N - 1 - i] = b; else if (i < 9) M[8][7] = b; else M[8][14 - i] = b;
    }
    M[N - 8][8] = 1;
    let k = 0, up = true;
    for (let c = N - 1; c > 0; c -= 2) {
      if (c === 6) c--;
      for (let t = 0; t < N; t++) { const y = up ? N - 1 - t : t; for (const x of [c, c - 1]) if (M[y][x] === null) { const b = k < 352 ? all[k >> 3] >> (7 - k % 8) & 1 : 0; k++; M[y][x] = b ^ ((y + x) % 2 === 0 ? 1 : 0); } }
      up = !up;
    }
    return M;
  }
  const cache = {};
  const payload = (code, form) => `SEG1-${code}-${form}`;
  const matrix = (code, form) => cache[code + form] ||= qr(payload(code, form));

  // ---------- توزيع الأسئلة ----------
  function layout(n, opts) {
    const dense = n > 60, cols = dense ? 4 : n > 40 ? 3 : n > 10 ? 2 : 1;
    const rows = dense ? Math.max(20, Math.ceil(n / 4)) : Math.ceil(n / cols);
    const pitch = Math.min(9.4, 178 / rows), r = dense ? 2.35 : 2.9, op = dense ? 6.5 : 8.4;
    const colW = 172 / cols, cw = 9 + op * opts, q = [];
    for (let i = 0; i < n; i++) {
      const c = Math.floor(i / rows), y = 100 + pitch * (i % rows + .5);
      const right = 191 - c * colW - (colW - cw) / 2;
      q.push({ y, nx: right - 4, right, left: right - cw, o: Array.from({ length: opts }, (_, j) => right - 9 - op * (j + .5)) });
    }
    return { q, r, rows, cols, pitch, colW, cw };
  }

  // ---------- رسم الورقة ----------
  const LET = { en: ['A', 'B', 'C', 'D', 'E'], ar: ['أ', 'ب', 'ج', 'د', 'هـ'] };
  function draw(ctx, s, ex, form, stu, set) {
    const F = 'Tajawal,"DejaVu Sans",Tahoma,sans-serif';
    const L = layout(ex.n, ex.opts), names = LET[set.letters || 'ar'];
    const T = (t, x, y, z, o = {}) => {
      ctx.fillStyle = o.c || '#000'; ctx.textAlign = o.a || 'center'; ctx.textBaseline = 'middle'; ctx.direction = o.d || 'rtl';
      let f = z; do { ctx.font = `${o.b ? 700 : 500} ${f * s}px ${F}`; f *= .94; } while (o.w && ctx.measureText(t).width > o.w * s && f > 1.5);
      ctx.fillText(t, x * s, y * s);
    };
    const R = (x, y, w, h, c) => { ctx.fillStyle = c || '#000'; ctx.fillRect(x * s, y * s, w * s, h * s); };
    const B = (x, y, w, h, c, l) => { ctx.strokeStyle = c || '#000'; ctx.lineWidth = (l || .25) * s; ctx.strokeRect(x * s, y * s, w * s, h * s); };
    const O = (x, y, r, t, fill) => {
      ctx.beginPath(); ctx.arc(x * s, y * s, r * s, 0, 7);
      if (fill) { ctx.fillStyle = '#000'; ctx.fill(); return; }
      ctx.strokeStyle = '#444'; ctx.lineWidth = .24 * s; ctx.stroke(); T(t, x, y + .15, r * 1.25, { c: '#a2a2a2', d: 'ltr' });
    };
    R(0, 0, W, H, '#fff');
    for (const [x, y] of CORNERS) R(x - 3.5, y - 3.5, 7, 7);
    for (const [x, y] of TRACK) R(x - 1.5, y - 1.5, 3, 3);
    const m = matrix(ex.id, form), u = QRBOX.s / QRBOX.n;
    m.forEach((row, y) => row.forEach((v, x) => { if (v) { const a = Math.round((QRBOX.x + x * u) * s), b = Math.round((QRBOX.y + y * u) * s); ctx.fillStyle = '#000'; ctx.fillRect(a, b, Math.round((QRBOX.x + (x + 1) * u) * s) - a, Math.round((QRBOX.y + (y + 1) * u) * s) - b); } }));
    if (set.school) { T(set.school, 120, 13, 5.2, { b: 1, w: 130 }); T(ex.name, 120, 22, 5.6, { b: 1, w: 130 }); } else T(ex.name, 120, 18, 6.6, { b: 1, w: 130 });
    const fl = ex.forms.length > 1 ? `النموذج ${ex.forms[form].name}` : 'نموذج واحد';
    [[`المادة: ${ex.subject || '—'}`, `الصف: ${ex.grade || '—'}`], [`الفصل: ${stu?.cls || ex.cls || '—'}`, `المعلم: ${ex.teacher || '—'}`], [`رقم الاختبار: ${ex.id}`, `عدد الأسئلة: ${ex.n}`]]
      .forEach((p, i) => { T(p[0], 191, 31 + i * 6.2, 3.7, { a: 'right', w: 68 }); T(p[1], 120, 31 + i * 6.2, 3.7, { a: 'right', w: 68 }); });
    R(52, 49.5, 139, .3, '#999');
    // رقم الطالب
    T('رقم الطالب', 31, 52.5, 3.6, { b: 1 });
    for (let d = 0; d < 10; d++) T(String(d), IDG.x0 + d * IDG.dx, 53.8, 3, { c: '#555', d: 'ltr' });
    const dg = stu?.no != null ? String(stu.no).padStart(IDG.n, '0') : '';
    ['آلاف', 'مئات', 'عشرات', 'آحاد'].forEach((t, i) => {
      const y = IDG.y0 + i * IDG.dy; B(34, y - 2.7, 7, 5.4); if (dg) T(dg[i], 37.5, y + .2, 4, { b: 1, d: 'ltr' });
      T(t, 25.5, y, 3, { c: '#333' });
      for (let d = 0; d < 10; d++) O(IDG.x0 + d * IDG.dx, y, IDG.r, d, dg && +dg[i] === d);
    });
    // اسم الطالب
    B(112, 53, 79, 14, '#000', .35); T('اسم الطالب', 189, 56.3, 3, { a: 'right', c: '#333' });
    if (stu?.name) T(stu.name, 189, 62.3, 4.6, { a: 'right', b: 1, w: 75 });
    B(112, 69, 37, 15, '#000', .35); T('الدرجة', 147, 72.3, 3, { a: 'right', c: '#333' }); T(`من ${ex.total}`, 115, 80.5, 3, { a: 'left', c: '#333' });
    B(152, 69, 39, 15, '#000', .35); T('رمز النموذج', 189, 72.3, 3, { a: 'right', c: '#333' }); T(fl, 171.5, 79, 4.4, { b: 1, w: 36 });
    T('ظلّل الدائرة كاملة بقلم داكن، واختر إجابة واحدة لكل سؤال', 191, 91, 3.5, { a: 'right', b: 1 });
    O(60, 91, 2.35, '', 1); T('صحيح', 52, 91, 3.1); O(38, 91, 2.35, 'A'); ctx.strokeStyle = '#000'; ctx.lineWidth = .4 * s; ctx.beginPath(); ctx.moveTo(36.5 * s, 89.5 * s); ctx.lineTo(39.5 * s, 92.5 * s); ctx.moveTo(39.5 * s, 89.5 * s); ctx.lineTo(36.5 * s, 92.5 * s); ctx.stroke(); T('خطأ', 31, 91, 3.1);
    R(19, 96, 172, .35);
    L.q.forEach((q, i) => {
      if ((i % L.rows) % 2) R(q.left, q.y - L.pitch / 2, L.cw, L.pitch, '#f4f4f4');
    });
    L.q.forEach((q, i) => { T(String(i + 1), q.nx, q.y, L.cols > 3 ? 3.5 : 4, { b: 1, d: 'ltr' }); q.o.forEach((x, j) => O(x, q.y, L.r, names[j])); });
    T('لا تكتب على المربعات السوداء أو رمز QR، ولا تثنِ زوايا الورقة', 105, 287, 2.9, { c: '#444' });
  }

  // ---------- أدوات القراءة ----------
  function solveH(src, dst) {                    // src(mm) -> dst(px)
    const A = [];
    for (let i = 0; i < 4; i++) { const [x, y] = src[i], [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null; [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; if (f) for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map((r, i) => r[8] / r[i]);
  }
  const ap = (h, x, y) => { const d = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d]; };
  const med = a => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
  const pct = (a, p) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * p))]; };

  function binarize(g, w, h) {                   // عتبة موضعية تتحمل الظلال
    const I = new Float64Array((w + 1) * (h + 1)), out = new Uint8Array(w * h), R = Math.round(Math.min(w, h) / 14);
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
    for (let y = 0; y < h; y++) {
      const a = Math.max(0, y - R), b = Math.min(h, y + R + 1);
      for (let x = 0; x < w; x++) {
        const c = Math.max(0, x - R), d = Math.min(w, x + R + 1);
        const m = (I[b * (w + 1) + d] - I[a * (w + 1) + d] - I[b * (w + 1) + c] + I[a * (w + 1) + c]) / ((b - a) * (d - c));
        if (g[y * w + x] < m * .76 - 4) out[y * w + x] = 1;
      }
    }
    return out;
  }
  function blobs(bin, w, h) {
    const seen = new Uint8Array(w * h), st = new Int32Array(w * h), res = [], min = (Math.min(w, h) / 210 * 1.1) ** 2;
    for (let i = 0; i < w * h; i++) {
      if (!bin[i] || seen[i]) continue;
      let t = 0, n = 0, sx = 0, sy = 0, xx = 0, yy = 0, xy = 0; st[t++] = i; seen[i] = 1;
      while (t) {
        const p = st[--t], x = p % w, y = (p - x) / w; n++; sx += x; sy += y; xx += x * x; yy += y * y; xy += x * y;
        if (x && bin[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; st[t++] = p - 1; }
        if (x < w - 1 && bin[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; st[t++] = p + 1; }
        if (y && bin[p - w] && !seen[p - w]) { seen[p - w] = 1; st[t++] = p - w; }
        if (y < h - 1 && bin[p + w] && !seen[p + w]) { seen[p + w] = 1; st[t++] = p + w; }
      }
      if (n < min) continue;
      const cx = sx / n, cy = sy / n, a = xx / n - cx * cx + 1 / 12, b = yy / n - cy * cy + 1 / 12, c = xy / n - cx * cy;
      const tr = a + b, D = Math.sqrt(Math.max(0, (a - b) ** 2 / 4 + c * c)), l1 = tr / 2 + D, l2 = Math.max(.01, tr / 2 - D);
      // الشكل المصمت: المساحة تساوي تقريبًا ما تتنبأ به عزوم مربع أو متوازي أضلاع
      const solid = n / (12 * Math.sqrt(l1 * l2));
      if (solid > .84 && solid < 1.2 && l1 / l2 < 7) res.push({ x: cx, y: cy, n });
    }
    return res;
  }

  function read(img, cands) {
    const { width: w, height: h, data } = img, g = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    const bin = binarize(g, w, h), all = blobs(bin, w, h);
    const minA = (Math.min(w, h) / 210 * .4 * 7) ** 2, big = all.filter(b => b.n > minA && b.n < w * h / 250);
    const no = (err, msg) => ({ ok: false, err, msg });
    if (big.length < 4) return no('corners', 'لم تظهر المربعات السوداء الأربعة في زوايا الورقة. اجعل الورقة كاملة داخل الصورة.');
    const dirs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [...big].sort((p, q) => (q.x * a + q.y * b) - (p.x * a + p.y * b)).slice(0, 7));
    const B = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : bin[y * w + x]; };
    let best = null;
    for (const a of dirs[0]) for (const b of dirs[1]) for (const c of dirs[2]) for (const d of dirs[3]) {
      if (a === b || b === c || c === d || a === c || b === d || a === d) continue;
      const ns = [a.n, b.n, c.n, d.n]; if (Math.max(...ns) > Math.min(...ns) * 4.5) continue;
      const Q = [a, b, c, d], cr = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
      if (!(cr(a, b, c) > 0 && cr(b, c, d) > 0 && cr(c, d, a) > 0 && cr(d, a, b) > 0)) continue;
      for (const r of [0, 1]) {
        const H = solveH(CORNERS, [0, 1, 2, 3].map(i => { const p = Q[(i + r) % 4]; return [p.x, p.y]; })); if (!H) continue;
        let sc = 0;
        for (const [x, y] of TRACK) { const p = ap(H, x, y), q1 = ap(H, x - 3.2, y), q2 = ap(H, x + 3.2, y); if (B(...p)) sc++; if (B(...q1)) sc -= .5; if (B(...q2)) sc -= .5; }
        if (!best || sc > best.sc) best = { sc, H, Q, r };
      }
    }
    if (!best || best.sc < 13) return no('corners', 'لم أتمكن من تحديد حدود الورقة. صوّرها كاملة وهي مفرودة، دون أن تغطي اليد زواياها.');
    const G = (x, y) => { const X = x < 0 ? 0 : x > w - 2 ? w - 2 : x, Y = y < 0 ? 0 : y > h - 2 ? h - 2 : y, a = X | 0, b = Y | 0, u = X - a, v = Y - b, i = b * w + a; return (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + w] * (1 - u) + g[i + w + 1] * u) * v; };

    // الاتجاه ورمز QR
    const tries = [0, 2].map(t => {
      const H = solveH(CORNERS, [0, 1, 2, 3].map(i => { const p = best.Q[(i + best.r + t) % 4]; return [p.x, p.y]; }));
      const Z = warpField(H), u = QRBOX.s / QRBOX.n; let top = null;
      for (const dx of [0, -.4, .4, -.8, .8]) for (const dy of [0, -.4, .4, -.8, .8]) {
        const v = []; for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) { let a = 0; for (const [i, j] of [[.5, .5], [.3, .5], [.7, .5], [.5, .3], [.5, .7]]) a += G(...Z(QRBOX.x + dx + (x + i) * u, QRBOX.y + dy + (y + j) * u)); v.push(a / 5); }
        // عتبة محلية لأن الظل قد يمر فوق الرمز
        const bits = v.map((p, k) => { const x = k % 25, y = (k - x) / 25; let lo = 255, hi = 0; for (let j = Math.max(0, y - 4); j <= Math.min(24, y + 4); j++) for (let i = Math.max(0, x - 4); i <= Math.min(24, x + 4); i++) { const q = v[j * 25 + i]; if (q < lo) lo = q; if (q > hi) hi = q; } return p < (lo + hi) / 2 ? 1 : 0; });
        const ref = matrix('000000', 0); let fe = 0;
        for (let y = 0; y < 25; y++) for (let x = 0; x < 25; x++) if ((y < 8 && (x < 8 || x > 16)) || (y > 16 && x < 8)) fe += bits[y * 25 + x] !== ref[y][x];
        let m = { e: 999 }, m2 = 999;
        for (const c of cands) { const M = matrix(c.code, c.form); let e = 0; for (let k = 0; k < 625; k++) e += bits[k] !== M[k / 25 | 0][k % 25]; if (e < m.e) { m2 = m.e; m = { e, c }; } else if (e < m2) m2 = e; }
        if (!top || m.e < top.m.e || (m.e === top.m.e && fe < top.fe)) {
          const on = v.filter((_, k) => bits[k]), off = v.filter((_, k) => !bits[k]);
          top = { H, Z, fe, m, m2, sep: 1 - med(on) / (med(off) || 1) };
        }
      }
      return top;
    });
    const R = tries[0].m.e < tries[1].m.e || (tries[0].m.e === tries[1].m.e && tries[0].fe <= tries[1].fe) ? tries[0] : tries[1];
    const bestFe = Math.min(tries[0].fe, tries[1].fe);
    const a0 = ap(R.H, 12, 12), a1 = ap(R.H, 198, 12), a3 = ap(R.H, 12, 285), a2 = ap(R.H, 198, 285);
    const len = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), ppm = Math.min(len(a0, a1) / 186, len(a3, a2) / 186, len(a0, a3) / 273, len(a1, a2) / 273);
    if (ppm < 2.6) return no('far', 'الورقة بعيدة أو صغيرة في الصورة. اقترب حتى تملأ الورقة الشاشة.');
    if (R.m.e > 34 || R.m2 - R.m.e < 12) {
      if (bestFe < 22) return no('unknown', 'هذه الورقة لاختبار غير موجود في سجلك، أو أن رمزها غير واضح.');
      return no('blur', 'الصورة غير واضحة ولم يُقرأ رمز QR. ثبّت الهاتف وأعد التصوير.');
    }
    const Z = R.Z, c = R.m.c, L = layout(c.n, c.opts);

    function warpField(H) {                      // إزاحة موضعية من العلامات الجانبية
      const off = { 12: [], 198: [] };
      const px = len2(ap(H, 12, 12), ap(H, 198, 12)) / 186;
      for (const x of [12, 198]) {
        off[x].push([12, 0, 0]);
        for (const [tx, ty] of TRACK) if (tx === x) {
          const p = ap(H, tx, ty); let b = null, bd = 3.2 * px;
          for (const q of all) { if (q.n > 30 * px * px || q.n < 3 * px * px) continue; const d = Math.hypot(q.x - p[0], q.y - p[1]); if (d < bd) { bd = d; b = q; } }
          if (b) off[x].push([ty, b.x - p[0], b.y - p[1]]);
        }
        off[x].push([285, 0, 0]);
      }
      const at = (a, y) => { if (y <= a[0][0]) return [0, 0]; for (let i = 1; i < a.length; i++) if (y <= a[i][0]) { const t = (y - a[i - 1][0]) / (a[i][0] - a[i - 1][0]); return [a[i - 1][1] + t * (a[i][1] - a[i - 1][1]), a[i - 1][2] + t * (a[i][2] - a[i - 1][2])]; } return [0, 0]; };
      return (x, y) => { const p = ap(H, x, y), l = at(off[12], y), r = at(off[198], y), t = (x - 12) / 186; return [p[0] + l[0] * (1 - t) + r[0] * t, p[1] + l[1] * (1 - t) + r[1] * t]; };
    }
    function len2(p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1]); }

    // نسبة الأسود إلى الأبيض من العلامات المطبوعة
    const rho = Math.min(.6, med(TRACK.map(([x, y]) => { const k = med([[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6]].map(([i, j]) => G(...Z(x + i, y + j)))), s = x < 100 ? 1 : -1; return k / Math.max(30, G(...Z(x + s * 3.6, y))); })));
    const ring = Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)]);
    const disc = []; for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) if (i * i + j * j <= 25) disc.push([i / 5, j / 5]);
    const ringScore = (xs, y, r, dx, dy) => { let s = 0; for (const x of xs) { let on = 0, out = 0; for (const [a, b] of ring) { on += G(...Z(x + dx + a * r, y + dy + b * r)); out += G(...Z(x + dx + a * (r + .75), y + dy + b * (r + .75))); } s += Math.min(60 * 16, out - on) / 16 / Math.max(40, out / 16); } return s / xs.length; };
    // أفضل إزاحة لمجموعة صفوف دوائر حول نقطة متوقعة
    function seek(rows, r, c, rx, ry, st, pen) { let bs = -1e9, bo = c; for (let dx = -rx; dx <= rx + .01; dx += st) for (let dy = -ry; dy <= ry + .01; dy += st) { let s = 0; for (const [xs, y] of rows) s += ringScore(xs, y, r, c[0] + dx, c[1] + dy); s = s / rows.length - (dx * dx + dy * dy) * pen; if (s > bs) { bs = s; bo = [c[0] + dx, c[1] + dy]; } } return { o: bo, s: bs }; }
    function group(xs, y, r, bo) {               // نسبة التظليل لكل دائرة مقارنة بالورق حولها مباشرة
      return { off: bo, s: ringScore(xs, y, r, bo[0], bo[1]), f: xs.map(x => {
        const cx = x + bo[0], cy = y + bo[1], R = r + .85, v = ring.map(([a, b]) => G(...Z(cx + a * R, cy + b * R))), m = pct(v, .6);
        let gx = 0, gy = 0; v.forEach((p, i) => { const q = Math.max(p, m * .55); gx += q * ring[i][0] / 8; gy += q * ring[i][1] / 8; });
        const mean = v.reduce((p, q) => p + Math.max(q, m * .55), 0) / 16;
        let s = 0; for (const [a, b] of disc) { const wh = Math.max(20, mean + (gx * a + gy * b) * r * .74 / R); s += Math.max(0, Math.min(1, (1 - G(...Z(cx + a * r * .74, cy + b * r * .74)) / wh) / (1 - rho))); }
        return s / disc.length; }) };
    }
    // الانحناء يتغير بسلاسة على الورقة: نقدّره من كل الأسئلة ثم نضبط كل سؤال حوله
    function fit(pts) {
      const bf = (x, y) => [1, x, y, x * x, x * y, y * y, x * x * y]; let W8 = pts.map(() => 1), co;
      for (let it = 0; it < 5; it++) {
        const N = 7, A = Array.from({ length: N }, (_, i) => Array(N + 2).fill(0)); pts.forEach((p, k) => { const f = bf(p.x, p.y); for (let i = 0; i < N; i++) { for (let j = 0; j < N; j++) A[i][j] += W8[k] * f[i] * f[j]; A[i][N] += W8[k] * f[i] * p.o[0]; A[i][N + 1] += W8[k] * f[i] * p.o[1]; } });
        for (let i = 0; i < N; i++) A[i][i] += .02 + (i > 2 ? .15 : 0);
        for (let c = 0; c < N; c++) for (let r = 0; r < N; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < N + 2; k++) A[r][k] -= f * A[c][k]; }
        co = A.map((r, i) => [r[N] / r[i], r[N + 1] / r[i]]);
        W8 = pts.map(p => { const f = bf(p.x, p.y), e = Math.hypot(f.reduce((a, v, i) => a + v * co[i][0], 0) - p.o[0], f.reduce((a, v, i) => a + v * co[i][1], 0) - p.o[1]); return 1 / (1 + (e / .4) ** 2); });
      }
      return (x, y) => { const f = bf(x, y); return [f.reduce((a, v, i) => a + v * co[i][0], 0), f.reduce((a, v, i) => a + v * co[i][1], 0)]; };
    }
    const base = rows => rows[0].f.map((_, j) => Math.min(.16, pct(rows.map(r => r.f[j]), .3)));
    const HI = .45, LO = .13;
    const judge = f => {
      const s = f.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]), [a, b] = s;
      if (a[0] < LO) return { st: 'blank', a: -1 };
      if (b && b[0] >= HI) return { st: 'double', a: null };
      if (a[0] < HI) return b && b[0] >= LO ? { st: 'edit', a: null } : { st: 'light', a: null, g: a[1] };
      if (b && b[0] >= LO + .03) return { st: 'edit', a: null, g: a[1] };
      return { st: 'ok', a: a[1] };
    };
    const nrm = q => [((q.left + q.right) / 2 - 105) / 86, (q.y - 189) / 89];
    const field = fit(L.q.map(q => { const [x, y] = nrm(q); return { x, y, o: seek([[q.o, q.y]], L.r, [0, 0], 1.2, Math.min(3.3, L.pitch * .42), .3, .004).o }; }));
    const rows = L.q.map(q => group(q.o, q.y, L.r, seek([[q.o, q.y]], L.r, field(...nrm(q)), .6, .6, .3, .05).o)), bs = base(rows), rs0 = med(rows.map(r => r.s));
    const answers = rows.map(r => { const f = r.f.map((v, j) => Math.max(0, v - bs[j])), J = judge(f); if (r.s < rs0 * .4 && J.st !== 'double') { J.st = 'edit'; J.a = null; } return { ...J, f: f.map(v => +v.toFixed(3)) }; });
    const ix = Array.from({ length: 10 }, (_, d) => IDG.x0 + d * IDG.dx), iy = [0, 1, 2, 3].map(i => IDG.y0 + i * IDG.dy), io = seek(iy.map(y => [ix, y]), IDG.r, [0, 0], 1.2, 2.4, .3, .004).o;
    const idr = iy.map(y => group(ix, y, IDG.r, seek([[ix, y]], IDG.r, io, .6, .6, .3, .05).o));
    const idb = Math.min(.16, med(idr.flatMap(r => r.f))), ids = idr.map(r => judge(r.f.map(v => Math.max(0, v - idb))));
    const idBlank = ids.every(x => x.st === 'blank');
    const no_ = ids.every(x => x.st === 'ok') ? +ids.map(x => x.a).join('') : null;
    // وضوح الصورة: عرض الحافة عند العلامات المطبوعة
    const sharp = med(TRACK.map(([x, y]) => { const s = x < 100 ? 1 : -1, v = []; for (let d = .5; d <= 2.6; d += .15) v.push(G(...Z(x + s * d, y))); const lo = Math.min(...v), hi = Math.max(...v), k = hi - lo || 1; let m = 0; for (let i = 3; i < v.length; i++) m = Math.max(m, (v[i] - v[i - 3]) / k); return m; }));
    const contrast = R.sep;
    if (sharp < .3 || contrast < .25) return no('blur', 'الصورة مهزوزة أو معتمة، ولن تكون القراءة موثوقة. ثبّت الهاتف وأعد التصوير.');
    const flat = (k = 5) => {                    // ورقة معدولة للعرض والمراجعة
      const o = new ImageData(W * k, H * k), q = o.data, S = 10, nx = W / S, ny = Math.ceil(H / S), P = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) P.push(Z(i * S, j * S));
      for (let y = 0, p = 0; y < H * k; y++) { const fy = y / k / S, j = fy | 0, v = fy - j; for (let x = 0; x < W * k; x++, p += 4) { const fx = x / k / S, i = fx | 0, u = fx - i, a = P[j * (nx + 1) + i], b = P[j * (nx + 1) + i + 1], c2 = P[(j + 1) * (nx + 1) + i], d = P[(j + 1) * (nx + 1) + i + 1]; const X = Math.round((a[0] * (1 - u) + b[0] * u) * (1 - v) + (c2[0] * (1 - u) + d[0] * u) * v), Y = Math.round((a[1] * (1 - u) + b[1] * u) * (1 - v) + (c2[1] * (1 - u) + d[1] * u) * v); if (X >= 0 && Y >= 0 && X < w && Y < h) { const z = (Y * w + X) * 4; q[p] = data[z]; q[p + 1] = data[z + 1]; q[p + 2] = data[z + 2]; } else q[p] = q[p + 1] = q[p + 2] = 235; q[p + 3] = 255; } }
      return o;
    };
    return { ok: true, code: c.code, form: c.form, answers, no: no_, idBlank, idDigits: ids.map(x => x.st === 'ok' ? x.a : null), flat, L, q: { sharp: +sharp.toFixed(2), contrast: +contrast.toFixed(2), ppm: +ppm.toFixed(1), qrErr: R.m.e, rho: +rho.toFixed(2) } };
  }
  return { W, H, layout, draw, read, qr, matrix, payload, LET };
})();
