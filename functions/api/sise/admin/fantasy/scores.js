// PUT /api/sise/admin/fantasy/scores  (Authorization: Bearer SISE_ADMIN_TOKEN)
// body { roundId, prices: {coin: {open, close}}, entries: [{address, score, slots: [...]}] }
// Stores the prices on the round and the score + slots on each entry (an entry the site never saw is added from its slots).
import { db, json, fail, handle, readBody, requireAdmin } from '../../_lib.js';

export const onRequestPut = handle(async ({ request, env }) => {
  requireAdmin(request, env);
  const b = await readBody(request, 1000000);
  if (!b || b.roundId == null || b.roundId === '') return fail(400, 'bad_round', 'roundId is required.');
  const entries = Array.isArray(b.entries) ? b.entries : [];
  const d = await db(env);
  const id = String(b.roundId);
  const round = await d.prepare('SELECT id FROM fantasy_rounds WHERE id = ?').bind(id).first();
  if (!round) return fail(404, 'no_round', `Round ${id} does not exist; PUT the round first.`);
  const now = Date.now();
  const stmts = [d.prepare('UPDATE fantasy_rounds SET prices = ?, updated_at = ? WHERE id = ?').bind(JSON.stringify(b.prices || {}), now, id)];
  for (const e of entries) {
    if (!e || typeof e.address !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(e.address)) return fail(400, 'bad_entry', 'Every entry needs an address.');
    const slots = Array.isArray(e.slots) ? e.slots : [];
    const tokens = slots.map((s) => Number(s && (s.tokenId ?? s.id))).filter(Number.isInteger);
    const cap = slots.find((s) => s && s.captain);
    stmts.push(d.prepare(
      `INSERT INTO fantasy_entries (round_id, address, tokens, captain, score, slots, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
       ON CONFLICT (round_id, address) DO UPDATE SET score = ?5, slots = ?6, updated_at = ?7`,
    ).bind(id, e.address.toLowerCase(), JSON.stringify(tokens), cap ? Number(cap.tokenId ?? cap.id) : (tokens[0] ?? 0),
      e.score == null ? null : Number(e.score), JSON.stringify(slots), now));
  }
  await d.batch(stmts);
  return json({ ok: true, roundId: id, entries: entries.length });
});
