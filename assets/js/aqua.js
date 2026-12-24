'use strict';

/* The Aqua look (aqua.css): every page but Music can be set the way
 * Mac OS X drew things in the early 2000s, as a desktop.
 *
 * The switch is a fourth word in the footer, after System, Light and
 * Dark. It is kept apart from theirs: localStorage "look" is "aqua" or
 * absent, the class "aqua" on the root is all the CSS needs, and a line
 * in each page's head puts it there before paint.
 *
 * Switched on, the page itself steps aside and this file builds the
 * desktop over it: a menu bar with real menus, a Dock, Spotlight, the
 * pages lying on the desktop as files, and windows. Each window is a page of the site in a frame of its own
 * (the page's head marks it "aq-in", and aqua.css then draws it as a
 * bare document), so every page keeps its own scripts and styles. A
 * link to another page, followed inside a window, opens that page in a
 * window of its own. Windows drag by their title bars, resize from the
 * corner, and their three lights close, minimise to the Dock, and zoom.
 *
 * Leaving Aqua (the Apple menu) goes to the page of the front window.
 * Loaded after theme.js and site.js, whose search Spotlight asks. */

(function () {
  var KEY = 'look';
  var root = document.documentElement;

  /* inside one of the desktop's windows a page is only a document */
  if (window.top !== window.self) return;

  var FONT = '"Lucida Grande"';
  var desk = null;

  function keep(on) {
    try {
      if (on) localStorage.setItem(KEY, 'aqua');
      else localStorage.removeItem(KEY);
    } catch (e) {}
  }

  function start() {
    root.classList.add('aqua');
    if (!desk) desk = desktop();
  }

  /* out of Aqua: to the page in front, in the theme asked for (if any) */
  function leave(theme) {
    keep(false);
    try {
      if (theme === 'light' || theme === 'dark') localStorage.setItem('theme', theme);
      else if (theme === 'system') localStorage.removeItem('theme');
    } catch (e) {}
    var to = desk && desk.front() ? desk.front().path : location.pathname;
    if (to === location.pathname || (to === '/about/' && location.pathname === '/')) location.reload();
    else location.href = to;
  }

  /* the switch in the footer */
  var toggle = document.querySelector('.theme-toggle');
  if (toggle) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'theme-toggle__option';
    button.textContent = 'Aqua';
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', function () { keep(true); start(); });
    toggle.appendChild(button);
  }

  window.addEventListener('storage', function (event) {
    if (event.key !== KEY) return;
    if (event.newValue === 'aqua') start();
    else if (root.classList.contains('aqua')) location.reload();
  });

  if (root.classList.contains('aqua')) start();

  /* ------------------------------------------------------------------ */

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function desktop() {
    /* the pages, from the page's own navigation */
    var pages = [];
    var links = document.querySelectorAll('.masthead__nav a.masthead__nav-link');
    if (!links.length) links = document.querySelectorAll('.page--home > .index--run a');
    links.forEach(function (link) {
      var name = link.querySelector('.index__name');
      var text = (name ? name.textContent
        : link.firstChild && link.firstChild.nodeType === 3 ? link.firstChild.textContent : link.textContent).trim();
      if (text) pages.push({ name: text, href: link.getAttribute('href') });
    });
    if (!pages.length) {
      ['Work', 'Education', 'Projects', 'Photos', 'Research', 'Design', 'Writing', 'Music', 'Things', 'Press', 'Resume', 'Contact']
        .forEach(function (name) { pages.push({ name: name, href: '/' + name.toLowerCase() + '/' }); });
    }

    var space = el('div', 'aq-desktop');
    document.body.appendChild(space);

    /* ---------------- files ----------------
       Every page is a document lying on the desktop, in columns from
       the top right as the Finder lays them. A click selects one, a
       double click (or Return, or a tap) opens it */
    var SHEET = '<svg viewBox="0 0 48 48" aria-hidden="true"><defs>' +
      '<linearGradient id="aq-sheet" x1="0" y1="0" x2="1" y2="1"><stop offset="0.35" stop-color="#fff"/><stop offset="1" stop-color="#d9dce2"/></linearGradient>' +
      '<linearGradient id="aq-fold" x1="0" y1="1" x2="1" y2="0"><stop offset="0.1" stop-color="#fff"/><stop offset="0.55" stop-color="#c2c6cd"/></linearGradient></defs>' +
      '<path d="M8.5 2.5h20.5l10.5 10.5v32.500h-31z" fill="url(#aq-sheet)" stroke="#6f737a"/>' +
      '<path d="M14 19.500h20M14 23.500h20M14 27.500h20M14 31.500h20M14 35.500h12" stroke="#c9ccd2"/>' +
      '<path d="M29 2.500v10.500h10.500z" fill="url(#aq-fold)" stroke="#6f737a" stroke-linejoin="round"/></svg>';
    var files = el('div', 'aq-files');
    [{ name: 'Home', href: '/' }].concat(pages).forEach(function (page) {
      var file = el('button', 'aq-file');
      file.type = 'button';
      /* its own icon; the plain sheet if there is none for it */
      var art = new Image();
      art.className = 'aq-file__art';
      art.alt = '';
      art.draggable = false;
      art.onerror = function () { file.insertAdjacentHTML('afterbegin', SHEET); art.remove(); };
      art.src = '/assets/img/aqua/files/' + page.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.webp';
      file.appendChild(art);
      file.appendChild(el('span', 'aq-file__name', page.name));
      file.addEventListener('click', function (event) {
        files.querySelectorAll('.is-picked').forEach(function (f) { f.classList.remove('is-picked'); });
        file.classList.add('is-picked');
        /* a finger has no double click; nor has the keyboard */
        if (!event.detail || event.pointerType === 'touch' || matchMedia('(hover: none)').matches) open(page.href);
      });
      file.addEventListener('dblclick', function () { open(page.href); });
      files.appendChild(file);
    });
    space.addEventListener('pointerdown', function (event) {
      if (event.target === space || event.target === files) {
        files.querySelectorAll('.is-picked').forEach(function (f) { f.classList.remove('is-picked'); });
      }
    });
    space.appendChild(files);

    /* ---------------- windows ---------------- */
    var wins = [];
    var top = 10;
    var opened = 0;
    var current = null;

    function area() { return space.getBoundingClientRect(); }

    function open(href) {
      var url = new URL(href, location.href);
      /* home is a name on an empty page; a window wants something to read */
      if (url.pathname === '/') url.pathname = '/about/';
      var had = wins.filter(function (w) { return w.path === url.pathname; })[0];
      if (had) {
        if (url.hash) try { had.frame.contentWindow.location.hash = url.hash; } catch (e) {}
        restore(had);
        focus(had);
        return had;
      }

      var box = area();
      var wide = /^\/(photos|lagunita|design|things)\//.test(url.pathname);
      var width = Math.min(box.width - 24, wide ? 980 : 720);
      var height = Math.min(box.height - 86, 640);
      var step = (opened++ % 6) * 24;
      var w = { path: url.pathname, title: '' };

      w.el = el('section', 'aq-window');
      w.el.style.width = width + 'px';
      w.el.style.height = height + 'px';
      w.el.style.left = Math.max(8, Math.min(box.width - width - 8, (box.width - width) / 2 - 60 + step)) + 'px';
      w.el.style.top = (14 + step) + 'px';

      var bar = el('div', 'aq-titlebar');
      var lights = el('span', 'aq-lights');
      [['close', 'Close', close], ['min', 'Minimize', minimize], ['zoom', 'Zoom', zoom]].forEach(function (l) {
        var light = el('button', 'aq-light aq-light--' + l[0]);
        light.type = 'button';
        light.setAttribute('aria-label', l[1]);
        light.addEventListener('click', function () { l[2](w); });
        lights.appendChild(light);
      });
      bar.appendChild(lights);
      w.name = el('span', 'aq-titlebar__title', ' ');
      bar.appendChild(w.name);
      w.el.appendChild(bar);

      w.frame = el('iframe', 'aq-window__doc');
      w.frame.src = url.href;
      w.frame.addEventListener('load', function () { wire(w); });
      w.el.appendChild(w.frame);

      var foot = el('div', 'aq-window__foot');
      var grip = el('span', 'aq-grip');
      foot.appendChild(grip);
      w.el.appendChild(foot);

      drag(bar, w, false);
      drag(grip, w, true);
      bar.addEventListener('dblclick', function (event) {
        if (!event.target.closest('.aq-light')) minimize(w);
      });
      w.el.addEventListener('pointerdown', function () { focus(w); });

      space.appendChild(w.el);
      wins.push(w);
      focus(w);
      return w;
    }

    /* once its page is in: its title, and its clicks and keys */
    function wire(w) {
      var doc, view;
      try { doc = w.frame.contentDocument; view = w.frame.contentWindow; } catch (e) { return; }
      if (!doc || !view) return;
      doc.documentElement.classList.add('aq-in');
      w.path = view.location.pathname;
      w.title = (doc.title || '').split(' | ')[0] || 'Untitled';
      w.name.textContent = w.title;
      w.frame.title = w.title;
      refresh();

      doc.addEventListener('pointerdown', function () { shut(); spot.close(); focus(w); }, true);
      doc.addEventListener('click', function (event) {
        if (event.target.closest('.kbar-open')) {
          event.preventDefault();
          event.stopPropagation();
          spot.open();
          return;
        }
        var a = event.target.closest('a[href]');
        if (!a || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        var to;
        try { to = new URL(a.href, view.location.href); } catch (e) { return; }
        if (!/^https?:$/.test(to.protocol)) return;
        if (to.origin !== location.origin || !/(\/|\.html)$/.test(to.pathname)) {
          a.target = '_blank';
          a.rel = 'noopener';
          return;
        }
        if (to.pathname === view.location.pathname) return;
        event.preventDefault();
        event.stopPropagation();
        open(to.href);
      }, true);
      doc.addEventListener('keydown', keys, true);
    }

    function focus(w) {
      if (current === w && w.el.classList.contains('is-front')) return;
      current = w;
      w.el.style.zIndex = ++top;
      wins.forEach(function (other) { other.el.classList.toggle('is-front', other === w); });
      refresh();
    }

    function next() {
      var left = wins.filter(function (w) { return !w.min; })
        .sort(function (a, b) { return b.el.style.zIndex - a.el.style.zIndex; });
      current = null;
      wins.forEach(function (w) { w.el.classList.remove('is-front'); });
      if (left[0]) focus(left[0]);
      else refresh();
    }

    function close(w) {
      restore(w, true);
      w.el.remove();
      wins.splice(wins.indexOf(w), 1);
      next();
    }

    /* to the Dock: the window shrinks toward a tile that brings it back */
    function minimize(w) {
      if (w.min) return;
      w.min = true;
      w.tile = el('button', 'aq-dock__mini');
      w.tile.type = 'button';
      w.tile.setAttribute('aria-label', 'Restore ' + w.title);
      w.tile.appendChild(el('span', 'aq-dock__mini-page'));
      w.tile.appendChild(el('span', 'aq-dock__label', w.title));
      w.tile.addEventListener('click', function () { restore(w); focus(w); });
      minis.appendChild(w.tile);
      dock.classList.add('has-minis');
      var from = w.el.getBoundingClientRect();
      var to = w.tile.getBoundingClientRect();
      w.el.style.transformOrigin = '0 0';
      w.el.style.transform = 'translate(' + (to.left - from.left) + 'px,' + (to.top - from.top) + 'px) scale(' +
        (to.width / from.width) + ',' + (to.height / from.height) + ')';
      w.el.classList.add('is-min');
      next();
    }

    function restore(w, quiet) {
      if (!w.min) return;
      w.min = false;
      if (w.tile) w.tile.remove();
      w.tile = null;
      if (!minis.children.length) dock.classList.remove('has-minis');
      if (quiet) return;
      w.el.style.transform = '';
      w.el.classList.remove('is-min');
    }

    function zoom(w) {
      var box = area();
      if (w.was) {
        ['left', 'top', 'width', 'height'].forEach(function (k) { w.el.style[k] = w.was[k]; });
        w.was = null;
        return;
      }
      w.was = { left: w.el.style.left, top: w.el.style.top, width: w.el.style.width, height: w.el.style.height };
      w.el.style.left = '6px';
      w.el.style.top = '6px';
      w.el.style.width = (box.width - 12) + 'px';
      w.el.style.height = (box.height - 74) + 'px';
    }

    /* moving by the title bar, sizing by the corner */
    function drag(handle, w, sizing) {
      handle.addEventListener('pointerdown', function (event) {
        if (event.button || event.target.closest('.aq-light')) return;
        event.preventDefault();
        focus(w);
        var box = area();
        var rect = w.el.getBoundingClientRect();
        var x = event.clientX, y = event.clientY;
        document.body.classList.add('aq-dragging');
        handle.setPointerCapture(event.pointerId);
        function move(e) {
          var dx = e.clientX - x, dy = e.clientY - y;
          if (sizing) {
            w.el.style.width = Math.max(300, rect.width + dx) + 'px';
            w.el.style.height = Math.max(180, rect.height + dy) + 'px';
          } else {
            w.el.style.left = Math.max(60 - rect.width, Math.min(box.width - 60, rect.left - box.left + dx)) + 'px';
            w.el.style.top = Math.max(0, Math.min(box.height - 30, rect.top - box.top + dy)) + 'px';
          }
          w.was = null;
        }
        function end() {
          document.body.classList.remove('aq-dragging');
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', end);
          handle.removeEventListener('pointercancel', end);
        }
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
      });
    }

    /* ---------------- the menu bar ---------------- */
    var bar = el('nav', 'aq-menubar');
    bar.setAttribute('aria-label', 'Menu bar');
    var menu = null;      /* the open one: { title, list } */

    var apple = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
    var titles = [
      { cls: 'aq-menubar__apple' + (apple ? '' : ' aq-menubar__apple--orb'), text: apple ? '' : '', label: 'Apple menu', items: function () {
        return [
          { text: 'About This Site', act: function () { open('/'); } },
          null,
          { text: 'Leave Aqua', off: true },
          { text: 'System Look', act: function () { leave('system'); } },
          { text: 'Light Look', act: function () { leave('light'); } },
          { text: 'Dark Look', act: function () { leave('dark'); } }
        ];
      } },
      { cls: 'aq-menubar__app', text: 'Finder', items: function () {
        return [
          { text: 'Close Window', off: !current, act: function () { close(current); } },
          { text: 'Minimize Window', off: !current, act: function () { minimize(current); } },
          { text: 'Zoom Window', off: !current, act: function () { zoom(current); } },
          null,
          { text: 'Close All', off: !wins.length, act: function () { wins.slice().forEach(close); } }
        ];
      } },
      { text: 'Go', items: function () {
        return [{ text: 'Home', act: function () { open('/'); } }].concat(pages.map(function (p) {
          return { text: p.name, act: function () { open(p.href); } };
        }), [null, { text: 'Find…', act: function () { spot.open(); } }]);
      } },
      { text: 'Window', items: function () {
        if (!wins.length) return [{ text: 'No Windows', off: true }];
        return wins.map(function (w) {
          return { text: w.title || 'Untitled', mark: w === current, act: function () { restore(w); focus(w); } };
        });
      } }
    ];

    titles.forEach(function (t) {
      t.el = el('button', 'aq-menubar__item' + (t.cls ? ' ' + t.cls : ''), t.text);
      t.el.type = 'button';
      t.el.setAttribute('aria-haspopup', 'menu');
      if (t.label) t.el.setAttribute('aria-label', t.label);
      t.el.addEventListener('pointerdown', function (event) {
        event.preventDefault();
        if (menu && menu.title === t) shut(); else show(t);
      });
      t.el.addEventListener('pointerenter', function () { if (menu && menu.title !== t) show(t); });
      t.el.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ' || event.key === 'ArrowDown') {
          event.preventDefault();
          show(t);
          var first = menu.list.querySelector('button:not(:disabled)');
          if (first) first.focus();
        }
      });
      bar.appendChild(t.el);
    });
    var appName = titles[1].el;

    function show(t) {
      shut();
      spot.close();
      var list = el('div', 'aq-menu');
      list.setAttribute('role', 'menu');
      t.items().forEach(function (item) {
        if (!item) { list.appendChild(el('div', 'aq-menu__sep')); return; }
        var row = el('button', 'aq-menu__item' + (item.mark ? ' is-marked' : ''), item.text);
        row.type = 'button';
        row.setAttribute('role', 'menuitem');
        row.disabled = !!item.off;
        row.addEventListener('pointerenter', function () { if (!row.disabled) row.focus(); });
        row.addEventListener('click', function () { shut(); if (item.act) item.act(); });
        list.appendChild(row);
      });
      list.addEventListener('keydown', function (event) {
        var rows = Array.prototype.slice.call(list.querySelectorAll('button:not(:disabled)'));
        var at = rows.indexOf(document.activeElement);
        if (event.key === 'ArrowDown') { event.preventDefault(); (rows[at + 1] || rows[0]).focus(); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); (rows[at - 1] || rows[rows.length - 1]).focus(); }
      });
      var at = t.el.getBoundingClientRect();
      list.style.left = Math.max(0, Math.min(at.left, innerWidth - 220)) + 'px';
      document.body.appendChild(list);
      t.el.classList.add('is-open');
      document.body.classList.add('aq-menu-open');
      menu = { title: t, list: list };
    }

    function shut() {
      if (!menu) return;
      menu.list.remove();
      menu.title.el.classList.remove('is-open');
      document.body.classList.remove('aq-menu-open');
      menu = null;
    }

    function refresh() {
      appName.textContent = current ? current.title || 'Untitled' : 'Finder';
    }

    var clock = el('span', 'aq-menubar__clock');
    function tell() {
      var now = new Date();
      clock.textContent = now.toLocaleDateString('en-US', { weekday: 'short' }) + ' ' +
        now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    }
    tell();
    setInterval(tell, 15000);
    bar.appendChild(clock);

    /* ---------------- Spotlight ---------------- */
    var spot = (function () {
      var way = el('button', 'aq-menubar__item aq-menubar__spot');
      way.type = 'button';
      way.setAttribute('aria-label', 'Spotlight');
      way.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.6" cy="6.6" r="3.6"/><path d="M9.4 9.4 13 13"/></svg>';
      bar.appendChild(way);

      var panel = el('div', 'aq-spotlight');
      panel.hidden = true;
      var head = el('label', 'aq-spotlight__bar');
      head.appendChild(el('span', 'aq-spotlight__name', 'Spotlight'));
      var input = el('input', 'aq-spotlight__field');
      input.type = 'text';
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('aria-label', 'Spotlight');
      head.appendChild(input);
      panel.appendChild(head);
      var list = el('div', 'aq-spotlight__list');
      panel.appendChild(list);
      document.body.appendChild(panel);

      var shown = [];
      var active = 0;

      function find(q) {
        if (!q) return [];
        if (window.siteSearch) return window.siteSearch.results(q).items.slice(0, 16);
        var low = q.toLowerCase();
        return [{ title: 'Home', href: '/' }].concat(pages.map(function (p) { return { title: p.name, href: p.href }; }))
          .filter(function (p) { return p.title.toLowerCase().indexOf(low) > -1; })
          .map(function (p) { return { group: 'Pages', title: p.title, sub: '', url: p.href }; });
      }

      /* the best match first, as the Top Hit; the rest under their kinds */
      function render() {
        var q = input.value.trim();
        var found = find(q);
        shown = [];
        list.textContent = '';
        panel.classList.toggle('has-results', !!q);
        if (!q) return;
        if (!found.length) {
          list.appendChild(el('p', 'aq-spotlight__none', 'No results'));
          return;
        }
        var groups = [['Top Hit', [found[0]]]];
        found.slice(1).forEach(function (item) {
          var name = item.group === 'Do' ? 'Actions' : item.group || 'Pages';
          var group = groups.filter(function (g) { return g[0] === name; })[0];
          if (!group) groups.push(group = [name, []]);
          group[1].push(item);
        });
        groups.forEach(function (group) {
          var block = el('div', 'aq-spotlight__group');
          block.appendChild(el('span', 'aq-spotlight__kind', group[0]));
          var rows = el('div', 'aq-spotlight__rows');
          group[1].forEach(function (item) {
            var i = shown.length;
            shown.push(item);
            var row = el('button', 'aq-spotlight__row');
            row.type = 'button';
            row.tabIndex = -1;
            row.appendChild(el('span', 'aq-spotlight__title', item.title));
            if (item.sub) row.appendChild(el('span', 'aq-spotlight__sub', item.sub));
            row.addEventListener('pointermove', function () { pick(i); });
            row.addEventListener('click', function () { go(item); });
            rows.appendChild(row);
          });
          block.appendChild(rows);
          list.appendChild(block);
        });
        active = Math.min(active, shown.length - 1);
        pick(active);
      }

      function pick(i) {
        active = i;
        list.querySelectorAll('.aq-spotlight__row').forEach(function (row, n) {
          row.classList.toggle('is-picked', n === i);
          if (n === i) row.scrollIntoView({ block: 'nearest' });
        });
      }

      function go(item) {
        var target = item.url;
        shutSpot();
        if (/^theme:/.test(target)) { leave(target.slice(6)); return; }
        if (/^copy:/.test(target)) { if (navigator.clipboard) navigator.clipboard.writeText(target.slice(5)); return; }
        if (/^mailto:/.test(target)) { location.href = target; return; }
        var url = new URL(target, location.href);
        if (url.origin !== location.origin || !/(\/|\.html)$/.test(url.pathname)) {
          window.open(url.href, '_blank', 'noopener');
          return;
        }
        open(url.href);
      }

      function openSpot() {
        shut();
        panel.hidden = false;
        way.classList.add('is-open');
        input.value = '';
        active = 0;
        render();
        input.focus();
        if (window.siteSearch) window.siteSearch.build().then(function () { if (!panel.hidden) render(); });
      }

      function shutSpot() {
        if (panel.hidden) return;
        panel.hidden = true;
        way.classList.remove('is-open');
      }

      way.addEventListener('pointerdown', function (event) {
        event.preventDefault();
        if (panel.hidden) openSpot(); else shutSpot();
      });
      way.addEventListener('click', function (event) {
        if (!event.detail && panel.hidden) openSpot();   /* from the keyboard */
      });
      input.addEventListener('input', function () { active = 0; render(); });
      input.addEventListener('keydown', function (event) {
        if (event.key === 'Escape') { event.preventDefault(); shutSpot(); return; }
        if (!shown.length) return;
        if (event.key === 'ArrowDown') { event.preventDefault(); pick((active + 1) % shown.length); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); pick((active - 1 + shown.length) % shown.length); }
        else if (event.key === 'Enter') { event.preventDefault(); go(shown[active]); }
      });

      return {
        open: openSpot,
        close: shutSpot,
        toggle: function () { if (panel.hidden) openSpot(); else shutSpot(); },
        holds: function (node) { return panel.contains(node) || way.contains(node); }
      };
    })();

    document.body.appendChild(bar);

    /* the keys, here and (wire) in every window: search, and escape */
    function keys(event) {
      var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        event.stopImmediatePropagation();
        spot.toggle();
      } else if (event.key === '/' && !typing) {
        event.preventDefault();
        event.stopImmediatePropagation();
        spot.open();
      } else if (event.key === 'Escape') {
        shut();
        spot.close();
      }
    }
    window.addEventListener('keydown', keys, true);

    document.addEventListener('pointerdown', function (event) {
      if (menu && !bar.contains(event.target) && !menu.list.contains(event.target)) shut();
      if (!spot.holds(event.target)) spot.close();
    });

    /* ---------------- the Dock ---------------- */
    var dock = el('nav', 'aq-dock');
    dock.setAttribute('aria-label', 'Dock');
    var icons = [];
    document.querySelectorAll('.social a').forEach(function (a) {
      var name = a.getAttribute('aria-label') || '';
      if (icons.some(function (i) { return i.getAttribute('data-aq') === name.toLowerCase(); })) return;
      var icon = a.cloneNode(true);
      icon.className = 'aq-dock__icon';
      icon.removeAttribute('title');
      icon.setAttribute('data-aq', name.toLowerCase());
      /* its icon, drawn as Aqua drew them; the glass bead if it is missing */
      var art = new Image();
      art.className = 'aq-dock__art';
      art.alt = '';
      art.draggable = false;
      art.onerror = function () { art.remove(); icon.classList.remove('has-art'); };
      art.src = '/assets/img/aqua/dock/' + name.toLowerCase() + '.webp?v=2';
      icon.classList.add('has-art');
      icon.insertBefore(art, icon.firstChild);
      icon.appendChild(el('span', 'aq-dock__label', name));
      dock.appendChild(icon);
      icons.push(icon);
    });
    var minis = el('span', 'aq-dock__minis');
    dock.appendChild(minis);
    dock.addEventListener('mousemove', function (event) {
      icons.forEach(function (icon) {
        var box = icon.getBoundingClientRect();
        var away = Math.abs(event.clientX - (box.left + box.width / 2));
        var near = Math.max(0, 1 - away / 130);
        icon.style.setProperty('--s', (1 + 0.75 * near * near).toFixed(3));
      });
    });
    dock.addEventListener('mouseleave', function () {
      icons.forEach(function (icon) { icon.style.removeProperty('--s'); });
    });
    document.body.appendChild(dock);

    /* the page that was asked for is the first window */
    open(location.pathname + location.hash);

    return { front: function () { return current; }, open: open };
  }
})();
