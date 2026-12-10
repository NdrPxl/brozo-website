// Browser wallet + Cronos reads. EIP-6963 discovery with a window.ethereum fallback; reads go to the public Cronos RPC,
// batched through Multicall3, so holdings show even if the wallet sits on another chain.
import { CONFIG } from './util.js';

export const CRONOS = {
  chainId: '0x19', // 25
  chainName: 'Cronos',
  nativeCurrency: { name: 'Cronos', symbol: 'CRO', decimals: 18 },
  rpcUrls: ['https://evm.cronos.org'],
  blockExplorerUrls: ['https://explorer.cronos.org'],
};
const RPC = CRONOS.rpcUrls[0];
const MULTICALL3 = '0xcA11bde05977b3631167028862bE2a173976CA11';
const LS_KEY = 'sise.wallet.rdns';

/* ---------- discovery ---------- */
const providers = new Map(); // rdns -> {info, provider}
window.addEventListener('eip6963:announceProvider', (e) => {
  const d = e.detail;
  if (d && d.info && d.provider) providers.set(d.info.rdns || d.info.uuid, d);
});
window.dispatchEvent(new Event('eip6963:requestProvider'));

/** Known wallets: EIP-6963 ones, else the injected window.ethereum. */
export function listWallets() {
  const list = [...providers.values()];
  if (!list.length && window.ethereum) list.push({ info: { name: 'Browser wallet', rdns: 'injected', icon: '' }, provider: window.ethereum });
  return list;
}

/* ---------- state ---------- */
const state = { address: null, provider: null, info: null };
const subs = new Set();
export const account = () => state.address;
export const onAccount = (fn) => { subs.add(fn); return () => subs.delete(fn); };
const emit = () => subs.forEach((fn) => { try { fn(state.address); } catch (e) { console.error(e); } });

function attach(w) {
  state.provider = w.provider; state.info = w.info;
  if (w.provider.on && !w.provider.__siseHooked) {
    w.provider.__siseHooked = true;
    w.provider.on('accountsChanged', (accs) => {
      if (state.provider !== w.provider) return;
      state.address = accs && accs[0] ? accs[0] : null;
      if (!state.address) { try { localStorage.removeItem(LS_KEY); } catch { /* storage off */ } }
      emit();
    });
  }
}

/** Ask the wallet for accounts, then for Cronos. Returns the address. */
export async function connect(w) {
  attach(w);
  const accs = await w.provider.request({ method: 'eth_requestAccounts' });
  state.address = accs && accs[0] ? accs[0] : null;
  try { localStorage.setItem(LS_KEY, w.info.rdns || 'injected'); } catch { /* storage off */ }
  emit();
  ensureCronos().catch(() => { /* reading and signing work on any chain */ });
  return state.address;
}

export function disconnect() {
  state.address = null; state.provider = null; state.info = null;
  try { localStorage.removeItem(LS_KEY); } catch { /* storage off */ }
  emit();
}

/** Silent reconnect for a returning visitor (no popup: eth_accounts only). */
export async function restore() {
  let rdns = null;
  try { rdns = localStorage.getItem(LS_KEY); } catch { /* storage off */ }
  if (!rdns) return null;
  await new Promise((r) => setTimeout(r, 120)); // let EIP-6963 announcements land
  const w = listWallets().find((x) => (x.info.rdns || 'injected') === rdns) || listWallets()[0];
  if (!w) return null;
  try {
    const accs = await w.provider.request({ method: 'eth_accounts' });
    if (accs && accs[0]) { attach(w); state.address = accs[0]; emit(); }
  } catch { /* wallet locked */ }
  return state.address;
}

/** Switch the wallet to Cronos, adding the network if the wallet does not know it. */
export async function ensureCronos() {
  const p = state.provider;
  if (!p) return false;
  const cur = await p.request({ method: 'eth_chainId' }).catch(() => null);
  if (cur && parseInt(cur, 16) === 25) return true;
  try {
    await p.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: CRONOS.chainId }] });
  } catch (e) {
    if (e && (e.code === 4902 || (e.data && e.data.originalError && e.data.originalError.code === 4902) || /unrecognized|not added|unknown chain/i.test(e.message || ''))) {
      await p.request({ method: 'wallet_addEthereumChain', params: [CRONOS] });
    } else throw e;
  }
  return true;
}

/** EIP-191 personal_sign of a UTF-8 message by the connected account. */
export async function personalSign(message) {
  if (!state.provider || !state.address) throw new Error('Connect a wallet first.');
  const hexMsg = '0x' + Array.from(new TextEncoder().encode(message), (b) => b.toString(16).padStart(2, '0')).join('');
  return state.provider.request({ method: 'personal_sign', params: [hexMsg, state.address] });
}

/* ---------- reads (public RPC) ---------- */
let rpcId = 0;
async function rpc(method, params) {
  const r = await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcId, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message || 'RPC error');
  return j.result;
}
const word = (x) => BigInt(x).toString(16).padStart(64, '0');
const addrWord = (a) => a.toLowerCase().replace(/^0x/, '').padStart(64, '0');

/** Multicall3.aggregate3 with allowFailure=true: [{target, data}] -> [{ok, data}] */
async function multicall(calls) {
  const n = calls.length;
  const bodies = calls.map((c) => {
    const d = c.data.replace(/^0x/, '');
    const len = d.length / 2;
    const padded = d.padEnd(Math.ceil(len / 32) * 64, '0');
    return addrWord(c.target) + word(1) + word(96) + word(len) + padded;
  });
  let head = '', tail = '', off = 32 * n;
  for (const b of bodies) { head += word(off); tail += b; off += b.length / 2; }
  const data = '0x82ad56cb' + word(32) + word(n) + head + tail;
  const res = (await rpc('eth_call', [{ to: MULTICALL3, data }, 'latest'])).replace(/^0x/, '');
  const at = (byte) => parseInt(res.slice(byte * 2, byte * 2 + 64), 16);
  const base = at(0); // offset of the array
  const count = at(base);
  const out = [];
  for (let i = 0; i < count; i++) {
    const el = base + 32 + at(base + 32 + 32 * i);
    const ok = at(el) === 1;
    const bOff = el + at(el + 32);
    const bLen = at(bOff);
    out.push({ ok, data: '0x' + res.slice((bOff + 32) * 2, (bOff + 32 + bLen) * 2) });
  }
  return out;
}
async function chunked(calls, size = 150) {
  const out = [];
  for (let i = 0; i < calls.length; i += size) out.push(...(await multicall(calls.slice(i, i + size))));
  return out;
}

/** SISE token ids held by `address` (balanceOf + tokenOfOwnerByIndex). */
export async function holdings(address) {
  const bal = parseInt(await rpc('eth_call', [{ to: CONFIG.nft, data: '0x70a08231' + addrWord(address) }, 'latest']), 16) || 0;
  if (!bal) return [];
  const calls = Array.from({ length: bal }, (_, i) => ({ target: CONFIG.nft, data: '0x2f745c59' + addrWord(address) + word(i) }));
  const res = await chunked(calls);
  return res.filter((r) => r.ok && r.data.length >= 66).map((r) => parseInt(r.data.slice(2, 66), 16)).sort((a, b) => a - b);
}

/** {id: owner|null} for the given token ids (ownerOf). */
export async function ownersOf(ids) {
  const res = await chunked(ids.map((id) => ({ target: CONFIG.nft, data: '0x6352211e' + word(id) })));
  const out = {};
  ids.forEach((id, i) => { const r = res[i]; out[id] = r && r.ok && r.data.length >= 66 ? '0x' + r.data.slice(26, 66) : null; });
  return out;
}
