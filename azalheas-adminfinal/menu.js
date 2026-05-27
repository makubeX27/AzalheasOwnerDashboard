/* ═══════════════════════════════════════════
   MENU.JS — Menu manager (items, tabs, prices, photos)
═══════════════════════════════════════════ */

let menuItems     = [];
let activeMenuCat = 'all';

document.getElementById('refreshMenu').addEventListener('click', () => { menuItems = []; renderMenuPage(); });

/* ── Fetch & render page ── */
async function renderMenuPage() {
  const mgr = document.getElementById('menuMgr');
  mgr.innerHTML = '<div class="loading-msg">Loading menu...</div>';
  const { data, error } = await db
    .from('menu_items').select('*').order('category').order('sort_order', { ascending: true });
  if (error) { mgr.innerHTML = '<div class="loading-msg">⚠️ Failed to load menu.</div>'; return; }
  menuItems = data || [];
  if (!menuItems.length) { mgr.innerHTML = '<div class="loading-msg">No menu items found.</div>'; return; }
  renderMenuCatBar();
  renderMenuCards();
}

/* ── Category bar ── */
function renderMenuCatBar() {
  const bar  = document.getElementById('menuCatBar');
  const cats = ['all', ...new Set(menuItems.map(i => i.category))];
  bar.innerHTML = cats.map(cat => {
    const realItems = menuItems.filter(i => i.name !== '__placeholder__');
    const count  = cat === 'all' ? realItems.length : realItems.filter(i => i.category === cat).length;
    const icon   = cat === 'all' ? '🧋' : (menuItems.find(i => i.category === cat)?.category_icon || '🧋');
    const label  = cat === 'all' ? 'All Items' : cat;
    const delBtn = cat !== 'all' ? `<button class="mcat-del" data-cat="${cat}" title="Delete tab">✕</button>` : '';
    return `<button class="mcat-btn${activeMenuCat === cat ? ' active' : ''}" data-cat="${cat}">
      ${icon} ${label} <span class="mcat-count">${count}</span>${delBtn}
    </button>`;
  }).join('');

  bar.querySelectorAll('.mcat-btn').forEach(btn => {
    btn.addEventListener('click', function (e) {
      if (e.target.classList.contains('mcat-del')) return;
      activeMenuCat = this.dataset.cat;
      bar.querySelectorAll('.mcat-btn').forEach(b => b.classList.remove('active'));
      this.classList.add('active');
      renderMenuCards();
    });
  });
  bar.querySelectorAll('.mcat-del').forEach(btn => {
    btn.addEventListener('click', e => { e.stopPropagation(); deleteMenuTab(btn.dataset.cat); });
  });
}

/* ── Menu cards ── */
function renderMenuCards() {
  const mgr        = document.getElementById('menuMgr');
  const allVisible = menuItems.filter(i => i.name !== '__placeholder__');
  const filtered   = activeMenuCat === 'all' ? allVisible : allVisible.filter(i => i.category === activeMenuCat);

  if (!filtered.length) {
    mgr.innerHTML = `<div class="empty-state"><div class="ei">🧋</div><p>No items in this category.<br>
      <button class="filter-btn" style="margin-top:10px;" onclick="document.getElementById('addItemBtn').click()">＋ Add First Item</button></p></div>`;
    return;
  }

  mgr.innerHTML = filtered.map(item => `
    <div class="mm-card" id="mmcard-${item.id}">
      <div class="mm-photo-col">
        <div class="mm-thumb-wrap" onclick="triggerUpload('${item.id}')">
          ${item.image_url
            ? `<img class="mm-thumb" src="${item.image_url}" alt="${item.name}" onerror="this.parentElement.innerHTML='<span class=\\'mm-thumb-placeholder\\'>📷</span><div class=\\'mm-thumb-overlay\\'>✏️</div>'">`
            : `<span class="mm-thumb-placeholder">📷</span>`}
          <div class="mm-thumb-overlay">✏️</div>
        </div>
        <div class="mm-upload-label">${item.image_url ? 'Change' : 'Add Photo'}</div>
        <div class="upload-progress" id="uprog-${item.id}"></div>
        <input class="upload-input" type="file" accept="image/*" id="ufile-${item.id}" onchange="uploadPhoto('${item.id}', this)"/>
      </div>
      <div class="mm-info">
        <div class="mm-name">${item.name}</div>
        <div class="mm-cat">${item.category}</div>
      </div>
      <div class="mm-price-col">
        <div class="mm-price-display" id="pdisp-${item.id}">${formatSizes(item.sizes)}</div>
        <button class="edit-price-btn" onclick="togglePriceEditor('${item.id}')">✏️ Edit Prices</button>
        <div class="price-editor" id="peditor-${item.id}">
          ${(item.sizes || []).map((s, i) => `
            <div class="pe-row">
              <span class="pe-label">${s.l}</span>
              <span class="pe-prefix">₱</span>
              <input class="pe-input" type="number" min="0" step="1" value="${s.p}" id="pinput-${item.id}-${i}" data-idx="${i}"/>
            </div>`).join('')}
          <div class="pe-actions">
            <button class="pe-save"   onclick="savePrices('${item.id}')">Save</button>
            <button class="pe-cancel" onclick="togglePriceEditor('${item.id}')">Cancel</button>
          </div>
          <div class="pe-status" id="pestatus-${item.id}"></div>
        </div>
      </div>
      <label class="toggle">
        <input type="checkbox" ${item.available !== false ? 'checked' : ''} data-id="${item.id}"/>
        <span class="slider"></span>
      </label>
      <button class="mm-del-btn" data-id="${item.id}" data-name="${item.name.replace(/"/g, '&quot;')}">🗑 Delete</button>
    </div>`).join('');

  mgr.querySelectorAll('.toggle input').forEach(chk => {
    chk.addEventListener('change', function () { toggleItem(this.dataset.id, this.checked); });
  });
  mgr.querySelectorAll('.mm-del-btn').forEach(btn => {
    btn.addEventListener('click', function () { deleteMenuItem(this.dataset.id, this.dataset.name); });
  });
}

/* ── Price editor ── */
function togglePriceEditor(id) {
  document.getElementById('peditor-' + id).classList.toggle('open');
  const status = document.getElementById('pestatus-' + id);
  if (status) status.textContent = '';
}

async function savePrices(id) {
  const item   = menuItems.find(m => m.id === id);
  if (!item) return;
  const status = document.getElementById('pestatus-' + id);
  status.textContent = 'Saving...';
  status.className   = 'pe-status';

  const newSizes = (item.sizes || []).map((s, i) => {
    const input = document.getElementById(`pinput-${id}-${i}`);
    return { l: s.l, p: input ? Number(input.value) : s.p };
  });

  const { error } = await db.from('menu_items').update({ sizes: newSizes }).eq('id', id);
  if (error) { status.textContent = '⚠️ Failed to save'; status.className = 'pe-status err'; return; }

  item.sizes = newSizes;
  document.getElementById('pdisp-' + id).textContent = formatSizes(newSizes);
  status.textContent = '✓ Saved!';
  status.className   = 'pe-status ok';
  setTimeout(() => {
    document.getElementById('peditor-' + id).classList.remove('open');
    status.textContent = '';
  }, 1500);
}

/* ── Photo upload ── */
function triggerUpload(id) { document.getElementById('ufile-' + id).click(); }

async function uploadPhoto(id, input) {
  const file = input.files[0];
  if (!file) return;
  const prog     = document.getElementById('uprog-' + id);
  prog.textContent = '⏳ Uploading...';
  prog.className   = 'upload-progress loading';

  const ext      = file.name.split('.').pop().toLowerCase();
  const filename = `menu/${id}.${ext}`;

  const { error: upErr } = await db.storage.from('menu-photos').upload(filename, file, { upsert: true, contentType: file.type });
  if (upErr) { prog.textContent = '⚠️ Failed'; prog.className = 'upload-progress err'; return; }

  const { data: urlData } = db.storage.from('menu-photos').getPublicUrl(filename);
  const publicUrl = urlData.publicUrl + '?t=' + Date.now();

  const { error: dbErr } = await db.from('menu_items').update({ image_url: publicUrl }).eq('id', id);
  if (dbErr) { prog.textContent = '⚠️ DB error'; prog.className = 'upload-progress err'; return; }

  const thumbWrap = document.querySelector(`#mmcard-${id} .mm-thumb-wrap`);
  thumbWrap.innerHTML = `<img class="mm-thumb" src="${publicUrl}" alt="photo"><div class="mm-thumb-overlay">✏️</div>`;
  const uploadLabel = document.querySelector(`#mmcard-${id} .mm-upload-label`);
  if (uploadLabel) uploadLabel.textContent = 'Change';
  prog.textContent = '✓ Saved!';
  prog.className   = 'upload-progress ok';
  setTimeout(() => { prog.textContent = ''; prog.className = 'upload-progress'; }, 3000);
}

/* ── Helpers ── */
function formatSizes(sizes) {
  if (!Array.isArray(sizes) || !sizes.length) return '—';
  return sizes.map(s => `${s.l} ₱${s.p}`).join(' / ');
}

async function toggleItem(id, val) {
  const { error } = await db.from('menu_items').update({ available: val }).eq('id', id);
  if (error) { alert('Could not update: ' + error.message); renderMenuPage(); }
}

/* ── Add item modal ── */
const addItemOverlay = document.getElementById('addItemOverlay');

function openAddItemModal(prefillCat) {
  const sel  = document.getElementById('ai-cat');
  const cats = [...new Set(menuItems.map(i => i.category))];
  sel.innerHTML = cats.map(c => {
    const icon = menuItems.find(i => i.category === c)?.category_icon || '🧋';
    return `<option value="${c}" ${c === (prefillCat || activeMenuCat) ? 'selected' : ''}>${icon} ${c}</option>`;
  }).join('');
  document.getElementById('ai-name').value    = '';
  document.getElementById('ai-img').value     = '';
  document.getElementById('ai-avail').checked = true;
  const sizesList = document.getElementById('ai-sizes');
  sizesList.innerHTML = '';
  addSzRow('Regular', '');
  addItemOverlay.classList.add('open');
}

function addSzRow(label = '', price = '') {
  const row       = document.createElement('div');
  row.className   = 'adm-sz-row';
  row.innerHTML   = `
    <input class="adm-inp" placeholder="Label (e.g. Large)" value="${label}" maxlength="30" style="flex:1.4;"/>
    <input class="adm-inp" placeholder="₱ Price" value="${price}" type="number" min="0" step="1" style="flex:1;"/>
    <button class="adm-sz-del" title="Remove">✕</button>`;
  row.querySelector('.adm-sz-del').addEventListener('click', () => {
    if (document.getElementById('ai-sizes').children.length > 1) row.remove();
  });
  document.getElementById('ai-sizes').appendChild(row);
}

document.getElementById('ai-add-sz').addEventListener('click', () => addSzRow());
document.getElementById('addItemBtn').addEventListener('click', () => openAddItemModal());
document.getElementById('ai-cancel').addEventListener('click', () => addItemOverlay.classList.remove('open'));
addItemOverlay.addEventListener('click', e => { if (e.target === addItemOverlay) addItemOverlay.classList.remove('open'); });

document.getElementById('ai-save').addEventListener('click', async () => {
  const name  = document.getElementById('ai-name').value.trim();
  const cat   = document.getElementById('ai-cat').value;
  const img   = document.getElementById('ai-img').value.trim();
  const avail = document.getElementById('ai-avail').checked;
  if (!name) { alert('Please enter an item name.'); return; }

  const sizes = [];
  document.getElementById('ai-sizes').querySelectorAll('.adm-sz-row').forEach(row => {
    const [lblIn, priceIn] = row.querySelectorAll('input');
    const l = lblIn.value.trim();
    const p = parseFloat(priceIn.value);
    if (l && !isNaN(p)) sizes.push({ l, p });
  });
  if (!sizes.length) { alert('Please add at least one size/price.'); return; }

  const catIcon   = menuItems.find(i => i.category === cat)?.category_icon || '🧋';
  const sortOrder = menuItems.filter(i => i.category === cat).length + 1;

  const btn = document.getElementById('ai-save');
  btn.disabled = true; btn.textContent = 'Saving...';
  const { error } = await db.from('menu_items').insert([{
    name, category: cat, category_icon: catIcon,
    sizes, available: avail, image_url: img || null, sort_order: sortOrder,
  }]);
  btn.disabled = false; btn.textContent = 'Save Item';
  if (error) { alert('Error saving item:\n' + error.message); return; }
  addItemOverlay.classList.remove('open');
  activeMenuCat = cat;
  await renderMenuPage();
});

/* ── Delete item ── */
async function deleteMenuItem(id, name) {
  showConfirm('Delete Item', `Remove "${name}" from the menu? This cannot be undone.`, async () => {
    const { error } = await db.from('menu_items').delete().eq('id', id);
    if (error) { alert('Error deleting item:\n' + error.message); return; }
    await renderMenuPage();
  });
}

/* ── Add tab modal ── */
const addTabOverlay = document.getElementById('addTabOverlay');
document.getElementById('addTabBtn').addEventListener('click', () => {
  document.getElementById('at-name').value = '';
  document.getElementById('at-icon').value = '';
  addTabOverlay.classList.add('open');
});
document.getElementById('at-cancel').addEventListener('click', () => addTabOverlay.classList.remove('open'));
addTabOverlay.addEventListener('click', e => { if (e.target === addTabOverlay) addTabOverlay.classList.remove('open'); });

document.getElementById('at-save').addEventListener('click', async () => {
  const tabName = document.getElementById('at-name').value.trim();
  const tabIcon = document.getElementById('at-icon').value.trim() || '🧋';
  if (!tabName) { alert('Please enter a tab name.'); return; }
  const cats = [...new Set(menuItems.map(i => i.category))];
  if (cats.includes(tabName)) { alert('A tab with that name already exists.'); return; }

  const btn = document.getElementById('at-save');
  btn.disabled = true; btn.textContent = 'Creating...';
  const { error } = await db.from('menu_items').insert([{
    name: '__placeholder__', category: tabName, category_icon: tabIcon,
    sizes: [], available: false, sort_order: 0,
  }]);
  btn.disabled = false; btn.textContent = 'Create Tab';
  if (error) { alert('Error creating tab:\n' + error.message); return; }
  addTabOverlay.classList.remove('open');
  activeMenuCat = tabName;
  await renderMenuPage();
});

/* ── Delete tab ── */
async function deleteMenuTab(cat) {
  showConfirm('Delete Tab', `Delete the "${cat}" tab and ALL its items permanently?`, async () => {
    const { error } = await db.from('menu_items').delete().eq('category', cat);
    if (error) { alert('Error deleting tab:\n' + error.message); return; }
    activeMenuCat = 'all';
    await renderMenuPage();
  });
}
