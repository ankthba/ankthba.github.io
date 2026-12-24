/* One page becoming the next. The page being left is drawn, like smoke into
   a lamp, down into its own word in the menu, and the next one is let out
   of the word that was clicked. The home page goes in and out of my name in
   the corner.

   It uses nothing a browser might lack: the page being left notes where
   its words are, and the next one lays the same words out over itself
   before it is first drawn. A page is cut into thin bands, each moved,
   narrowed and slanted so that together they bend as one sheet. So it is in
   the head, not deferred. If anything goes wrong, the page is simply there. */
(function () {
  var root = document.documentElement;
  var KEPT = 'flow', IN = 400, OUT = 500, LATE = 280, BAND = 12;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!window.sessionStorage || !document.createTreeWalker) return;

  /* ---------- Reading a page ---------- */

  var LOOK = ['fontStyle', 'fontWeight', 'fontSize', 'fontFamily', 'letterSpacing', 'wordSpacing', 'fontVariantNumeric', 'fontVariantLigatures',
    'fontFeatureSettings', 'fontVariationSettings', 'textTransform', 'color'];

  function shows(el) {
    if (el.offsetWidth === 1) return false;
    for (var e = el; e && e !== document.body; e = e.parentElement) {
      var css = getComputedStyle(e);
      if (css.opacity === '0' || css.visibility === 'hidden') return false;
    }
    return true;
  }

  /* the words of a part of the page, in pieces no longer than a line */
  function pieces(part) {
    var out = [], range = document.createRange(), seen = new Map();
    var walk = document.createTreeWalker(part, NodeFilter.SHOW_TEXT), node;
    while ((node = walk.nextNode())) {
      var el = node.parentElement, text = node.nodeValue;
      if (!text.trim() || el.closest('script, style, noscript, svg, textarea, select')) continue;
      range.selectNodeContents(node);
      var whole = range.getBoundingClientRect();
      if (!whole.width || whole.bottom <= 0 || whole.top >= innerHeight) continue;
      if (!seen.has(el)) {
        var css = getComputedStyle(el), look = null;
        if (shows(el)) {
          look = {};
          LOOK.forEach(function (k) { look[k] = css[k]; });
        }
        seen.set(el, { look: look });
      }
      var how = seen.get(el);
      if (!how.look) continue;
      var piece = null, find = /\S+/g, word;
      var add = function (from, to) {
        range.setStart(node, from);
        range.setEnd(node, to);
        var box = range.getBoundingClientRect();
        if (!box.width) return;
        if (piece && Math.abs(piece.y - box.top) < 3 && box.left >= piece.x) {
          piece.t = text.slice(piece.from, to).replace(/\s+/g, ' ');
          piece.w = box.right - piece.x;
        } else {
          out.push(piece = { t: text.slice(from, to), from: from, x: box.left, y: box.top, w: box.width, h: box.height, look: how.look });
        }
      };
      while ((word = find.exec(text))) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        if (range.getClientRects().length < 2) add(word.index, word.index + word[0].length);
        else for (var i = 0; i < word[0].length; i++) add(word.index + i, word.index + i + 1);
      }
    }
    return out.filter(function (p) { return p.y + p.h > 0 && p.y < innerHeight; });
  }

  /* the box around some words */
  function around(list) {
    var x = Math.min.apply(null, list.map(function (p) { return p.x; })), y = Math.min.apply(null, list.map(function (p) { return p.y; }));
    return {
      x: x, y: y,
      w: Math.max.apply(null, list.map(function (p) { return p.x + p.w; })) - x,
      h: Math.max.apply(null, list.map(function (p) { return p.y + p.h; })) - y
    };
  }

  function parts(selector) {
    var out = [];
    document.querySelectorAll(selector).forEach(function (part) { out = out.concat(pieces(part)); });
    return out;
  }

  function place(el) {
    var b = el.getBoundingClientRect();
    return { x: b.left, y: b.top, w: b.width, h: b.height };
  }

  function menu() {
    var out = {};
    document.querySelectorAll('.masthead__nav > *').forEach(function (el) {
      if (el.offsetWidth) out[el.getAttribute('href') || 'search'] = el;
    });
    return out;
  }

  function pictures() {
    return Array.prototype.filter.call(document.querySelectorAll('.page img'), function (img) {
      var b = img.getBoundingClientRect();
      return b.width > 4 && b.bottom > 0 && b.top < innerHeight && shows(img);
    });
  }

  function drawn(list, coming) {
    return list.filter(function (i) { return coming ? i.currentSrc || i.src : i.complete && i.naturalWidth; }).slice(0, 40).map(function (img) {
      var p = place(img);
      p.src = img.currentSrc || img.src;
      /* with whatever is done to it: the resume is turned light in the dark */
      var css = getComputedStyle(img);
      p.fit = css.objectFit + ';object-position:' + css.objectPosition + ';filter:' + css.filter.replace(/url\([^#)]*(#[\w-]+)[^)]*\)/g, 'url($1)') + ';mix-blend-mode:' + css.mixBlendMode + ';opacity:' + css.opacity + ';background:' + css.backgroundColor;
      return p;
    });
  }

  function isHome() { return !!document.querySelector('.masthead--home'); }

  /* the entry about a page, or a link to it, with its words */
  function standsFor(path, link) {
    var one = link || Array.prototype.filter.call(document.querySelectorAll('.page a[href="' + path + '"]'), function (a) {
      return pieces(a).length;
    })[0];
    if (!one) return null;
    var entry = one.closest('.project-item');
    var of = pieces(entry && entry.querySelector('.project-item__title') || one);
    return of.length ? around(of) : null;
  }

  function keep(link) {
    if (still.matches || root.classList.contains('turning')) return;
    try {
      var at = {}, items = menu();
      Object.keys(items).forEach(function (k) { at[k] = place(items[k]); });
      var name = document.querySelector('.masthead__name');
      sessionStorage.setItem(KEPT, JSON.stringify({
        when: Date.now(), from: location.pathname, wide: innerWidth, home: isHome(), via: link && link.closest('.page') ? standsFor('', link) : null,
        words: parts('.page, .colophon').concat(isHome() && name ? pieces(name) : []), top: parts('.masthead__nav'), menu: at,
        name: name ? pieces(name) : [],
        /* the filters some pictures lean on go with them */
        lit: Array.prototype.map.call(document.querySelectorAll('.page svg filter[id]'), function (one) { return one.outerHTML; }).join(''),
        pictures: drawn(pictures())
      }));
    } catch (e) {}
  }

  function kept() {
    try {
      var got = JSON.parse(sessionStorage.getItem(KEPT));
      sessionStorage.removeItem(KEPT);
      if (got && Date.now() - got.when < 6000 && got.wide === innerWidth && got.from !== location.pathname) return got;
    } catch (e) {}
    return null;
  }

  /* ---------- Turning ---------- */

  function box(css, inside) {
    var el = document.createElement('div');
    el.style.cssText = 'position:absolute;' + css;
    if (inside) inside.appendChild(el);
    return el;
  }

  /* a piece of text, exactly where and as it is on the page */
  function write(p, inside, top) {
    var el = box('white-space:pre;left:' + p.x + 'px;top:' + (p.y - top) + 'px;height:' + p.h + 'px;line-height:' + p.h + 'px;', inside);
    LOOK.forEach(function (k) { el.style[k] = p.look[k]; });
    el.textContent = p.t;
    return el;
  }

  /* ---------- The sheet that bends ---------- */

  /* everything on a page, cut into bands across the window. A page that
     comes in has the colour of the paper, and covers what it passes over. */
  function sheetOf(list, pics, paper) {
    var el = box('left:0;top:0;width:100%;height:100%;', sheet), bands = [];
    for (var y = 0; y < innerHeight; y += BAND) {
      var one = box('left:0;top:0;width:100%;height:' + (BAND + 1) + 'px;overflow:hidden;transform-origin:0 0;will-change:transform;' + (paper ? 'background:' + paper + ';' : ''), el);
      for (var i = 0; i < pics.length; i++) {
        var p = pics[i];
        if (p.y >= y + BAND + 1 || p.y + p.h <= y) continue;
        var img = document.createElement('img');
        img.src = p.src;
        img.alt = '';
        img.style.cssText = 'position:absolute;max-width:none;margin:0;left:' + p.x + 'px;top:' + (p.y - y) + 'px;width:' + p.w + 'px;height:' + p.h + 'px;object-fit:' + p.fit;
        one.appendChild(img);
      }
      list.forEach(function (p) {
        /* letters reach a little out of their line */
        if (p.y - p.h * 0.2 < y + BAND && p.y + p.h * 1.2 > y) write(p, one, y);
      });
      one.style.transform = 'translate3d(0,' + y + 'px,0)';
      bands.push({ el: one, y: y });
    }
    return { el: el, bands: bands };
  }

  function soft(x) { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (x * 6 - 15) + 10); }

  /* how the sheet lies when it is `p` of the way into something small at
     `to`: first its sides bend towards that, then it is pulled in by them */
  function lie(it, to, p) {
    var W = innerWidth, H = innerHeight;
    var bend = soft(p / 0.62), pull = Math.max(0, (p - 0.16) / 0.84);
    pull = pull * pull * (1.6 - 0.6 * pull);
    var mouth = to.y + to.h / 2, neck = Math.min(1, Math.max(to.w * 1.3, 48) / W), mid = to.x + to.w / 2;
    var top = mouth * Math.min(1, bend * 1.15), down = H - top;
    function wide(y) { return 1 + (neck + (1 - neck) * soft((y - mouth) / (H * 1.02 - mouth)) - 1) * bend; }
    function centre(y) { return W / 2 + (mid - W / 2) * (1 - soft((y - mouth) / (H * 0.94 - mouth))) * bend; }
    it.bands.forEach(function (b) {
      var y = top + b.y * (down / H) - pull * down, high = BAND * (down / H);
      if (y + high <= top && p > 0) { if (!b.off) { b.off = true; b.el.style.visibility = 'hidden'; } return; }
      if (b.off) { b.off = false; b.el.style.visibility = ''; }
      /* each band is a true trapezoid, so its sides meet the next one's */
      var k = wide(y), l = centre(y) - W / 2 * k, k2 = wide(y + high), l2 = centre(y + high) - W / 2 * k2;
      var g = (k / k2 - 1) / BAND, far = 1 + g * BAND;
      b.el.style.transform = 'matrix3d(' + [k, 0, 0, 0, (l2 * far - l) / BAND, (high * far) / BAND + y * g, 0, g, 0, 0, 1, 0, l, y, 0, 1].map(function (n) { return n.toFixed(7); }).join(',') + ')';
    });
  }

  var sheet = null, before = null, frame = 0;

  /* a phone says it was resized as a page opens, and as its address bar
     comes and goes; only a new width is one */
  var width = innerWidth;
  function resized() { if (innerWidth !== width) end(); }

  function end() {
    var items;
    if (sheet) sheet.remove();
    sheet = before = null;
    cancelAnimationFrame(frame);
    Object.keys(items = menu()).forEach(function (k) { items[k].style.transform = items[k].style.opacity = ''; });
    root.classList.remove('turning', 'turning-set');
    removeEventListener('wheel', end);
    removeEventListener('touchmove', end);
    removeEventListener('resize', resized);
    removeEventListener('keydown', end);
    dispatchEvent(new Event('turned'));
  }

  /* the page as it was left, laid over the new one until that is ready */
  function hold(old) {
    before = old;
    root.classList.add('turning');
    sheet = document.createElement('div');
    sheet.className = 'turn';
    sheet.setAttribute('aria-hidden', 'true');
    sheet.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;overflow:hidden;z-index:2147483646;pointer-events:none;';
    if (old.lit) box('width:0;height:0;overflow:hidden;', sheet).innerHTML = '<svg width="0" height="0">' + old.lit + '</svg>';
    old.sheet = sheetOf(old.words, old.pictures);
    old.topEl = box('left:0;top:0;width:100%;', sheet);
    old.top.concat(old.home ? [] : old.name).forEach(function (p) { write(p, old.topEl, 0); });
    root.appendChild(sheet);
    width = innerWidth;
    addEventListener('resize', resized);
    ['wheel', 'touchmove', 'keydown'].forEach(function (what) { addEventListener(what, end, { passive: true }); });
    setTimeout(function () { if (before === old) end(); }, 4000);
  }

  function turn() {
    var old = before;
    if (!old || !sheet) return;
    root.classList.add('turning-set');
    root.classList.remove('turning');
    var pics = drawn(pictures(), true);
    root.classList.add('turning');
    var home = isHome(), items = menu(), name = document.querySelector('.masthead__name');
    var words = parts('.page, .colophon').concat(home && name ? pieces(name) : []);

    /* what the one goes into, and what the other comes out of */
    function whole(list) { return list.length ? around(list) : null; }
    var into = old.home ? (name && !home ? whole(pieces(name)) : null) : items[old.from] ? place(items[old.from]) : standsFor(old.from);
    var from = home ? whole(old.name) : old.via || (items[location.pathname] ? place(items[location.pathname]) : null);
    /* with the menu in rows, the mouth is under all of them, so nothing
       passes over the other words */
    var bar = Object.keys(items).reduce(function (y, k) { var b = place(items[k]); return Math.max(y, b.y + b.h); }, 0);
    function under(to, inside) {
      if (!to || inside || to.y >= bar || bar < to.y + to.h * 1.8) return to;
      return { x: to.x, y: bar, w: to.w, h: 0 };
    }
    var edge = { x: innerWidth / 2 - 20, y: 0, w: 40, h: 0 };
    into = under(into) || edge;
    from = under(from, old.via) || edge;

    var next = sheetOf(words, pics, getComputedStyle(document.body).backgroundColor);
    next.el.style.visibility = 'hidden';
    old.topEl.remove();

    /* the menu's own words move up to make room, or back */
    var moves = [], fresh = [];   /* fresh: only in this page's menu, there once the rest has made room */
    Object.keys(items).forEach(function (k) {
      var was = old.menu[k], now = place(items[k]);
      if (!was) { items[k].style.opacity = '0'; fresh.push(items[k]); }
      if (was && was.y + was.h > 0 && (Math.abs(was.x - now.x) > 0.5 || Math.abs(was.y - now.y) > 0.5)) moves.push([items[k], was.x - now.x, was.y - now.y]);
    });
    /* my name in the corner is there once the home page is in it */
    if (name && old.home && !home) name.style.opacity = '0';

    before = null;
    var mine = sheet, began = 0;
    (function step(now) {
      if (sheet !== mine) { if (name) name.style.opacity = ''; return; }
      began = began || now || 0;
      var t = began ? now - began : 0, a = Math.min(1, t / IN), b = Math.max(0, Math.min(1, (t - LATE) / OUT));
      lie(old.sheet, into, a);
      if (a === 1) { fresh.forEach(function (el) { el.style.opacity = ''; }); old.sheet.el.style.visibility = 'hidden'; if (name) name.style.opacity = ''; }
      if (b > 0) {
        next.el.style.visibility = '';
        lie(next, from, Math.pow(1 - b, 1.7));
      }
      var m = 1 - soft(t / (LATE + OUT * 0.6));
      moves.forEach(function (one) { one[0].style.transform = 'translate(' + one[1] * m + 'px,' + one[2] * m + 'px)'; });
      if (b === 1) return end();
      frame = requestAnimationFrame(step);
    })(0);
  }

  function safely(what) {
    return function (a) { try { what(a); } catch (e) { end(); var n = document.querySelector('.masthead__name'); if (n) n.style.opacity = ''; } };
  }

  /* once the page is laid out and its typeface is in */
  function ready() {
    var fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    var soon = new Promise(function (go) { setTimeout(go, 350); });
    /* and the pictures in sight are ready to draw */
    var seen = Array.prototype.filter.call(document.querySelectorAll('.page img[src]'), function (img) {
      var b = img.getBoundingClientRect();
      return img.decode && img.complete && b.width > 4 && b.bottom > 0 && b.top < innerHeight;
    }).map(function (img) { return img.decode().catch(function () {}); });
    Promise.race([Promise.all(seen.concat(fonts)), soon]).then(function () { requestAnimationFrame(safely(turn)); });
  }

  function arrive() {
    if (still.matches) return;
    var old = kept();
    if (!old) return;
    hold(old);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(ready); }, { once: true });
    else ready();
  }

  /* ---------- Coming and going ---------- */

  addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest && event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download') || link.origin !== location.origin || link.pathname === location.pathname) return;
    safely(keep)(link);
  });
  addEventListener('pagehide', safely(function () { end(); }));
  addEventListener('pageshow', function (event) {
    if (event.persisted) { end(); try { sessionStorage.removeItem(KEPT); } catch (e) {} }
  });

  /* a page made ready ahead of time begins when it is first shown */
  if (document.prerendering) document.addEventListener('prerenderingchange', safely(arrive), { once: true });
  else safely(arrive)();

  /* The next page is made ready while its link is pointed at, so the
     motion starts on the click. */
  if (window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules')) {
    var rules = document.createElement('script');
    rules.type = 'speculationrules';
    rules.textContent = JSON.stringify({ prerender: [{
      where: { and: [
        { href_matches: '/*' },
        { not: { href_matches: '/*.(pdf|zip|vcf|webp|jpg|jpeg|png)' } },
        { not: { selector_matches: '[target="_blank"], [download]' } }
      ] },
      eagerness: 'moderate'
    }] });
    document.head.appendChild(rules);
  }
})();
