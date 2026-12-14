'use strict';
/* ربيع قلبي — واجهة الموقع */
const $app = document.getElementById('app');
const ICON = {
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg>',
  menu: '<svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>'
};
const SURAHS = 'الفاتحة,البقرة,آل عمران,النساء,المائدة,الأنعام,الأعراف,الأنفال,التوبة,يونس,هود,يوسف,الرعد,إبراهيم,الحجر,النحل,الإسراء,الكهف,مريم,طه,الأنبياء,الحج,المؤمنون,النور,الفرقان,الشعراء,النمل,القصص,العنكبوت,الروم,لقمان,السجدة,الأحزاب,سبأ,فاطر,يس,الصافات,ص,الزمر,غافر,فصلت,الشورى,الزخرف,الدخان,الجاثية,الأحقاف,محمد,الفتح,الحجرات,ق,الذاريات,الطور,النجم,القمر,الرحمن,الواقعة,الحديد,المجادلة,الحشر,الممتحنة,الصف,الجمعة,المنافقون,التغابن,الطلاق,التحريم,الملك,القلم,الحاقة,المعارج,نوح,الجن,المزمل,المدثر,القيامة,الإنسان,المرسلات,النبأ,النازعات,عبس,التكوير,الانفطار,المطففين,الانشقاق,البروج,الطارق,الأعلى,الغاشية,الفجر,البلد,الشمس,الليل,الضحى,الشرح,التين,العلق,القدر,البينة,الزلزلة,العاديات,القارعة,التكاثر,العصر,الهمزة,الفيل,قريش,الماعون,الكوثر,الكافرون,النصر,المسد,الإخلاص,الفلق,الناس'.split(',');
const HIJRI = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
const WEEKS = ['الأسبوع الأول', 'الأسبوع الثاني', 'الأسبوع الثالث', 'الأسبوع الرابع', 'الأسبوع الخامس'];
const DAYS = ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'];
const RATINGS = ['ممتاز', 'جيد جدًا', 'جيد', 'مقبول', 'يحتاج إعادة'];

const PAGES = [
  { n: 1, t: 'الرئيسية', path: '#/home' },
  { n: 2, t: 'متابعة الحفظ والمراجعة', path: '#/p/2' },
  { n: 3, t: 'تعاهدوا القرآن', path: '#/p/3' },
  { n: 4, t: 'المتشابهات وغريب القرآن', path: '#/p/4' },
  { n: 5, t: 'يتلونه حق تلاوته', path: '#/p/5' }
];

// ---------- helpers ----------
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  kids.flat().forEach(c => { if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(c)); });
  return el;
}
async function api(method, url, body) {
  const r = await fetch(url, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : (method === 'GET' ? {} : { 'Content-Type': 'application/json' }),
    body: body ? JSON.stringify(body) : (method === 'GET' ? undefined : '{}')
  });
  let data = {}; try { data = await r.json(); } catch (e) {}
  if (!r.ok) { const err = new Error(data.error || 'error'); err.status = r.status; err.code = data.error; throw err; }
  return data;
}
let me = null;
let ctx = { viewId: null, readOnly: false };

// ---------- autosave ----------
const pending = new Set();
const saveEl = h('div', { class: 'save' }, h('i'), h('span', {}, 'تم الحفظ تلقائيًا'));
function setStatus(s) {
  saveEl.className = 'save ' + s;
  saveEl.lastChild.textContent = s === 'saving' ? 'جارٍ الحفظ…' : s === 'error' ? 'تعذّر الحفظ، تحققي من الاتصال' : 'تم الحفظ تلقائيًا';
}
function makeRow(kind, init) {
  const { id, created_at, kind: _k, ...data } = init || {};
  return { id: id || null, kind, data, timer: null, p: Promise.resolve() };
}
const isEmpty = d => Object.values(d).every(v => v === '' || v === false || v == null);
function flushRow(row) {
  clearTimeout(row.timer); pending.delete(row);
  row.p = row.p.then(async () => {
    try {
      if (row.id == null) {
        if (isEmpty(row.data)) return;
        row.id = (await api('POST', '/api/records/' + row.kind, row.data)).id;
      } else await api('PUT', '/api/records/' + row.id, row.data);
      if (!pending.size) setStatus('saved');
    } catch (e) {
      if (e.status === 401) return location.reload();
      setStatus('error');
    }
  });
  return row.p;
}
function scheduleSave(row) {
  setStatus('saving'); clearTimeout(row.timer); pending.add(row);
  row.timer = setTimeout(() => flushRow(row), 450);
}
function removeRow(row) {
  clearTimeout(row.timer); pending.delete(row);
  row.p = row.p.then(async () => {
    if (row.id != null) { try { await api('DELETE', '/api/records/' + row.id); setStatus('saved'); } catch (e) { setStatus('error'); } }
  });
}
function flushAll() { return Promise.all([...pending].map(flushRow)); }
async function loadRecords(kind) {
  const url = ctx.viewId ? `/api/admin/users/${ctx.viewId}/records/${kind}` : `/api/records/${kind}`;
  return api('GET', url);
}
function autosize(t) { t.style.height = 'auto'; t.style.height = Math.max(t.scrollHeight + 2, 44) + 'px'; }

// ---------- field widgets ----------
function dl(id, items) { return h('datalist', { id }, items.map(i => h('option', { value: i }))); }
function widget(col, row, onChangeKey) {
  const ro = ctx.readOnly;
  const val = row.data[col.key];
  const set = v => { row.data[col.key] = v; scheduleSave(row); };
  let el;
  if (col.type === 'select') {
    el = h('select', { disabled: ro }, h('option', { value: '' }, col.ph || '—'), col.options.map(o => h('option', { value: o }, o)));
    el.value = val || '';
    el.addEventListener('change', () => set(el.value));
  } else if (col.type === 'check') {
    el = h('button', { type: 'button', class: 'tgl' + (val ? ' on' : ''), disabled: ro }, val ? '✓ تم' : 'تم');
    el.addEventListener('click', () => { const v = !row.data[col.key]; el.classList.toggle('on', v); el.textContent = v ? '✓ تم' : 'تم'; set(v); });
  } else if (col.type === 'textarea') {
    el = h('textarea', { rows: 1, placeholder: col.ph || '', readonly: ro });
    el.value = val || '';
    el.addEventListener('input', () => { autosize(el); set(el.value); });
    setTimeout(() => autosize(el), 0);
  } else if (col.type === 'date') {
    el = h('input', { type: 'date', readonly: ro, disabled: ro });
    el.value = val || '';
    const wk = h('span', { class: 'wk' });
    const upd = () => { wk.textContent = el.value ? new Date(el.value + 'T00:00:00').toLocaleDateString('ar', { weekday: 'long' }) : ''; };
    upd();
    el.addEventListener('change', () => { upd(); set(el.value); });
    return h('div', {}, el, wk);
  } else {
    el = h('input', { type: 'text', placeholder: col.ph || '', readonly: ro, list: col.list || null });
    el.value = val || '';
    el.addEventListener('input', () => set(el.value));
    if (col.resort) el.addEventListener('change', () => col._onResort && col._onResort());
  }
  if (col.resort && (col.type === 'select')) el.addEventListener('change', () => col._onResort && col._onResort());
  return el;
}

// generic table section
async function tableSection(opts) {
  const { kind, columns, addLabel, group, sort, cls } = opts;
  const rows = (await loadRecords(kind)).map(r => makeRow(kind, r));
  if (sort) rows.sort(sort);
  const wrap = h('div');
  const tbody = h('tbody');
  const colCount = columns.length + 1;
  function render() {
    if (sort) rows.sort((a, b) => sort(a, b) || 0);
    tbody.innerHTML = '';
    if (!rows.length) tbody.append(h('tr', {}, h('td', { colspan: colCount, class: 'empty' }, ctx.readOnly ? 'لا توجد سجلات.' : 'لا توجد سجلات بعد. اضغطي «' + addLabel + '».')));
    let lastG = null;
    rows.forEach(row => {
      if (group) {
        const g = group(row);
        if (g !== lastG) { tbody.append(h('tr', { class: 'grp' }, h('td', { colspan: colCount }, g))); lastG = g; }
      }
      const tr = h('tr');
      columns.forEach(c => tr.append(h('td', { 'data-label': c.label }, widget(c, row))));
      const act = h('td', { class: 'act' });
      if (!ctx.readOnly) act.append(h('button', { class: 'ico', title: 'حذف', html: ICON.trash, onclick: () => { if (confirm('حذف هذا السجل؟')) { removeRow(row); rows.splice(rows.indexOf(row), 1); render(); } } }));
      tr.append(act);
      tbody.append(tr);
    });
  }
  columns.forEach(c => { c._onResort = c.resort ? () => render() : null; });
  const table = h('table', { class: 'tbl ' + (cls || '') }, h('thead', {}, h('tr', {}, columns.map(c => h('th', {}, c.label)), h('th', {}, ''))), tbody);
  wrap.append(h('div', { class: 'tbl-wrap' }, table));
  if (!ctx.readOnly) wrap.append(h('button', { class: 'btn pri addrow', html: ICON.plus + ' ' + addLabel, onclick: () => { rows.push(makeRow(kind, {})); render(); const last = tbody.querySelector('tr:last-child input,tr:last-child select,tr:last-child textarea'); if (last) last.focus(); } }));
  render();
  return wrap;
}

// list of free-text entries (one textarea each)
async function entriesSection(kind, ph, addLabel = 'إضافة') {
  const rows = (await loadRecords(kind)).map(r => makeRow(kind, r));
  if (!rows.length && !ctx.readOnly) rows.push(makeRow(kind, {}));
  const box = h('div');
  const list = h('div');
  const col = { key: 'text', type: 'textarea', ph };
  function render() {
    list.innerHTML = '';
    if (!rows.length) list.append(h('div', { class: 'empty' }, 'لا توجد كتابات.'));
    rows.forEach(row => {
      const ta = widget(col, row); ta.classList.add('big');
      const e = h('div', { class: 'entry' }, ta);
      if (!ctx.readOnly) e.append(h('button', { class: 'ico', title: 'حذف', html: ICON.trash, onclick: () => { if (confirm('حذف هذه الكتابة؟')) { removeRow(row); rows.splice(rows.indexOf(row), 1); if (!rows.length) rows.push(makeRow(kind, {})); render(); } } }));
      list.append(e);
    });
  }
  box.append(list);
  if (!ctx.readOnly) box.append(h('button', { class: 'btn addrow', html: ICON.plus + ' ' + addLabel, onclick: () => { rows.push(makeRow(kind, {})); render(); list.lastChild.querySelector('textarea').focus(); } }));
  render();
  return box;
}

const monthIdx = m => { const i = HIJRI.indexOf(m || ''); return i < 0 ? 99 : i; };
const idx = (arr, v) => { const i = arr.indexOf(v || ''); return i < 0 ? 99 : i; };

// ---------- pages ----------
function card(cls, ...kids) { return h('section', { class: 'card ' + (cls || '') }, ...kids); }

async function pageHome() {
  const box = h('div');
  box.append(card('hero', h('h1', {}, 'ربيع قلبي'), h('p', {}, 'منصة تعاهد ورد القرآن الكريم')));
  box.append(card('sage', h('h2', { class: 'sec-h' }, 'الإيمان قبل القرآن'),
    h('p', { style: 'margin:0;font-size:1.05rem' }, 'قبل أن تفتحي المصحف، استحضري عظمة المتكلم سبحانه، وأن هذا القرآن كلامه، ثم أقبلي عليه بقلب مؤمن معظِّم، فإن الإيمان يسبق القراءة والحفظ ويعين عليهما ويثمر منهما.')));
  box.append(h('div', { class: 'grid2' },
    card('', h('h2', { class: 'sec-h' }, 'اقرأ وارتق ورتل'), h('p', { class: 'hadith' }, 'يقال لصاحب القرآن: اقرأ وارتق ورتل كما كنت ترتل في الدنيا، فإن منزلتك عند آخر آية تقرؤها.')),
    card('', h('h2', { class: 'sec-h' }, 'اقرؤوا القرآن'), h('p', { class: 'hadith' }, 'اقرؤوا القرآن فإنه يأتي يوم القيامة شفيعًا لأصحابه.'))));
  const fl = h('p', { class: 'flash' }, me.flash || '');
  const c = card('mist', h('h2', { class: 'sec-h' }, 'ومضة'), fl);
  if (me.role === 'admin') {
    const ta = h('textarea', { rows: 2, style: 'margin-top:12px' }); ta.value = me.flash || '';
    const msg = h('span', { class: 'hint', style: 'margin-inline-start:10px' });
    c.append(h('p', { class: 'hint', style: 'margin-top:14px' }, 'تغيير الومضة (للمشرفة فقط):'), ta,
      h('button', { class: 'btn pri addrow', onclick: async () => {
        try { const r = await api('PUT', '/api/admin/flash', { flash: ta.value }); me.flash = r.flash; fl.textContent = r.flash; msg.textContent = 'تم الحفظ'; } catch (e) { msg.textContent = 'تعذّر الحفظ'; }
      } }, 'حفظ الومضة'), msg);
    setTimeout(() => autosize(ta), 0);
  }
  box.append(c);
  return box;
}

async function pageHifz() {
  const box = h('div');
  box.append(h('h1', { class: 'pagetitle' }, 'متابعة الحفظ والمراجعة'));
  box.append(h('p', { class: 'lead' }, 'سجلي حفظك ومراجعتك؛ وتُحفظ التعديلات تلقائيًا.'));
  box.append(dl('dl-surah', SURAHS), dl('dl-month', HIJRI));
  const sortFn = (a, b) => monthIdx(a.data.month) - monthIdx(b.data.month) || (a.data.month || '').localeCompare(b.data.month || '', 'ar') ||
    idx(WEEKS, a.data.week) - idx(WEEKS, b.data.week) || idx(DAYS, a.data.day) - idx(DAYS, b.data.day);
  const c1 = card('', h('h2', { class: 'sec-h' }, 'جدول الحفظ'), await tableSection({
    kind: 'hifz', addLabel: 'إضافة حفظ', sort: sortFn,
    group: r => 'الشهر: ' + (r.data.month || '—') + '  ·  ' + (r.data.week || 'الأسبوع —'),
    columns: [
      { key: 'month', label: 'الشهر', type: 'text', ph: 'الشهر', list: 'dl-month', resort: true },
      { key: 'week', label: 'الأسبوع', type: 'select', options: WEEKS, ph: 'الأسبوع', resort: true },
      { key: 'day', label: 'اليوم', type: 'select', options: DAYS, ph: 'اليوم', resort: true },
      { key: 'amount', label: 'مقدار الحفظ', type: 'text', ph: 'مثال: وجه / ربع' },
      { key: 'surah', label: 'اسم السورة', type: 'text', ph: 'السورة', list: 'dl-surah' },
      { key: 'ayat', label: 'الآيات', type: 'text', ph: 'من … إلى …' },
      { key: 'rating', label: 'التقييم', type: 'select', options: RATINGS, ph: 'التقييم' }
    ]
  }));
  const c2 = card('tint', h('h2', { class: 'sec-h' }, 'جدول المراجعة'), await tableSection({
    kind: 'review', addLabel: 'إضافة مراجعة', cls: 'mist',
    sort: (a, b) => (a.data.date || '9999').localeCompare(b.data.date || '9999'),
    columns: [
      { key: 'date', label: 'اليوم والتاريخ', type: 'date' },
      { key: 'surah', label: 'السورة', type: 'text', ph: 'السورة', list: 'dl-surah' },
      { key: 'ayat', label: 'الآيات أو الصفحات', type: 'text', ph: 'الآيات أو الصفحات' },
      { key: 'amount', label: 'مقدار المراجعة', type: 'text', ph: 'المقدار' },
      { key: 'rating', label: 'التقييم', type: 'select', options: RATINGS, ph: 'التقييم' },
      { key: 'notes', label: 'ملاحظات', type: 'textarea', ph: 'ملاحظات' }
    ]
  }));
  box.append(c1, c2);
  return box;
}

async function pageTaahad() {
  const box = h('div');
  box.append(h('h1', { class: 'pagetitle' }, 'تعاهدوا القرآن'));
  box.append(h('p', { class: 'lead' }, ' '));
  box.append(card('', h('h2', { class: 'sec-h' }, 'فاستمعوا له'), await tableSection({
    kind: 'listen', addLabel: 'إضافة مقرر',
    columns: [
      { key: 'muqarrar', label: 'المقرر', type: 'text', ph: 'المقرر' },
      { key: 'done', label: 'تم', type: 'check' },
      { key: 'note', label: 'ملاحظة', type: 'textarea', ph: 'ملاحظة' }
    ]
  })));
  box.append(card('sage', h('h2', { class: 'sec-h' }, 'رتّل (التلاوة)'), await tableSection({
    kind: 'tartil', addLabel: 'إضافة تلاوة',
    columns: [
      { key: 'date', label: 'التاريخ', type: 'date' },
      { key: 'muqarrar', label: 'المقرر الذي تمت تلاوته', type: 'textarea', ph: 'المقرر الذي تلوته' }
    ]
  })));
  box.append(card('', h('h2', { class: 'sec-h' }, 'كرّر'), await tableSection({
    kind: 'karrir', addLabel: 'إضافة تكرار', cls: 'mist',
    columns: [
      { key: 'what', label: 'الآيات أو الصفحات', type: 'textarea', ph: 'الآيات أو الصفحات المكررة' },
      { key: 'times', label: 'عدد مرات التكرار', type: 'text', ph: 'العدد' }
    ]
  })));
  box.append(card('tint', h('h2', { class: 'sec-h' }, 'المسافة بين… وبين…'),
    h('p', { class: 'hint' }, 'اكتبي المكانين أو النشاطين، والمسافة بينهما، والصفحات التي تصطحبينها من وردك لتستثمري هذه المسافة في التعاهد.'),
    await tableSection({
      kind: 'masafa', addLabel: 'إضافة مسافة',
      columns: [
        { key: 'from', label: 'المسافة بين', type: 'text', ph: 'المكان أو النشاط الأول' },
        { key: 'to', label: 'وبين', type: 'text', ph: 'المكان أو النشاط الثاني' },
        { key: 'dist', label: 'المسافة', type: 'text', ph: 'مثال: ربع ساعة' },
        { key: 'pages', label: 'الصفحات التي أصطحبها من وردي', type: 'textarea', ph: 'الصفحات' }
      ]
    })));
  return box;
}

async function pageMutashabihat() {
  const box = h('div');
  box.append(h('h1', { class: 'pagetitle' }, 'المتشابهات وغريب القرآن'));
  box.append(h('p', { class: 'lead' }, ' '));
  box.append(card('', h('h2', { class: 'sec-h' }, 'المتشابهات'), await tableSection({
    kind: 'mutashabih', addLabel: 'إضافة متشابه',
    columns: [
      { key: 'a1', label: 'الآية الأولى', type: 'textarea', ph: 'الآية الأولى' },
      { key: 'l1', label: 'موضعها', type: 'textarea', ph: 'السورة والآية' },
      { key: 'a2', label: 'الآية الثانية', type: 'textarea', ph: 'الآية الثانية' },
      { key: 'l2', label: 'موضعها', type: 'textarea', ph: 'السورة والآية' },
      { key: 'diff', label: 'أوجه التشابه والاختلاف', type: 'textarea', ph: 'أوجه التشابه والاختلاف' },
      { key: 'help', label: 'ما يعين على الضبط', type: 'textarea', ph: 'ما يعين على ضبط المتشابه' }
    ]
  })));
  box.append(dl('dl-surah', SURAHS));
  box.append(card('mist', h('h2', { class: 'sec-h' }, 'غريب القرآن'), await tableSection({
    kind: 'gharib', addLabel: 'إضافة كلمة', cls: 'mist',
    columns: [
      { key: 'word', label: 'الكلمة', type: 'text', ph: 'الكلمة' },
      { key: 'loc', label: 'السورة والآية', type: 'text', ph: 'السورة والآية' },
      { key: 'meaning', label: 'المعنى', type: 'textarea', ph: 'المعنى' },
      { key: 'ref', label: 'المرجع أو مصدر المعنى', type: 'text', ph: 'المرجع' }
    ]
  })));
  return box;
}

async function pageYatlunahu() {
  const box = h('div');
  box.append(h('h1', { class: 'pagetitle' }, 'يتلونه حق تلاوته'));
  box.append(h('p', { class: 'lead' }, 'البصائر والهدايات والتفاعل مع الآيات.'));
  const sec = async (cls, title, q, kind, ph) => card(cls, h('h2', { class: 'sec-h' }, title), q ? h('p', { class: 'hint' }, q) : null, await entriesSection(kind, ph));
  box.append(await sec('sage', 'بصائر وهدايات', 'ماذا تعلمت من الآيات؟', 'basaer', 'دوّني البصائر والهدايات المستفادة…'));
  box.append(await sec('', 'عرفت ربي', 'ماذا عرفت عن ربي من خلال هذه الآيات؟', 'arafto', 'ما عرفته عن الله من أسمائه وصفاته وأفعاله…'));
  box.append(await sec('tint', 'فاتبعوه', 'ما العمل الذي سأقوم به استجابة لهذه الآيات؟', 'fatabioh', 'اكتبي الأعمال والتطبيقات العملية…'));
  const m = card('mist', h('h2', { class: 'sec-h' }, 'مواطن المناجاة'));
  for (const [t, k, ph] of [['التسبيح لله وتنزيهه', 'munajat_tasbih', 'مواطن التسبيح والتنزيه…'], ['الدعاء وسؤال الله', 'munajat_dua', 'مواطن الدعاء وسؤال الله…'], ['الاستعاذة بالله مما هو مكروه', 'munajat_istiadha', 'مواطن الاستعاذة…']]) {
    m.append(h('div', { class: 'sub' }, h('h3', {}, t), await entriesSection(k, ph)));
  }
  box.append(m);
  return box;
}

// ---------- admin ----------
const STATUS_AR = { pending: 'بانتظار الموافقة', approved: 'مقبول', rejected: 'مرفوض' };
async function pageAdmin() {
  const box = h('div');
  box.append(h('h1', { class: 'pagetitle' }, 'لوحة المشرفة'));
  const users = await api('GET', '/api/admin/users');
  const mk = (list, emptyMsg) => {
    if (!list.length) return h('div', { class: 'empty' }, emptyMsg);
    const tb = h('tbody');
    list.forEach(u => {
      const act = h('div', { class: 'row-actions' });
      const setSt = async s => { await api('POST', `/api/admin/users/${u.id}/status`, { status: s }); route(); };
      if (u.status !== 'approved') act.append(h('button', { class: 'btn pri sm', onclick: () => setSt('approved') }, 'موافقة'));
      if (u.status !== 'rejected') act.append(h('button', { class: 'btn bad sm', onclick: () => confirm('رفض هذا الحساب؟') && setSt('rejected') }, 'رفض'));
      if (u.status === 'approved') act.append(h('a', { class: 'btn gold sm', href: `#/u/${u.id}/p/2`, style: 'text-decoration:none' }, 'فتح الحساب'));
      tb.append(h('tr', {},
        h('td', { 'data-label': 'الاسم' }, u.name), h('td', { 'data-label': 'البريد' }, u.email),
        h('td', { 'data-label': 'الحالة' }, h('span', { class: 'badge ' + u.status }, STATUS_AR[u.status])),
        h('td', { 'data-label': 'تاريخ التسجيل' }, u.created_at.slice(0, 10)), h('td', {}, act)));
    });
    return h('div', { class: 'tbl-wrap' }, h('table', { class: 'tbl' }, h('thead', {}, h('tr', {}, ['الاسم', 'البريد الإلكتروني', 'الحالة', 'تاريخ التسجيل', ''].map(x => h('th', {}, x)))), tb));
  };
  const pend = users.filter(u => u.status === 'pending');
  box.append(card('tint', h('h2', { class: 'sec-h' }, 'طلبات التسجيل'), mk(pend, 'لا توجد طلبات معلّقة.')));
  box.append(card('', h('h2', { class: 'sec-h' }, 'جميع المشاركات'), mk(users, 'لا توجد مشاركات بعد.')));
  return box;
}

// ---------- shell & routing ----------
function shell(content, activeHref, opts = {}) {
  const side = h('nav', { class: 'side' }, h('h3', {}, 'فهرس الصفحات'));
  const links = me.role === 'admin' ? [PAGES[0], { n: '⚙', t: 'لوحة المشرفة', path: '#/admin' }] : PAGES;
  links.forEach(p => side.append(h('a', { href: p.path, class: p.path === activeHref ? 'on' : '' }, h('b', {}, p.n), p.t)));
  const top = h('header', { class: 'top' },
    h('button', { class: 'menu-btn', html: ICON.menu, 'aria-label': 'القائمة', onclick: () => side.classList.toggle('open') }),
    h('a', { class: 'brand', href: '#/home' }, 'ربيع قلبي', h('small', {}, 'تعاهد ورد القرآن الكريم')),
    h('div', { class: 'sp' }), saveEl, h('span', { class: 'who' }, me.name),
    h('button', { class: 'btn sm', html: ICON.out + ' خروج', onclick: async () => { await flushAll(); await api('POST', '/api/logout'); me = null; location.hash = '#/login'; route(); } }));
  side.addEventListener('click', e => { if (e.target.closest('a')) side.classList.remove('open'); });
  $app.innerHTML = '';
  $app.append(top, h('div', { class: 'layout' }, h('main', {}, content), side));
}

function authScreen(mode) {
  const msg = h('div');
  const name = h('input', { type: 'text', autocomplete: 'name' });
  const email = h('input', { type: 'email', autocomplete: 'email', dir: 'ltr', style: 'text-align:right' });
  const pw = h('input', { type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', dir: 'ltr', style: 'text-align:right' });
  const f = (l, i) => h('div', { class: 'field' }, h('label', {}, l), i);
  const form = h('form', { novalidate: true },
    mode === 'register' ? f('الاسم', name) : null, f('البريد الإلكتروني', email),
    f(mode === 'register' ? 'كلمة المرور (8 أحرف على الأقل)' : 'كلمة المرور', pw),
    h('button', { class: 'btn pri', style: 'width:100%;padding:9px', type: 'submit' }, mode === 'login' ? 'دخول' : 'تسجيل'));
  form.addEventListener('submit', async e => {
    e.preventDefault(); msg.innerHTML = '';
    const show = (c, t) => { msg.innerHTML = ''; msg.append(h('div', { class: 'msg ' + c }, t)); };
    try {
      if (mode === 'register') {
        await api('POST', '/api/register', { name: name.value, email: email.value, password: pw.value });
        await api('POST', '/api/login', { email: email.value, password: pw.value });
        me = await api('GET', '/api/me'); location.hash = '#/home'; route();
      } else {
        await api('POST', '/api/login', { email: email.value, password: pw.value });
        me = await api('GET', '/api/me'); location.hash = '#/home'; route();
      }
    } catch (err) {
      show('err', { bad_credentials: 'البريد أو كلمة المرور غير صحيحة.', exists: 'هذا البريد مسجّل من قبل.', invalid: 'تحققي من الاسم والبريد، وأن كلمة المرور 8 أحرف على الأقل.', too_many: 'محاولات كثيرة، حاولي بعد قليل.' }[err.code] || 'حدث خطأ، حاولي مرة أخرى.');
    }
  });
  $app.innerHTML = '';
  $app.append(h('div', { class: 'authwrap' }, h('div', { class: 'auth card' },
    h('h1', {}, 'ربيع قلبي'), h('p', { class: 'tag' }, 'منصة تعاهد ورد القرآن الكريم'),
    h('div', { class: 'tabs' },
      h('button', { class: mode === 'login' ? 'on' : '', onclick: () => { location.hash = '#/login'; } }, 'تسجيل الدخول'),
      h('button', { class: mode === 'register' ? 'on' : '', onclick: () => { location.hash = '#/register'; } }, 'مشاركة جديدة')),
    msg, form)));
}

function statusScreen() {
  const rej = me.status === 'rejected';
  $app.innerHTML = '';
  $app.append(h('div', { class: 'authwrap' }, h('div', { class: 'auth card status' },
    h('h2', {}, rej ? 'لم تتم الموافقة على الحساب' : 'حسابك ينتظر موافقة المشرفة'),
    h('p', {}, rej ? 'يمكنك التواصل مع المشرفة للاستفسار.' : 'شكرًا لتسجيلك يا ' + me.name + '. ستتمكنين من الدخول إلى مساحتك بعد موافقة المشرفة.'),
    h('button', { class: 'btn', onclick: () => location.reload() }, 'تحديث'), ' ',
    h('button', { class: 'btn', onclick: async () => { await api('POST', '/api/logout'); me = null; location.hash = '#/login'; route(); } }, 'خروج'))));
}

const PAGE_FN = { 2: pageHifz, 3: pageTaahad, 4: pageMutashabihat, 5: pageYatlunahu };
let routeSeq = 0;
async function route() {
  const seq = ++routeSeq;
  await flushAll();
  ctx = { viewId: null, readOnly: false };
  const hash = location.hash || '#/home';
  if (!me) {
    try { me = await api('GET', '/api/me'); } catch (e) { me = null; }
  }
  if (!me) return authScreen(hash === '#/register' ? 'register' : 'login');
  if (hash === '#/login' || hash === '#/register') { location.hash = '#/home'; return; }
  if (me.role !== 'admin' && me.status !== 'approved') return statusScreen();
  try {
    let m, content, active = hash;
    if (hash === '#/home') content = await pageHome();
    else if (me.role === 'admin' && hash === '#/admin') content = await pageAdmin();
    else if (me.role === 'admin' && (m = hash.match(/^#\/u\/(\d+)\/p\/([2-5])$/))) {
      const u = await api('GET', '/api/admin/users/' + m[1]);
      ctx = { viewId: Number(m[1]), readOnly: true };
      const tabs = h('div', { class: 'ptabs' }, PAGES.slice(1).map(p => h('a', { href: `#/u/${u.id}/p/${p.n}`, class: String(p.n) === m[2] ? 'on' : '' }, p.t)));
      const body = await PAGE_FN[m[2]]();
      content = h('div', {}, h('div', { class: 'viewing' }, h('span', {}, 'تطّلعين الآن على حساب: '), h('b', {}, u.name), h('span', { class: 'badge ' + u.status }, STATUS_AR[u.status]), h('span', { class: 'sp' }), h('a', { class: 'btn sm', href: '#/admin', style: 'text-decoration:none' }, 'عودة إلى اللوحة')), tabs, body);
      active = '#/admin';
    } else if (me.role !== 'admin' && (m = hash.match(/^#\/p\/([2-5])$/))) content = await PAGE_FN[m[1]]();
    else { location.hash = '#/home'; return; }
    if (seq !== routeSeq) return;
    shell(content, active);
    window.scrollTo(0, 0);
  } catch (e) {
    if (e.status === 401) { me = null; return route(); }
    $app.innerHTML = ''; $app.append(h('div', { class: 'authwrap' }, h('div', { class: 'card' }, 'حدث خطأ في التحميل. ', h('button', { class: 'btn', onclick: () => location.reload() }, 'إعادة المحاولة'))));
  }
}
window.addEventListener('hashchange', route);
window.addEventListener('beforeunload', () => { [...pending].forEach(flushRow); });
route();
