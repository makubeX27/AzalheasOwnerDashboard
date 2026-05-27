/* ═══════════════════════════════════════════
   CONFIG.JS — Supabase client + timezone utils
═══════════════════════════════════════════ */

const PH_TZ        = 'Asia/Manila';          // Philippine Standard Time (UTC+8)
const PH_OFFSET_MS = 8 * 60 * 60 * 1000;    // +08:00 in milliseconds

/** Convert any timestamp to a Date object in PH local time */
function toPHDate(ts) {
  if (ts instanceof Date) return new Date(ts.getTime() + PH_OFFSET_MS);
  const s = String(ts);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return new Date(NaN);
  const utcMs = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  return new Date(utcMs + PH_OFFSET_MS);
}

/** Return today's date string in YYYY-MM-DD (PH time) */
function todayISO() {
  const d   = toPHDate(new Date());
  const y   = d.getUTCFullYear();
  const m   = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/* ── Supabase ── */
const SUPABASE_URL = 'https://qzkzlwpxqvbjrprhrfzl.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF6a3psd3B4cXZianJwcmhyZnpsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkxNDU0NzEsImV4cCI6MjA5NDcyMTQ3MX0.t1ZbAq0bpweFHcF9EsSsqkRwkYzxFamkX19yApnv_WA';
const db = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
