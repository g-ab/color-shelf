/**
 * @OnlyCurrentDoc
 * (Tells Google this script may only access the one Sheet it is attached to.)
 */

/**
 * Color Shelf — Google Sheet backend.
 *
 * The Sheet is the database: one row per color.
 * This script lets the app read and change those rows.
 * You never need to edit this file; just paste it in, run setup() once, and deploy.
 */

const TAB = 'Colors';
const HEAD = ['id', 'series', 'name', 'hex', 'order', 'pos', 'updated'];
const FEEDBACK_TAB = 'Feedback';
const CACHE_KEY = 'items-v1';
const CACHE_SECONDS = 120; // safety net: the copy also expires on its own after 2 minutes

// Your 42 references and the order quantities from the Claude version (used once by setup()).
const SEED = [
  ['SC046', 1],
  ['SC051', 0],
  ['SC005', 0],
  ['SC014', 0],
  ['SC025', 0],
  ['SC034', 0],
  ['SC017', 0],
  ['SC015', 0],
  ['SC016', 0],
  ['SC096', 1],
  ['SC009', 1],
  ['SC101', 1],
  ['SC006', 0],
  ['SC024', 0],
  ['SC073', 0],
  ['SC074', 0],
  ['SC003', 1],
  ['SC081', 0],
  ['SC045', 1],
  ['SC065', 0],
  ['SC032', 2],
  ['SC076', 1],
  ['SC011', 1],
  ['SC093', 2],
  ['SC052', 1],
  ['SC027', 0],
  ['SC007', 2],
  ['SC008', 0],
  ['SC102', 0],
  ['SC023', 1],
  ['SC050', 1],
  ['SC075', 0],
  ['SC085', 2],
  ['SC033', 1],
  ['SC104', 1],
  ['SC040', 0],
  ['SC001', 0],
  ['SC070', 1],
  ['SC095', 0],
  ['SC013', 0],
  ['SC060', 0],
  ['SC035', 0]
];

/** Run this ONCE from the editor: it creates the Colors tab and fills it. */
function setup() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(TAB);
  if (sh && sh.getLastRow() > 1) {
    throw new Error('The Colors tab already has data — setup() was already run. Nothing changed.');
  }
  if (!sh) sh = ss.insertSheet(TAB, 0);
  sh.clear();
  const now = new Date();
  const rows = SEED.map(([series, order], i) => [idFor(series), series, '', '#9a9a9a', order, i + 1, now]);
  sh.getRange(1, 1, 1, HEAD.length).setValues([HEAD]).setFontWeight('bold').setBackground('#f3f3f3');
  sh.getRange(2, 1, rows.length, HEAD.length).setValues(rows);
  sh.getRange('A:D').setNumberFormat('@'); // keep ids, numbers like SC046 and colors as text
  sh.setFrozenRows(1);
  sh.autoResizeColumns(1, HEAD.length);
  onEdit();
}

// ---------- web app ----------

function doGet() {
  // Answer from the short-lived copy when there is one; read the Sheet only when needed.
  const cache = CacheService.getScriptCache();
  const hit = cache.get(CACHE_KEY);
  if (hit) return ContentService.createTextOutput(hit).setMimeType(ContentService.MimeType.JSON);
  const body = JSON.stringify({ ok: true, items: readAll() });
  remember(body);
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

/** Runs by itself whenever someone edits the Sheet by hand: drops the copy so the app sees the change. */
function onEdit() {
  try { CacheService.getScriptCache().remove(CACHE_KEY); } catch (e) {}
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(15000);
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (b.action === 'feedback') { addFeedback(b.message, b.name); return json({ ok: true }); }
    if (b.action === 'update') updateOne(b.id, b.fields || {});
    else if (b.action === 'add') addOne(b.fields || {}, b.after);
    else if (b.action === 'move') placeAfter(b.id, b.after == null ? '' : b.after);
    else if (b.action === 'delete') deleteOne(b.id);
    else if (b.action === 'restore') restoreOne(b.item || {}, b.after == null ? '' : b.after);
    else if (b.action === 'clearAll') clearAll();
    else throw new Error('Unknown action');
    const body = JSON.stringify({ ok: true, items: readAll() });
    remember(body); // the copy is replaced on every change, so it is never older than the Sheet
    return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------- helpers ----------

function sheet() {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(TAB) || ss.getSheets()[0];
  return sh;
}

function cols(sh) {
  const h = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  const c = {};
  HEAD.forEach(k => { const i = h.indexOf(k); if (i < 0) throw new Error('Missing column: ' + k); c[k] = i + 1; });
  return c;
}

function readAll() {
  const sh = sheet();
  if (sh.getLastRow() < 2) return [];
  const c = cols(sh);
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getValues();
  return v.filter(r => String(r[c.id - 1]).trim() !== '').map(r => ({
    id: String(r[c.id - 1]),
    series: String(r[c.series - 1]),
    name: String(r[c.name - 1]),
    hex: String(r[c.hex - 1]),
    order: Math.max(0, Math.round(Number(r[c.order - 1]) || 0)),
    pos: Number(r[c.pos - 1]) || 0
  }));
}

function findRow(sh, c, id) {
  const n = sh.getLastRow() - 1;
  if (n < 1) return -1;
  const ids = sh.getRange(2, c.id, n, 1).getValues().map(r => String(r[0]));
  const i = ids.indexOf(String(id));
  return i < 0 ? -1 : i + 2;
}

function clean(fields) {
  const out = {};
  if ('series' in fields) out.series = text(String(fields.series == null ? '' : fields.series).toUpperCase().replace(/\s+/g, ''), 40);
  if ('name' in fields) out.name = text(fields.name, 80);
  if ('hex' in fields) out.hex = /^#[0-9a-fA-F]{6}$/.test(fields.hex) ? fields.hex : '#9a9a9a';
  if ('order' in fields) out.order = Math.min(9999, Math.max(0, Math.round(Number(fields.order) || 0)));
  if ('pos' in fields) out.pos = Number(fields.pos) || 0;
  return out;
}

// plain text only: never let a typed value become a spreadsheet formula
function text(v, max) {
  let s = String(v == null ? '' : v).trim().slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

function idFor(series) {
  return String(series).toLowerCase().replace(/[^a-z0-9]/g, '') || Utilities.getUuid().slice(0, 8);
}

function updateOne(id, fields) {
  const sh = sheet(), c = cols(sh), row = findRow(sh, c, id);
  if (row < 0) throw new Error('Color not found');
  const f = clean(fields);
  if ('series' in f) { if (!f.series) delete f.series; else refuseDuplicate(f.series, String(id)); }
  Object.keys(f).forEach(k => sh.getRange(row, c[k]).setValue(f[k]));
  sh.getRange(row, c.updated).setValue(new Date());
}

function addOne(fields, after) {
  const sh = sheet(), c = cols(sh), f = clean(fields);
  if (!f.series) throw new Error('Series number is required');
  refuseDuplicate(f.series, null);
  let id = idFor(f.series);
  if (findRow(sh, c, id) > 0) id = id + '-' + Utilities.getUuid().slice(0, 4);
  const maxPos = readAll().reduce((m, x) => Math.max(m, x.pos), 0);
  const row = new Array(sh.getLastColumn()).fill('');
  row[c.id - 1] = id; row[c.series - 1] = f.series; row[c.name - 1] = f.name || '';
  row[c.hex - 1] = f.hex || '#9a9a9a'; row[c.order - 1] = 0; row[c.pos - 1] = maxPos + 1;
  row[c.updated - 1] = new Date();
  sh.appendRow(row);
  if (after != null) placeAfter(id, after); // no 'after' (older app): stays at the end
}

/** Move a color right after another one ('' = first on the shelf) and renumber pos 1..n. */
function placeAfter(id, after) {
  const sh = sheet(), c = cols(sh), n = sh.getLastRow() - 1;
  if (n < 1) return;
  const vals = sh.getRange(2, 1, n, sh.getLastColumn()).getValues();
  const rows = vals.map((r, i) => ({ i, id: String(r[c.id - 1]), pos: Number(r[c.pos - 1]) || 0 }))
    .filter(r => r.id.trim() !== '');
  const me = rows.find(r => r.id === String(id));
  if (!me) throw new Error('Color not found');
  const others = rows.filter(r => r !== me).sort((a, b) => (a.pos - b.pos) || (a.i - b.i));
  let at = 0;
  if (after !== '') {
    at = others.findIndex(r => r.id === String(after)) + 1;
    if (at === 0) at = others.length; // the color it should follow is gone: put it last
  }
  others.splice(at, 0, me);
  const col = vals.map(r => [r[c.pos - 1]]);
  others.forEach((r, k) => { col[r.i] = [k + 1]; });
  sh.getRange(2, c.pos, n, 1).setValues(col);
}

/** One row per reference: "sc 046", "SC-046" and "SC046" count as the same. */
function refuseDuplicate(series, exceptId) {
  const key = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const hit = readAll().find(x => x.id !== exceptId && key(x.series) === key(series));
  if (hit) throw new Error(hit.series + ' is already on the shelf');
}


/** Remove a color (the app asks for confirmation first and offers Undo). */
function deleteOne(id) {
  const sh = sheet(), c = cols(sh), row = findRow(sh, c, id);
  if (row > 0) sh.deleteRow(row);
}

/** Undo of a removal: put the color back with the same id, name, swatch and quantity, in the same spot. */
function restoreOne(item, after) {
  const sh = sheet(), c = cols(sh);
  const id = String(item.id || '').trim();
  if (!id) throw new Error('Nothing to restore');
  if (findRow(sh, c, id) > 0) return; // already back
  const f = clean(item);
  if (!f.series) throw new Error('Series number is required');
  refuseDuplicate(f.series, null);
  const row = new Array(sh.getLastColumn()).fill('');
  row[c.id - 1] = id; row[c.series - 1] = f.series; row[c.name - 1] = f.name || '';
  row[c.hex - 1] = f.hex || '#9a9a9a'; row[c.order - 1] = f.order || 0; row[c.pos - 1] = 1e6;
  row[c.updated - 1] = new Date();
  sh.appendRow(row);
  placeAfter(id, after);
}

function clearAll() {
  const sh = sheet(), c = cols(sh), n = sh.getLastRow() - 1;
  if (n < 1) return;
  sh.getRange(2, c.order, n, 1).setValues(Array.from({ length: n }, () => [0]));
}

/** Suggestions from the app go to their own tab, created the first time. */
function addFeedback(message, name) {
  const msg = text(message, 2000);
  if (!msg) throw new Error('Please write a suggestion first');
  if (!text(name, 60)) throw new Error('Please add your name');
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(FEEDBACK_TAB);
  if (!sh) {
    sh = ss.insertSheet(FEEDBACK_TAB, ss.getSheets().length);
    sh.getRange(1, 1, 1, 4).setValues([['date', 'name', 'suggestion', 'done']]).setFontWeight('bold').setBackground('#f3f3f3');
    sh.setFrozenRows(1);
    sh.setColumnWidth(3, 480);
  }
  sh.appendRow([new Date(), text(name, 60), msg, '']);
}

function remember(body) {
  try { if (body.length < 90000) CacheService.getScriptCache().put(CACHE_KEY, body, CACHE_SECONDS); } catch (e) {}
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
