import { $, h, api, tokenImg, prize, toMs, fmtDate, fmtNum, fmtPrice, fmtPct, short, same, explorer, startCountdowns, loadTokens, coinKey, coinName } from './util.js';
import { initLayout, connectWallet } from './layout.js';
import { onAccount, account, holdings, personalSign } from './wallet.js';

initLayout();

const S = { data: null, tokens: {}, mine: null, sel: [], cap: null, entry: null, filter: 'all', busy: false, msg: null, loaded: false };
const coinOf = (id) => S.tokens[id] || 'None';
const label = (t) => coinName(t, S.data && S.data.coins);
const isOpen = () => S.data && S.data.round && S.data.round.status === 'open';
export const entryMessage = (roundId, tokens, captain, address) =>
  `SISE Fantasy round ${roundId}\nTeam: ${tokens.join(',')}\nCaptain: ${captain}\nAddress: ${address}`;

/* ---------- round header ---------- */
function renderRound() {
  const box = $('#round');
  const r = S.data && S.data.round;
  if (!r) {
    box.replaceChildren(h('div.card.empty', h('div.big67', h('span.six', '6'), h('span.seven', '7')),
      h('h3', 'No round open yet'), h('p', 'Rounds run Monday to Monday (UTC). Check the rules and your coins below; the next one opens soon.')));
    return;
  }
  const open = r.status === 'open';
  const lock = toMs(r.locksAt), close = toMs(r.closesAt);
  const pill = open ? h('span.pill.live', 'Entries open') : r.status === 'scored' ? h('span.pill.gold', 'Scored') : r.status === 'cancelled' ? h('span.pill', 'Cancelled') : h('span.pill.pink', 'Locked · playing');
  box.replaceChildren(h('div.card',
    h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap' }, h('span.label', `Round ${r.id}`), pill),
    h('h2', { style: 'margin-top:10px' }, r.title || `Week of ${fmtDate(r.opensAt || r.locksAt)}`),
    h('div.stats',
      h('div.stat', h('div.label', 'Pot'), h('div.v.big.crown', prize(r.prize))),
      open && lock ? h('div.stat', h('div.label', 'Lineups lock in'), h('div.countdown', { 'data-until': lock, 'data-done': 'Locked' })) : null,
      !open && r.status === 'locked' && close ? h('div.stat', h('div.label', 'Scores in'), h('div.countdown', { 'data-until': close, 'data-done': 'Scoring…' })) : null,
      h('div.stat', h('div.label', 'Teams'), h('div.v', fmtNum(r.entries || 0))),
      h('div.stat', h('div.label', 'Week'), h('div.v', { style: 'font-size:16px' }, `${fmtDate(r.locksAt || r.opensAt)} → ${fmtDate(r.closesAt)}`))),
    !account() ? h('div', { style: 'margin-top:8px' }, open ? h('button.btn', { type: 'button', onclick: connectWallet }, 'Connect wallet to draft') : h('p.small.muted', 'Connect a wallet to see your team.'))
      : S.entry ? h('div.msg.ok', `Your team is in: ${S.entry.tokens.map((t) => '#' + t + (t === S.entry.captain ? ' (C)' : '')).join(', ')}.${open ? ' You can still change it before the lock.' : ''}`)
        : open ? null : h('p.small.muted', 'This wallet has no team in this round.')));
  startCountdowns();
}

/* ---------- draft ---------- */
function blockedReason(id) {
  if (S.sel.includes(id)) return null;
  if (S.sel.length >= 5) return 'Team full';
  const k = coinKey(coinOf(id));
  const clash = S.sel.find((x) => coinKey(coinOf(x)) === k);
  return clash != null ? `Coin taken by #${clash}` : null;
}

function toggle(id) {
  if (S.busy) return;
  if (S.sel.includes(id)) {
    S.sel = S.sel.filter((x) => x !== id);
    if (S.cap === id) S.cap = null;
  } else {
    if (blockedReason(id)) return;
    S.sel = [...S.sel, id];
    if (S.cap == null && S.sel.length === 1) S.cap = id;
  }
  S.msg = null;
  renderDraft();
}

function renderLineup() {
  const box = $('#lineup');
  const ready = S.sel.length === 5 && S.cap != null;
  const slots = [];
  for (let i = 0; i < 5; i++) {
    const id = S.sel[i];
    if (id == null) { slots.push(h('div.slot', String(i + 1))); continue; }
    slots.push(h(`div.slot.filled${S.cap === id ? '.captain' : ''}`, { title: `SISE #${id} · ${label(coinOf(id))}` },
      tokenImg(id, { w: 200 }),
      h('button.rm', { type: 'button', title: 'Remove', onclick: () => toggle(id) }, '✕'),
      h('button.cap-btn', { type: 'button', title: 'Make captain (x2)', onclick: () => { S.cap = id; renderDraft(); } }, S.cap === id ? '★ C' : 'C'),
      h('span.sc', label(coinOf(id)).replace(/ \(.*\)$/, ''))));
  }
  const hint = !account() ? 'Connect a wallet to load your SISE.'
    : S.sel.length < 5 ? `Pick ${5 - S.sel.length} more, each with a different coin.`
      : S.cap == null ? 'Tap C on one slot to make it your captain (scores x2).'
        : S.entry && sameTeam() ? 'This is your saved team.' : 'Ready. Sign to save (free, no gas).';
  box.replaceChildren(
    h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap' },
      h('h3', { style: 'margin:0' }, 'Your lineup'), h('span.small.muted', hint)),
    h('div.slots', slots),
    h('div.lineup-actions',
      account() ? h('button.btn', { type: 'button', disabled: !ready || S.busy || (S.entry && sameTeam()) || !isOpen(), onclick: submit }, S.busy ? 'Waiting for signature…' : S.entry ? 'Sign & update team' : 'Sign & enter')
        : h('button.btn', { type: 'button', onclick: connectWallet }, 'Connect wallet'),
      S.sel.length ? h('button.btn.ghost.small', { type: 'button', onclick: () => { S.sel = []; S.cap = null; S.msg = null; renderDraft(); } }, 'Clear') : null),
    S.msg ? h(`div.msg.${S.msg.ok ? 'ok' : 'err'}`, S.msg.text) : '');
}

const sameTeam = () => S.entry && S.entry.captain === S.cap && S.entry.tokens.length === S.sel.length && S.entry.tokens.every((t) => S.sel.includes(t));

function renderMine() {
  const grid = $('#mine'), filters = $('#filters'), count = $('#holdcount');
  if (!account()) { grid.replaceChildren(); filters.replaceChildren(); count.textContent = ''; return; }
  if (S.mine == null) { grid.replaceChildren(h('div.skeleton'), h('div.skeleton'), h('div.skeleton')); count.textContent = 'loading…'; return; }
  count.textContent = `${S.mine.length} SISE`;
  if (!S.mine.length) {
    filters.replaceChildren();
    grid.replaceChildren(h('div.card.empty', { style: 'grid-column:1/-1' }, h('p', 'No SISE in this wallet. You need 5 with different coins to play.'),
      h('a.btn.small', { href: 'https://app.ebisusbay.com/collection/cronos/0x03b9168bf9ae91e13b2a0f94d310903feeccb957', rel: 'noopener' }, "Find some on Ebisu's Bay")));
    return;
  }
  const byCoin = {};
  for (const id of S.mine) { const k = coinKey(coinOf(id)); byCoin[k] = (byCoin[k] || 0) + 1; }
  const distinct = Object.keys(byCoin).length;
  filters.replaceChildren(
    h(`button.chip${S.filter === 'all' ? '.on' : ''}`, { type: 'button', onclick: () => { S.filter = 'all'; renderMine(); } }, `All ${S.mine.length}`),
    ...Object.entries(byCoin).sort((a, b) => b[1] - a[1]).map(([k, n]) =>
      h(`button.chip${S.filter === k ? '.on' : ''}`, { type: 'button', onclick: () => { S.filter = k; renderMine(); } }, `${label(k)} ${n}`)));
  const list = S.mine.filter((id) => S.filter === 'all' || coinKey(coinOf(id)) === S.filter)
    .sort((a, b) => (S.sel.includes(b) - S.sel.includes(a)) || coinKey(coinOf(a)).localeCompare(coinKey(coinOf(b))) || a - b);
  grid.replaceChildren(
    distinct < 5 ? h('div.note', { style: 'grid-column:1/-1' }, `This wallet has ${distinct} different coin${distinct === 1 ? '' : 's'}; a team needs 5.`) : '',
    ...list.map((id) => {
      const sel = S.sel.includes(id), why = blockedReason(id);
      return h(`div.tile.pick${sel ? '.sel' : ''}${S.cap === id ? '.cap' : ''}${why ? '.blocked' : ''}`,
        { role: 'button', tabindex: '0', title: why || (sel ? 'Remove from lineup' : 'Add to lineup'), onclick: () => toggle(id), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(id); } } },
        h('div.img', tokenImg(id, { w: 360 }), h('span.coin.badge', label(coinOf(id))), h('span.check', sel ? (S.cap === id ? '★' : String(S.sel.indexOf(id) + 1)) : '+')),
        h('div.meta', h('span.id', `#${id}`), why ? h('span.ash', why) : h('span.ash', label(coinOf(id)))));
    }));
}

function renderDraft() {
  $('#draft-section').classList.toggle('hidden', !isOpen());
  if (!isOpen()) return;
  renderLineup();
  renderMine();
}

async function submit() {
  const a = account();
  const r = S.data.round;
  if (!a || !r) return;
  const tokens = [...S.sel], captain = S.cap;
  const message = entryMessage(r.id, tokens, captain, a);
  S.busy = true; S.msg = null; renderLineup();
  try {
    const signature = await personalSign(message);
    const res = await api('/fantasy/entry', { method: 'POST', body: JSON.stringify({ roundId: r.id, address: a, tokens, captain, message, signature }) });
    S.entry = res.entry;
    S.msg = { ok: true, text: 'Team saved. Good luck this week!' };
    await loadRound();
  } catch (e) {
    S.msg = { ok: false, text: e && e.code === 4001 ? 'Signature cancelled.' : (e.message || String(e)) };
  } finally {
    S.busy = false;
    renderRound(); renderDraft();
  }
}

/* ---------- leaderboard ---------- */
function teamThumbs(tokens, cap) {
  return h('div.minithumbs', (tokens || []).map((t) => { const i = tokenImg(t, { w: 80 }); i.title = `#${t} · ${label(coinOf(t))}${t === cap ? ' · captain' : ''}`; if (t === cap) i.classList.add('cap'); return i; }));
}

function renderBoard() {
  const box = $('#board'), note = $('#boardnote');
  const r = S.data && S.data.round, board = (S.data && S.data.board) || [];
  if (!r || !board.length) {
    note.textContent = '';
    box.replaceChildren(h('div.empty', r ? 'No teams yet. Be the first.' : 'The board fills up once a round opens.'));
    return;
  }
  const me = account();
  const scored = r.status === 'scored';
  note.textContent = scored ? 'Final scores (hover a score for the slots)' : r.status === 'open' ? 'Teams stay hidden until the lock' : r.status === 'cancelled' ? 'Round cancelled' : 'Scores come in at the close';
  const rows = board.map((e, i) => {
    const slotTxt = (e.slots || []).map((s) => `#${s.tokenId ?? s.id} ${s.coin ? label(s.coin) + ' ' : ''}${s.pct != null ? fmtPct(s.pct) : ''}${s.captain ? ' x2' : ''}${s.points != null ? ` = ${s.points}` : ''}${s.note ? ` (${s.note})` : ''}`).join('\n');
    return h(`tr${same(e.address, me) ? '.me' : ''}`,
      h('td', scored ? String(e.rank ?? i + 1) : String(i + 1)),
      h('td', h('a.mono', { href: explorer.addr(e.address), rel: 'noopener', title: e.address }, short(e.address)), same(e.address, me) ? h('span.six', ' (you)') : null),
      h('td', e.tokens ? teamThumbs(e.tokens, e.captain) : h('span.ash', 'hidden')),
      scored ? h(`td.num.${(e.score || 0) >= 0 ? 'up' : 'down'}`, { title: slotTxt }, e.score == null ? '—' : `${e.score > 0 ? '+' : ''}${Number(e.score).toFixed(2)}`) : null);
  });
  box.replaceChildren(h('table.table', h('thead', h('tr', h('th', '#'), h('th', 'Wallet'), h('th', 'Team'), scored ? h('th.num', 'Score') : null)), h('tbody', rows)));
}

/* ---------- coins ---------- */
function renderCoins() {
  const coins = (S.data && S.data.coins) || {};
  const counts = {};
  for (const c of Object.values(S.tokens)) counts[c] = (counts[c] || 0) + 1;
  const keys = [...new Set([...Object.keys(coins), ...Object.keys(counts)])].sort((a, b) => (counts[b] || 0) - (counts[a] || 0));
  $('#coins').replaceChildren(...keys.map((k) => {
    const c = coins[k] || {};
    const ch = c.open && c.close ? ((c.close - c.open) / c.open) * 100 : null;
    return h('div.coinrow', { title: k === c.label ? k : `Coin trait: ${k}` },
      h('span', h('span.t', k === 'None' ? 'No coin' : k), h('br'), h('span.small.ash', c.label && c.label !== k ? `plays ${c.label}` : `${fmtNum(counts[k] || 0)} SISE`)),
      h('span', { style: 'text-align:right' }, c.price == null && c.note ? h('span.small.ash', c.note) : h('span.p', fmtPrice(c.price)), h('br'),
        ch != null ? h(`span.small.${ch >= 0 ? 'six' : 'seven'}`, fmtPct(ch)) : h('span.small.ash', c.label && c.label !== k ? `${fmtNum(counts[k] || 0)} SISE` : '')));
  }));
}

/* ---------- data ---------- */
async function loadRound() {
  S.data = await api('/fantasy');
}
async function loadMine(a) {
  S.mine = null; S.entry = null; S.sel = []; S.cap = null; S.msg = null;
  renderAll();
  const r = S.data && S.data.round;
  const [ids, entry] = await Promise.all([
    holdings(a).catch(() => { S.msg = { ok: false, text: 'Could not read your SISE from Cronos. Refresh to try again.' }; return []; }),
    r ? api(`/fantasy/entry?address=${a}&roundId=${encodeURIComponent(r.id)}`).then((x) => x.entry).catch(() => null) : null,
  ]);
  if (account() !== a) return;
  S.mine = ids; S.entry = entry;
  if (entry && isOpen()) { S.sel = entry.tokens.filter((t) => ids.includes(t)); S.cap = S.sel.includes(entry.captain) ? entry.captain : null; }
  renderAll();
}
function renderAll() { renderRound(); renderDraft(); renderBoard(); renderCoins(); }

async function main() {
  try {
    const [tokens] = await Promise.all([loadTokens(), loadRound()]);
    S.tokens = tokens;
  } catch (e) {
    $('#round').replaceChildren(h('div.card.msg.err', `Could not load SISE Fantasy (${e.message}).`));
    $('#board').replaceChildren(); $('#coins').replaceChildren();
    return;
  }
  S.loaded = true;
  renderAll();
  if (account()) loadMine(account());
}

onAccount((a) => {
  if (!S.loaded) return;
  if (a) loadMine(a); else { S.mine = null; S.entry = null; S.sel = []; S.cap = null; renderAll(); }
});
main();
