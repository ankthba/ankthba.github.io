/* dark.js: the site's look since 2026-12.

   The picture: one at a time, its caption and prev / count / next beside it.
   On the home page it is a short run of photographs; on Photos it is every
   photograph, opened from the sheet of thumbnails. Arrow keys, a click on the
   picture or a swipe move on; Escape goes back to the sheet. */
(function () {
  'use strict';
  var view = document.querySelector('.view');
  if (!view) return;

  var grid = document.querySelector('.photos__grid');
  var img = view.querySelector('.view__img');
  var cap = view.querySelector('[data-cap]');
  var count = view.querySelector('[data-count]');
  var list = [], i = 0;

  /* A new order on every visit, and always a mix. The planes and the rest are
     each shuffled, then each kind is spread evenly down the whole length
     (every photograph takes its own slice of it, and a random spot inside),
     so neither kind bunches up or runs out before the end. */
  function mix(all, kindOf) {
    var shuffle = function (a) {
      for (var n = a.length - 1; n > 0; n--) { var r = Math.floor(Math.random() * (n + 1)), t = a[n]; a[n] = a[r]; a[r] = t; }
      return a;
    };
    var spread = function (a) { return shuffle(a).map(function (x, n) { return { x: x, at: (n + Math.random()) / a.length }; }); };
    return spread(all.filter(function (x) { return kindOf(x) === 'plane'; }))
      .concat(spread(all.filter(function (x) { return kindOf(x) !== 'plane'; })))
      .sort(function (p, q) { return p.at - q.at; })
      .map(function (p) { return p.x; });
  }

  function two(n) { return (n < 10 ? '0' : '') + n; }
  function key(src) { return src.split('/').pop().split(/[-.]/)[0]; }

  function show(n) {
    i = (n + list.length) % list.length;
    var p = list[i], next = new Image();
    next.onload = function () {
      if (list[i] !== p) return;
      img.classList.add('is-out');
      setTimeout(function () {
        img.src = p.full; img.alt = p.alt;
        img.width = p.w; img.height = p.h;
        img.classList.remove('is-out');
      }, img.getAttribute('src') ? 140 : 0);
    };
    next.src = p.full;
    cap.textContent = p.alt;
    count.textContent = two(i + 1) + ' / ' + two(list.length);
    new Image().src = list[(i + 1) % list.length].full;
  }

  if (grid) {
    /* Photos: the page's own grid is the sheet, in a new mixed order each visit */
    var kind = new URLSearchParams(location.search).get('kind') || '';
    var items = Array.prototype.slice.call(grid.querySelectorAll('.photo-item'));
    items.forEach(function (el) { if (kind && el.getAttribute('data-kind') !== kind) el.remove(); });
    items = items.filter(function (el) { return el.parentNode; });
    items = mix(items, function (el) { return el.getAttribute('data-kind'); });
    items.forEach(function (el, n) {
      var t = el.querySelector('img');
      grid.appendChild(el);
      list.push({ full: t.getAttribute('data-full'), alt: t.alt, w: +t.getAttribute('width'), h: +t.getAttribute('height'), key: key(t.getAttribute('src')) });
      t.tabIndex = 0;
      t.setAttribute('role', 'button');
      var open = function () { one(true); show(n); };
      t.addEventListener('click', open);
      t.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
    document.querySelectorAll('.rail__sub [data-kind]').forEach(function (a) {
      a.classList.toggle('on', a.getAttribute('data-kind') === kind);
    });
  } else {
    /* Home: the cover first, always; after it, every photograph on the Photos
       page (read from that page, so the two never drift apart), mixed. */
    try { list = JSON.parse(view.getAttribute('data-photos')); } catch (e) {}
    fetch('/photos/').then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html'), cover = list[0] && list[0].full, rest = [];
      var skip = (view.getAttribute('data-skip') || '').split(' ');
      doc.querySelectorAll('.photo-item').forEach(function (el) {
        var t = el.querySelector('img'), full = t && t.getAttribute('data-full');
        if (!full || full === cover || skip.indexOf(key(full)) > -1) return;
        rest.push({ full: full, alt: t.getAttribute('alt') || '', w: +t.getAttribute('width'), h: +t.getAttribute('height'), kind: el.getAttribute('data-kind') });
      });
      if (!rest.length) return;
      list = list.slice(0, 1).concat(mix(rest, function (p) { return p.kind; }));
      count.textContent = two(i + 1) + ' / ' + two(list.length);
      new Image().src = list[(i + 1) % list.length].full;
    }).catch(function () {});
  }
  if (!list.length) return;

  /* Photos opens on the sheet; one(true) is the single picture */
  function one(on) {
    if (!grid) return;
    document.body.classList.toggle('is-one', on);
    if (on) scrollTo(0, 0);
    else if (/^#photo=/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  }
  document.querySelectorAll('[data-sheet]').forEach(function (b) { b.addEventListener('click', function () { one(false); }); });
  document.querySelectorAll('[data-one]').forEach(function (b) { b.addEventListener('click', function () { one(true); show(i); }); });

  var moving = function () { return !grid || document.body.classList.contains('is-one'); };
  view.querySelector('[data-prev]').addEventListener('click', function () { show(i - 1); });
  view.querySelector('[data-next]').addEventListener('click', function () { show(i + 1); });
  img.addEventListener('click', function () { show(i + 1); });
  document.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA/.test(e.target.tagName) || e.target.isContentEditable) return;
    if (document.querySelector('dialog[open]') || !moving()) return;
    if (e.key === 'ArrowRight') show(i + 1);
    if (e.key === 'ArrowLeft') show(i - 1);
    if (e.key === 'Escape') one(false);
  });

  /* a swipe across the picture, on a touch screen */
  var x0 = null, y0 = 0;
  img.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  img.addEventListener('touchend', function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.5) { e.preventDefault(); show(dx < 0 ? i + 1 : i - 1); }
  });

  if (!grid) show(0);
  else {
    /* /photos/#photo=landscape13 (search sends people here) opens that one */
    var arrive = function () {
      var m = /^#photo=(.+)$/.exec(decodeURIComponent(location.hash));
      if (!m) return;
      for (var n = 0; n < list.length; n++) if (list[n].key === m[1]) { one(true); show(n); return; }
    };
    arrive();
    addEventListener('hashchange', arrive);
  }
})();

/* The menu marks the entry being read (Work, Education, Research). */
(function () {
  'use strict';
  var links = Array.prototype.slice.call(document.querySelectorAll('.rail__sub a[href^="#"]'));
  if (!links.length || !('IntersectionObserver' in window)) return;
  var seen = {};
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) { seen[e.target.id] = e.isIntersecting; });
    var done = false;
    links.forEach(function (a) {
      var hit = !done && seen[a.getAttribute('href').slice(1)];
      a.classList.toggle('on', !!hit);
      if (hit) done = true;
    });
  }, { rootMargin: '-15% 0px -55% 0px' });
  links.forEach(function (a) {
    var el = document.getElementById(a.getAttribute('href').slice(1));
    if (el) io.observe(el);
  });
})();

/* Point at an entry and its picture comes up in the margin beside it. */
(function () {
  'use strict';
  var items = document.querySelectorAll('.project-item[data-img], .index__row[data-img], .index__row[data-img-from]');
  if (!items.length || !window.matchMedia('(hover: hover)').matches) return;
  var box = document.createElement('div'), img = new Image();
  box.className = 'aside-pic'; box.setAttribute('aria-hidden', 'true'); img.alt = '';
  box.appendChild(img); document.body.appendChild(box);
  function src(el) {
    var from = el.getAttribute('data-img-from');
    if (from) { var i = document.querySelector(from); return i && i.getAttribute('src'); }
    var s = el.getAttribute('data-img'); return s && s !== 'none' ? s : null;
  }
  items.forEach(function (el) {
    var s = src(el); if (s) new Image().src = s;
    el.addEventListener('mouseenter', function () {
      var s = src(el); if (!s) return;
      img.onload = function () {
        var top = el.getBoundingClientRect().top, h = box.offsetHeight;
        box.style.top = Math.max(16, Math.min(top, innerHeight - h - 16)) + 'px';
        box.classList.add('is-on');
      };
      img.src = s; if (img.complete) img.onload();
    });
    el.addEventListener('mouseleave', function () { box.classList.remove('is-on'); });
  });
  addEventListener('scroll', function () { box.classList.remove('is-on'); }, { passive: true });
})();

/* Ten quick clicks on the name, on the home page: the site with no
   stylesheet (/plain/). Ten more on the name there come back. */
(function () {
  'use strict';
  var name = document.querySelector('.rail__name[data-egg]'), n = 0, last = 0;
  if (!name) return;
  name.style.touchAction = 'manipulation';
  name.addEventListener('mousedown', function (e) { if (e.detail > 1) e.preventDefault(); });
  name.addEventListener('click', function (e) {
    e.preventDefault();
    var now = Date.now();
    n = now - last < 500 ? n + 1 : 1;
    last = now;
    if (n >= 10) location.href = '/plain/';
  });
})();
