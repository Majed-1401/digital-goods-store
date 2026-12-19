// ملفات Excel و PDF: كتابة وقراءة داخل المتصفح دون أي مكتبة خارجية.
const IO = (() => {
  const enc = new TextEncoder(), CT = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (const x of b) c = CT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const esc = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function zip(files) {
    const out = [], cd = []; let off = 0;
    for (const [name, txt] of files) {
      const n = enc.encode(name), d = typeof txt === 'string' ? enc.encode(txt) : txt, c = crc(d);
      const h = new DataView(new ArrayBuffer(30)); [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [12, 0x5A21, 2], [14, c, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length, 2]].forEach(([o, v, l]) => l === 4 ? h.setUint32(o, v, true) : h.setUint16(o, v, true));
      const e = new DataView(new ArrayBuffer(46)); [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [14, 0x5A21, 2], [16, c, 4], [20, d.length, 4], [24, d.length, 4], [28, n.length, 2], [42, off, 4]].forEach(([o, v, l]) => l === 4 ? e.setUint32(o, v, true) : e.setUint16(o, v, true));
      out.push(h, n, d); cd.push(e, n); off += 30 + n.length + d.length;
    }
    const size = cd.reduce((a, b) => a + b.byteLength, 0), z = new DataView(new ArrayBuffer(22));
    z.setUint32(0, 0x06054b50, true); z.setUint16(8, files.length, true); z.setUint16(10, files.length, true); z.setUint32(12, size, true); z.setUint32(16, off, true);
    return new Blob([...out, ...cd, z]);
  }
  const col = i => { let s = ''; for (i++; i; i = (i - 1) / 26 | 0) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  // sheets: [{name, rows, widths, pct:[أعمدة مئوية]}]
  function xlsx(sheets) {
    const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', ns = 'http://schemas.openxmlformats.org/', M = ns + 'spreadsheetml/2006/main', RL = ns + 'officeDocument/2006/relationships';
    const files = [['[Content_Types].xml', X + `<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', X + `<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${RL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', X + `<workbook xmlns="${M}" xmlns:r="${RL}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', X + `<Relationships xmlns="${ns}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId99" Type="${RL}/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', X + `<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="12"/><name val="Arial"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF14503C"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf fontId="0"/><xf fontId="1" fillId="2" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf fontId="0" numFmtId="10" applyNumberFormat="1"/></cellXfs></styleSheet>`]];
    sheets.forEach((s, i) => files.push([`xl/worksheets/sheet${i + 1}.xml`, X + `<worksheet xmlns="${M}"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.rows[0].map((_, c) => `<col min="${c + 1}" max="${c + 1}" width="${s.widths?.[c] || 12}" customWidth="1"/>`).join('')}</cols><sheetData>${s.rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => { if (v == null || v === '') return ''; const a = `r="${col(x)}${y + 1}"${y ? s.pct?.includes(x) ? ' s="2"' : '' : ' s="1"'}`; return typeof v === 'number' ? `<c ${a}><v>${v}</v></c>` : `<c ${a} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`; }).join('')}</row>`).join('')}</sheetData></worksheet>`]));
    return zip(files);
  }
  async function unzip(buf) {
    const v = new DataView(buf), td = new TextDecoder(), out = {}; let e = buf.byteLength - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error('zip');
    let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i--;) {
      const m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), name = td.decode(new Uint8Array(buf, p + 46, nl)), lo = v.getUint32(p + 42, true);
      if (/\.(xml|rels)$/.test(name)) { const st = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), b = new Blob([new Uint8Array(buf, st, cs)]); out[name] = m ? await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : await b.text(); }
      p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return out;
  }
  async function readTable(file) {               // يعيد صفوف أول ورقة من xlsx أو csv
    if (/\.(csv|tsv|txt)$/i.test(file.name)) return parseText(await file.text());
    if (!/\.xlsx$/i.test(file.name)) throw Error('type');
    const z = await unzip(await file.arrayBuffer()), X = t => new DOMParser().parseFromString(t, 'text/xml'), T = (n, t) => [...n.getElementsByTagNameNS('*', t)];
    const ss = z['xl/sharedStrings.xml'] ? T(X(z['xl/sharedStrings.xml']), 'si').map(s => T(s, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
    const first = T(X(z['xl/workbook.xml']), 'sheet')[0], rid = first && (first.getAttribute('r:id') || [...first.attributes].find(a => a.localName === 'id')?.value);
    const rel = z['xl/_rels/workbook.xml.rels'] && T(X(z['xl/_rels/workbook.xml.rels']), 'Relationship').find(r => r.getAttribute('Id') === rid)?.getAttribute('Target');
    const sh = z[rel ? (rel[0] === '/' ? rel.slice(1) : 'xl/' + rel) : 'xl/worksheets/sheet1.xml'] || z[Object.keys(z).find(k => /worksheets\/.*\.xml$/.test(k))];
    return T(X(sh), 'row').map(r => { const o = []; let n = 0; for (const c of T(r, 'c')) { const ref = (c.getAttribute('r') || '').replace(/\d/g, ''); const i = ref ? [...ref].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1 : n; n = i + 1; const val = T(c, 'v')[0]?.textContent ?? ''; o[i] = c.getAttribute('t') === 's' ? ss[+val] : c.getAttribute('t') === 'inlineStr' ? T(c, 't').map(t => t.textContent).join('') : val; } return Array.from(o, x => String(x ?? '').trim()); }).filter(r => r.some(Boolean));
  }
  const parseText = t => t.replace(/^\ufeff/, '').split(/\r?\n/).map(l => l.split(/[\t,;،]/).map(c => c.replace(/^"|"$/g, '').trim())).filter(r => r.some(Boolean));

  // PDF: كل صفحة صورة رمادية عالية الدقة، فيبقى النص العربي سليمًا كما يرسمه المتصفح
  const S = 200 / 25.4;
  async function pdf(pages, onp, color) {
    const parts = [], at = []; let pos = 0; const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); pos += b.length; };
    const obj = (i, head, data) => { at[i] = pos; put(`${i} 0 obj\n${head}`); if (data) { put('\nstream\n'); put(data); put('\nendstream'); } put('\nendobj\n'); };
    put('%PDF-1.4\n%\u00e2\u00e3\n'); const n = pages.length, cv = document.createElement('canvas'); cv.width = Math.round(210 * S); cv.height = Math.round(297 * S);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${n}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); pages[i](ctx, S); const k = 3 + i * 3;
      const d = ctx.getImageData(0, 0, cv.width, cv.height).data, ch = color ? 3 : 1, g = new Uint8Array(cv.width * cv.height * ch);
      if (color) for (let a = 0, b = 0; a < g.length; b += 4) { g[a++] = d[b]; g[a++] = d[b + 1]; g[a++] = d[b + 2]; } else for (let a = 0, b = 0; a < g.length; a++, b += 4) g[a] = (d[b] * 77 + d[b + 1] * 150 + d[b + 2] * 29) >> 8;
      const z = new Uint8Array(await new Response(new Blob([g]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()), c = 'q 595.28 0 0 841.89 0 0 cm /I Do Q';
      obj(k, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I ${k + 2} 0 R>>>>/Contents ${k + 1} 0 R>>`);
      obj(k + 1, `<</Length ${c.length}>>`, c); obj(k + 2, `<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/${color ? 'DeviceRGB' : 'DeviceGray'}/BitsPerComponent 8/Filter/FlateDecode/Length ${z.length}>>`, z);
      onp?.(i + 1, n); await new Promise(r => setTimeout(r));
    }
    const x = pos, N = 3 + n * 3; put(`xref\n0 ${N}\n0000000000 65535 f \n${Array.from({ length: N - 1 }, (_, i) => String(at[i + 1]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${N}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
    cv.width = cv.height = 0; return new Blob(parts, { type: 'application/pdf' });
  }
  return { xlsx, readTable, parseText, pdf, zip };
})();
