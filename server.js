'use strict';
const express = require('express');
const Database = require('better-sqlite3');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const PORT = process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new Database(path.join(DATA_DIR, 'rabee.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member',        -- member | admin
  status TEXT NOT NULL DEFAULT 'pending',     -- pending | approved | rejected
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS records(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  data TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_records_user_kind ON records(user_id, kind);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

const KINDS = new Set([
  'hifz', 'review', 'listen', 'tartil', 'karrir', 'masafa',
  'mutashabih', 'gharib', 'basaer', 'arafto', 'fatabioh',
  'munajat_tasbih', 'munajat_dua', 'munajat_istiadha'
]);

// ---------- passwords ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(pw, salt, 64);
  return salt.toString('hex') + ':' + h.toString('hex');
}
function verifyPassword(pw, stored) {
  const [s, h] = stored.split(':');
  const calc = crypto.scryptSync(pw, Buffer.from(s, 'hex'), 64);
  return crypto.timingSafeEqual(calc, Buffer.from(h, 'hex'));
}

// ---------- admin seed ----------
(function seedAdmin() {
  const has = db.prepare("SELECT 1 FROM users WHERE role='admin'").get();
  if (has) return;
  const email = (process.env.ADMIN_EMAIL || 'admin@rabee.local').toLowerCase();
  let pw = process.env.ADMIN_PASSWORD;
  let generated = false;
  if (!pw) { pw = crypto.randomBytes(6).toString('hex'); generated = true; }
  db.prepare("INSERT INTO users(name,email,pass_hash,role,status) VALUES(?,?,?, 'admin','approved')")
    .run('المشرفة', email, hashPassword(pw));
  console.log('==============================================');
  console.log('تم إنشاء حساب المشرفة');
  console.log('البريد:', email);
  if (generated) console.log('كلمة المرور (مؤقتة، احفظيها):', pw);
  console.log('==============================================');
})();

const DEFAULT_FLASH = 'اللهم اجعل القرآن ربيع قلبي ونور صدري وجلاء حزني وذهاب همي';
function getFlash() {
  const r = db.prepare("SELECT value FROM settings WHERE key='flash'").get();
  return r ? r.value : DEFAULT_FLASH;
}

// ---------- app ----------
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin'
  });
  next();
});
// CSRF defence: state-changing API calls must be JSON
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      !(req.headers['content-type'] || '').includes('application/json')) {
    return res.status(415).json({ error: 'bad_content_type' });
  }
  next();
});

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const SESSION_DAYS = 30;

function startSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const exp = Date.now() + SESSION_DAYS * 86400000;
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)').run(sha(token), userId, exp);
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie',
    `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${secure}`);
}
function auth(req, res, next) {
  const tok = parseCookies(req).sid;
  if (!tok) return res.status(401).json({ error: 'unauthenticated' });
  const row = db.prepare(`SELECT u.id,u.name,u.email,u.role,u.status,s.expires_at
    FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?`).get(sha(tok));
  if (!row || row.expires_at < Date.now()) return res.status(401).json({ error: 'unauthenticated' });
  req.user = row;
  next();
}
const needApproved = (req, res, next) =>
  req.user.status === 'approved' ? next() : res.status(403).json({ error: 'not_approved' });
const needAdmin = (req, res, next) =>
  req.user.role === 'admin' ? next() : res.status(403).json({ error: 'forbidden' });

// simple login/register throttle
const attempts = new Map();
function throttle(key, max = 10, windowMs = 15 * 60000) {
  const now = Date.now();
  const a = (attempts.get(key) || []).filter(t => now - t < windowMs);
  if (a.length >= max) return false;
  a.push(now); attempts.set(key, a); return true;
}

const clean = (s, max = 200) => String(s == null ? '' : s).trim().slice(0, max);
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

// ---------- auth routes ----------
app.post('/api/register', (req, res) => {
  if (!throttle('reg:' + req.ip, 10)) return res.status(429).json({ error: 'too_many' });
  const name = clean(req.body.name, 80);
  const email = clean(req.body.email, 120).toLowerCase();
  const password = String(req.body.password || '');
  if (!name || !validEmail(email) || password.length < 8) return res.status(400).json({ error: 'invalid' });
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return res.status(409).json({ error: 'exists' });
  db.prepare("INSERT INTO users(name,email,pass_hash,role,status) VALUES(?,?,?,'member','pending')")
    .run(name, email, hashPassword(password));
  res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
  const email = clean(req.body.email, 120).toLowerCase();
  if (!throttle('login:' + req.ip, 20) || !throttle('login:' + email, 10)) return res.status(429).json({ error: 'too_many' });
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!u || !verifyPassword(String(req.body.password || ''), u.pass_hash)) return res.status(401).json({ error: 'bad_credentials' });
  startSession(req, res, u.id);
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  const tok = parseCookies(req).sid;
  if (tok) db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha(tok));
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/me', auth, (req, res) => {
  const { id, name, email, role, status } = req.user;
  res.json({ id, name, email, role, status, flash: req.user.status === 'approved' ? getFlash() : null });
});

app.post('/api/password', auth, (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  const np = String(req.body.newPassword || '');
  if (!verifyPassword(String(req.body.oldPassword || ''), u.pass_hash) || np.length < 8) return res.status(400).json({ error: 'invalid' });
  db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(hashPassword(np), u.id);
  res.json({ ok: true });
});

// ---------- member records (always scoped to the session user) ----------
function sanitizeData(d) {
  const out = {};
  if (d && typeof d === 'object') {
    for (const k of Object.keys(d).slice(0, 20)) {
      const v = d[k];
      if (typeof v === 'boolean') out[k] = v;
      else out[k] = String(v == null ? '' : v).slice(0, 20000);
    }
  }
  return out;
}
const fmt = r => ({ id: r.id, kind: r.kind, ...JSON.parse(r.data), created_at: r.created_at });

app.get('/api/records/:kind', auth, needApproved, (req, res) => {
  if (!KINDS.has(req.params.kind)) return res.status(404).json({ error: 'kind' });
  const rows = db.prepare('SELECT * FROM records WHERE user_id=? AND kind=? ORDER BY id').all(req.user.id, req.params.kind);
  res.json(rows.map(fmt));
});
app.post('/api/records/:kind', auth, needApproved, (req, res) => {
  if (!KINDS.has(req.params.kind)) return res.status(404).json({ error: 'kind' });
  const info = db.prepare('INSERT INTO records(user_id,kind,data) VALUES(?,?,?)')
    .run(req.user.id, req.params.kind, JSON.stringify(sanitizeData(req.body)));
  res.json(fmt(db.prepare('SELECT * FROM records WHERE id=?').get(info.lastInsertRowid)));
});
app.put('/api/records/:id', auth, needApproved, (req, res) => {
  const info = db.prepare("UPDATE records SET data=?, updated_at=datetime('now') WHERE id=? AND user_id=?")
    .run(JSON.stringify(sanitizeData(req.body)), Number(req.params.id), req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'not_found' });
  res.json({ ok: true });
});
app.delete('/api/records/:id', auth, needApproved, (req, res) => {
  const info = db.prepare('DELETE FROM records WHERE id=? AND user_id=?').run(Number(req.params.id), req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'not_found' });
  res.json({ ok: true });
});

// ---------- admin ----------
app.get('/api/admin/users', auth, needAdmin, (req, res) => {
  res.json(db.prepare("SELECT id,name,email,status,created_at FROM users WHERE role='member' ORDER BY id DESC").all());
});
app.post('/api/admin/users/:id/status', auth, needAdmin, (req, res) => {
  const st = req.body.status;
  if (!['approved', 'rejected', 'pending'].includes(st)) return res.status(400).json({ error: 'invalid' });
  const info = db.prepare("UPDATE users SET status=? WHERE id=? AND role='member'").run(st, Number(req.params.id));
  if (!info.changes) return res.status(404).json({ error: 'not_found' });
  if (st !== 'approved') db.prepare('DELETE FROM sessions WHERE user_id=?').run(Number(req.params.id));
  res.json({ ok: true });
});
app.get('/api/admin/users/:id/records/:kind', auth, needAdmin, (req, res) => {
  if (!KINDS.has(req.params.kind)) return res.status(404).json({ error: 'kind' });
  const u = db.prepare("SELECT id FROM users WHERE id=? AND role='member'").get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'not_found' });
  res.json(db.prepare('SELECT * FROM records WHERE user_id=? AND kind=? ORDER BY id').all(u.id, req.params.kind).map(fmt));
});
app.get('/api/admin/users/:id', auth, needAdmin, (req, res) => {
  const u = db.prepare("SELECT id,name,email,status FROM users WHERE id=? AND role='member'").get(Number(req.params.id));
  if (!u) return res.status(404).json({ error: 'not_found' });
  res.json(u);
});
app.put('/api/admin/flash', auth, needAdmin, (req, res) => {
  const v = clean(req.body.flash, 600);
  if (!v) return res.status(400).json({ error: 'invalid' });
  db.prepare("INSERT INTO settings(key,value) VALUES('flash',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(v);
  res.json({ ok: true, flash: v });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'not_found' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.use((req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// clean expired sessions hourly
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at<?').run(Date.now()), 3600000).unref();

if (require.main === module) {
  app.listen(PORT, () => console.log('ربيع قلبي يعمل على المنفذ ' + PORT));
}
module.exports = app;
