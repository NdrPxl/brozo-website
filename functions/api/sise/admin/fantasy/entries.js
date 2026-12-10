// GET /api/sise/admin/fantasy/entries?roundId=  (Authorization: Bearer SISE_ADMIN_TOKEN) -> { roundId, entries: [...] }
// Entries include the signed message and signature so the bot can re-verify them.
import { db, json, fail, handle, parse, iso, requireAdmin } from '../../_lib.js';

export const onRequestGet = handle(async ({ request, env }) => {
  requireAdmin(request, env);
  const roundId = new URL(request.url).searchParams.get('roundId');
  if (!roundId) return fail(400, 'bad_round', 'Pass ?roundId=.');
  const d = await db(env);
  const res = await d.prepare('SELECT * FROM fantasy_entries WHERE round_id = ? ORDER BY created_at ASC').bind(roundId).all();
  const entries = (res.results || []).map((e) => ({
    address: e.address, tokens: parse(e.tokens, []), captain: e.captain, message: e.message, signature: e.signature,
    score: e.score, slots: parse(e.slots, null), createdAt: iso(e.created_at), savedAt: iso(e.updated_at),
  }));
  return json({ roundId, entries });
});
