import { $, h, api, tokenImg, prize, toMs, fmtDate, short, same, market, explorer, startCountdowns, loadTokens, coinName } from './util.js';
import { initLayout } from './layout.js';
import { onAccount, account, ownersOf } from './wallet.js';
import { verifyRound } from './verify.js';

initLayout();

let current = null;
let owners = {};
let tokens = {};
let loaded = false;

const STATUS = { announced: ['Picking', 'live'], live: ['Live', 'live'], drawn: ['Drawn', 'gold'], paid: ['Paid', 'gold'], rolled: ['Rolled over', 'pink'], cancelled: ['Cancelled', ''] };
const statusPill = (s) => { const [t, c] = STATUS[s] || [s, '']; return h(`span.pill${c ? '.' + c : ''}`, t); };

function blockLink(n) { return n != null ? h('a', { href: explorer.block(n), rel: 'noopener' }, `#${n}`) : '—'; }

/** The verification facts of a round. */
function verifyList(r) {
  const rows = [
    ['Round id', String(r.id)],
    ['Pick block', blockLink(r.pickBlock)],
    ['Pick block hash', r.pickBlockHash ? h('code', r.pickBlockHash) : 'not mined yet'],
    ['Pick seed', h('code', `keccak256(abi.encodePacked(bytes32 pickBlockHash, string "sise-challenge", uint256 ${r.id}))`)],
  ];
  if (r.seed) rows.push(['Seed value', h('code', r.seed)]);
  if (r.drawBlock != null || r.drawBlockHash) {
    rows.push(['Draw block', blockLink(r.drawBlock)], ['Draw block hash', r.drawBlockHash ? h('code', r.drawBlockHash) : '—']);
    const n = (r.tickets || []).length;
    rows.push(['Tickets', String(n)]);
    if (n) rows.push(['Winning ticket', h('code', `uint256(keccak256(abi.encodePacked(bytes32 drawBlockHash, uint256 ${r.id}))) mod ${n}`)]);
  }
  const out = h('div');
  const run = () => {
    btn.disabled = true; btn.textContent = 'Computing…';
    loadTokens().then((t) => {
      const res = verifyRound(r, Object.keys(t).map(Number));
      const lines = [];
      if (res.pick) {
        lines.push(h(`div.msg.${res.pick.ok ? 'ok' : 'err'}`, res.pick.ok ? '✓ Picks match the shuffle.' : '✗ Picks do not match the shuffle.',
          h('div.small.ash', `Pick seed ${res.pick.seed}`),
          h('div.small.ash', `Shuffle head: ${res.pick.order.map((x) => '#' + x).join(', ')}`),
          res.pick.skipped.length ? h('div.small.ash', `Skipped (owner excluded, zero/dead or burned): ${res.pick.skipped.map((x) => '#' + x).join(', ')}`) : null));
      } else lines.push(h('div.msg', 'The pick block is not mined yet, so there is nothing to check.'));
      if (res.draw) {
        lines.push(h(`div.msg.${res.draw.ok ? 'ok' : 'err'}`, res.draw.ok ? (res.draw.ticket ? `✓ Ticket ${res.draw.index} wins: SISE #${res.draw.ticket.tokenId}, ${short(res.draw.ticket.owner)}.` : '✓ No tickets, so no winner.') : '✗ The winner does not match the draw seed.',
          h('div.small.ash', `Draw seed ${res.draw.seed}`)));
      }
      lines.push(h('p.small.muted', { style: 'margin-top:8px' }, 'Owners at the pick and draw blocks are not re-read here; check them with ownerOf at those blocks on any archive RPC.'));
      out.replaceChildren(...lines);
      btn.textContent = 'Recomputed';
    }).catch((e) => { btn.disabled = false; btn.textContent = 'Recompute in your browser'; out.replaceChildren(h('div.msg.err', e.message)); });
  };
  const btn = h('button.btn.small', { type: 'button', onclick: run, style: 'margin-top:14px' }, 'Recompute in your browser');
  return h('div', h('dl.kv', rows.map(([k, v]) => [h('dt', k), h('dd', v)])), r.pickBlockHash ? btn : null, out);
}

function ticketTable(r) {
  const t = r.tickets || [];
  if (!t.length) return null;
  const win = r.winner;
  return h('div.scroll-x', { style: 'margin-top:14px' }, h('table.table',
    h('thead', h('tr', h('th', '#'), h('th', 'SISE'), h('th', 'Owner at draw'))),
    h('tbody', t.map((x, i) => h(`tr${win && same(win.address, x.owner) && Number(win.tokenId) === Number(x.tokenId) ? '.me' : ''}`,
      h('td', String(i)), h('td', `#${x.tokenId}`), h('td', h('a', { href: explorer.addr(x.owner), rel: 'noopener' }, short(x.owner))))))));
}

function pickTile(p) {
  const owner = owners[p.id];
  const me = account();
  const mine = me && same(owner, me);
  const coin = p.coin || tokens[p.id];
  const m = market(p.id);
  return h(`div.tile${mine ? '.mine' : ''}`,
    h('div.img', tokenImg(p.id, { w: 400 }), coin ? h('span.coin.badge', coinName(coin)) : null),
    h('div.meta',
      h('span.id', `SISE #${p.id}`),
      h('span.ash', 'Owner ', owner ? h('a', { href: explorer.addr(owner), rel: 'noopener', title: owner }, short(owner)) : owner === null ? '—' : '…'),
      h('span.links', h('a', { href: m.ebisu, rel: 'noopener' }, "Ebisu's Bay"), h('a', { href: m.minted, rel: 'noopener' }, 'Minted'))));
}

function renderCurrent() {
  const box = $('#current');
  const r = current;
  if (!r) {
    box.replaceChildren(h('div.card.empty', h('div.big67', h('span.six', '6'), h('span.seven', '7')),
      h('h3', 'No round live right now'), h('p', 'The next Challenge is announced in the Discord. Past rounds and their winners are below.')));
    return;
  }
  const picks = r.picks || [];
  const end = toMs(r.endsAt);
  const me = account();
  const held = me ? picks.filter((p) => same(owners[p.id], me)).length : 0;
  box.replaceChildren(h('div.card',
    h('div', { style: 'display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap' },
      h('span.label', `Round ${r.id}`), statusPill(r.status)),
    h('h2', { style: 'margin-top:10px' }, r.title || `SISE Challenge #${r.id}`),
    h('div.stats',
      h('div.stat', h('div.label', 'Prize'), h('div.v.big.crown', prize(r.prize))),
      h('div.stat', h('div.label', 'Draw in'), end ? h('div.countdown', { 'data-until': end, 'data-done': 'Drawing…' }) : h('div.v', '—')),
      h('div.stat', h('div.label', 'Ends'), h('div.v', fmtDate(r.endsAt))),
      h('div.stat', h('div.label', 'Picks'), h('div.v', String(picks.length || r.n || '—')))),
    me ? h(`div.msg${held ? '.ok' : ''}`, held ? `You hold ${held} of the ${picks.length} picks: ${held} ticket${held > 1 ? 's' : ''} if you still hold them at the draw.`
      : `You hold none of the ${picks.length} picks yet. Any of them on the market?`) : h('p.small.muted', 'Connect a wallet to see which picks you hold.'),
    picks.length ? h('div.tiles', { style: 'margin-top:18px' }, picks.map(pickTile))
      : h('div.note', { style: 'margin-top:16px' }, `Picks land once block ${r.pickBlock ?? '…'} is mined (about a minute after the announcement). Refresh in a moment.`),
    h('details', { style: 'margin-top:18px' }, h('summary.label', { style: 'cursor:pointer' }, 'Verify this round'), h('div', { style: 'margin-top:12px' }, verifyList(r)))));
  startCountdowns();
}

function renderPast(past) {
  const box = $('#past');
  if (!past.length) { box.replaceChildren(h('div.card.empty', h('p', 'No finished rounds yet.'))); return; }
  box.replaceChildren(...past.map((r) => {
    const w = r.winner;
    return h('div.card',
      h('div',
        h('div', { style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, h('h3', { style: 'margin:0' }, r.title || `Round ${r.id}`), statusPill(r.status)),
        h('p.small.muted', { style: 'margin:6px 0 10px' }, `${r.status === 'cancelled' ? 'Was to end' : 'Ended'} ${fmtDate(r.endsAt)} · Prize ${prize(r.prize)} · ${(r.tickets || []).length} tickets`),
        h('div.minithumbs', { style: 'flex-wrap:wrap' }, (r.picks || []).map((p) => {
          const img = tokenImg(p.id, { w: 96 });
          if (w && Number(w.tokenId) === Number(p.id)) img.classList.add('cap');
          return img;
        })),
        h('details', { style: 'margin-top:12px' }, h('summary.label', { style: 'cursor:pointer' }, 'Verify'), h('div', { style: 'margin-top:10px' }, verifyList(r), ticketTable(r)))),
      h('div', { style: 'text-align:right' },
        w ? [h('div.label', 'Winner'), h('div.v.mono', { style: 'font-size:18px;font-weight:700' }, h('a', { href: explorer.addr(w.address), rel: 'noopener' }, short(w.address))),
          h('div.small.muted', `with SISE #${w.tokenId}`),
          r.payoutTx ? h('a.small', { href: explorer.tx(r.payoutTx), rel: 'noopener' }, 'Payout tx ↗') : null]
          : h('div.small.muted', r.status === 'rolled' ? 'Nobody eligible held a pick. Prize rolled over.' : r.status === 'cancelled' ? 'Round cancelled.' : 'No winner')));
  }));
}

async function refreshOwners() {
  if (!current || !(current.picks || []).length) return;
  try { owners = await ownersOf(current.picks.map((p) => p.id)); } catch { /* RPC busy: show without owners */ }
  renderCurrent();
}

async function main() {
  try {
    tokens = await loadTokens().catch(() => ({}));
    const data = await api('/challenge');
    current = data.current;
    loaded = true;
    renderCurrent();
    renderPast(data.past || []);
    refreshOwners();
  } catch (e) {
    $('#current').replaceChildren(h('div.card.msg.err', `Could not load the Challenge (${e.message}).`));
    $('#past').replaceChildren();
  }
}

onAccount(() => { if (loaded) renderCurrent(); });
main();
