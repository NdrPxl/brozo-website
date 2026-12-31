/* Shared Brozo site chrome. Injects the header into #site-header (or the top of <body>) and the
   footer into #site-footer (or the end of <body>), then loads account.js for the Sign in button.
   One source of truth for every brozo.co page — edit here and every page updates. */
(function () {
  var SOCIAL =
    '<a href="https://discord.gg/KF4pNxpwRv" class="sc-icon" target="_blank" rel="noopener" aria-label="Discord"><i class="fab fa-discord"></i></a>' +
    '<a href="https://x.com/BrozoCro" class="sc-icon" target="_blank" rel="noopener" aria-label="Twitter"><i class="fab fa-twitter"></i></a>' +
    '<a href="https://t.me/brozocro" class="sc-icon" target="_blank" rel="noopener" aria-label="Telegram"><i class="fab fa-telegram"></i></a>';

  var LINKS = [
    ['/#collection', 'Collection'],
    ['/#utility', 'Utility'],
    ['/#games', 'Games'],
    ['/ordinals.html', 'Ordinals'],
    ['/rarity/', 'Rarity'],
  ];

  var path = location.pathname;
  function isActive(href) {
    if (href === '/rarity/') return path.indexOf('/rarity') === 0;
    if (href === '/ordinals.html') return /ordinals/.test(path);
    return false; // home-page anchors aren't marked active
  }

  var navLinks = LINKS.map(function (l) {
    return '<a href="' + l[0] + '" class="sc-link' + (isActive(l[0]) ? ' active' : '') + '">' + l[1] + '</a>';
  }).join('');

  var HEADER =
    '<nav class="sc-nav"><div class="sc-container">' +
      '<a href="/" class="sc-logo" aria-label="Brozo"><img src="/images/logo_blue_small.png" alt="Brozo"></a>' +
      '<div class="sc-links">' + navLinks + '</div>' +
      '<div class="sc-social">' + SOCIAL + '<div data-account></div></div>' +
    '</div></nav>';

  var FOOTER =
    '<footer class="sc-footer"><div class="sc-container">' +
      '<div class="sc-flogo">BROZO</div>' +
      '<div class="sc-fsocial">' + SOCIAL + '</div>' +
      '<p class="sc-ftag">STAY FOCUSED. STAY BROZO.</p>' +
      '<p class="sc-ftext">\u00A9 2027 Brozo. Built Different.</p>' +
    '</div></footer>';

  function mount() {
    var h = document.getElementById('site-header');
    if (h) h.outerHTML = HEADER; else document.body.insertAdjacentHTML('afterbegin', HEADER);
    var f = document.getElementById('site-footer');
    if (f) f.outerHTML = FOOTER; else document.body.insertAdjacentHTML('beforeend', FOOTER);

    var nav = document.querySelector('.sc-nav');
    var onScroll = function () {
      if (window.scrollY > 50) nav.classList.add('nav-scrolled');
      else nav.classList.remove('nav-scrolled');
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    // smooth-scroll for same-page anchors (e.g. /#games when already on the home page)
    document.querySelectorAll('.sc-link[href*="#"]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        var hash = a.getAttribute('href').split('#')[1];
        var onHome = path === '/' || /index\.html$/.test(path);
        if (hash && onHome) {
          var t = document.getElementById(hash);
          if (t) { e.preventDefault(); t.scrollIntoView({ behavior: 'smooth' }); }
        }
      });
    });

    // Sign in button (self-styled); loaded after data-account exists
    if (!document.querySelector('script[src="/account.js"]')) {
      var s = document.createElement('script');
      s.src = '/account.js';
      document.body.appendChild(s);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
