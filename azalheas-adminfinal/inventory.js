/* ═══════════════════════════════════════════
   INVENTORY.JS — Stock, Recipe Manager, Auto-deduct
═══════════════════════════════════════════ */

let invItems  = [];
let invEditId = null;

/* ══════════════════════════════════════════
   STOCK TAB
══════════════════════════════════════════ */

async function initInventoryPage() { await loadInventory(); }

async function loadInventory() {
  document.getElementById('invGrid').innerHTML = '<div class="loading-msg"><span class="spin">⏳</span> Loading…</div>';
  const { data, error } = await db.from('inventory').select('*').order('category').order('name');
  if (error) {
    document.getElementById('invGrid').innerHTML =
      `<div class="loading-msg">⚠️ ${error.code === '42P01'
        ? 'Inventory table not found. <br><small>Run the setup SQL in Supabase to create it.</small>'
        : 'Error: ' + error.message}</div>`;
    if (error.code === '42P01') showInvSetupHint();
    return;
  }
  invItems = data || [];
  populateInvCatFilter();
  renderInvStats();
  renderInvGrid();
}

function showInvSetupHint() {
  document.getElementById('invGrid').innerHTML = `
    <div style="grid-column:1/-1;background:#fff;border:1.5px solid var(--border);border-radius:14px;padding:24px;max-width:600px;">
      <div style="font-size:14px;font-weight:700;color:var(--brown);margin-bottom:10px;">🛠️ One-time Setup Required</div>
      <p style="font-size:12px;color:var(--muted);line-height:1.7;margin-bottom:14px;">
        The inventory feature needs a table in your Supabase database. Run this SQL in your Supabase SQL Editor:
      </p>
      <pre style="background:var(--cream);border:1.5px solid var(--border);border-radius:8px;padding:12px;font-size:11px;overflow-x:auto;color:var(--brown);line-height:1.6;">CREATE TABLE IF NOT EXISTS inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  category text DEFAULT 'General',
  unit text DEFAULT 'pcs',
  qty numeric DEFAULT 0,
  threshold numeric DEFAULT 5,
  cost numeric DEFAULT 0,
  notes text DEFAULT '',
  updated_at timestamptz DEFAULT now()
);
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read" ON inventory FOR SELECT USING (true);
CREATE POLICY "Public write" ON inventory FOR ALL USING (true);</pre>
      <button class="filter-btn" style="margin-top:12px;" onclick="loadInventory()">🔄 Try Again After Setup</button>
    </div>`;
}

function populateInvCatFilter() {
  const sel  = document.getElementById('invCatFilter');
  const cats = [...new Set(invItems.map(i => i.category).filter(Boolean))];
  sel.innerHTML = '<option value="all">All Categories</option>' +
    cats.map(c => `<option value="${c}">${c}</option>`).join('');
}

function renderInvStats() {
  const ok  = invItems.filter(i => i.qty > i.threshold).length;
  const low = invItems.filter(i => i.qty > 0 && i.qty <= i.threshold).length;
  const out = invItems.filter(i => !i.qty || i.qty <= 0).length;
  document.getElementById('inv-stat-total').textContent = invItems.length;
  document.getElementById('inv-stat-ok').textContent    = ok;
  document.getElementById('inv-stat-low').textContent   = low;
  document.getElementById('inv-stat-out').textContent   = out;
}

function renderInvGrid() {
  const grid      = document.getElementById('invGrid');
  const search    = (document.getElementById('invSearch').value || '').toLowerCase();
  const catFilter = document.getElementById('invCatFilter').value;
  const stFilter  = document.getElementById('invStatusFilter').value;

  let items = invItems;
  if (search)           items = items.filter(i => i.name.toLowerCase().includes(search) || (i.category || '').toLowerCase().includes(search));
  if (catFilter !== 'all') items = items.filter(i => i.category === catFilter);
  if (stFilter  !== 'all') {
    items = items.filter(i => {
      if (stFilter === 'out') return !i.qty || i.qty <= 0;
      if (stFilter === 'low') return i.qty > 0 && i.qty <= i.threshold;
      if (stFilter === 'ok')  return i.qty > i.threshold;
      return true;
    });
  }

  if (!items.length) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><div class="ei">📦</div><p>No inventory items found.</p></div>';
    return;
  }

  grid.innerHTML = items.map(item => {
    const qty         = Number(item.qty) || 0;
    const threshold   = Number(item.threshold) || 5;
    const isOut       = qty <= 0;
    const isLow       = !isOut && qty <= threshold;
    const statusKey   = isOut ? 'out' : isLow ? 'low' : 'ok';
    const statusLabel = isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock';
    const pct         = threshold > 0 ? Math.min(100, (qty / (threshold * 2)) * 100) : 100;
    const cardCls     = isOut ? 'inv-card out-stock' : isLow ? 'inv-card low-stock' : 'inv-card';

    const usedBy = Object.entries(recipeStore)
      .filter(([, rows]) => rows.some(r => r.inventory_id === item.id))
      .map(([key, rows]) => {
        const row     = rows.find(r => r.inventory_id === item.id);
        const display = mappings.find(m => (m.menu_item_name || '').toLowerCase().trim() === key)?.menu_item_name || key;
        const safeName = display.replace(/'/g, "\\'");
        return `<span style="background:var(--rose-light);color:var(--rose);border:1px solid var(--rose);padding:1px 7px;border-radius:6px;font-size:9px;font-weight:600;cursor:pointer;white-space:nowrap;" onclick="openRecipeEditor('${safeName}');event.stopPropagation();">${display} −${row.deduct_qty}</span>`;
      });
    const usedInHtml = usedBy.length
      ? `<div style="margin-top:7px;display:flex;gap:4px;flex-wrap:wrap;align-items:center;"><span style="font-size:9px;color:var(--muted);font-weight:700;white-space:nowrap;">USED IN:</span>${usedBy.join('')}</div>`
      : `<div style="margin-top:7px;font-size:9px;color:var(--muted);font-style:italic;">Not in any recipe yet</div>`;

    return `
      <div class="${cardCls}" id="invcard-${item.id}">
        <div class="inv-card-top">
          <div>
            <div class="inv-card-name">${item.name}</div>
            <div class="inv-card-cat">${item.category || 'General'}</div>
          </div>
          <div class="inv-card-actions">
            <button class="inv-icon-btn" title="Adjust stock" data-id="${item.id}" data-name="${item.name}" data-qty="${qty}" data-unit="${item.unit || 'pcs'}">±</button>
            <button class="inv-icon-btn" title="Edit" data-edit="${item.id}">✏️</button>
            <button class="inv-icon-btn" title="View/Edit Recipes" data-recipe="${item.id}" data-invname="${item.name.replace(/"/g, '&quot;')}" style="font-size:13px;">📋</button>
            <button class="inv-icon-btn del" title="Delete" data-del="${item.id}" data-name="${item.name}">🗑</button>
          </div>
        </div>
        <div class="inv-stock-row">
          <div class="inv-stock-bar"><div class="inv-stock-fill ${statusKey}" style="width:${pct}%"></div></div>
          <div class="inv-stock-num">${qty} ${item.unit || 'pcs'}</div>
        </div>
        <div class="inv-card-meta">
          <span class="inv-badge ${statusKey}">${statusLabel}</span>
          <span>Low at: ${threshold} ${item.unit || 'pcs'}</span>
          ${item.cost > 0 ? `<span>₱${Number(item.cost).toFixed(2)}/unit</span>` : ''}
          ${item.notes ? `<span title="${item.notes}">📝 ${item.notes.slice(0, 30)}${item.notes.length > 30 ? '…' : ''}</span>` : ''}
        </div>
        ${usedInHtml}
      </div>`;
  }).join('');

  grid.querySelectorAll('.inv-icon-btn[data-id]').forEach(btn => {
    btn.addEventListener('click', function (e) { showAdjPop(this.dataset.id, this.dataset.name, Number(this.dataset.qty), this.dataset.unit, e); });
  });
  grid.querySelectorAll('.inv-icon-btn[data-edit]').forEach(btn => {
    btn.addEventListener('click', function () { openInvModal(this.dataset.edit); });
  });
  grid.querySelectorAll('.inv-icon-btn[data-del]').forEach(btn => {
    btn.addEventListener('click', function () { deleteInvItem(this.dataset.del, this.dataset.name); });
  });
  grid.querySelectorAll('.inv-icon-btn[data-recipe]').forEach(btn => {
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      const invName = this.dataset.invname;
      const invId   = this.dataset.recipe;
      const usedBy  = Object.entries(recipeStore)
        .filter(([, rows]) => rows.some(r => r.inventory_id === invId))
        .map(([key]) => mappings.find(m => (m.menu_item_name || '').toLowerCase().trim() === key)?.menu_item_name || key);
      document.querySelectorAll('.inv-subtab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('#page-inventory > div[id^="invSub"]').forEach(p => p.style.display = 'none');
      document.querySelector('.inv-subtab[data-subtab="mapping"]').classList.add('active');
      document.getElementById('invSubMapping').style.display = 'block';
      loadMappings().then(() => {
        if (usedBy.length) showToast(`📋 "${invName}" is used in: ${usedBy.join(', ')}. Click a recipe card to edit.`, '', 4000);
        else               showToast(`📋 "${invName}" has no recipe yet. Create one using ＋ Add / Edit Recipe.`, '', 4000);
      });
    });
  });
}

/* ── Adjust stock popover ── */
function showAdjPop(id, name, currentQty, unit, e) {
  let pop = document.getElementById('invAdjPop');
  if (!pop) { pop = document.createElement('div'); pop.className = 'inv-adj-pop'; pop.id = 'invAdjPop'; document.body.appendChild(pop); }
  pop.innerHTML = `
    <div class="inv-adj-title">Adjust: ${name}</div>
    <div style="font-size:11px;color:var(--muted);margin-bottom:8px;">Current: <strong>${currentQty} ${unit}</strong></div>
    <div class="inv-adj-row">
      <button class="pos-qty-btn" id="adjDecBtn">−</button>
      <input class="inv-adj-inp" type="number" id="adjQtyInp" value="${currentQty}" min="0" step="1"/>
      <button class="pos-qty-btn" id="adjIncBtn">＋</button>
    </div>
    <div style="font-size:10px;color:var(--muted);margin-bottom:8px;">Set to exact quantity, or use ±</div>
    <div class="inv-adj-btns">
      <button class="pe-save" id="adjSaveBtn" style="flex:1;">Save</button>
      <button class="pe-cancel" id="adjCancelBtn">Cancel</button>
    </div>`;
  const rect = e.currentTarget.getBoundingClientRect();
  pop.style.display = 'block';
  pop.style.top  = Math.min(rect.bottom + 6, window.innerHeight - 180) + 'px';
  pop.style.left = Math.max(8, Math.min(rect.left - 80, window.innerWidth - 230)) + 'px';

  const inp = pop.querySelector('#adjQtyInp');
  pop.querySelector('#adjDecBtn').addEventListener('click', () => { inp.value = Math.max(0, parseInt(inp.value || 0) - 1); });
  pop.querySelector('#adjIncBtn').addEventListener('click', () => { inp.value = parseInt(inp.value || 0) + 1; });
  pop.querySelector('#adjCancelBtn').addEventListener('click', () => pop.style.display = 'none');
  pop.querySelector('#adjSaveBtn').addEventListener('click', async () => {
    const newQty = Number(inp.value);
    if (isNaN(newQty) || newQty < 0) { alert('Invalid quantity.'); return; }
    pop.style.display = 'none';
    const { error } = await db.from('inventory').update({ qty: newQty, updated_at: new Date().toISOString() }).eq('id', id);
    if (error) { alert('Error: ' + error.message); return; }
    const item = invItems.find(i => i.id === id);
    if (item) { item.qty = newQty; item.updated_at = new Date().toISOString(); }
    renderInvStats(); renderInvGrid();
  });
}
document.addEventListener('click', function (e) {
  const pop = document.getElementById('invAdjPop');
  if (pop && !pop.contains(e.target) && !e.target.closest('.inv-icon-btn[data-id]')) pop.style.display = 'none';
});

/* ── Add/Edit modal ── */
function openInvModal(editId) {
  invEditId = editId || null;
  const modal = document.getElementById('invAddOverlay');
  document.getElementById('invModalTitle').textContent = editId ? '✏️ Edit Inventory Item' : '📦 Add Inventory Item';
  document.getElementById('invModalSave').textContent  = editId ? 'Save Changes' : 'Save Item';
  if (editId) {
    const item = invItems.find(i => i.id === editId);
    if (!item) return;
    document.getElementById('inv-edit-id').value   = item.id;
    document.getElementById('inv-name').value      = item.name || '';
    document.getElementById('inv-cat').value       = item.category || '';
    document.getElementById('inv-unit').value      = item.unit || '';
    document.getElementById('inv-qty').value       = item.qty ?? '';
    document.getElementById('inv-threshold').value = item.threshold ?? '';
    document.getElementById('inv-cost').value      = item.cost || '';
    document.getElementById('inv-notes').value     = item.notes || '';
  } else {
    ['inv-edit-id', 'inv-name', 'inv-cat', 'inv-unit', 'inv-qty', 'inv-threshold', 'inv-cost', 'inv-notes'].forEach(id => {
      document.getElementById(id).value = '';
    });
  }
  modal.classList.add('open');
}

document.getElementById('invAddBtn').addEventListener('click', () => openInvModal(null));
document.getElementById('invRefreshBtn').addEventListener('click', loadInventory);
document.getElementById('invModalCancel').addEventListener('click', () => document.getElementById('invAddOverlay').classList.remove('open'));
document.getElementById('invAddOverlay').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });

document.getElementById('invModalSave').addEventListener('click', async function () {
  const name      = document.getElementById('inv-name').value.trim();
  const category  = document.getElementById('inv-cat').value.trim() || 'General';
  const unit      = document.getElementById('inv-unit').value.trim() || 'pcs';
  const qty       = parseFloat(document.getElementById('inv-qty').value) || 0;
  const threshold = parseFloat(document.getElementById('inv-threshold').value) || 5;
  const cost      = parseFloat(document.getElementById('inv-cost').value) || 0;
  const notes     = document.getElementById('inv-notes').value.trim();
  if (!name) { alert('Please enter an item name.'); return; }

  this.disabled = true; this.textContent = 'Saving…';
  let error;
  if (invEditId) {
    ({ error } = await db.from('inventory').update({ name, category, unit, qty, threshold, cost, notes, updated_at: new Date().toISOString() }).eq('id', invEditId));
  } else {
    ({ error } = await db.from('inventory').insert([{ name, category, unit, qty, threshold, cost, notes }]));
  }
  this.disabled = false; this.textContent = invEditId ? 'Save Changes' : 'Save Item';
  if (error) { alert('Error: ' + error.message); return; }
  document.getElementById('invAddOverlay').classList.remove('open');
  await loadInventory();
});

async function deleteInvItem(id, name) {
  showConfirm('Delete Item', `Remove "${name}" from inventory? This cannot be undone.`, async () => {
    const { error } = await db.from('inventory').delete().eq('id', id);
    if (error) { alert('Error: ' + error.message); return; }
    await loadInventory();
  });
}

document.getElementById('invSearch').addEventListener('input', renderInvGrid);
document.getElementById('invCatFilter').addEventListener('change', renderInvGrid);
document.getElementById('invStatusFilter').addEventListener('change', renderInvGrid);

/* ══════════════════════════════════════════
   SUB-TABS
══════════════════════════════════════════ */
document.querySelectorAll('.inv-subtab').forEach(btn => {
  btn.addEventListener('click', function () {
    document.querySelectorAll('.inv-subtab').forEach(b => b.classList.remove('active'));
    this.classList.add('active');
    const tab = this.dataset.subtab;
    document.getElementById('invSubStock').style.display   = tab === 'stock'   ? '' : 'none';
    document.getElementById('invSubMapping').style.display = tab === 'mapping' ? '' : 'none';
    if (tab === 'mapping') loadMappings();
  });
});

/* ══════════════════════════════════════════
   RECIPE SYSTEM
   DB table: recipes (id, menu_item_name, inventory_id, deduct_qty)
   Falls back to legacy menu_inventory if missing.
══════════════════════════════════════════ */
let mappings    = []; // raw rows (for display name lookups)
let recipeStore = {}; // { "item name (lower)": [{inventory_id, deduct_qty, inv_name, inv_unit}] }

async function loadMappings() {
  document.getElementById('mapList').innerHTML = '<div class="loading-msg"><span class="spin">⏳</span> Loading…</div>';

  let rows = [], source = 'recipes';
  const { data: recipeRows, error: recipeErr } = await db.from('recipes').select('*').order('menu_item_name');
  if (recipeErr && recipeErr.code === '42P01') {
    const { data: legacyRows } = await db.from('menu_inventory').select('*').order('menu_item_name');
    rows = legacyRows || []; source = 'menu_inventory';
  } else if (recipeErr) {
    document.getElementById('mapList').innerHTML = `<div class="loading-msg">⚠️ ${recipeErr.message}</div>`;
    return;
  } else {
    rows = recipeRows || [];
  }

  recipeStore = {};
  rows.forEach(r => {
    const key = (r.menu_item_name || '').toLowerCase().trim();
    if (!recipeStore[key]) recipeStore[key] = [];
    const invItem = invItems.find(x => x.id === r.inventory_id);
    recipeStore[key].push({
      id:           r.id,
      inventory_id: r.inventory_id,
      deduct_qty:   Number(r.deduct_qty),
      inv_name:     invItem ? invItem.name : '⚠ Deleted',
      inv_unit:     invItem ? (invItem.unit || 'pcs') : '',
    });
  });

  mappings = rows;
  renderMappings(source);
}

function renderMappings(source) {
  const el = document.getElementById('mapList');
  if (!Object.keys(recipeStore).length) {
    el.innerHTML = `<div class="map-empty">
      <div style="font-size:32px;margin-bottom:10px;">📋</div>
      <div style="font-weight:700;color:var(--brown);margin-bottom:6px;">No recipes yet</div>
      <div style="font-size:12px;">Click <strong>＋ Add / Edit Recipe</strong> to define which ingredients each menu item uses.<br>
      When an order is marked <strong>Done</strong>, all ingredients deduct automatically.</div>
    </div>`;
    return;
  }

  let cards = '';
  Object.keys(recipeStore).sort().forEach(key => {
    const items       = recipeStore[key];
    const displayName = mappings.find(m => (m.menu_item_name || '').toLowerCase().trim() === key)?.menu_item_name || key;
    const ingredientRows = items.map(it =>
      `<div style="display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid var(--border);">
        <span style="flex:1;font-size:12px;color:var(--brown);">${it.inv_name}</span>
        <span class="map-deduct-badge">−${it.deduct_qty} ${it.inv_unit}</span>
        <button class="act-btn danger" style="font-size:10px;padding:2px 8px;" onclick="deleteRecipeRow('${it.id}','${displayName}')">🗑</button>
      </div>`
    ).join('');
    cards += `
      <div style="background:#fff;border:1.5px solid var(--border);border-radius:12px;padding:14px 16px;margin-bottom:10px;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
          <div style="font-size:14px;font-weight:700;color:var(--brown);">🧾 ${displayName}</div>
          <button class="act-btn primary" style="font-size:10px;padding:4px 12px;" onclick="openRecipeEditor('${displayName.replace(/'/g, "\\'")}')">✏️ Edit Recipe</button>
        </div>
        ${ingredientRows}
      </div>`;
  });
  el.innerHTML = cards + `
    <div style="font-size:11px;color:var(--muted);margin-top:6px;padding:0 4px;">
      💡 Each card is one menu item. A recipe lists all ingredients deducted when that item is ordered.
      ${source === 'menu_inventory' ? '<br>⚠️ Using legacy <code>menu_inventory</code> table. <a href="#" onclick="showRecipeSqlHint();return false;">Migrate to recipes table</a>.' : ''}
    </div>`;
}

function showRecipeSqlHint() {
  alert(`Run this SQL in Supabase to create the recipes table:\n\nCREATE TABLE IF NOT EXISTS recipes (\n  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),\n  menu_item_name text NOT NULL,\n  inventory_id uuid REFERENCES inventory(id) ON DELETE CASCADE,\n  deduct_qty numeric DEFAULT 1,\n  created_at timestamptz DEFAULT now()\n);\nALTER TABLE recipes ENABLE ROW LEVEL SECURITY;\nCREATE POLICY "Public read" ON recipes FOR SELECT USING (true);\nCREATE POLICY "Public write" ON recipes FOR ALL USING (true);\n\nThen go to Inventory → Recipe Manager to set up your recipes.`);
}

/* ── Recipe editor modal ── */
async function openRecipeEditor(menuItemName) {
  if (!invItems.length) { showToast('Load inventory first before editing recipes.', 'warn', 3000); return; }
  document.getElementById('map-menu-name').value = menuItemName || '';
  document.getElementById('mapModalTitle').textContent = menuItemName ? `✏️ Recipe: ${menuItemName}` : '📋 New Recipe';

  db.from('menu_items').select('name').then(({ data }) => {
    if (data) document.getElementById('mapMenuNameList').innerHTML = data.map(m => `<option value="${m.name}"></option>`).join('');
  });

  const currentRecipe = menuItemName ? (recipeStore[(menuItemName || '').toLowerCase().trim()] || []) : [];
  const currentQtyMap = {};
  currentRecipe.forEach(r => { currentQtyMap[r.inventory_id] = r.deduct_qty; });

  const rows = invItems.map(inv => {
    const qty = currentQtyMap[inv.id] || 0;
    return `<div style="display:flex;align-items:center;gap:8px;padding:5px 0;border-bottom:1px solid var(--border);">
      <span style="flex:1;font-size:12px;color:var(--brown);font-weight:${qty > 0 ? '600' : '400'};" id="recipe-lbl-${inv.id}">${inv.name}</span>
      <input type="number" id="recipe-qty-${inv.id}" value="${qty}" min="0" step="0.01"
        style="width:72px;font-size:12px;padding:4px 7px;border:1.5px solid var(--border);border-radius:7px;background:var(--cream);color:var(--brown);"
        oninput="document.getElementById('recipe-lbl-${inv.id}').style.fontWeight=parseFloat(this.value)>0?'700':'400'"/>
      <span style="font-size:10px;color:var(--muted);min-width:32px;">${inv.unit || 'pcs'}</span>
    </div>`;
  }).join('');

  document.getElementById('recipeIngredientRows').innerHTML = rows ||
    '<div style="color:var(--muted);font-size:12px;padding:12px;">No inventory items. Add items in Stock tab first.</div>';
  document.getElementById('mapAddOverlay').classList.add('open');
}

document.getElementById('mapAddBtn').addEventListener('click', () => openRecipeEditor(''));
document.getElementById('mapModalCancel').addEventListener('click', () => document.getElementById('mapAddOverlay').classList.remove('open'));
document.getElementById('mapAddOverlay').addEventListener('click', function (e) { if (e.target === this) this.classList.remove('open'); });

document.getElementById('mapModalSave').addEventListener('click', async function () {
  const menuName = document.getElementById('map-menu-name').value.trim();
  if (!menuName) { showToast('Please enter the menu item name.', 'warn', 3000); return; }

  const newRecipeRows = invItems
    .map(inv => ({ inventory_id: inv.id, deduct_qty: parseFloat(document.getElementById('recipe-qty-' + inv.id)?.value) || 0 }))
    .filter(r => r.deduct_qty > 0);
  if (!newRecipeRows.length) { showToast('Set at least one ingredient quantity > 0.', 'warn', 3000); return; }

  this.disabled = true; this.textContent = 'Saving…';
  const { error: tableCheck } = await db.from('recipes').select('id').limit(1);
  const useTable = (!tableCheck || tableCheck.code !== '42P01') ? 'recipes' : 'menu_inventory';

  await db.from(useTable).delete().ilike('menu_item_name', menuName);
  const inserts = newRecipeRows.map(r => ({ menu_item_name: menuName, inventory_id: r.inventory_id, deduct_qty: r.deduct_qty }));
  const { error: insErr } = await db.from(useTable).insert(inserts);

  this.disabled = false; this.textContent = 'Save Recipe';
  if (insErr) { showToast('Error saving recipe: ' + insErr.message, 'warn', 5000); return; }
  showToast(`✅ Recipe saved for "${menuName}" (${newRecipeRows.length} ingredient${newRecipeRows.length !== 1 ? 's' : ''})`, '', 3000);
  document.getElementById('mapAddOverlay').classList.remove('open');
  await loadMappings();
});

async function deleteRecipeRow(id, menuName) {
  showConfirm('Delete Ingredient', `Remove this ingredient from the recipe for "${menuName}"?`, async () => {
    let { error } = await db.from('recipes').delete().eq('id', id);
    if (error && error.code === '42P01') ({ error } = await db.from('menu_inventory').delete().eq('id', id));
    if (error) { showToast('Error: ' + error.message, 'warn', 4000); return; }
    await loadMappings();
  });
}
async function deleteMapping(id, name) { await deleteRecipeRow(id, name); } // compat alias

/* ══════════════════════════════════════════
   AUTO-DEDUCT INVENTORY WHEN ORDER → DONE
══════════════════════════════════════════ */
const _deductedOrders = new Set();

async function deductInventoryForOrder(order) {
  if (!order || !order.id) return;
  if (_deductedOrders.has(order.id)) return;
  _deductedOrders.add(order.id);

  let items = order.items;
  if (typeof items === 'string') { try { items = JSON.parse(items); } catch (e) { items = []; } }
  if (!Array.isArray(items)) items = [];
  if (!items.length) { console.warn('[deductInventory] No items — skipping.'); return; }

  // Use in-memory recipeStore; fetch from DB if empty (inventory page not yet visited)
  let activeStore = recipeStore;
  if (!Object.keys(activeStore).length) {
    let rows = [];
    const { data: rRows, error: rErr } = await db.from('recipes').select('*');
    if (rErr && rErr.code === '42P01') {
      const { data: legRows } = await db.from('menu_inventory').select('*');
      rows = legRows || [];
    } else if (!rErr) {
      rows = rRows || [];
    }
    rows.forEach(r => {
      const k = (r.menu_item_name || '').toLowerCase().trim();
      if (!activeStore[k]) activeStore[k] = [];
      const exists = activeStore[k].find(x => x.inventory_id === r.inventory_id);
      if (!exists || Number(r.deduct_qty) > exists.deduct_qty) {
        if (exists) exists.deduct_qty = Number(r.deduct_qty);
        else activeStore[k].push({ inventory_id: r.inventory_id, deduct_qty: Number(r.deduct_qty) });
      }
    });
    recipeStore = activeStore;
  }

  if (!Object.keys(activeStore).length) { console.warn('[deductInventory] No recipes — skipping.'); return; }

  // Match ordered items to recipes
  const deductions     = {};
  const unmatchedItems = [];
  items.forEach(orderItem => {
    const itemName = (orderItem.name || '').toLowerCase().trim();
    const itemQty  = Number(orderItem.qty) || 1;
    const recipe   = activeStore[itemName];
    if (recipe && recipe.length) {
      recipe.forEach(r => { deductions[r.inventory_id] = (deductions[r.inventory_id] || 0) + (r.deduct_qty * itemQty); });
    } else {
      unmatchedItems.push(orderItem.name);
    }
  });
  if (unmatchedItems.length) console.warn('[deductInventory] No recipe for:', unmatchedItems.join(', '));
  if (!Object.keys(deductions).length) { console.warn('[deductInventory] Nothing to deduct.'); return; }

  const ids = Object.keys(deductions);
  const { data: currentItems, error: fetchErr } = await db.from('inventory').select('id,qty,name').in('id', ids);
  if (fetchErr || !currentItems) { showToast('⚠️ Could not fetch inventory rows: ' + (fetchErr?.message || 'unknown'), 'error', 5000); return; }

  const warnings = [];
  for (const item of currentItems) {
    const toDeduct = deductions[item.id] || 0;
    const newQty   = Math.max(0, Number(item.qty) - toDeduct);
    const { error: updErr } = await db.from('inventory').update({ qty: newQty, updated_at: new Date().toISOString() }).eq('id', item.id);
    if (updErr) { showToast('⚠️ Could not update inventory for: ' + item.name, 'error', 5000); return; }
    console.log('[deductInventory]', item.name, ':', item.qty, '→', newQty);
    const local = invItems.find(x => x.id === item.id);
    if (local) local.qty = newQty;
    if (newQty === 0) warnings.push('⚠️ ' + item.name + ' is now OUT OF STOCK');
  }

  renderInvStats();
  showToast('✅ Inventory deducted for ' + currentItems.length + ' item(s)', '', 3000);
  if (warnings.length) setTimeout(() => alert(warnings.join('\n')), 300);
}
