// PUT /api/sise/admin/fantasy/round  (Authorization: Bearer SISE_ADMIN_TOKEN)  body FRound, upserted by id.
import { db, json, fail, handle, readBody, requireAdmin, toMs } from '../../_lib.js';

const STATUS = ['open', 'locked', 'scored', 'cancelled'];

export const onRequestPut = handle(async ({ request, env }) => {
  requireAdmin(request, env);
  const r = await readBody(request);
  if (!r || r.id == null || r.id === '') return fail(400, 'bad_round', 'FRound.id is required.');
  if (!STATUS.includes(r.status)) return fail(400, 'bad_status', `FRound.status must be one of ${STATUS.join(', ')}.`);
  const d = await db(env);
  await d.prepare(
    `INSERT INTO fantasy_rounds (id, status, opens_at, locks_at, closes_at, data, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
     ON CONFLICT (id) DO UPDATE SET status = ?2, opens_at = ?3, locks_at = ?4, closes_at = ?5, data = ?6, updated_at = ?7`,
  ).bind(String(r.id), r.status, toMs(r.opensAt), toMs(r.locksAt), toMs(r.closesAt), JSON.stringify(r), Date.now()).run();
  return json({ ok: true, id: r.id });
});
