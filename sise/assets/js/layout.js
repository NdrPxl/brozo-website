// Header wallet button + wallet picker. Every page has <div id="wallet-slot"></div> in its header.
import { h, $, short } from './util.js';
import { listWallets, connect, disconnect, restore, onAccount, account } from './wallet.js';

function picker() {
  return new Promise((resolve) => {
    const close = (v) => { m.remove(); resolve(v); };
    const wallets = listWallets();
    const body = wallets.length
      ? h('div.wallets', wallets.map((w) => h('button', { type: 'button', onclick: () => close(w) },
        w.info.icon ? h('img', { src: w.info.icon, alt: '' }) : h('span.coin', 'W'), w.info.name)))
      : h('div', h('p.muted', 'No browser wallet found. Open this page in MetaMask, Rabby or the Crypto.com DeFi Wallet browser, or install the extension.'),
        h('p.small.muted', 'WalletConnect (QR for phones) is coming later.'));
    const m = h('div.modal', { role: 'dialog', 'aria-modal': 'true', onclick: (e) => { if (e.target === m) close(null); } },
      h('div.card', h('h3', 'Connect wallet'), h('p.small.muted', 'Read-only until you sign. No gas, no approvals.'), body,
        h('div', { style: 'margin-top:16px;text-align:right' }, h('button.btn.ghost.small', { type: 'button', onclick: () => close(null) }, 'Cancel'))));
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { document.removeEventListener('keydown', esc); close(null); } });
    document.body.append(m);
  });
}

/** Opens the picker (or connects straight away with one wallet). Shows errors inline. */
export async function connectWallet() {
  const wallets = listWallets();
  const w = wallets.length === 1 ? wallets[0] : await picker();
  if (!w) return null;
  try { return await connect(w); } catch (e) {
    if (e && e.code !== 4001) alert(`Could not connect: ${e.message || e}`);
    return null;
  }
}

function render(slot) {
  const a = account();
  slot.replaceChildren(a
    ? h('span.acct', h('span.addr', { title: a }, short(a)), h('button.btn.ghost.small', { type: 'button', onclick: disconnect, title: 'Disconnect' }, '✕'))
    : h('button.btn.small', { type: 'button', onclick: connectWallet }, 'Connect wallet'));
}

export function initLayout() {
  const slot = $('#wallet-slot');
  if (slot) { render(slot); onAccount(() => render(slot)); }
  restore();
}
