/* ═══════════════════════════════════════════
   SALES.JS — Sales analytics page
═══════════════════════════════════════════ */

const salesPeriodSel = document.getElementById('sales-period');
const salesCustom    = document.getElementById('sales-custom-wrap');

salesPeriodSel.addEventListener('change', function () {
  salesCustom.style.display = this.value === 'custom' ? 'flex' : 'none';
});

document.getElementById('sales-apply').addEventListener('click', loadSalesAnalytics);

/* ── Init (called on nav) ── */
async function initSalesPage() {
  const now    = new Date();
  const wStart = new Date(now);
  wStart.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  document.getElementById('sales-from').value = wStart.toISOString().split('T')[0];
  document.getElementById('sales-to').value   = todayISO();
  await loadSalesAnalytics();
}

/* ── Load & render ── */
async function loadSalesAnalytics() {
  const period = salesPeriodSel.value;
  const now    = new Date();
  let fromISO, toISO, labelStr;

  if (period === 'week') {
    const wStart = new Date(now);
    wStart.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    wStart.setHours(0, 0, 0, 0);
    fromISO  = wStart.toISOString();
    toISO    = new Date(todayISO() + 'T23:59:59+08:00').toISOString();
    labelStr = 'This Week';
  } else if (period === 'month') {
    const mStart = new Date(now.getFullYear(), now.getMonth(), 1);
    fromISO  = mStart.toISOString();
    toISO    = new Date(todayISO() + 'T23:59:59+08:00').toISOString();
    labelStr = (() => { const p = toPHDate(now); return p.toLocaleString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }); })();
  } else {
    const fd = document.getElementById('sales-from').value;
    const td = document.getElementById('sales-to').value;
    if (!fd || !td) { alert('Please select both dates.'); return; }
    fromISO  = new Date(fd + 'T00:00:00+08:00').toISOString();
    toISO    = new Date(td + 'T23:59:59+08:00').toISOString();
    labelStr = `${fd} – ${td}`;
  }

  ['chartTopCats', 'chartWeekly', 'todayLog'].forEach(id => {
    document.getElementById(id).innerHTML = '<div class="loading-msg"><span class="spin">⏳</span> Loading...</div>';
  });

  const { data, error } = await db
    .from('orders').select('*')
    .gte('created_at', fromISO)
    .lte('created_at', toISO)
    .neq('status', 'cancelled')
    .order('created_at', { ascending: true });

  if (error) { console.error('[loadSalesAnalytics]', error); return; }
  const all = data || [];

  /* ── Summary stats ── */
  const weekStart = new Date(now); weekStart.setDate(now.getDate() - ((now.getDay() + 6) % 7)); weekStart.setHours(0, 0, 0, 0);
  const mStart    = new Date(now.getFullYear(), now.getMonth(), 1);
  const weekT     = all.filter(o => new Date(o.created_at) >= weekStart).reduce((s, o) => s + Number(o.total), 0);
  const monthT    = all.filter(o => new Date(o.created_at) >= mStart).reduce((s, o) => s + Number(o.total), 0);
  document.getElementById('sales-week').textContent      = pesoShort(weekT);
  document.getElementById('sales-month').textContent     = pesoShort(monthT);
  document.getElementById('sales-month-sub').textContent = labelStr;

  const gcashN   = all.filter(o => o.payment_method === 'gcash').length;
  const gcashPct = all.length ? Math.round(gcashN / all.length * 100) : 0;
  document.getElementById('sales-gcash-pct').textContent = gcashPct + '%';
  document.getElementById('sales-cod-pct').textContent   = (100 - gcashPct) + '%';

  /* ── Top categories bar chart ── */
  const catTotals = {};
  all.forEach(o => {
    if (!Array.isArray(o.items)) return;
    o.items.forEach(item => {
      const cat = item.category || item.cat || guessCat(item.name);
      catTotals[cat] = (catTotals[cat] || 0) + (item.qty || 1);
    });
  });
  const catSorted = Object.entries(catTotals).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxCat    = catSorted[0]?.[1] || 1;
  document.getElementById('chartTopCats').innerHTML = catSorted.length
    ? catSorted.map(([cat, qty]) => `
        <div class="bar-row">
          <div class="bar-label">${cat}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.round(qty / maxCat * 100)}%"><div class="bar-val">${qty}</div></div></div>
        </div>`).join('')
    : '<div class="loading-msg">No item data found.</div>';

  /* ── Daily sales bar chart ── */
  document.getElementById('salesChartTitle').textContent = `Daily Sales (₱) — ${labelStr}`;
  const daySales = {};
  all.forEach(o => {
    const _pd = toPHDate(o.created_at);
    const day = `${_pd.getUTCFullYear()}-${String(_pd.getUTCMonth() + 1).padStart(2, '0')}-${String(_pd.getUTCDate()).padStart(2, '0')}`;
    daySales[day] = (daySales[day] || 0) + Number(o.total);
  });
  const dayEntries = Object.entries(daySales).sort((a, b) => a[0].localeCompare(b[0]));
  const maxDay     = Math.max(...dayEntries.map(e => e[1]), 1);
  const todayStr   = todayISO();
  document.getElementById('chartWeekly').innerHTML = dayEntries.length
    ? dayEntries.map(([day, val]) => {
        const isToday = day === todayStr;
        const label   = new Date(day + 'T12:00:00+08:00').toLocaleDateString('en-PH', { timeZone: PH_TZ, weekday: 'short', month: 'short', day: 'numeric' });
        return `<div class="bar-row">
          <div class="bar-label">${label}${isToday ? ' ✦' : ''}</div>
          <div class="bar-track"><div class="bar-fill" style="width:${Math.max(Math.round(val / maxDay * 100), 2)}%;background:${isToday ? 'var(--rose)' : 'var(--gold)'}">
            <div class="bar-val">${pesoShort(val).replace('₱', '')}</div>
          </div></div>
        </div>`;
      }).join('')
    : '<div class="loading-msg">No sales data for this period.</div>';

  /* ── Orders log table ── */
  const logEl = document.getElementById('todayLog');
  if (!all.length) {
    logEl.innerHTML = '<div class="loading-msg">No orders in this period.</div>';
  } else {
    const reversed = [...all].reverse().slice(0, 50);
    logEl.innerHTML = `
      <div class="rev-table-wrap" style="margin-top:4px;">
        <table class="rev-table">
          <thead><tr>
            <th>Time</th><th>Customer</th><th>Items</th>
            <th>Payment</th><th>Type</th><th class="td-right">Total</th>
          </tr></thead>
          <tbody>
            ${reversed.map(o => `
              <tr>
                <td class="td-muted" style="white-space:nowrap;">${fmtDate(o.created_at)}</td>
                <td><strong>${o.customer_name}</strong><br><span style="font-size:10px;color:var(--muted)">${o.contact}</span></td>
                <td style="font-size:11px;">${formatItems(o.items)}</td>
                <td>${payTag(o.payment_method)}</td>
                <td class="td-muted">${o.delivery_type || '—'}</td>
                <td class="td-num">${peso(o.total)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }
}

/* ── Category guesser ── */
function guessCat(name) {
  name = (name || '').toLowerCase();
  if (name.includes('boba'))                                                                      return 'Korean Boba';
  if (name.includes('milktea') || name.includes('milk tea'))                                     return 'Milktea Specials';
  if (name.includes('frappe'))                                                                    return 'Frappe';
  if (name.includes('coffee') || name.includes('latte') || name.includes('mocha') || name.includes('americano')) return 'Coffee';
  if (name.includes('soda'))                                                                      return 'Fruit Soda';
  if (name.includes('lemonade'))                                                                  return 'Lemonade';
  if (name.includes('shake'))                                                                     return 'Milkshakes';
  if (name.includes('creampuff') || name.includes('cream puff'))                                 return 'Creampuff Series';
  if (name.includes('shaken'))                                                                    return 'Ice Shaken';
  return 'Other';
}
