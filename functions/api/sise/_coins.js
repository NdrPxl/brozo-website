// SISE Fantasy coin map: Coin trait -> the coin it plays as. Mirrors docs/sise-games.md in the gkk repo
// (and gkk src/sise/coins.js); keep the two in sync. Starred addresses in the spec are still to be confirmed by the owner.
// `key` is what "distinct coins" compares: None and 1/1 play as $SISE, so they clash with a SISE-coin token.
export const SISE_TOKEN = '0xd66F7B1Bf4Bd1A80ab211b1255D8d5945053fd61';

export const COINS = {
  BTC: { label: 'BTC', cg: 'bitcoin' },
  ETH: { label: 'ETH', cg: 'ethereum' },
  SOL: { label: 'SOL', cg: 'solana' },
  XRP: { label: 'XRP', cg: 'ripple' },
  CRO: { label: 'CRO', cg: 'crypto-com-chain' },
  DOGE: { label: 'DOGE', cg: 'dogecoin' },
  XMR: { label: 'XMR', cg: 'monero' },
  SISE: { label: '$SISE', token: SISE_TOKEN },
  None: { label: '$SISE (no coin)', token: SISE_TOKEN, key: 'SISE' },
  '1/1': { label: '$SISE (1/1)', token: SISE_TOKEN, key: 'SISE' },
  ULTI: { label: 'ULTI', token: '0x074fa42e34c503ba83A6913D275A2fCe5F94F1d5' },
  ULTIA: { label: 'ULTIA', token: '0xD80434fE1234Ed9c5dff5fe92BA26fF283ff30f1' },
  ULTON: { label: 'ULTON', token: '0x7ebfd1B08e1D7413D6D8fe6C3EEF28945Ce776ef' },
  '4CDBFF': { label: '4CDBFF', token: '0x70203B9E0870719210DF4Fea22Cb68c2F51B9a61' },
  'CRO BIG BRO': { label: 'BRO', token: '0xC9D170a27bbaFe3c48463311aC558AE3e9718ddB' },
  'BURN IT': { label: 'PyroSTR', token: '0x3D0B01f214F8d2a01d9079344c031D8901b60406' },
  OBS: { label: 'Obsidian', token: '0x0AEBa21655185583367f19D0C882dfc654C6Dd54' },
  ULTARD: { label: 'ULTD', token: '0xf031f712Ce2829BA88cF38726564E36921a44CF4' },
  RACECAT: { label: 'RACECAT', token: '0x7B1cb0fCEF1f26D1a8Eb5c0B93ceccff04121789' },
  CROJAK: { label: 'CROJAK', token: '0xD066455ee8855aAF285824844138C89B7D899b9D' },
  PACK: { label: 'PACK', token: '0x0d0b4a6FC6e7f5635C2FF38dE75AF2e96D6D6804' },
  ULTCAT: { label: 'Ultra Cat', token: '0xBF19931EBF1bc9fb85820aa8f6Ba29030A9b9A27' },
  FoC: { label: 'FoC', note: 'no price yet: scores 0' },
};

/** The "distinct coins" key for a Coin trait value. */
export const coinKey = (trait) => (COINS[trait] && COINS[trait].key) || trait;

async function getJson(url, ms = 6000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible)' } });
    return r.ok ? await r.json() : null;
  } catch { return null; } finally { clearTimeout(t); }
}

/** Live USD prices per Coin trait ({trait: number}), cached 5 minutes in the Cache API. Missing ones are left out. */
export async function livePrices(ctx) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request('https://sise-cache.internal/prices-v2');
  if (cache) {
    const hit = await cache.match(key);
    if (hit) return hit.json();
  }
  const out = {};
  const cgIds = [...new Set(Object.values(COINS).map((c) => c.cg).filter(Boolean))];
  const tokens = [...new Set(Object.values(COINS).map((c) => c.token).filter(Boolean))];
  const [cg, dex] = await Promise.all([
    getJson(`https://api.coingecko.com/api/v3/simple/price?ids=${cgIds.join(',')}&vs_currencies=usd`),
    getJson(`https://api.dexscreener.com/tokens/v1/cronos/${tokens.join(',')}`),
  ]);
  if (!cg) console.log('sise prices: coingecko unavailable');
  if (!dex) console.log('sise prices: dexscreener unavailable');
  const best = {};
  for (const p of Array.isArray(dex) ? dex : []) {
    const a = (p.baseToken && p.baseToken.address || '').toLowerCase();
    const liq = (p.liquidity && p.liquidity.usd) || 0;
    if (!a || !p.priceUsd) continue;
    if (!best[a] || liq > best[a].liq) best[a] = { liq, price: Number(p.priceUsd) };
  }
  for (const [trait, c] of Object.entries(COINS)) {
    if (c.cg && cg && cg[c.cg] && cg[c.cg].usd != null) out[trait] = cg[c.cg].usd;
    if (c.token && best[c.token.toLowerCase()]) out[trait] = best[c.token.toLowerCase()].price;
  }
  if (cache && Object.keys(out).length) {
    const full = cg && dex; // keep a partial result only briefly
    const res = new Response(JSON.stringify(out), { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${full ? 300 : 60}` } });
    const p = cache.put(key, res);
    if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p;
  }
  return out;
}
