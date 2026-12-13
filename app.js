const $ = s => document.querySelector(s);
const tb = $('#tb'), tbl = $('#tbl'), rateEl = $('#rate');
const uid = () => crypto.randomUUID();
const fmt = n => n.toLocaleString('en-US', {maximumFractionDigits: 6});
const KEY = 'syp-catalog', RATE = 'syp-rate', LEGACY = 'syp-price-list-v1';
let data, rate, page = 'home', editing, delMode = false, timer;
const rawMode = () => page === 'raw';
const items = () => rawMode() ? data.raw : data.products;
const positive = n => Number.isFinite(n) && n > 0;
const priceOK = n => Number.isFinite(n) && n >= 0;
const named = s => typeof s === 'string' && s.trim();
function toast(msg, error) {
  const t = $('#t');
  t.textContent = msg;
  t.className = error ? 'show err' : 'show';
  clearTimeout(timer);
  timer = setTimeout(() => t.className = '', 3500);
}
function validate(d) {
  const unique = a => Array.isArray(a) && a.every(x => named(x.id) && named(x.name)) &&
    new Set(a.map(x => x.id)).size === a.length;
  if (!unique(d.raw) || !unique(d.products) ||
      !d.raw.every(r => named(r.unit) && positive(r.base) && priceOK(r.price)) ||
      !d.products.every(p => Array.isArray(p.lines) && p.lines.length &&
        p.lines.every(l => positive(l.qty) && d.raw.some(r => r.id === l.rawId))))
    throw Error('Invalid catalog');
  return {raw:d.raw, products:d.products};
}
function migrate(d) {
  const raw = d.items.map((i,k) => ({
    id:uid(), name:i.name.trim() || 'مادة '+(k+1), unit:'Kg', base:1, price:i.usd
  }));
  return validate({raw, products:raw.map(r => ({
    id:uid(), name:r.name, lines:[{rawId:r.id, qty:1}]
  }))});
}
async function defaults() {
  const res = await fetch('./data.json', {cache:'no-store'});
  if (!res.ok) throw Error('Missing catalog');
  return validate(await res.json());
}
function replace(next, nextRate = rate) {
  const previous = localStorage.getItem(RATE);
  localStorage.setItem(RATE, JSON.stringify({rate:nextRate}));
  try { localStorage.setItem(KEY, JSON.stringify(next)); }
  catch (err) {
    if (previous === null) localStorage.removeItem(RATE);
    else localStorage.setItem(RATE, previous);
    throw err;
  }
  data = next;
  rate = nextRate;
  render();
}
function commit(list) {
  try {
    replace({...data, [rawMode() ? 'raw' : 'products']:list});
    return true;
  } catch {
    alert('تعذّر حفظ التعديلات على الجهاز.');
    return false;
  }
}
async function init() {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY));
    const legacy = !stored && JSON.parse(localStorage.getItem(LEGACY));
    const saved = JSON.parse(localStorage.getItem(RATE))?.rate ?? legacy?.rate;
    replace(stored ? validate(stored) : legacy ? migrate(legacy) : await defaults(),
      positive(saved) ? saved : 12000);
    localStorage.removeItem(LEGACY);
    $('main').removeAttribute('inert');
  } catch {
    $('main').removeAttribute('inert');
    $('nav').hidden = $('.cards').hidden = $('#bar').hidden = $('#exp').hidden = true;
    $('#empty').hidden = false;
    $('#empty').textContent = 'تعذّر تحميل البيانات. تحقق من الاتصال وملف data.json ثم أعد تحميل الصفحة، أو استورد نسخة.';
  }
}
const rawById = id => data.raw.find(r => r.id === id);
function cost(line) {
  const r = rawById(line.rawId);
  return r.price / r.base * line.qty;
}
const total = p => p.lines.reduce((sum,l) => sum + cost(l),0);
function render() {
  $('nav').hidden = $('#exp').hidden = false;
  $('#cancel').click();
  const home = page === 'home';
  $('.cards').hidden = !home;
  for (const b of document.querySelectorAll('nav button')) {
    if (b.dataset.page === page) {
      b.setAttribute('aria-current','page');
      $('#heading').textContent = home ? 'قائمة الأسعار' : b.textContent;
    } else b.removeAttribute('aria-current');
  }
  $('#add').textContent = rawMode() ? '+ إضافة مادة خام' : '+ إضافة مادة مبيع';
  $('thead').innerHTML = '<tr><th class="i">#</th><th>المادة (تعديل)</th>' +
    (rawMode() ? '<th>الكمية</th><th>الوحدة</th><th class="u">السعر ($)</th>' :
    home ? '<th class="u">السعر ($)</th><th class="o">الليرة القديمة</th><th class="w">الليرة الجديدة</th>' :
    '<th>المكونات</th><th class="u">المجموع ($)</th>') + '</tr>';
  tb.replaceChildren();
  items().forEach((it,i) => {
    const tr = tb.insertRow();
    tr.dataset.id = it.id;
    tr.innerHTML = '<td class="n"><input class="ix" type="number" min="1" aria-label="تغيير الترتيب"><input class="ck" type="checkbox" aria-label="تحديد للحذف"></td><td><button class="edit"></button></td>';
    const ix = tr.querySelector('.ix');
    ix.value = i+1;
    ix.max = items().length;
    ix.onfocus = () => ix.select();
    ix.onkeydown = e => { if (e.key === 'Enter') ix.blur(); };
    ix.onchange = () => {
      const list = items().slice();
      const pos = ix.valueAsNumber;
      ix.value = i+1;
      if (!Number.isInteger(pos) || pos < 1 || pos > list.length) return toast('ترتيب غير صالح',true);
      list.splice(i,1);
      list.splice(pos-1,0,it);
      commit(list);
    };
    const edit = tr.querySelector('.edit');
    edit.textContent = it.name;
    edit.onclick = () => { if (!delMode) openEditor(it); };
    function cell(value, cls='') {
      const td = tr.insertCell();
      td.textContent = value;
      td.className = 'c '+cls;
    }
    if (rawMode()) {
      cell(fmt(it.base)); cell(it.unit); cell(fmt(it.price),'u');
    } else {
      if (!home) cell(it.lines.map(l => rawById(l.rawId).name+' × '+fmt(l.qty)+' '+rawById(l.rawId).unit).join('، '));
      cell(fmt(total(it)),'u');
      if (home) { cell('','o'); cell('','w'); }
    }
  });
  $('#empty').hidden = !!items().length;
  $('#empty').textContent = 'لا توجد مواد بعد. اضغط على زر الإضافة للبدء.';
  rateEl.value = rate;
  calc();
}
function calc() {
  if (page !== 'home') return;
  let sum = 0;
  data.products.forEach((p,i) => {
    const usd = total(p);
    sum += usd;
    tb.rows[i].cells[3].textContent = fmt(usd*rate);
    tb.rows[i].cells[4].textContent = fmt(usd*rate/100);
  });
  $('#eq').textContent = '1$ = '+fmt(rate)+' قديمة = '+fmt(rate/100)+' جديدة';
  $('#cnt').textContent = data.products.length;
  $('#sum').textContent = fmt(sum);
}
rateEl.oninput = () => {
  const n = rateEl.valueAsNumber;
  rateEl.classList.toggle('bad',!positive(n));
  if (!positive(n)) return;
  try {
    localStorage.setItem(RATE,JSON.stringify({rate:n}));
    rate = n;
    calc();
  } catch { rateEl.value = rate; toast('تعذّر حفظ الصرف',true); }
};
rateEl.onchange = () => { rateEl.value = rate; rateEl.classList.remove('bad'); };
for (const b of document.querySelectorAll('nav button')) b.onclick = () => {
  page = b.dataset.page;
  render();
};
const editor = $('#editor'), lines = $('#lines');
function readLines() {
  return [...lines.children].map(row => ({
    rawId:row.querySelector('select').value, qty:row.querySelector('input').valueAsNumber
  }));
}
function previewCost() {
  let sum = 0;
  readLines().forEach((l,i) => {
    const row = lines.children[i], r = rawById(l.rawId);
    const amount = positive(l.qty) ? cost(l) : NaN;
    sum += amount;
    row.querySelector('small').textContent = 'الكمية ('+r.unit+')';
    row.querySelector('output').textContent = priceOK(amount) ? fmt(amount)+' $' : '—';
    row.querySelector('button').disabled = lines.children.length === 1;
    row.querySelector('input').setCustomValidity(positive(l.qty) ? '' : 'أدخل كمية أكبر من صفر');
  });
  $('#total').textContent = 'المجموع بالدولار　'+(priceOK(sum) ? fmt(sum) : '—');
}
function addLine(line) {
  const row = document.createElement('div');
  row.className = 'line';
  row.innerHTML = '<select aria-label="المادة الخام"></select><button type="button" aria-label="حذف المكوّن">×</button><label><small></small><input type="number" min="0" step="any" required></label><output></output>';
  const select = row.querySelector('select');
  for (const r of data.raw) select.add(new Option(r.name+' — '+fmt(r.price)+' $ / '+fmt(r.base)+' '+r.unit,r.id));
  if (line) select.value = line.rawId;
  row.querySelector('input').value = line?.qty ?? 1;
  row.querySelector('button').onclick = () => { row.remove(); previewCost(); };
  lines.append(row);
}
lines.oninput = previewCost;
$('#more').onclick = () => { addLine(); previewCost(); };
$('#close').onclick = () => editor.close();
$('#add').onclick = () => openEditor();
function openEditor(it) {
  if (!rawMode() && !data.raw.length) {
    page = 'raw'; render(); toast('أضف مادة خام أولاً');
  }
  editing = it;
  $('#title').textContent = (it ? 'تعديل' : 'إضافة')+(rawMode() ? ' مادة خام' : ' مادة مبيع');
  $('#name').value = it?.name ?? '';
  $('#rawFields').hidden = $('#rawFields').disabled = !rawMode();
  $('#recipe').hidden = rawMode();
  $('#unit').value = it?.unit ?? 'Kg';
  $('#base').value = it?.base ?? 1;
  $('#price').value = it?.price ?? '';
  lines.replaceChildren();
  if (!rawMode()) {
    (it?.lines ?? [null]).forEach(addLine);
    previewCost();
  }
  editor.showModal();
  $('#name').focus();
}
$('#form').onsubmit = e => {
  e.preventDefault();
  const item = {id:editing?.id ?? uid(), name:$('#name').value.trim()};
  if (rawMode()) {
    item.unit = $('#unit').value.trim();
    item.base = $('#base').valueAsNumber;
    item.price = $('#price').valueAsNumber;
    if (!positive(item.base)) return alert('أدخل كمية أكبر من صفر');
    if (editing && editing.unit !== item.unit && used(item.id) &&
      !confirm('سيتغيّر اسم الوحدة في جميع المكونات المرتبطة دون تحويل الكميات. متابعة؟')) return;
  } else {
    item.lines = readLines();
    if (!priceOK(total(item))) return alert('تحقق من الكميات والأسعار');
  }
  if (commit(editing ? items().map(x => x === editing ? item : x) : [...items(),item])) editor.close();
};
const used = id => data.products.some(p => p.lines.some(l => l.rawId === id));

function updDel() {
  const n = tb.querySelectorAll('.ck:checked').length;
  $('#dotxt').textContent = `حذف المحدد (${n})`;
  $('#dodel').disabled = n === 0;
}
function enterDel() {
  if (!items().length) { toast('لا توجد مواد للحذف', true); return; }
  delMode = true; tbl.classList.add('dm');
  $('#bar').hidden = true; $('#bar2').hidden = false;
  updDel(); toast('اضغط على المواد التي تريد حذفها');
}
function exitDel() {
  delMode = false; tbl.classList.remove('dm');
  tb.querySelectorAll('tr.sel').forEach(r => r.classList.remove('sel'));
  tb.querySelectorAll('.ck').forEach(c => c.checked = false);
  $('#bar').hidden = false; $('#bar2').hidden = true; updDel();
}
tb.addEventListener('click', e => {
  if (!delMode) return;
  const tr = e.target.closest('tr'); if (!tr) return;
  const ck = tr.querySelector('.ck');
  if (e.target !== ck) ck.checked = !ck.checked;
  tr.classList.toggle('sel', ck.checked);
  updDel();
});
$('#rm').addEventListener('click', enterDel);
$('#cancel').addEventListener('click', exitDel);
$('#dodel').onclick = () => {
  const ids = new Set([...tb.querySelectorAll('tr.sel')].map(r => r.dataset.id));
  if (rawMode() && [...ids].some(used)) return alert('توجد مادة خام مستخدمة. أزلها من مواد المبيع أولاً.');
  if (ids.size && confirm('حذف المواد المحددة؟')) commit(items().filter(x => !ids.has(x.id)));
};
$('#exp').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download = 'data.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),1000);
};
$('#imp').onclick = () => $('#file').click();
$('#file').onchange = async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    const next = d.items ? migrate(d) : validate(d);
    if (confirm('استبدال المواد الحالية بالملف المستورد؟')) replace(next,rate ?? 12000);
  } catch { toast('تعذّر استيراد الملف. تحقق من البيانات ومساحة التخزين.',true); }
};
$('#reset').onclick = async () => {
  if (!confirm('حذف تعديلاتك المحلية وإعادة المواد إلى بيانات الملف الابتدائي والصرف إلى 12000؟')) return;
  $('main').setAttribute('inert','');
  try {
    replace(await defaults(),12000);
    localStorage.removeItem(LEGACY);
    toast('تمت استعادة البيانات الابتدائية');
  } catch { toast('تعذّر التصفير. تحقق من الملف والاتصال.',true); }
  finally { $('main').removeAttribute('inert'); }
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
init();
