// GET /api/sise/challenge -> { current: Round|null, past: Round[] (last 10) }
import { db, json, handle, parse } from './_lib.js';

export const onRequestGet = handle(async ({ env }) => {
  const d = await db(env);
  const cur = await d.prepare(
    `SELECT data FROM challenge_rounds WHERE status IN ('announced','live') ORDER BY COALESCE(starts_at, ends_at, updated_at) DESC LIMIT 1`,
  ).first();
  const past = await d.prepare(
    `SELECT data FROM challenge_rounds WHERE status IN ('drawn','paid','rolled','cancelled') ORDER BY COALESCE(ends_at, updated_at) DESC LIMIT 10`,
  ).all();
  return json({ current: cur ? parse(cur.data) : null, past: (past.results || []).map((r) => parse(r.data)) },
    200, { 'cache-control': 'public, max-age=15' });
});
