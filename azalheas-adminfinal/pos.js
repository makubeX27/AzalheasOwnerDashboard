/* ═══════════════════════════════════════════
   POS.JS — Point-of-Sale system
═══════════════════════════════════════════ */

let posCart      = [];   // [{key, id, name, size, price, qty}]
let posMenuItems = [];   // cached from Supabase
let posCatActive  = 'all';
let posPayMethod  = 'onsite';
let posOrderType  = 'dine'; // 'delivery' removed
let posTableNum   = 1;
let posTodaySales = 0;
let posTodayCount = 0;

/* ── Refresh table dropdown occupancy (called by orders.js) ── */
function refreshPosTableSel() {
  const sel = document.getElementById('posTableSel');
  if (!sel) return;
  const occupiedTables = new Set(
    orders
      .filter(o => o.delivery_type === 'dine' && o.table_number && !['done', 'cancelled'].includes(o.status))
      .map(o => Number(o.table_number))
  );
  [...sel.options].forEach(opt => {
    const t = parseInt(opt.value);
    if (occupiedTables.has(t)) {
      opt.textContent = `Table ${t} — OCCUPIED`;
      opt.disabled    = true;
      opt.style.color = '#c0392b';
    } else {
      opt.textContent = `Table ${t}`;
      opt.disabled    = false;
      opt.style.color = '';
    }
  });
  const currentVal = parseInt(sel.value);
  if (occupiedTables.has(currentVal)) {
    const freeOpt = [...sel.options].find(o => !o.disabled);
    if (freeOpt) { sel.value = freeOpt.value; posTableNum = parseInt(freeOpt.value); }
  }
}

/* ── Init (called on nav) ── */
async function initPosPage() {
  const sel = document.getElementById('posTableSel');
  sel.innerHTML = '';
  const tc = parseInt(localStorage.getItem('az_table_count') || '10', 10);
  for (let i = 1; i <= tc; i++) sel.innerHTML += `<option value="${i}">Table ${i}</option>`;

  if (!posMenuItems.length) {
    document.getElementById('posItemsGrid').innerHTML = '<div class="loading-msg"><span class="spin">⏳</span> Loading…</div>';
    const { data, error } = await db.from('menu_items').select('*').order('category').order('sort_order', { ascending: true });
    if (error) { document.getElementById('posItemsGrid').innerHTML = '<div class="loading-msg">⚠️ Failed to load menu.</div>'; return; }
    posMenuItems = (data || []).filter(i => i.name !== '__placeholder__');
  }

  // Load today's POS sales totals + last transaction from DB on every init
  const { data: todayOrders } = await db
    .from('orders')
    .select('total, created_at, status')
    .eq('source', 'pos')
    .neq('status', 'cancelled')
    .gte('created_at', new Date(todayISO() + 'T00:00:00+08:00').toISOString())
    .order('created_at', { ascending: false });
  if (todayOrders && todayOrders.length) {
    // Sales stats: count all non-cancelled (includes dine-in once done)
    const completed = todayOrders.filter(o => o.status === 'done');
    posTodaySales = completed.reduce((s, o) => s + Number(o.total), 0);
    posTodayCount = completed.length;

    // Last transaction: most recent completed order
    const last = completed[0];
    if (last) {
      document.getElementById('pos-stat-last').textContent = pesoShort(Number(last.total));
      document.getElementById('pos-stat-last-time').textContent = (() => {
        const d = toPHDate(last.created_at);
        let hr = d.getUTCHours(); const mn = String(d.getUTCMinutes()).padStart(2,'0');
        const ap = hr >= 12 ? 'PM' : 'AM'; hr = hr % 12 || 12;
        return `${hr}:${mn} ${ap}`;
      })();
    }
  }

  // Ensure table occupancy is always up to date, even if Orders page hasn't been visited
  if (!orders.length) {
    const { data: activeOrders } = await db
      .from('orders')
      .select('*')
      .eq('delivery_type', 'dine')
      .not('status', 'in', '("done","cancelled")')
      .gte('created_at', new Date(todayISO() + 'T00:00:00+08:00').toISOString());
    if (activeOrders && activeOrders.length) {
      // Merge into orders array without duplicates
      activeOrders.forEach(o => { if (!orders.find(x => x.id === o.id)) orders.push(o); });
    }
  }
  refreshPosTableSel();

  renderPosCatTabs();
  renderPosGrid();
  renderPosCart();
  updatePosStats();
}

/* ── Category tabs ── */
function renderPosCatTabs() {
  const cats = ['all', ...new Set(posMenuItems.map(i => i.category))];
  const bar  = document.getElementById('posCatTabs');
  bar.innerHTML = cats.map(c => {
    const icon  = c === 'all' ? '🍽️' : (posMenuItems.find(i => i.category === c)?.category_icon || '');
    const label = c === 'all' ? 'All' : c;
    return `<button class="pos-cat-tab${posCatActive === c ? ' active' : ''}" data-cat="${c}">${icon} ${label}</button>`;
  }).join('');
  bar.querySelectorAll('.pos-cat-tab').forEach(btn => {
    btn.addEventListener('click', function () {
      posCatActive = this.dataset.cat;
      bar.querySelectorAll('.pos-cat-tab').forEach(b => b.classList.remove('active'));
      this.classList.add('active');
      renderPosGrid();
    });
  });
}

/* ── Menu grid ── */
function renderPosGrid() {
  const grid  = document.getElementById('posItemsGrid');
  const query = document.getElementById('posSearch').value.trim().toLowerCase();
  let items   = posMenuItems;
  if (posCatActive !== 'all') items = items.filter(i => i.category === posCatActive);
  if (query) items = items.filter(i => i.name.toLowerCase().includes(query));

  if (!items.length) { grid.innerHTML = '<div class="loading-msg">No items found.</div>'; return; }

  grid.innerHTML = items.map(item => {
    const prices   = (item.sizes || []).filter(s => s.p > 0);
    const minPrice = prices.length ? Math.min(...prices.map(s => s.p)) : 0;
    const priceStr = prices.length > 1 ? `₱${minPrice}+` : prices.length ? `₱${minPrice}` : '—';
    const thumb    = item.image_url
      ? `<img class="pos-item-img" src="${item.image_url}" alt="${item.name}" onerror="this.style.display='none'">`
      : `<span class="pos-item-emoji">${item.category_icon || '🍽️'}</span>`;
    return `<div class="pos-item${!item.available ? ' unavailable' : ''}" data-id="${item.id}">
      ${thumb}
      <div class="pos-item-name">${item.name}</div>
      <div class="pos-item-price">${priceStr}</div>
      ${!item.available ? '<span class="pos-item-badge">Unavail.</span>' : ''}
    </div>`;
  }).join('');

  grid.querySelectorAll('.pos-item').forEach(el => {
    el.addEventListener('click', function (e) {
      const item = posMenuItems.find(i => i.id === this.dataset.id);
      if (!item || !item.available) return;
      const sizes = (item.sizes || []).filter(s => s.l && s.p > 0);
      if (sizes.length === 1)      addToCart(item, sizes[0]);
      else if (sizes.length > 1)   showSizePicker(item, e);
    });
  });
}

/* ── Size picker popover ── */
function showSizePicker(item, e) {
  const pop = document.getElementById('posSizePop');
  pop.innerHTML = `<div class="pos-size-pop-title">${item.name}</div>` +
    (item.sizes || []).filter(s => s.p > 0).map(s =>
      `<button class="pos-size-btn" data-label="${s.l}" data-price="${s.p}">${s.l} — <strong>₱${s.p}</strong></button>`
    ).join('');
  const rect = e.currentTarget.getBoundingClientRect();
  pop.style.display = 'block';
  pop.style.top  = Math.min(rect.bottom + 6, window.innerHeight - 200) + 'px';
  pop.style.left = Math.min(rect.left, window.innerWidth - 210) + 'px';
  pop.querySelectorAll('.pos-size-btn').forEach(btn => {
    btn.addEventListener('click', function () {
      addToCart(item, { l: this.dataset.label, p: parseFloat(this.dataset.price) });
      pop.style.display = 'none';
    });
  });
}
document.addEventListener('click', function (e) {
  const pop = document.getElementById('posSizePop');
  if (pop && !pop.contains(e.target) && !e.target.closest('.pos-item')) pop.style.display = 'none';
});

/* ── Cart ── */
function addToCart(item, size) {
  const key   = item.id + '|' + size.l;
  const exist = posCart.find(r => r.key === key);
  if (exist) { exist.qty++; }
  else { posCart.push({ key, id: item.id, name: item.name, size: size.l, price: Number(size.p), qty: 1 }); }
  renderPosCart();
  updatePosStats();
}

function renderPosCart() {
  const el    = document.getElementById('posCartItems');
  const total = posCart.reduce((s, r) => s + r.price * r.qty, 0);
  document.getElementById('posSubtotal').textContent   = peso(total);
  document.getElementById('posTotal').textContent      = peso(total);
  document.getElementById('posChargeBtn').textContent  = `Charge ${peso(total)}`;
  document.getElementById('posChargeBtn').disabled     = posCart.length === 0;

  if (!posCart.length) { el.innerHTML = '<div class="pos-cart-empty">Tap an item to add it</div>'; return; }

  el.innerHTML = posCart.map((r, idx) => `
    <div class="pos-cart-row">
      <div style="flex:1;">
        <div class="pos-cart-name">${r.name}</div>
        <div class="pos-cart-size">${r.size}</div>
      </div>
      <div class="pos-qty-ctrl">
        <button class="pos-qty-btn" data-action="dec" data-idx="${idx}">−</button>
        <div class="pos-qty-num">${r.qty}</div>
        <button class="pos-qty-btn" data-action="inc" data-idx="${idx}">＋</button>
      </div>
      <div class="pos-cart-price">${peso(r.price * r.qty)}</div>
    </div>`).join('');

  el.querySelectorAll('.pos-qty-btn').forEach(btn => {
    btn.addEventListener('click', function () {
      const i = parseInt(this.dataset.idx);
      if (this.dataset.action === 'inc') { posCart[i].qty++; }
      else { posCart[i].qty--; if (posCart[i].qty <= 0) posCart.splice(i, 1); }
      renderPosCart();
      updatePosStats();
    });
  });
}

function updatePosStats() {
  const total = posCart.reduce((s, r) => s + r.price * r.qty, 0);
  const count = posCart.reduce((s, r) => s + r.qty, 0);
  document.getElementById('pos-stat-items').textContent  = count;
  document.getElementById('pos-stat-total').textContent  = pesoShort(total);
  document.getElementById('pos-stat-sales').textContent  = pesoShort(posTodaySales);
  document.getElementById('pos-stat-orders').textContent = posTodayCount + ' transaction' + (posTodayCount !== 1 ? 's' : '');
}

/* ── UI controls: order type, payment, search ── */
document.querySelectorAll('.pos-otype-btn').forEach(btn => {
  btn.addEventListener('click', function () {
    posOrderType = this.dataset.type === 'delivery' ? 'takeout' : this.dataset.type;
    document.querySelectorAll('.pos-otype-btn').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
    document.getElementById('posTableRow').classList.toggle('show', posOrderType === 'dine');
  });
});
document.querySelectorAll('.pos-pay-btn').forEach(btn => {
  btn.addEventListener('click', function () {
    posPayMethod = this.dataset.pay;
    document.querySelectorAll('.pos-pay-btn').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
  });
});
document.getElementById('posTableSel').addEventListener('change', function () { posTableNum = parseInt(this.value); });
document.getElementById('posClearCart').addEventListener('click', function () { posCart = []; renderPosCart(); updatePosStats(); });
document.getElementById('posSearch').addEventListener('input', renderPosGrid);

/* ── Checkout ── */
document.getElementById('posChargeBtn').addEventListener('click', async function () {
  if (!posCart.length) return;
  const total        = posCart.reduce((s, r) => s + r.price * r.qty, 0);
  const customerName = document.getElementById('posCustomerName').value.trim() || 'Walk-in';
  const tableNum     = posOrderType === 'dine' ? parseInt(document.getElementById('posTableSel').value) : null;

  // Check if table is already occupied
  if (posOrderType === 'dine' && tableNum) {
    const occupiedBy = orders.find(o =>
      o.delivery_type === 'dine' &&
      Number(o.table_number) === tableNum &&
      !['done', 'cancelled'].includes(o.status)
    );
    if (occupiedBy) {
      // Offer: add to existing order or cancel
      showAddOnConfirm(occupiedBy, tableNum, total, customerName);
      return;
    }
  }

  await placeNewPosOrder(customerName, tableNum, total);
});

/* ── Add-on confirm dialog ── */
function showAddOnConfirm(existingOrder, tableNum, newTotal, customerName) {
  const overlay = document.getElementById('posAddOnOverlay');
  document.getElementById('posAddOnTableNum').textContent  = tableNum;
  document.getElementById('posAddOnCustomer').textContent  = existingOrder.customer_name || 'customer';
  document.getElementById('posAddOnStatus').textContent    = existingOrder.status;
  document.getElementById('posAddOnNewTotal').textContent  = peso(newTotal);

  // Confirm: add to existing order
  document.getElementById('posAddOnConfirm').onclick = async () => {
    overlay.classList.remove('open');
    await addToExistingOrder(existingOrder);
  };
  // Cancel: close dialog, let staff pick a different table
  document.getElementById('posAddOnCancel').onclick = () => overlay.classList.remove('open');

  overlay.classList.add('open');
}

/* ── Add items to an existing dine-in order ── */
async function addToExistingOrder(existingOrder) {
  const btn = document.getElementById('posChargeBtn');
  btn.disabled = true; btn.textContent = 'Adding…';

  const newItems   = posCart.map(r => ({ name: r.name, size: r.size, qty: r.qty, price: r.price }));
  const addedTotal = posCart.reduce((s, r) => s + r.price * r.qty, 0);

  // Fetch latest order state from DB to avoid stale data
  const { data: fresh, error: fetchErr } = await db.from('orders').select('*').eq('id', existingOrder.id).single();
  btn.disabled = false; btn.textContent = `Charge ${peso(posCart.reduce((s,r)=>s+r.price*r.qty,0))}`;
  if (fetchErr) { alert('Could not fetch order: ' + fetchErr.message); return; }

  const existingItems = Array.isArray(fresh.items) ? fresh.items : [];

  // Merge: if same item+size already exists, increment qty; otherwise append
  const merged = [...existingItems];
  newItems.forEach(ni => {
    const match = merged.find(ei => ei.name === ni.name && ei.size === ni.size);
    if (match) match.qty += ni.qty;
    else merged.push(ni);
  });

  const newTotal = Number(fresh.total) + addedTotal;
  const { data: updatedOrder, error: updateErr } = await db.from('orders')
    .update({ items: merged, total: newTotal })
    .eq('id', fresh.id)
    .select()
    .single();

  if (updateErr) { alert('Error adding to order: ' + updateErr.message); return; }

  // Update local orders array so Orders page + Tables page reflect the change immediately
  const localIdx = orders.findIndex(o => o.id === fresh.id);
  if (localIdx >= 0) {
    orders[localIdx] = { ...orders[localIdx], items: merged, total: newTotal };
  }
  // Re-render Orders and Tables pages if they are active or in background
  renderOrders();
  if (document.getElementById('page-tables').classList.contains('active')) renderTablesPage();

  showToast(`✅ Added ${newItems.length} item(s) to Table ${fresh.table_number}. New total: ${peso(newTotal)}`, '', 4000);

  // Show receipt for the add-on items only
  showPosReceipt(
    { ...(updatedOrder || fresh), total: addedTotal, _isAddon: true, _newRunningTotal: newTotal },
    posCart
  );

  posCart = []; renderPosCart(); updatePosStats();
}

/* ── Place a brand new POS order ── */
async function placeNewPosOrder(customerName, tableNum, total) {
  const btn   = document.getElementById('posChargeBtn');
  const items = posCart.map(r => ({ name: r.name, size: r.size, qty: r.qty, price: r.price }));
  btn.disabled = true; btn.textContent = 'Processing…';

  // Dine-in: start as 'pending' so it appears on Tables & Orders.
  // Takeout: mark 'done' instantly.
  const initialStatus = posOrderType === 'dine' ? 'pending' : 'done';

  const { data, error } = await db.from('orders').insert([{
    customer_name:  customerName,
    contact:        'POS',
    items,
    total,
    payment_method: posPayMethod,
    delivery_type:  posOrderType,
    table_number:   tableNum,
    status:         initialStatus,
    source:         'pos',
  }]).select().single();

  btn.disabled = false; btn.textContent = `Charge ${peso(total)}`;
  if (error) { alert('Error processing order:\n' + error.message); return; }

  if (data && initialStatus === 'done') await deductInventoryForOrder(data);

  if (initialStatus === 'done') {
    posTodaySales += total;
    posTodayCount++;
    document.getElementById('pos-stat-last').textContent      = pesoShort(total);
    document.getElementById('pos-stat-last-time').textContent = (() => {
      const d = toPHDate(new Date()); let hr = d.getUTCHours(); const mn = String(d.getUTCMinutes()).padStart(2, '0'); const ap = hr >= 12 ? 'PM' : 'AM'; hr = hr % 12 || 12; return `${hr}:${mn} ${ap}`;
    })();
    showPosReceipt(data || { items, total, payment_method: posPayMethod, delivery_type: posOrderType, table_number: tableNum, customer_name: customerName }, posCart);
  } else {
    showToast(`✅ Table ${tableNum} order placed! Manage it from Orders or Tables.`, '', 4000);
  }

  posCart = []; renderPosCart(); updatePosStats();
}

/* ── Receipt modal ── */
function showPosReceipt(order, cartSnapshot) {
  const overlay  = document.getElementById('posReceiptOverlay');
  const isAddon  = !!order._isAddon;

  // Label receipt as Add-on or normal
  const subEl = document.getElementById('receiptSub');
  if (subEl) subEl.textContent = isAddon
    ? '➕ Add-on Order — items added to existing bill'
    : 'Centro, Santa Ana, Cagayan Valley';

  document.getElementById('receiptItems').innerHTML = cartSnapshot.map(r =>
    `<div class="pos-receipt-row"><span>${r.name} (${r.size}) ×${r.qty}</span><span>${peso(r.price * r.qty)}</span></div>`
  ).join('');

  // For add-ons show added subtotal + running total
  if (isAddon) {
    document.getElementById('receiptTotal').textContent = peso(order.total) + ' (added)';
    const runRow = document.getElementById('receiptRunningRow');
    if (runRow) {
      runRow.style.display = 'flex';
      document.getElementById('receiptRunningTotal').textContent = peso(order._newRunningTotal);
    }
  } else {
    document.getElementById('receiptTotal').textContent = peso(order.total);
    const runRow = document.getElementById('receiptRunningRow');
    if (runRow) runRow.style.display = 'none';
  }
  document.getElementById('receiptPayment').textContent  = (order.payment_method || '').toUpperCase();
  document.getElementById('receiptType').textContent     = (order.delivery_type || '').charAt(0).toUpperCase() + (order.delivery_type || '').slice(1);
  const tableRow = document.getElementById('receiptTableRow');
  if (order.table_number) { tableRow.style.display = 'flex'; document.getElementById('receiptTable').textContent = 'Table ' + order.table_number; }
  else tableRow.style.display = 'none';
  const custRow = document.getElementById('receiptCustomerRow');
  if (order.customer_name && order.customer_name !== 'Walk-in') { custRow.style.display = 'flex'; document.getElementById('receiptCustomer').textContent = order.customer_name; }
  else custRow.style.display = 'none';
  document.getElementById('receiptOrderNum').textContent = order.order_number ? 'AZ-' + order.order_number : order.id ? '#' + order.id.slice(0, 8).toUpperCase() : '—';
  document.getElementById('receiptTime').textContent     = (() => {
    const d = toPHDate(new Date()); const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    let hr = d.getUTCHours(); const mn = String(d.getUTCMinutes()).padStart(2, '0'); const ap = hr >= 12 ? 'PM' : 'AM'; hr = hr % 12 || 12;
    return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${hr}:${mn} ${ap}`;
  })();
  overlay.classList.add('open');
}
document.getElementById('receiptClose').addEventListener('click', () => document.getElementById('posReceiptOverlay').classList.remove('open'));
document.getElementById('receiptPrint').addEventListener('click', () => window.print());
document.getElementById('posReceiptOverlay').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });
