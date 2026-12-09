// Minimal .xlsx reader and writer with no dependencies, for the answer sheet (tools/answer-sheet.mjs).
// Reads what Excel, Numbers, Google Sheets and chat assistants write: shared or inline strings, stored or deflated parts,
// with or without a namespace prefix. Writes plain workbooks: text and number cells, a bold frozen header row, column widths.
import zlib from 'node:zlib';

// ---- zip ----
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = buf => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };

function unzip(buf) {
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('not an .xlsx file (no zip directory)');
  const n = buf.readUInt16LE(e + 10), out = new Map(); let p = buf.readUInt32LE(e + 16);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28),
      extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), data = buf.subarray(start, start + size);
    out.set(name.replace(/^\//, ''), method === 8 ? zlib.inflateRawSync(data) : data);
    p += 46 + nameLen + extra + comment;
  }
  return out;
}

function zip(files) {   // files: [[name, Buffer]], stored without compression
  const locals = [], central = []; let off = 0;
  for (const [name, data] of files) {
    const nm = Buffer.from(name), c = crc32(data), h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(c, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26);
    const d = Buffer.alloc(46);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt32LE(c, 16); d.writeUInt32LE(data.length, 20); d.writeUInt32LE(data.length, 24); d.writeUInt16LE(nm.length, 28); d.writeUInt32LE(off, 42);
    locals.push(h, nm, data); central.push(d, nm); off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}

// ---- xml helpers ----
const unesc = s => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_, e) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e.toLowerCase()] ?? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const T = '(?:[\\w-]+:)?';   // optional namespace prefix
const texts = xml => [...xml.matchAll(new RegExp(`<${T}t(?:\\s[^>]*)?>([\\s\\S]*?)</${T}t>`, 'g'))].map(m => unesc(m[1])).join('');
const attr = (s, k) => (s.match(new RegExp(`(?:^|\\s)(?:[\\w-]+:)?${k}="([^"]*)"`)) || [])[1];
const colIndex = ref => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** Read a workbook: { sheetName: [[cell, ...], ...] } with every cell as a string ('' when empty). */
export function readXlsx(buf) {
  const z = unzip(buf), get = n => { const b = z.get(n); return b ? b.toString('utf8') : ''; };
  const sst = [...get('xl/sharedStrings.xml').matchAll(new RegExp(`<${T}si>([\\s\\S]*?)</${T}si>`, 'g'))].map(m => texts(m[1]));
  const rels = new Map([...get('xl/_rels/workbook.xml.rels').matchAll(/<(?:[\w-]+:)?Relationship\b([^>]*)\/?>/g)].map(m => [attr(m[1], 'Id'), attr(m[1], 'Target')]));
  const out = {};
  for (const m of get('xl/workbook.xml').matchAll(new RegExp(`<${T}sheet\\b([^>]*)/?>`, 'g'))) {
    const name = unesc(attr(m[1], 'name') || ''), target = rels.get(attr(m[1], 'id')) || '';
    const xml = get(target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '')), rows = [];
    for (const r of xml.matchAll(new RegExp(`<${T}row\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${T}row>)`, 'g'))) {
      const row = [], ri = Number(attr(r[1], 'r')) - 1;
      for (const c of (r[2] || '').matchAll(new RegExp(`<${T}c\\b([^>]*?)(?:/>|>([\\s\\S]*?)</${T}c>)`, 'g'))) {
        const t = attr(c[1], 't'), body = c[2] || '', v = (body.match(new RegExp(`<${T}v>([\\s\\S]*?)</${T}v>`)) || [])[1];
        const val = t === 's' ? sst[Number(v)] ?? '' : t === 'inlineStr' ? texts(body) : v != null ? unesc(v) : '';
        const ref = attr(c[1], 'r'); row[ref ? colIndex(ref) : row.length] = val;
      }
      rows[Number.isFinite(ri) && ri >= 0 ? ri : rows.length] = Array.from(row, x => x ?? '');
    }
    out[name] = Array.from(rows, x => x ?? []);
  }
  return out;
}

const colName = i => { let s = ''; i++; while (i) { s = String.fromCharCode(65 + ((i - 1) % 26)) + s; i = Math.floor((i - 1) / 26); } return s; };

/** Write a workbook. sheets: [{ name, rows: [[...]], widths?: [n...], fills?: { rowIndex: 'RRGGBB' } }]; row 0 is the header. */
export function writeXlsx(sheets) {
  const fills = [...new Set(sheets.flatMap(s => Object.values(s.fills || {})))];
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
    + `<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>`
    + `<fills count="${3 + fills.length}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2F3640"/></patternFill></fill>${fills.map(f => `<fill><patternFill patternType="solid"><fgColor rgb="FF${f}"/></patternFill></fill>`).join('')}</fills>`
    + `<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>`
    + `<cellXfs count="${3 + fills.length}"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf applyAlignment="1"><alignment wrapText="1" vertical="top"/></xf>${fills.map((_, i) => `<xf fillId="${3 + i}" applyFill="1"/>`).join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const sheetXml = s => {
    const cols = (s.widths || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
    const rows = s.rows.map((r, ri) => {
      const st = ri === 0 && !s.plain ? 1 : s.wrap ? 2 : s.fills && s.fills[ri] ? 3 + fills.indexOf(s.fills[ri]) : 0;
      return `<row r="${ri + 1}">${r.map((v, ci) => v === '' || v == null ? '' : typeof v === 'number' ? `<c r="${colName(ci)}${ri + 1}"${st ? ` s="${st}"` : ''}><v>${v}</v></c>` : `<c r="${colName(ci)}${ri + 1}" t="inlineStr"${st ? ` s="${st}"` : ''}><is><t xml:space="preserve">${esc(v)}</t></is></c>`).join('')}</row>`;
    }).join('');
    const freeze = s.plain ? '' : `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${freeze}${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${rows}</sheetData></worksheet>`;
  };
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)]),
  ];
  return zip(files.map(([n, x]) => [n, Buffer.from(x, 'utf8')]));
}
