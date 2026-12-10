// GET  /api/sise/fantasy/entry?address=0x…  -> { round, entry|null } for the open round (or ?roundId=)
// POST /api/sise/fantasy/entry  { roundId, address, tokens:[5 ids], captain, message, signature } -> { ok, entry }
// The message must be exactly:
//   SISE Fantasy round <roundId>\nTeam: <id,id,id,id,id>\nCaptain: <id>\nAddress: <address>
// signed with EIP-191 personal_sign by <address>. One entry per wallet per round, replaced on resubmit until the lock.
import { db, json, fail, handle, parse, iso, readBody, recoverPersonal, ownerOf, TOKENS, BURNED } from '../_lib.js';
import { coinKey, COINS } from '../_coins.js';
import { currentRound, isOpen } from '../fantasy.js';

const ADDR = /^0x[0-9a-fA-F]{40}$/;

export const entryMessage = (roundId, tokens, captain, address) =>
  `SISE Fantasy round ${roundId}\nTeam: ${tokens.join(',')}\nCaptain: ${captain}\nAddress: ${address}`;

async function findRound(d, roundId) {
  if (roundId != null && roundId !== '') return d.prepare('SELECT * FROM fantasy_rounds WHERE id = ?').bind(String(roundId)).first();
  return currentRound(d);
}

const entryOut = (e) => e && {
  roundId: e.round_id, address: e.address, tokens: parse(e.tokens, []), captain: e.captain,
  score: e.score, slots: parse(e.slots, null), createdAt: iso(e.created_at), updatedAt: iso(e.updated_at),
};

export const onRequestGet = handle(async ({ request, env }) => {
  const url = new URL(request.url);
  const address = (url.searchParams.get('address') || '').trim();
  if (!ADDR.test(address)) return fail(400, 'bad_address', 'Pass ?address=0x… (a 40-hex-digit wallet address).');
  const d = await db(env);
  const row = await findRound(d, url.searchParams.get('roundId'));
  if (!row) return json({ round: null, entry: null });
  const e = await d.prepare('SELECT * FROM fantasy_entries WHERE round_id = ? AND address = ?').bind(String(row.id), address.toLowerCase()).first();
  return json({ round: { id: parse(row.data, {}).id ?? row.id, status: isOpen(row) ? 'open' : (row.status === 'open' ? 'locked' : row.status) }, entry: entryOut(e) });
});

export const onRequestPost = handle(async ({ request, env }) => {
  const b = await readBody(request, 8000);
  const { roundId, address, captain, message, signature } = b || {};
  const tokens = Array.isArray(b && b.tokens) ? b.tokens.map(Number) : null;

  if (roundId == null || roundId === '') return fail(400, 'bad_round', 'roundId is missing.');
  if (typeof address !== 'string' || !ADDR.test(address)) return fail(400, 'bad_address', 'address must be a 0x… wallet address.');
  if (!tokens || tokens.length !== 5 || tokens.some((t) => !Number.isInteger(t) || t < 0)) return fail(400, 'bad_team', 'Pick exactly 5 SISE (token ids).');
  if (new Set(tokens).size !== 5) return fail(400, 'duplicate_token', 'The same SISE is in the team twice.');
  if (!tokens.includes(Number(captain))) return fail(400, 'bad_captain', 'The captain must be one of the 5 picks.');
  const unknown = tokens.filter((t) => !(String(t) in TOKENS) || BURNED.has(t));
  if (unknown.length) return fail(400, 'unknown_token', `Not a playable SISE (unminted or burned): #${unknown.join(', #')}.`, { tokens: unknown });

  // distinct coins (None and 1/1 play as $SISE, so they clash with a SISE-coin token)
  const seen = {};
  for (const t of tokens) {
    const k = coinKey(TOKENS[t]);
    if (seen[k] != null) {
      const label = (COINS[k] || COINS[TOKENS[t]] || {}).label || k;
      return fail(400, 'duplicate_coin', `#${seen[k]} and #${t} both play ${label}. Every pick needs a different coin.`, { tokens: [seen[k], t] });
    }
    seen[k] = t;
  }

  if (typeof message !== 'string' || typeof signature !== 'string') return fail(400, 'no_signature', 'message and signature are required.');
  const expected = entryMessage(roundId, tokens, Number(captain), address);
  if (message !== expected) return fail(400, 'bad_message', 'The signed message does not match the team. Sign again from the page.', { expected });
  const signer = recoverPersonal(message, signature);
  if (!signer) return fail(400, 'bad_signature', 'The signature could not be read.');
  if (signer !== address.toLowerCase()) return fail(401, 'wrong_signer', `The signature is from ${signer}, not ${address}.`);

  const d = await db(env);
  const row = await d.prepare('SELECT * FROM fantasy_rounds WHERE id = ?').bind(String(roundId)).first();
  if (!row) return fail(404, 'no_round', `Round ${roundId} does not exist.`);
  if (!isOpen(row)) return fail(409, 'round_closed', `Round ${roundId} is not open for entries (lineups are locked).`);

  if (env.DEV_SKIP_OWNERSHIP !== '1') {
    let owners;
    try { owners = await Promise.all(tokens.map((t) => ownerOf(t))); } catch {
      return fail(502, 'rpc_down', 'Could not reach the Cronos RPC to check ownership. Try again in a minute.');
    }
    const notMine = tokens.filter((t, i) => owners[i] !== address.toLowerCase());
    if (notMine.length) {
      return fail(403, 'not_owner', `This wallet does not hold SISE #${notMine.join(', #')} right now.`, { tokens: notMine });
    }
  }

  const now = Date.now();
  const addr = address.toLowerCase();
  await d.prepare(
    `INSERT INTO fantasy_entries (round_id, address, tokens, captain, message, signature, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
     ON CONFLICT (round_id, address) DO UPDATE SET tokens = ?3, captain = ?4, message = ?5, signature = ?6, updated_at = ?7`,
  ).bind(String(row.id), addr, JSON.stringify(tokens), Number(captain), message, signature, now).run();
  const e = await d.prepare('SELECT * FROM fantasy_entries WHERE round_id = ? AND address = ?').bind(String(row.id), addr).first();
  return json({ ok: true, entry: entryOut(e) });
});
