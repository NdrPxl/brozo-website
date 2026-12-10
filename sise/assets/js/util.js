// Small shared helpers for the SISE pages. No dependencies.
export const CONFIG = {
  api: '/api/sise', // Pages Functions on the same domain
  nft: '0x03b9168bf9ae91e13b2a0f94d310903feeccb957',
  siseToken: '0xd66F7B1Bf4Bd1A80ab211b1255D8d5945053fd61',
  cid: 'Qmb9TL9G3q3sgzG6aH8QU9853GMFjTfoPYwPPEaCfFpked',
  explorer: 'https://explorer.cronos.org',
};

/** Image sources for a token, tried in order (resized proxy first, then raw IPFS gateways). */
export function imageSources(id, w = 360) {
  const path = `${CONFIG.cid}/${id}.png`;
  return [
    `https://wsrv.nl/?url=https://ipfs.ebisusbay.com/ipfs/${path}&w=${w}&output=webp`,
    `https://ipfs.ebisusbay.com/ipfs/${path}`,
    `https://gateway.pinata.cloud/ipfs/${path}`,
    `https://ipfs.io/ipfs/${path}`,
    `https://dweb.link/ipfs/${path}`,
  ];
}

/** <img> for a token that walks the gateway list on error. */
export function tokenImg(id, { w = 360, cls = '', alt } = {}) {
  const img = document.createElement('img');
  const srcs = imageSources(id, w);
  let k = 0;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = alt || `SISE #${id}`;
  if (cls) img.className = cls;
  img.addEventListener('error', () => { if (++k < srcs.length) img.src = srcs[k]; });
  img.src = srcs[0];
  return img;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/** Tiny element builder: h('div.card#x', {attrs}, children...) */
export function h(tag, attrs, ...kids) {
  const m = tag.match(/^([a-z0-9]+)?((?:[.#][\w-]+)*)$/i);
  const el = document.createElement((m && m[1]) || 'div');
  if (m && m[2]) for (const p of m[2].match(/[.#][\w-]+/g)) p[0] === '.' ? el.classList.add(p.slice(1)) : (el.id = p.slice(1));
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { kids.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const short = (a) => (a && a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a || '');
export const isAddr = (a) => /^0x[0-9a-fA-F]{40}$/.test(a || '');
export const same = (a, b) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** ISO string, unix seconds or ms -> ms (or null). */
export function toMs(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  if (/^\d+$/.test(String(v))) return toMs(Number(v));
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}
export const fmtDate = (v) => {
  const t = toMs(v);
  return t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
};
export const fmtNum = (n, d = 0) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));
export function fmtPrice(p) {
  if (p == null) return '—';
  const n = Number(p);
  if (n >= 1000) return '$' + fmtNum(n, 0);
  if (n >= 1) return '$' + n.toFixed(2);
  if (n >= 0.01) return '$' + n.toFixed(4);
  return '$' + n.toPrecision(3);
}
export const fmtPct = (x) => (x == null ? '—' : `${x > 0 ? '+' : ''}${Number(x).toFixed(2)}%`);
export const prize = (p) => (p ? `${fmtNum(p.amount)} ${p.symbol ? (p.symbol.startsWith('$') ? p.symbol : '$' + p.symbol) : ''}`.trim() : '—');

/** "2d 04:13:07" until t, or null if passed. */
export function left(t) {
  let s = Math.floor((t - Date.now()) / 1000);
  if (s <= 0) return null;
  const d = Math.floor(s / 86400); s -= d * 86400;
  const hh = String(Math.floor(s / 3600)).padStart(2, '0'); s %= 3600;
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${d ? d + 'd ' : ''}${hh}:${mm}:${ss}`;
}
/** Elements with data-until="<ms>" tick every second; data-done is shown when the time passes. */
export function startCountdowns() {
  const tick = () => {
    for (const el of $$('[data-until]')) {
      const l = left(Number(el.dataset.until));
      el.textContent = l || el.dataset.done || 'now';
    }
  };
  tick();
  if (!startCountdowns.t) startCountdowns.t = setInterval(tick, 1000);
}

export async function api(path, opts = {}) {
  const r = await fetch(CONFIG.api + path, { headers: { accept: 'application/json', ...(opts.body ? { 'content-type': 'application/json' } : {}) }, ...opts });
  let j = null;
  try { j = await r.json(); } catch { /* not json */ }
  if (!r.ok) throw Object.assign(new Error((j && j.message) || `Request failed (${r.status})`), { status: r.status, data: j });
  return j;
}

let tokensP = null;
/** {id: coinTrait} for every minted SISE (data/tokens.json, relative to the page). */
export const loadTokens = () => (tokensP ||= fetch(new URL('data/tokens.json', document.baseURI)).then((r) => r.json()));

/** Coin trait -> the coin it plays as (None and 1/1 play as $SISE). Mirrors functions/api/sise/_coins.js. */
export const coinKey = (t) => (t === 'None' || t === '1/1' ? 'SISE' : t);
export const coinName = (t, coins) => (coins && coins[t] && coins[t].label) || (t === 'None' ? '$SISE (no coin)' : t === 'SISE' ? '$SISE' : t);

export const market = (id) => ({
  ebisu: `https://app.ebisusbay.com/collection/cronos/${CONFIG.nft}/${id}`,
  minted: `https://minted.network/collections/cronos/${CONFIG.nft}/${id}`,
});
export const explorer = {
  addr: (a) => `${CONFIG.explorer}/address/${a}`,
  tx: (t) => `${CONFIG.explorer}/tx/${t}`,
  block: (b) => `${CONFIG.explorer}/block/${b}`,
};
