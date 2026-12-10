// Recomputes a SISE Challenge round in the browser, with the exact steps of the gkk bot (src/sise/random.js):
//   pick seed = keccak256(abi.encodePacked(bytes32 pickBlockHash, string "sise-challenge", uint256 roundId))
//   draw seed = keccak256(abi.encodePacked(bytes32 drawBlockHash, uint256 roundId))
//   shuffle:  s1 = keccak256(seed), s(k+1) = keccak256(s(k)); Fisher-Yates from the front over the minted ids
//             (data/tokens.json order); for i = 0.., m = len - i, take the next s as x, reject while
//             x >= floor(2^256 / m) * m, swap i with i + x mod m.
//   picks = shuffled order, skipping excluded / zero / dead / burned owners; winner = tickets[drawSeed mod tickets].
import { keccak_256 } from './vendor/keccak.js';

const TWO_256 = 1n << 256n;
const unhex = (h) => Uint8Array.from((h.replace(/^0x/, '').match(/../g) || []), (b) => parseInt(b, 16));
const toHex = (u8) => '0x' + Array.from(u8, (b) => b.toString(16).padStart(2, '0')).join('');
const u256 = (n) => unhex(BigInt(n).toString(16).padStart(64, '0'));
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

export const pickSeed = (hash, roundId) => toHex(keccak_256(cat(unhex(hash), new TextEncoder().encode('sise-challenge'), u256(roundId))));
export const drawSeed = (hash, roundId) => toHex(keccak_256(cat(unhex(hash), u256(roundId))));

/** First `k` items of the seeded shuffle of `ids`. */
export function shuffleHead(ids, seed, k) {
  const a = ids.slice();
  let state = unhex(seed);
  const next = () => { state = keccak_256(state); return BigInt(toHex(state)); };
  const n = Math.min(k, a.length);
  for (let i = 0; i < n; i++) {
    const M = BigInt(a.length - i), limit = (TWO_256 / M) * M;
    let x; do { x = next(); } while (x >= limit);
    const j = i + Number(x % M);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

/**
 * Checks a round. `ids` = minted ids in tokens.json order. Returns
 * { pick: {seed, order, ok, skipped} | null, draw: {seed, index, ticket, ok} | null }.
 */
export function verifyRound(r, ids) {
  const out = { pick: null, draw: null };
  const picks = (r.picks || []).map((p) => Number(p.id ?? p));
  if (r.pickBlockHash && /^\d+$/.test(String(r.id))) {
    const seed = pickSeed(r.pickBlockHash, r.id);
    // walk the shuffle until every pick is found (picks must appear in this order; anything between them was skipped)
    const order = shuffleHead(ids, seed, Math.min(ids.length, Math.max(50, picks.length * 20)));
    let k = 0; const skipped = [];
    for (const id of order) {
      if (k >= picks.length) break;
      if (id === picks[k]) k++; else skipped.push(id);
    }
    out.pick = { seed, order: order.slice(0, picks.length + skipped.length), ok: picks.length > 0 && k === picks.length, skipped };
  }
  if (r.drawBlockHash && /^\d+$/.test(String(r.id))) {
    const seed = drawSeed(r.drawBlockHash, r.id);
    const t = r.tickets || [];
    const index = t.length ? Number(BigInt(seed) % BigInt(t.length)) : null;
    const ticket = index == null ? null : t[index];
    const w = r.winner;
    const ok = ticket ? !!w && Number(w.tokenId) === Number(ticket.tokenId) && String(w.address).toLowerCase() === String(ticket.owner).toLowerCase() : !w;
    out.draw = { seed, index, ticket, ok };
  }
  return out;
}
