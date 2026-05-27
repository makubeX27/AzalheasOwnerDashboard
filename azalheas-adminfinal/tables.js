/* ═══════════════════════════════════════════
   TABLES.JS — Dine-in table overview
═══════════════════════════════════════════ */

const TABLE_TOTAL = parseInt(localStorage.getItem('az_table_count') || '10', 10);

document.getElementById('refreshTables').addEventListener('click', renderTablesPage);

function renderTablesPage() {
  const grid         = document.getElementById('tablesGrid');
  const activeOrders = orders.filter(o =>
    o.delivery_type === 'dine' && o.table_number && !['done', 'cancelled'].includes(o.status)
  );
  const byTable = {};
  activeOrders.forEach(o => { byTable[o.table_number] = o; });

  grid.innerHTML = '';
  for (let t = 1; t <= TABLE_TOTAL; t++) {
    const o    = byTable[t];
    const tile = document.createElement('div');

    if (o) {
      const st         = o.status;
      tile.className   = `table-tile ${st === 'ready' ? 'ready' : 'occupied'}`;
      const nextAction = STATUS_NEXT[st];
      tile.innerHTML   = `
        <div class="tl-num">T${t}</div>
        <div class="tl-status">${st === 'ready' ? '✅ Ready' : st === 'preparing' ? '👨‍🍳 Preparing' : '🟡 Pending'}</div>
        <div class="tl-order-info">
          <div class="tl-order-name">${o.customer_name}</div>
          <div class="tl-order-items">${formatItems(o.items)}</div>
          <div class="tl-total">₱${Number(o.total).toFixed(2)}</div>
        </div>
        <div class="tl-btn-row">
          ${nextAction ? `<button class="tl-advance-btn${st === 'ready' ? ' done-btn' : ''}" data-id="${o.id}">${nextAction.label}</button>` : ''}
          <button class="tl-addorder-btn" data-table="${t}" data-id="${o.id}" title="Add more items to this table">➕ Add Order</button>
        </div>`;

      tile.querySelectorAll('.tl-advance-btn[data-id]').forEach(btn => {
        btn.addEventListener('click', async function (e) {
          e.stopPropagation();
          await advanceOrder(this.dataset.id);
          renderTablesPage();
        });
      });

      tile.querySelectorAll('.tl-addorder-btn').forEach(btn => {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          openPosForTable(parseInt(this.dataset.table));
        });
      });

    } else {
      tile.className = 'table-tile empty';
      tile.innerHTML = `
        <div class="tl-num">T${t}</div>
        <div class="tl-status">Available</div>`;
    }
    grid.appendChild(tile);
  }
}

/* ── Jump to POS with table pre-selected ── */
function openPosForTable(tableNum) {
  // Switch to POS tab
  const posBtn = document.querySelector('.nav-btn[data-page="pos"]');
  if (posBtn) showPage('pos', posBtn);

  // Wait for POS to init, then set table + dine-in
  setTimeout(() => {
    // Force dine-in mode
    posOrderType = 'dine';
    document.querySelectorAll('.pos-otype-btn').forEach(b => b.classList.remove('active'));
    const dineBtn = document.querySelector('.pos-otype-btn[data-type="dine"]');
    if (dineBtn) dineBtn.classList.add('active');
    document.getElementById('posTableRow').classList.add('show');

    // Select the correct table
    const sel = document.getElementById('posTableSel');
    if (sel) {
      sel.value  = tableNum;
      posTableNum = tableNum;
    }

    showToast(`🪑 Table ${tableNum} selected — add items and tap Charge`, '', 3500);
  }, 300);
}
