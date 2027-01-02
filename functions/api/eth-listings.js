// Cloudflare Pages Function — live OpenSea listings for the Ethereum collections on the rarity page.
// Holds the OpenSea key server-side (set OPENSEA_API_KEY in the Pages project's env vars / secrets),
// so the public page never sees it. Returns the cheapest live ETH/WETH listing per token:
//   GET /api/eth-listings?slug=<opensea-collection-slug>  ->  { listings: { "<tokenId>": <priceEth> }, pages }
export async function onRequest(context) {
  const { request, env } = context;
  const slug = (new URL(request.url).searchParams.get('slug') || '').replace(/[^a-z0-9-]/gi, '');
  if (!slug) return json({ error: 'missing slug' }, 400);
  const key = env.OPENSEA_API_KEY;
  if (!key) return json({ error: 'listings not configured' }, 503);

  const out = {};
  let next = '', pages = 0;
  try {
    do {
      const u = `https://api.opensea.io/api/v2/listings/collection/${slug}/best?limit=100${next ? `&next=${encodeURIComponent(next)}` : ''}`;
      const r = await fetch(u, { headers: { 'x-api-key': key, accept: 'application/json' } });
      if (!r.ok) return pages ? finish(out, pages) : json({ error: `opensea ${r.status}` }, 502);
      const j = await r.json();
      for (const l of j.listings || []) {
        const off = l.protocol_data?.parameters?.offer?.[0];
        const id = off?.identifierOrCriteria;
        const cur = l.price?.current;
        if (!id || !cur) continue;
        if (cur.currency !== 'ETH' && cur.currency !== 'WETH') continue;   // skip odd-currency listings
        const p = Number(cur.value) / 10 ** (cur.decimals ?? 18);
        if (p > 0 && (out[id] == null || p < out[id])) out[id] = p;
      }
      next = j.next || '';
    } while (next && ++pages < 30);
  } catch (e) {
    if (!pages) return json({ error: String(e && e.message || e) }, 502);
  }
  return finish(out, pages);
}

const finish = (listings, pages) => json({ listings, pages }, 200, 60);
function json(obj, status = 200, cache = 0) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      'content-type': 'application/json',
      'access-control-allow-origin': '*',
      'cache-control': cache ? `public, max-age=${cache}` : 'no-store',
    },
  });
}
