// GET /api/sise/fantasy -> { round: FRound|null, board: Entry[] (scored if closed), coins: {trait: {label, price?}} }
import { db, json, handle, parse, iso } from './_lib.js';
import { COINS, livePrices } from './_coins.js';

/** The round the site shows: the open one, else the locked one, else the last scored one. */
export async function currentRound(d) {
  const row = await d.prepare(
    `SELECT * FROM fantasy_rounds ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'locked' THEN 1 WHEN 'scored' THEN 2 ELSE 3 END,
       COALESCE(opens_at, updated_at) DESC LIMIT 1`,
  ).first();
  return row || null;
}

/** Open for entries: status open and the lock time not reached. */
export const isOpen = (row, now = Date.now()) => row && row.status === 'open' && (!row.locks_at || now < row.locks_at);

export const onRequestGet = handle(async (ctx) => {
  const d = await db(ctx.env);
  const row = await currentRound(d);
  const prices = await livePrices(ctx).catch(() => ({}));
  const roundPrices = row ? parse(row.prices, {}) || {} : {};
  const coins = {};
  for (const [trait, c] of Object.entries(COINS)) {
    const o = { label: c.label };
    if (c.note) o.note = c.note;
    if (prices[trait] != null) o.price = prices[trait];
    const rp = roundPrices[trait] || roundPrices[c.label];
    if (rp) { o.open = rp.open; o.close = rp.close; }
    coins[trait] = o;
  }
  let board = [];
  let round = null;
  if (row) {
    round = { ...parse(row.data, {}), id: parse(row.data, {}).id ?? row.id, status: row.status };
    if (row.status === 'open' && !isOpen(row)) round.status = 'locked';
    const scored = row.status === 'scored';
    const showTeams = round.status !== 'open';
    const res = await d.prepare(
      `SELECT address, tokens, captain, score, slots, updated_at FROM fantasy_entries WHERE round_id = ?
       ORDER BY ${scored ? 'score IS NULL, score DESC,' : ''} created_at ASC`,
    ).bind(String(row.id)).all();
    board = (res.results || []).map((e) => {
      const o = { address: e.address, savedAt: iso(e.updated_at) };
      if (showTeams) { o.tokens = parse(e.tokens, []); o.captain = e.captain; }
      if (scored) { o.score = e.score; o.slots = parse(e.slots, []); }
      return o;
    });
    if (scored) board.forEach((o, i) => { o.rank = i > 0 && o.score === board[i - 1].score ? board[i - 1].rank : i + 1; });
    round.entries = board.length;
  }
  return json({ round, board, coins });
});
