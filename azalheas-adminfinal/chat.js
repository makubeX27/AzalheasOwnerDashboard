/* ═══════════════════════════════════════════
   CHAT.JS — Admin chat panel
═══════════════════════════════════════════ */

let adminChatOrderId = null;
let adminChatMsgs    = [];
let adminChatSub     = null;
const chatUnread     = {}; // unread count per order_id

/* ── Wire up controls ── */
document.getElementById('adminChatClose').addEventListener('click', closeAdminChat);
document.getElementById('adminChatOverlay').addEventListener('click', e => {
  if (e.target === document.getElementById('adminChatOverlay')) closeAdminChat();
});
document.getElementById('adminChatSend').addEventListener('click', sendAdminChat);
document.getElementById('adminChatInput').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAdminChat(); }
});

/* ── Open / Close ── */
async function openAdminChat(orderId, customerName, orderNum) {
  adminChatOrderId = orderId;
  document.getElementById('adminChatName').textContent = customerName || 'Customer';
  document.getElementById('adminChatSub').textContent  = 'Order AZ-' + (orderNum || orderId.slice(0, 6).toUpperCase());
  document.getElementById('adminChatOverlay').classList.add('open');
  document.getElementById('adminChatInput').focus();
  chatUnread[orderId] = 0;
  updateChatBadge(orderId);
  await loadAdminChatMsgs();
  subscribeAdminChat();
}

function closeAdminChat() {
  document.getElementById('adminChatOverlay').classList.remove('open');
  if (adminChatSub) { adminChatSub.unsubscribe(); adminChatSub = null; }
  adminChatOrderId = null;
}

/* ── Render messages ── */
function fmtAdminChatTime(ts) {
  const d = toPHDate(ts);
  let hr   = d.getUTCHours();
  const min  = String(d.getUTCMinutes()).padStart(2, '0');
  const ampm = hr >= 12 ? 'PM' : 'AM';
  hr = hr % 12 || 12;
  return `${hr}:${min} ${ampm}`;
}

function renderAdminChatMsgs() {
  const el = document.getElementById('adminChatMessages');
  if (!adminChatMsgs.length) {
    el.innerHTML = '<div class="acp-empty">No messages yet. The customer can message you from their order tracker.</div>';
    return;
  }
  el.innerHTML = adminChatMsgs.map(m => {
    const isShop = m.sender === 'shop';
    return `<div class="acp-bubble ${isShop ? 'shop' : 'customer'}">
      <div class="acp-bubble-sender">${isShop ? "☕ Azalhea's" : '👤 ' + (m.sender_name || 'Customer')}</div>
      ${m.message}
      <div class="acp-bubble-time">${fmtAdminChatTime(m.created_at)}</div>
    </div>`;
  }).join('');
  el.scrollTop = el.scrollHeight;
}

async function loadAdminChatMsgs() {
  const { data, error } = await db
    .from('order_messages').select('*')
    .eq('order_id', adminChatOrderId)
    .order('created_at', { ascending: true });
  if (error) { console.error('[admin chat load]', error); return; }
  adminChatMsgs = data || [];
  renderAdminChatMsgs();
}

/* ── Realtime subscription ── */
function subscribeAdminChat() {
  if (adminChatSub) adminChatSub.unsubscribe();
  adminChatSub = db.channel('admin-chat-' + adminChatOrderId)
    .on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'order_messages',
      filter: `order_id=eq.${adminChatOrderId}`,
    }, payload => {
      adminChatMsgs.push(payload.new);
      renderAdminChatMsgs();
    })
    .subscribe();
}

/* ── Send ── */
async function sendAdminChat() {
  const input = document.getElementById('adminChatInput');
  const msg   = input.value.trim();
  if (!msg || !adminChatOrderId) return;
  const btn = document.getElementById('adminChatSend');
  btn.disabled = true;
  input.value  = '';
  const { error } = await db.from('order_messages').insert([{
    order_id: adminChatOrderId,
    sender:   'shop',
    message:  msg,
  }]);
  btn.disabled = false;
  if (error) { console.error('[admin chat send]', error); input.value = msg; }
}

/* ── Badge helpers ── */
function updateChatBadge(orderId) {
  const badge = document.getElementById('chatbadge-' + orderId);
  if (!badge) return;
  const count = chatUnread[orderId] || 0;
  if (count > 0) { badge.style.display = 'inline-block'; badge.textContent = count; }
  else           { badge.style.display = 'none'; }
}

/* ── Global listener (badge counts across all orders) ── */
function startGlobalChatListener() {
  db.channel('admin-chat-global')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_messages' }, payload => {
      const msg = payload.new;
      if (msg.sender !== 'customer') return;
      const isCurrentlyOpen =
        adminChatOrderId === msg.order_id &&
        document.getElementById('adminChatOverlay').classList.contains('open');
      if (!isCurrentlyOpen) {
        chatUnread[msg.order_id] = (chatUnread[msg.order_id] || 0) + 1;
        updateChatBadge(msg.order_id);
        playOrderChime();
      }
    })
    .subscribe();
}

startGlobalChatListener();
