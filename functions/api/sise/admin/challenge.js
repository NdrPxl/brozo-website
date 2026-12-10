// PUT /api/sise/admin/challenge  (Authorization: Bearer SISE_ADMIN_TOKEN)  body Round, upserted by id.
import { db, json, fail, handle, readBody, requireAdmin, toMs } from '../_lib.js';

const STATUS = ['announced', 'live', 'drawn', 'paid', 'rolled', 'cancelled'];

export const onRequestPut = handle(async ({ request, env }) => {
  requireAdmin(request, env);
  const r = await readBody(request);
  if (!r || r.id == null || r.id === '') return fail(400, 'bad_round', 'Round.id is required.');
  if (!STATUS.includes(r.status)) return fail(400, 'bad_status', `Round.status must be one of ${STATUS.join(', ')}.`);
  const d = await db(env);
  await d.prepare(
    `INSERT INTO challenge_rounds (id, status, starts_at, ends_at, data, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
     ON CONFLICT (id) DO UPDATE SET status = ?2, starts_at = ?3, ends_at = ?4, data = ?5, updated_at = ?6`,
  ).bind(String(r.id), r.status, toMs(r.startsAt), toMs(r.endsAt), JSON.stringify(r), Date.now()).run();
  return json({ ok: true, id: r.id });
});
