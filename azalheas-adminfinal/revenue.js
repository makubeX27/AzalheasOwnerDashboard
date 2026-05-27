/* ═══════════════════════════════════════════
   REVENUE.JS — Revenue page (date filter, table, CSV)
═══════════════════════════════════════════ */

const REV_PAGE_SIZE = 20;
let revData = [];
let revPage = 1;

/* ── Init (called on nav) ── */
function initRevenuePage() {
  const phNow  = toPHDate(new Date());
  const start  = new Date(Date.UTC(phNow.getUTCFullYear(), phNow.getUTCMonth(), 1));
  const sy = start.getUTCFullYear(),
        sm = String(start.getUTCMonth() + 1).padStart(2, '0'),
        sd = String(start.getUTCDate()).padStart(2, '0');
  document.getElementById('rev-from').value      = `${sy}-${sm}-${sd}`;
  document.getElementById('rev-from-time').value = '00:00';
  document.getElementById('rev-to').value        = todayISO();
  document.getElementById('rev-to-time').value   = '23:59';
  loadRevenueData();
}

/* ── Controls ── */
document.getElementById('rev-apply').addEventListener('click', () => { revPage = 1; loadRevenueData(); });
document.getElementById('rev-reset').addEventListener('click', () => {
  const phNow  = toPHDate(new Date());
  const start  = new Date(Date.UTC(phNow.getUTCFullYear(), phNow.getUTCMonth(), 1));
  const sy = start.getUTCFullYear(),
        sm = String(start.getUTCMonth() + 1).padStart(2, '0'),
        sd = String(start.getUTCDate()).padStart(2, '0');
  document.getElementById('rev-from').value      = `${sy}-${sm}-${sd}`;
  document.getElementById('rev-from-time').value = '00:00';
  document.getElementById('rev-to').value        = todayISO();
  document.getElementById('rev-to-time').value   = '23:59';
  document.getElementById('rev-status').value    = 'all';
  document.getElementById('rev-payment').value   = 'all';
  revPage = 1;
  loadRevenueData();
});
document.getElementById('rev-export').addEventListener('click', exportCSV);

/* ── Data fetch ── */
async function loadRevenueData() {
  document.getElementById('revTableBody').innerHTML =
    '<tr><td colspan="9" class="loading-msg"><span class="spin">⏳</span> Loading from database...</td></tr>';

  const fromDate = document.getElementById('rev-from').value;
  const fromTime = document.getElementById('rev-from-time').value || '00:00';
  const toDate   = document.getElementById('rev-to').value;
  const toTime   = document.getElementById('rev-to-time').value || '23:59';
  const statusF  = document.getElementById('rev-status').value;
  const paymentF = document.getElementById('rev-payment').value;

  if (!fromDate || !toDate) { alert('Please select both From and To dates.'); return; }

  const fromISO = new Date(`${fromDate}T${fromTime}:00+08:00`).toISOString();
  const toISO   = new Date(`${toDate}T${toTime}:59+08:00`).toISOString();

  let query = db.from('orders').select('*')
    .gte('created_at', fromISO)
    .lte('created_at', toISO)
    .order('created_at', { ascending: false });

  if (statusF  !== 'all') query = query.eq('status',         statusF);
  if (paymentF !== 'all') query = query.eq('payment_method', paymentF);

  const { data, error } = await query;
  if (error) {
    document.getElementById('revTableBody').innerHTML =
      `<tr><td colspan="9" class="loading-msg">⚠️ Error: ${error.message}</td></tr>`;
    console.error('[loadRevenueData]', error);
    return;
  }

  revData = data || [];
  revPage = 1;
  updateRevenueStats();
  renderRevenueTable();
}

/* ── Stats cards ── */
function updateRevenueStats() {
  const now       = new Date();
  const todayStr  = todayISO();
  const mStart    = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

  const todayOrders = revData.filter(o => {
    const p  = toPHDate(o.created_at);
    const ds = `${p.getUTCFullYear()}-${String(p.getUTCMonth() + 1).padStart(2, '0')}-${String(p.getUTCDate()).padStart(2, '0')}`;
    return ds === todayStr && o.status !== 'cancelled';
  });
  const dailyRev  = todayOrders.reduce((s, o) => s + Number(o.total), 0);

  const monthOrders = revData.filter(o => o.created_at >= mStart && o.status !== 'cancelled');
  const monthlyRev  = monthOrders.reduce((s, o) => s + Number(o.total), 0);

  const valid    = revData.filter(o => o.status !== 'cancelled');
  const rangeRev = valid.reduce((s, o) => s + Number(o.total), 0);
  const avgOrder = valid.length ? rangeRev / valid.length : 0;

  document.getElementById('rev-daily').textContent        = pesoShort(dailyRev);
  document.getElementById('rev-daily-sub').textContent    = 'Today · ' + todayOrders.length + ' orders';
  document.getElementById('rev-monthly').textContent      = pesoShort(monthlyRev);
  document.getElementById('rev-monthly-sub').textContent  = (() => {
    const p = toPHDate(now);
    return p.toLocaleString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  })();
  document.getElementById('rev-count').textContent        = revData.length;
  document.getElementById('rev-range-total').textContent  = pesoShort(rangeRev);
  document.getElementById('rev-avg').textContent          = pesoShort(avgOrder);
}

/* ── Table + pagination ── */
function renderRevenueTable() {
  const tbody  = document.getElementById('revTableBody');
  const tfoot  = document.getElementById('revTableFoot');
  const total  = revData.length;
  const pages  = Math.max(1, Math.ceil(total / REV_PAGE_SIZE));
  if (revPage > pages) revPage = pages;

  const start  = (revPage - 1) * REV_PAGE_SIZE;
  const slice  = revData.slice(start, start + REV_PAGE_SIZE);
  const valid  = revData.filter(o => o.status !== 'cancelled');
  const grandT = valid.reduce((s, o) => s + Number(o.total), 0);

  document.getElementById('rev-table-title').textContent =
    `Order History — ${total} order${total !== 1 ? 's' : ''} found`;

  if (!slice.length) {
    tbody.innerHTML = '<tr><td colspan="9" class="loading-msg">No orders match the selected filters.</td></tr>';
    tfoot.innerHTML = '';
    document.getElementById('rev-pagination-info').textContent = '';
    document.getElementById('rev-page-btns').innerHTML = '';
    return;
  }

  tbody.innerHTML = slice.map(o => `
    <tr>
      <td class="td-muted">${o.order_number ? 'AZ-' + o.order_number : '#' + o.id.slice(0, 6).toUpperCase()}</td>
      <td class="td-muted td-status">${fmtDate(o.created_at)}</td>
      <td><strong>${o.customer_name}</strong></td>
      <td class="td-muted hide-mobile">${o.contact}</td>
      <td style="max-width:220px;white-space:normal;font-size:11px;">${formatItems(o.items)}</td>
      <td class="hide-mobile">${o.delivery_type || '—'}</td>
      <td>${payTag(o.payment_method)}</td>
      <td>${statusTag(o.status)}</td>
      <td class="td-num">${peso(o.total)}</td>
    </tr>`).join('');

  tfoot.innerHTML = `
    <tr class="rev-total-row">
      <td colspan="8" style="text-align:right;font-size:12px;color:var(--muted);">
        Total (excl. cancelled, ${valid.length} orders)
      </td>
      <td class="td-num">${peso(grandT)}</td>
    </tr>`;

  document.getElementById('rev-pagination-info').textContent =
    `Showing ${start + 1}–${Math.min(start + REV_PAGE_SIZE, total)} of ${total}`;

  const btnWrap = document.getElementById('rev-page-btns');
  btnWrap.innerHTML = '';

  const prevBtn = document.createElement('button');
  prevBtn.className   = 'page-btn';
  prevBtn.textContent = '← Prev';
  prevBtn.disabled    = revPage <= 1;
  prevBtn.addEventListener('click', () => { revPage--; renderRevenueTable(); window.scrollTo(0, 0); });
  btnWrap.appendChild(prevBtn);

  const rangeStart = Math.max(1, revPage - 2);
  const rangeEnd   = Math.min(pages, rangeStart + 4);
  for (let p = rangeStart; p <= rangeEnd; p++) {
    const pb = document.createElement('button');
    pb.className   = 'page-btn' + (p === revPage ? ' active' : '');
    pb.textContent = p;
    const pCopy    = p;
    pb.addEventListener('click', () => { revPage = pCopy; renderRevenueTable(); window.scrollTo(0, 0); });
    btnWrap.appendChild(pb);
  }

  const nextBtn = document.createElement('button');
  nextBtn.className   = 'page-btn';
  nextBtn.textContent = 'Next →';
  nextBtn.disabled    = revPage >= pages;
  nextBtn.addEventListener('click', () => { revPage++; renderRevenueTable(); window.scrollTo(0, 0); });
  btnWrap.appendChild(nextBtn);
}

/* ── CSV export ── */
function exportCSV() {
  if (!revData.length) { alert('No data to export.'); return; }
  const headers = ['Order #', 'Date', 'Time', 'Customer', 'Contact', 'Items', 'Delivery Type', 'Payment', 'Status', 'Total'];
  const rows    = revData.map(o => {
    const d = new Date(o.created_at);
    return [
      o.order_number || o.id.slice(0, 6).toUpperCase(),
      (() => { const p = toPHDate(d); return `${p.getUTCFullYear()}-${String(p.getUTCMonth() + 1).padStart(2, '0')}-${String(p.getUTCDate()).padStart(2, '0')}`; })(),
      (() => { const p = toPHDate(d); let hr = p.getUTCHours(); const mn = String(p.getUTCMinutes()).padStart(2, '0'); const ap = hr >= 12 ? 'PM' : 'AM'; hr = hr % 12 || 12; return `${hr}:${mn} ${ap}`; })(),
      '"' + (o.customer_name || '').replace(/"/g, '""') + '"',
      o.contact || '',
      '"' + formatItems(o.items).replace(/"/g, '""') + '"',
      o.delivery_type || '',
      o.payment_method || '',
      o.status || '',
      Number(o.total).toFixed(2),
    ].join(',');
  });
  const csv  = [headers.join(','), ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `azalheas_orders_${todayISO()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
