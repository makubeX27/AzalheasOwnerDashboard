/* ═══════════════════════════════════════════
   UI.JS — Clock, toast, nav routing, helpers
═══════════════════════════════════════════ */

/* ── Toast ── */
function showToast(msg, type, duration) {
  const t = document.getElementById('azToast');
  if (!t) return;
  t.textContent  = msg;
  t.className    = 'az-toast' + (type ? ' ' + type : '');
  void t.offsetWidth;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), duration || 3000);
}

/* ── Clock ── */
function updateClock() {
  document.getElementById('clockEl').textContent = (() => {
    const d    = toPHDate(new Date());
    let   hr   = d.getUTCHours();
    const min  = String(d.getUTCMinutes()).padStart(2, '0');
    const ampm = hr >= 12 ? 'PM' : 'AM';
    hr = hr % 12 || 12;
    return `${hr}:${min} ${ampm}`;
  })();
}
updateClock();
setInterval(updateClock, 30000);

/* ── Navigation ── */
function showPage(id, btn) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById('page-' + id).classList.add('active');
  btn.classList.add('active');
  if (id === 'revenue')   initRevenuePage();
  if (id === 'sales')     initSalesPage();
  if (id === 'menu')      renderMenuPage();
  if (id === 'tables')    renderTablesPage();
  if (id === 'pos')       initPosPage();
  if (id === 'inventory') initInventoryPage();
}
document.querySelectorAll('.nav-btn[data-page]').forEach(btn => {
  btn.addEventListener('click', function () { showPage(this.dataset.page, this); });
});

/* ── Status helpers ── */
function statusClass(s) {
  return { pending: 'sp-pending', preparing: 'sp-preparing', ready: 'sp-ready', done: 'sp-done', cancelled: 'sp-cancelled' }[s] || 'sp-done';
}
function statusLabel(s) {
  return { pending: 'Pending', preparing: 'Preparing', ready: 'Ready', done: 'Done', cancelled: 'Cancelled' }[s] || s;
}
function statusTag(s) {
  const cls = { pending: 'tag-amber', preparing: 'tag-blue', ready: 'tag-green', done: 'tag-grey', cancelled: 'tag-red' }[s] || 'tag-grey';
  return `<span class="tag ${cls}">${statusLabel(s)}</span>`;
}
function payTag(p) {
  return `<span class="tag tag-blue">${(p || '').toUpperCase()}</span>`;
}

/* ── Time/date formatters ── */
function timeAgo(ts) {
  const diff = Math.floor((Date.now() - new Date(ts)) / 1000);
  if (diff < 60)    return 'just now';
  if (diff < 3600)  return Math.floor(diff / 60) + ' min ago';
  if (diff < 86400) return Math.floor(diff / 3600) + ' hr ago';
  return Math.floor(diff / 86400) + 'd ago';
}
function fmtDate(ts) {
  const d      = toPHDate(ts);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const mon    = months[d.getUTCMonth()];
  const day    = d.getUTCDate();
  let   hr     = d.getUTCHours();
  const min    = String(d.getUTCMinutes()).padStart(2, '0');
  const ampm   = hr >= 12 ? 'PM' : 'AM';
  hr = hr % 12 || 12;
  return `${mon} ${day}, ${hr}:${min} ${ampm}`;
}

/* ── Currency ── */
function peso(n)      { return '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function pesoShort(n) { return '₱' + Number(n).toLocaleString('en-PH', { maximumFractionDigits: 0 }); }

/* ── Items formatter ── */
function formatItems(items) {
  if (Array.isArray(items)) {
    if (!items.length) return '<span style="color:var(--muted)">No items</span>';
    return items.map(i => {
      const name = i.name || '';
      const size = i.size ? `<span class="oc-item-size">(${i.size})</span>` : '';
      const qty  = `<span class="oc-item-qty">×${i.qty || 1}</span>`;
      return `<div class="oc-item-line"><span class="oc-item-name">${name}</span>${size}${qty}</div>`;
    }).join('');
  }
  return String(items || '');
}

/* ── Confirm modal ── */
let _confirmCb = null;
function showConfirm(title, msg, cb) {
  document.getElementById('conf-title').textContent = title;
  document.getElementById('conf-msg').textContent   = msg;
  _confirmCb = cb;
  document.getElementById('confirmOverlay').classList.add('open');
}
document.getElementById('conf-no').addEventListener('click', () => {
  document.getElementById('confirmOverlay').classList.remove('open');
  _confirmCb = null;
});
document.getElementById('conf-yes').addEventListener('click', () => {
  document.getElementById('confirmOverlay').classList.remove('open');
  if (_confirmCb) { _confirmCb(); _confirmCb = null; }
});
