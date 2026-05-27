/* ═══════════════════════════════════════════
   ORDERS.JS — Orders page (live, today)
═══════════════════════════════════════════ */

let orders        = [];
let currentFilter = 'all';

const STATUS_NEXT = {
  pending:   { label: 'Start Preparing', next: 'preparing' },
  preparing: { label: 'Mark Ready',      next: 'ready'     },
  ready:     { label: 'Mark Done',       next: 'done'      },
};

/* ── Filter tabs ── */
document.querySelectorAll('.sf-btn[data-filter]').forEach(btn => {
  btn.addEventListener('click', function () {
    currentFilter = this.dataset.filter;
    document.querySelectorAll('.sf-btn').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
    renderOrders();
  });
});

document.getElementById('refreshOrders').addEventListener('click', fetchOrders);

/* ── Fetch ── */
async function fetchOrders() {
  document.getElementById('ordersList').innerHTML =
    '<div class="empty-state"><div class="ei"><span class="spin">⏳</span></div><p>Loading orders...</p></div>';
  const { data, error } = await db
    .from('orders').select('*')
    .gte('created_at', new Date(todayISO() + 'T00:00:00+08:00').toISOString())
    .order('created_at', { ascending: false });
  if (error) { console.error('[fetchOrders]', error); return; }
  orders = data || [];
  renderOrders();
}

/* ── Realtime subscription ── */
function startRealtime() {
  try {
    db.channel('orders-live')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, payload => {
        orders.unshift(payload.new);
        renderOrders();
        const badge = document.getElementById('newBadge');
        badge.textContent = parseInt(badge.textContent || 0) + 1;
        badge.style.background = '#fff'; badge.style.color = 'var(--rose)';
        setTimeout(() => { badge.style.background = 'var(--rose)'; badge.style.color = '#fff'; }, 600);
        playOrderChime();
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, payload => {
        const idx = orders.findIndex(o => o.id === payload.new.id);
        if (idx >= 0) orders[idx] = payload.new; else orders.unshift(payload.new);
        renderOrders();
      })
      .subscribe();
  } catch (e) {
    console.warn('[Realtime] Skipped:', e.message);
  }
}

/* ── Render ── */
function renderOrders() {
  const list     = document.getElementById('ordersList');
  const filtered = currentFilter === 'all' ? orders : orders.filter(o => o.status === currentFilter);

  if (!filtered.length) {
    list.innerHTML = '<div class="empty-state"><div class="ei">📋</div><p>No orders in this category.</p></div>';
    updateOrderStats(); updateTabCounts(); return;
  }

  list.innerHTML = filtered.map(o => `
    <div class="order-card" id="oc-${o.id}">
      <div class="oc-top">
        <div>
          <div style="display:flex;align-items:center;gap:8px;">
            <div class="oc-id">#${o.order_number ? 'AZ-' + o.order_number : o.id.slice(0, 6).toUpperCase()}</div>
            <div class="oc-time">${timeAgo(o.created_at)}</div>
          </div>
          <div class="oc-name">${o.customer_name}</div>
          <div class="oc-contact">${o.contact}${o.address ? ' · ' + o.address : ''}${o.table_number ? ' · 🪑 Table ' + o.table_number : ''}</div>
        </div>
        <div class="status-pill ${statusClass(o.status)}">${statusLabel(o.status)}</div>
      </div>
      <div class="oc-items">${formatItems(o.items)}</div>
      <div class="oc-footer">
        <div class="oc-meta">
          <div class="oc-total">${peso(o.total)}</div>
          <div class="pay-tag">${(o.payment_method || '').toUpperCase()}</div>
          <div class="dtype-tag">${o.delivery_type || ''}</div>
        </div>
        <div class="oc-actions">
          ${STATUS_NEXT[o.status] ? `<button class="act-btn primary" data-action="advance" data-id="${o.id}">${STATUS_NEXT[o.status].label}</button>` : ''}
          ${o.status === 'pending' || o.status === 'preparing' ? `<button class="act-btn danger" data-action="cancel" data-id="${o.id}" data-name="${(o.customer_name || '').replace(/"/g, '&quot;')}">Cancel</button>` : ''}
          <button class="oc-chat-btn" data-action="chat" data-id="${o.id}" data-name="${(o.customer_name || '').replace(/"/g, '&quot;')}" data-num="${o.order_number || o.id.slice(0, 6).toUpperCase()}">
            💬 Chat <span class="oc-chat-badge" id="chatbadge-${o.id}" style="display:none;">0</span>
          </button>
        </div>
      </div>
    </div>`).join('');

  list.querySelectorAll('.act-btn[data-action],.oc-chat-btn[data-action]').forEach(btn => {
    btn.addEventListener('click', function () {
      if (this.dataset.action === 'advance') advanceOrder(this.dataset.id);
      if (this.dataset.action === 'cancel')  cancelOrder(this.dataset.id, this.dataset.name);
      if (this.dataset.action === 'chat')    openAdminChat(this.dataset.id, this.dataset.name, this.dataset.num);
    });
  });

  updateOrderStats();
  updateTabCounts();
  if (document.getElementById('page-tables').classList.contains('active')) renderTablesPage();
  if (document.getElementById('page-pos').classList.contains('active'))    refreshPosTableSel();
}

/* ── Advance / Cancel ── */
async function advanceOrder(id) {
  const o = orders.find(x => x.id === id);
  if (!o || !STATUS_NEXT[o.status]) return;
  const newStatus = STATUS_NEXT[o.status].next;
  const { error } = await db.from('orders').update({ status: newStatus }).eq('id', id);
  if (error) { alert('Error: ' + error.message); return; }
  o.status = newStatus;
  if (newStatus === 'done') {
    const { data: fullOrder } = await db.from('orders').select('*').eq('id', id).single();
    await deductInventoryForOrder(fullOrder || o);

    // Update POS last transaction display if this was a POS dine-in order
    const doneOrder = fullOrder || o;
    if (doneOrder.source === 'pos') {
      posTodaySales += Number(doneOrder.total);
      posTodayCount++;
      document.getElementById('pos-stat-last').textContent = pesoShort(Number(doneOrder.total));
      document.getElementById('pos-stat-last-time').textContent = (() => {
        const d = toPHDate(new Date());
        let hr = d.getUTCHours(); const mn = String(d.getUTCMinutes()).padStart(2,'0');
        const ap = hr >= 12 ? 'PM' : 'AM'; hr = hr % 12 || 12;
        return `${hr}:${mn} ${ap}`;
      })();
    }
  }
  renderOrders();
}

async function cancelOrder(id, name) {
  if (!confirm(`Cancel order for ${name}?`)) return;
  const { error } = await db.from('orders').update({ status: 'cancelled' }).eq('id', id);
  if (error) { alert('Error: ' + error.message); return; }
  const o = orders.find(x => x.id === id);
  if (o) o.status = 'cancelled';
  renderOrders();
}

/* ── Stats & tab counts ── */
function updateTabCounts() {
  const statuses = ['pending', 'preparing', 'ready', 'done', 'cancelled'];
  const allEl = document.getElementById('cnt-all');
  if (allEl) { allEl.textContent = orders.length; allEl.className = 'sf-count' + (orders.length ? ' has-orders' : ''); }
  statuses.forEach(s => {
    const el    = document.getElementById('cnt-' + s);
    if (!el) return;
    const count = orders.filter(o => o.status === s).length;
    el.textContent = count;
    el.className = 'sf-count' + ((s === 'pending' || s === 'preparing' || s === 'ready') && count > 0 ? ' has-orders' : '');
  });
}

function updateOrderStats() {
  const valid = orders.filter(o => o.status !== 'cancelled');
  const total = valid.reduce((s, o) => s + Number(o.total), 0);
  const avg   = valid.length ? total / valid.length : 0;
  document.getElementById('st-orders').textContent  = orders.length;
  document.getElementById('st-sales').textContent   = pesoShort(total);
  document.getElementById('st-pending').textContent = orders.filter(o => o.status === 'pending').length;
  document.getElementById('st-avg').textContent     = pesoShort(avg);
}

/* ── Boot ── */
fetchOrders();
startRealtime();
