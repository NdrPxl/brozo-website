/* The account button on brozo.co (one login with thanetcg.com). /api/account/* is answered by the thanetcg.com Worker
   (gkk-cards site-src/lib/account.mjs). Put <div data-account></div> where the button goes. If the API does not answer,
   nothing shows. Emits "brozo-account" on document with { signedIn, name, avatar }. */
(() => {
    const css = `
    .acct { position: relative; display: inline-flex; align-items: center; }
    .acct-btn { display: inline-flex; align-items: center; gap: 8px; max-width: 190px; min-height: 36px; padding: 6px 14px; border: 1px solid #00EFFF; border-radius: 999px;
        background: transparent; color: #00EFFF; font: 600 13px/1.2 'Montserrat', sans-serif; text-decoration: none; cursor: pointer; white-space: nowrap; }
    .acct-btn:hover { background: rgba(0, 239, 255, 0.12); }
    .acct-btn:focus-visible, .acct-menu a:focus-visible, .acct-menu button:focus-visible { outline: 2px solid #00EFFF; outline-offset: 2px; }
    .acct-btn img { width: 24px; height: 24px; border-radius: 50%; margin-left: -8px; }
    .acct-btn span { overflow: hidden; text-overflow: ellipsis; }
    .acct-menu { position: absolute; right: 0; top: calc(100% + 8px); min-width: 180px; padding: 6px; border: 1px solid rgba(0, 239, 255, 0.35); border-radius: 10px; background: #141414; z-index: 200; }
    .acct-menu[hidden] { display: none; }
    .acct-menu a, .acct-menu button { display: block; width: 100%; padding: 10px 12px; border: 0; border-radius: 6px; background: none; color: #F4F4F4; font: 500 14px/1.2 'Montserrat', sans-serif; text-align: left; text-decoration: none; cursor: pointer; }
    .acct-menu a:hover, .acct-menu button:hover { background: rgba(0, 239, 255, 0.12); }
    .acct-note { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); max-width: 90vw; padding: 12px 18px; border: 1px solid #00EFFF; border-radius: 10px; background: #141414; color: #F4F4F4; font: 500 14px/1.4 'Montserrat', sans-serif; z-index: 300; }
    @media (max-width: 480px) { .acct-btn { max-width: 120px; padding: 6px 12px; } }`;
    const page = () => location.pathname.replace(/[^A-Za-z0-9/_\-.]/g, '') || '/';
    const start = () => `/api/account/start?back=${encodeURIComponent(page())}`;
    const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };

    const says = { '#signin-cancelled': 'Sign-in was cancelled.', '#signin-failed': 'Sign-in did not work. Please try again.' }[location.hash];
    if (says) history.replaceState(null, '', location.pathname + location.search);
    const note = (text) => { const n = el('div', { className: 'acct-note', textContent: text }); n.setAttribute('role', 'status'); document.body.append(n); setTimeout(() => n.remove(), 6000); };

    async function signOut() {
        try {
            const r = await (await fetch('/api/account/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
            if (!r.ok) throw new Error();
            if (r.go) location.href = r.go; else location.reload();   // thanetcg.com signs out too, then back here
        } catch { note('Could not sign out. Please try again.'); }
    }
    function draw(box, me) {
        if (!me.signedIn) return box.replaceChildren(el('div', { className: 'acct' }, el('a', { className: 'acct-btn', href: start(), textContent: 'Sign in' })));
        const menu = el('div', { className: 'acct-menu', hidden: true }, el('a', { href: 'account.html', textContent: 'My Brozos' }), el('a', { href: 'https://thanetcg.com/profile/', textContent: 'Game profile' }), el('button', { type: 'button', textContent: 'Sign out', onclick: signOut }));
        const btn = el('button', { className: 'acct-btn', type: 'button' }, ...(me.avatar ? [el('img', { src: me.avatar, alt: '', referrerPolicy: 'no-referrer' })] : []), el('span', { textContent: me.name }));
        const open = (on) => { menu.hidden = !on; btn.setAttribute('aria-expanded', String(on)); };
        open(false); btn.onclick = () => open(menu.hidden);
        const wrap = el('div', { className: 'acct' }, btn, menu);
        document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) open(false); });
        wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { open(false); btn.focus(); } });
        box.replaceChildren(wrap);
    }
    async function load() {
        document.head.append(el('style', { textContent: css }));
        if (says) note(says);
        let me = null; try { const r = await fetch('/api/account/me'); const j = await r.json(); if (r.ok && typeof j.signedIn === 'boolean') me = j; } catch { /* not set up here */ }
        if (me) document.querySelectorAll('[data-account]').forEach((b) => draw(b, me));
        document.dispatchEvent(new CustomEvent('brozo-account', { detail: me }));
    }
    window.BrozoAccount = { start };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
