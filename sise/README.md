# SISE Games (brozo.co/sise)

Site side of the two SISE (Six & Seven) holder games. The rules and the API contract are in the gkk repo:
`gkk/docs/sise-games.md`. The Discord bot (gkk) is the source of truth; it pushes rounds and results here and
pulls fantasy entries from here.

## What's here

| Path | What |
|---|---|
| `sise/index.html` | Landing: hero, the two games, live teasers, wallet connect |
| `sise/challenge.html` | Current round (picks, owners, marketplace links, countdown, "you hold X"), how the draw works, in-browser verifier, past rounds |
| `sise/fantasy.html` | Wallet's SISE with their Coin, pick 5 (distinct coins) + captain, EIP-191 signature, leaderboard, rules, coin prices |
| `sise/assets/` | `sise.css`, small JS modules (`util`, `wallet`, `layout`, `verify`, one per page), `vendor/keccak.js` (noble-hashes), a few 480px webp thumbs, favicon |
| `sise/data/tokens.json` | `{id: Coin trait}` for the 6,000 minted ids, in the order the bot shuffles (same as gkk `data/sise-tokens.json`) |
| `functions/api/sise/` | Pages Functions: the API from the spec (`challenge.js`, `fantasy.js`, `fantasy/entry.js`, `admin/...`), `_lib.js`, `_coins.js` (coin map, keep in sync with gkk `src/sise/coins.js`), `schema.sql`, `_vendor/noble.js` |
| `sise/_shots/` | Local screenshots (git-ignored) |

Everything in `sise/` uses relative paths; only the API is absolute (`/api/sise`, `CONFIG.api` in `assets/js/util.js`).
No framework, no build step. Wallets: EIP-6963 discovery + `window.ethereum` fallback; holdings are read from the public
Cronos RPC through Multicall3, so they show even when the wallet is on another chain. Token images come from IPFS through
wsrv.nl (resized) with fallbacks to ipfs.ebisusbay.com, Pinata, ipfs.io and dweb.link.

The entry POST checks: the message is exactly `SISE Fantasy round <id>\nTeam: <a,b,c,d,e>\nCaptain: <id>\nAddress: <address>`,
the signature recovers the address, the round is open (status `open` and before `locksAt`), 5 distinct minted (not
burned, #2053) tokens, distinct coins (None and 1/1 play as $SISE), and `ownerOf` on Cronos for each token. The
public fantasy GET hides teams until the lock. Live coin prices are fetched server-side (CoinGecko + Dexscreener) and
cached 5 minutes.

`/functions/...` is also served as static files on this Pages project (the output dir is the repo root). Nothing secret
lives there; secrets are only Cloudflare environment variables.

## Local dev

```sh
cd ~/web/brozo-website
npx wrangler pages dev . --d1 SISE_DB=sise-local --port 8790 \
  --persist-to /tmp/sise-wrangler-state \
  --binding SISE_ADMIN_TOKEN=dev-token --binding DEV_SKIP_OWNERSHIP=1
```

No wrangler.toml is needed (and none is committed, so production settings stay in the dashboard). Tables are created
on the first request. `DEV_SKIP_OWNERSHIP=1` skips the `ownerOf` check so a throwaway wallet can enter; **never set it in
Cloudflare**. Seed data through the admin API, e.g.

```sh
curl -X PUT localhost:8790/api/sise/admin/fantasy/round -H 'authorization: Bearer dev-token' \
  -d '{"id":"1","status":"open","opensAt":"2026-12-14T00:00:00Z","locksAt":"2026-12-17T00:00:00Z","closesAt":"2026-12-24T00:00:00Z","prize":{"amount":6700,"symbol":"SISE"}}'
```

Rebuilding the vendored crypto (only if you want newer versions): `npm i @noble/curves @noble/hashes esbuild` in a
scratch folder, then `esbuild entry.js --bundle --format=esm --minify` with `export { secp256k1 } from '@noble/curves/secp256k1'; export { keccak_256 } from '@noble/hashes/sha3';`
(and a keccak-only one for `sise/assets/js/vendor/keccak.js`).

## Cloudflare setup (owner)

1. Create the D1 database: `npx wrangler d1 create sise` (or Dashboard → Storage & Databases → D1).
2. Pages project `brozo-website` → Settings → Bindings → add D1 binding **`SISE_DB`** → `sise` (Production and Preview).
3. Settings → Variables and Secrets → add secret **`SISE_ADMIN_TOKEN`** (a long random string; same value as
   `SISE_ADMIN_TOKEN` in the gkk bot's `.env`, plus `SISE_SITE_API=https://brozo.co/api/sise`).
4. Push the repo (deploys). Optional: `npx wrangler d1 execute sise --remote --file functions/api/sise/schema.sql`
   (the functions also create the tables themselves).
5. Check: `https://brozo.co/sise/` loads, `https://brozo.co/api/sise/challenge` returns `{"current":null,"past":[]}`.

## Moving to sise.lol

- Copy `sise/` to the new site's root (or a subfolder) and `functions/api/sise/` to its `functions/api/sise/`. The
  function imports `../../../sise/data/tokens.json`: adjust that path in `_lib.js` if `sise/` lands elsewhere.
- Bind the same D1 database (or export/import it) and set `SISE_ADMIN_TOKEN` there; point the bot's `SISE_SITE_API` at
  the new domain.
- If the API ends up on another origin, set `CONFIG.api` in `assets/js/util.js` to its full URL (public GETs already send
  `access-control-allow-origin: *`; the entry POST would need CORS preflight handling added).
- Leave a redirect here: `/sise/* https://sise.lol/:splat 301` in `_redirects`.

## Open points

- Marketplace links (Ebisu's Bay, Minted) use the contract address in the URL; check they resolve once live.
- WalletConnect (phone QR) needs a reown projectId; today it's browser/in-app wallets only.
- Starred coin addresses and FoC's price source (spec §4).
