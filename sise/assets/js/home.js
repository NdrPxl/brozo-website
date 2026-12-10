import { $, h, api, tokenImg, prize, toMs, startCountdowns, fmtNum } from './util.js';
import { initLayout } from './layout.js';
import { onAccount, holdings } from './wallet.js';

initLayout();

onAccount(async (a) => {
  const you = $('#you');
  if (!a) { you.textContent = ''; return; }
  you.textContent = 'Checking your SISE…';
  try {
    const ids = await holdings(a);
    you.replaceChildren(ids.length
      ? h('span', 'You hold ', h('b.six', fmtNum(ids.length)), ` SISE. Both games are open to you.`)
      : h('span', 'No SISE in this wallet yet. Grab one on ', h('a', { href: 'https://app.ebisusbay.com/collection/cronos/0x03b9168bf9ae91e13b2a0f94d310903feeccb957', rel: 'noopener' }, "Ebisu's Bay"), '.'));
  } catch { you.textContent = 'Could not read your SISE (Cronos RPC busy).'; }
});

async function challenge() {
  const box = $('#teaser-challenge');
  try {
    const { current } = await api('/challenge');
    if (!current) {
      box.replaceChildren(h('span.label', 'Challenge'), h('h3', { style: 'margin-top:8px' }, 'No round live'),
        h('p.muted', 'The next round is announced in the Discord. Past rounds and winners are on the Challenge page.'),
        h('a.btn.small', { href: 'challenge.html' }, 'Past rounds'));
      return;
    }
    const end = toMs(current.endsAt);
    const picks = current.picks || [];
    box.replaceChildren(
      h('div', { style: 'display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap' }, h('span.label', 'Challenge'), h('span.pill.live', current.status === 'announced' ? 'Picking' : 'Live')),
      h('h3', { style: 'margin-top:8px' }, current.title || `Round ${current.id}`),
      h('div.stats', h('div.stat', h('div.label', 'Prize'), h('div.v.crown', prize(current.prize))),
        h('div.stat', h('div.label', 'Draw in'), h('div.v', end ? h('span', { 'data-until': end, 'data-done': 'drawing…' }) : '—'))),
      picks.length ? h('div.minithumbs', { style: 'flex-wrap:wrap' }, picks.map((p) => tokenImg(p.id, { w: 96 }))) : h('p.muted', `Picks land at block ${current.pickBlock ?? '…'}.`),
      h('div', { style: 'margin-top:14px' }, h('a.btn.small', { href: 'challenge.html' }, `See the ${picks.length || current.n || ''} picks`)));
    startCountdowns();
  } catch (e) { box.replaceChildren(h('span.label', 'Challenge'), h('p.muted', `Could not load the round (${e.message}).`)); }
}

async function fantasy() {
  const box = $('#teaser-fantasy');
  try {
    const { round } = await api('/fantasy');
    if (!round) {
      box.replaceChildren(h('span.label', 'Fantasy'), h('h3', { style: 'margin-top:8px' }, 'Opening soon'),
        h('p.muted', 'Weekly rounds start Mondays 00:00 UTC. Read the rules and check your coins meanwhile.'),
        h('a.btn.small.pink', { href: 'fantasy.html' }, 'Rules & coins'));
      return;
    }
    const lock = toMs(round.locksAt), close = toMs(round.closesAt);
    const open = round.status === 'open';
    box.replaceChildren(
      h('div', { style: 'display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap' }, h('span.label', 'Fantasy'),
        h(`span.pill.${open ? 'live' : round.status === 'scored' ? 'gold' : 'pink'}`, open ? 'Entries open' : round.status === 'scored' ? 'Scored' : 'Locked, playing')),
      h('h3', { style: 'margin-top:8px' }, round.title || `Round ${round.id}`),
      h('div.stats', h('div.stat', h('div.label', 'Pot'), h('div.v.crown', prize(round.prize))),
        h('div.stat', h('div.label', 'Teams'), h('div.v', fmtNum(round.entries || 0))),
        h('div.stat', h('div.label', open ? 'Locks in' : 'Ends in'), h('div.v', (open ? lock : close) ? h('span', { 'data-until': open ? lock : close, 'data-done': 'done' }) : '—'))),
      h('a.btn.small.pink', { href: 'fantasy.html' }, open ? 'Draft your team' : 'Leaderboard'));
    startCountdowns();
  } catch (e) { box.replaceChildren(h('span.label', 'Fantasy'), h('p.muted', `Could not load the round (${e.message}).`)); }
}

challenge();
fantasy();
