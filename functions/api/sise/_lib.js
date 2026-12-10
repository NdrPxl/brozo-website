// Shared helpers for the SISE games API (Cloudflare Pages Functions). Not a route: it exports no onRequest handler.
// Environment: D1 binding SISE_DB, secret SISE_ADMIN_TOKEN; DEV_SKIP_OWNERSHIP=1 skips the ownerOf check (local dev only).
import { secp256k1, keccak_256 } from './_vendor/noble.js';
import TOKENS from '../../../sise/data/tokens.json';
import SCHEMA from './_schema.js';

export const SISE_NFT = '0x03b9168bf9ae91e13b2a0f94d310903feeccb957';
export const CRONOS_RPC = 'https://evm.cronos.org';
export { TOKENS };

/* ---------- responses ---------- */
const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
export const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...HEADERS, ...extra } });
export const fail = (status, error, message, extra = {}) => json({ error, message, ...extra }, status);

export async function readBody(request, max = 200000) {
  const text = await request.text();
  if (text.length > max) throw Object.assign(new Error('Body too large'), { status: 413, code: 'too_large' });
  try { return JSON.parse(text); } catch { throw Object.assign(new Error('Body is not valid JSON'), { status: 400, code: 'bad_json' }); }
}

/** Wraps a handler so thrown errors become JSON. */
export const handle = (fn) => async (ctx) => {
  try { return await fn(ctx); } catch (e) {
    if (e && e.status) return fail(e.status, e.code || 'error', e.message);
    console.error('sise api error', e && e.stack || e);
    return fail(500, 'server_error', 'Something went wrong on the server.');
  }
};

/* ---------- database ---------- */
let ready = null;
/** Creates the tables if missing (once per isolate). */
export async function db(env) {
  if (!env.SISE_DB) throw Object.assign(new Error('Database not bound (SISE_DB).'), { status: 503, code: 'no_db' });
  if (!ready) {
    const stmts = SCHEMA.split(';').map((s) => s.replace(/--[^\n]*/g, '').trim()).filter(Boolean);
    ready = env.SISE_DB.batch(stmts.map((s) => env.SISE_DB.prepare(s))).catch((e) => { ready = null; throw e; });
  }
  await ready;
  return env.SISE_DB;
}

/* ---------- admin auth ---------- */
export function requireAdmin(request, env) {
  const want = env.SISE_ADMIN_TOKEN;
  if (!want) throw Object.assign(new Error('Admin token not configured.'), { status: 503, code: 'no_admin_token' });
  const got = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const a = new TextEncoder().encode(got), b = new TextEncoder().encode(want);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] || 0) ^ b[i];
  if (diff !== 0) throw Object.assign(new Error('Bad or missing admin token.'), { status: 401, code: 'unauthorized' });
}

/* ---------- time ---------- */
/** ISO string, seconds or ms -> ms (or null). */
export function toMs(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  if (/^\d+$/.test(String(v))) return toMs(Number(v));
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}

/* ---------- crypto ---------- */
const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (h) => {
  const s = h.replace(/^0x/, '');
  if (s.length % 2 || /[^0-9a-f]/i.test(s)) throw new Error('bad hex');
  return Uint8Array.from(s.match(/../g) || [], (b) => parseInt(b, 16));
};

/** Address that signed `message` with EIP-191 personal_sign, lowercase 0x…, or null. */
export function recoverPersonal(message, signature) {
  try {
    const msg = new TextEncoder().encode(message);
    const prefix = new TextEncoder().encode(`\x19Ethereum Signed Message:\n${msg.length}`);
    const all = new Uint8Array(prefix.length + msg.length);
    all.set(prefix); all.set(msg, prefix.length);
    const hash = keccak_256(all);
    const sig = unhex(signature);
    if (sig.length !== 65) return null;
    let v = sig[64];
    if (v >= 27) v -= 27;
    if (v !== 0 && v !== 1) return null;
    const pub = secp256k1.Signature.fromCompact(sig.slice(0, 64)).addRecoveryBit(v).recoverPublicKey(hash).toRawBytes(false);
    return '0x' + hex(keccak_256(pub.slice(1)).slice(-20));
  } catch { return null; }
}

/* ---------- chain ---------- */
async function rpc(method, params) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(CRONOS_RPC, {
      method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    const j = await r.json();
    if (j.error) return { error: j.error };
    return { result: j.result };
  } finally { clearTimeout(t); }
}

/** ownerOf(tokenId) on the SISE contract: lowercase address, or null if the call reverts. Throws on network trouble. */
export async function ownerOf(tokenId) {
  const data = '0x6352211e' + BigInt(tokenId).toString(16).padStart(64, '0');
  const r = await rpc('eth_call', [{ to: SISE_NFT, data }, 'latest']);
  if (r.error) return null;
  if (!r.result || r.result.length < 66) return null;
  return '0x' + r.result.slice(-40).toLowerCase();
}

/* ---------- rows ---------- */
/** ms -> ISO string (the bot and the API use ISO times). */
export const iso = (t) => (t ? new Date(t).toISOString() : null);
/** Minted ids with no owner (burned). */
export const BURNED = new Set([2053]);
export const parse = (s, d = null) => { try { return s == null ? d : JSON.parse(s); } catch { return d; } };
