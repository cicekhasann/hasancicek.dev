/* ============================================================================
   hasancicek.dev — Nodeveil OS (Polished Floating Window Manager)
   ----------------------------------------------------------------------------
   - Drag, resize (corner handle), double-click maximize/restore, minimize, close
   - Keyboard: Ctrl/Cmd+K Command Palette, Esc to close palette / active window
   - Right-click Unix desktop context menu
   - Theme-synced portrait in ~/about.txt
   - zsh shell with ArrowUp/Down history & Tab autocomplete
   - Continuous WebGL fluid background as live desktop wallpaper
   ========================================================================== */
(function (global) {
  'use strict';

  var root = document.documentElement;
  var STORAGE_KEY = 'hc-view';

  var PORTRAITS = {
    amethyst: 'assets/portre-aurora.webp?v=20261110b',
    crimson:  'assets/portre-crimson.webp?v=20261110b',
    sapphire: 'assets/portre-sapphire.webp?v=20261110b',
    titanium: 'assets/portre-titanium.webp?v=20261110b'
  };

  var PROJECTS = {
    cvegrid: {
      name: 'cvegrid',
      path: '~/projects/cvegrid',
      lang: 'Go · Bubbletea · SQLite',
      summary: 'Terminal-native threat intelligence and vulnerability dossier explorer. Multi-worker CVE sync with 242k+ indexed records and zero-allocation search.',
      repo: 'https://github.com/cicekhasann/cvegrid',
      files: ['main.go', 'internal/index/fts.go', 'internal/sync/nvd.go', 'ui/grid.go', 'README.md']
    },
    packetveil: {
      name: 'packetveil',
      path: '~/projects/packetveil',
      lang: 'C · eBPF · XDP',
      summary: 'Low-overhead L3/L4 packet inspection, passive flow fingerprinting, and real-time anomaly telemetry running directly at the kernel edge.',
      repo: 'https://github.com/cicekhasann/packetveil',
      files: ['bpf/xdp_inspect.c', 'src/ringbuf.c', 'src/flow.h', 'Makefile', 'README.md']
    },
    ringlimit: {
      name: 'ringlimit',
      path: '~/projects/ringlimit',
      lang: 'Go · Lock-Free Atomics',
      summary: 'Sub-microsecond ring-buffer rate limiter built for high-throughput edge gateways without mutex contention or heap churn.',
      repo: 'https://github.com/cicekhasann/ringlimit',
      files: ['ring.go', 'limiter_test.go', 'bench_test.go', 'go.mod', 'README.md']
    },
    walkv: {
      name: 'walkv',
      path: '~/projects/walkv',
      lang: 'Rust · Storage Engine',
      summary: 'Crash-safe write-ahead log key-value engine featuring CRC32C frame verification, log compaction, and deterministic recovery.',
      repo: 'https://github.com/cicekhasann/walkv',
      files: ['src/wal.rs', 'src/compaction.rs', 'src/crc.rs', 'Cargo.toml', 'README.md']
    },
    tlsvault: {
      name: 'tlsvault',
      path: '~/projects/tlsvault',
      lang: 'Go · mTLS · ACME',
      summary: 'Automated short-lived mTLS and ACME certificate rotation daemon designed for zero-trust self-hosted service fleets.',
      repo: 'https://github.com/cicekhasann/tlsvault',
      files: ['cmd/tlsvault/main.go', 'pkg/acme/client.go', 'pkg/pki/issuer.go', 'README.md']
    }
  };

  function triggerFluidBurst() {
    var api = global.FluidBackground;
    if (!api || !api.getInstance) return;
    var inst = api.getInstance();
    if (!inst || !inst.splat) return;
    for (var i = 0; i < 3; i++) {
      var a = Math.random() * Math.PI * 2;
      inst.splat(
        0.22 + Math.random() * 0.56,
        0.22 + Math.random() * 0.56,
        Math.cos(a) * 600,
        Math.sin(a) * 600,
        { r: 0.45 + Math.random() * 0.48, g: 0.35 + Math.random() * 0.48, b: 0.55 + Math.random() * 0.42 }
      );
    }
  }

  function syncThemePortrait() {
    var img = document.querySelector('.os-about__avatar');
    if (!img) return;
    var theme = root.getAttribute('data-theme') || 'amethyst';
    var nextSrc = PORTRAITS[theme] || PORTRAITS.titanium;
    if (img.getAttribute('src') !== nextSrc) {
      img.setAttribute('src', nextSrc);
    }
  }

  /* --------------------------------------------------------------------------
     View Mode Switching (studio <-> os)
     -------------------------------------------------------------------------- */
  function applyView(view, opts) {
    var mode = view === 'os' ? 'os' : 'studio';
    var prev = root.getAttribute('data-view') || 'studio';
    root.setAttribute('data-view', mode);

    var osSection = document.getElementById('os-view');
    var mainEl = document.getElementById('main');
    var footerEl = document.querySelector('.site-footer');

    if (osSection) {
      if (mode === 'os') osSection.removeAttribute('hidden');
      else osSection.setAttribute('hidden', '');
    }
    if (mainEl) mainEl.setAttribute('aria-hidden', mode === 'os' ? 'true' : 'false');
    if (footerEl) footerEl.setAttribute('aria-hidden', mode === 'os' ? 'true' : 'false');

    var btns = document.querySelectorAll('[data-view-btn]');
    for (var i = 0; i < btns.length; i++) {
      var active = btns[i].getAttribute('data-view-btn') === mode;
      btns[i].classList.toggle('is-active', active);
      btns[i].setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    try { localStorage.setItem(STORAGE_KEY, mode); } catch (e) {}

    if (opts && opts.userAction && prev !== mode) {
      window.scrollTo({ top: 0, behavior: 'auto' });
      triggerFluidBurst();
    }
  }

  /* --------------------------------------------------------------------------
     Window Manager (Drag, Resize, Maximize, Minimize, Close, Focus, Reset)
     -------------------------------------------------------------------------- */
  function initWindowManager() {
    var desktop = document.getElementById('os-desktop');
    if (!desktop) return null;

    var windows = Array.prototype.slice.call(desktop.querySelectorAll('.os-win'));
    var zTop = 20;

    function syncDockState() {
      var dockBtns = document.querySelectorAll('[data-os-open]');
      for (var i = 0; i < dockBtns.length; i++) {
        var id = dockBtns[i].getAttribute('data-os-open');
        var win = desktop.querySelector('.os-win[data-win="' + id + '"]');
        var isOpen = Boolean(win && !win.hasAttribute('hidden'));
        dockBtns[i].classList.toggle('is-running', isOpen);
      }
    }

    function focusWindow(win) {
      if (!win) return;
      zTop += 1;
      win.style.zIndex = String(zTop);
      for (var i = 0; i < windows.length; i++) {
        windows[i].classList.toggle('is-focused', windows[i] === win);
      }
    }

    function getFocusedWindow() {
      return desktop.querySelector('.os-win.is-focused:not([hidden])');
    }

    function openWindow(id) {
      var win = desktop.querySelector('.os-win[data-win="' + id + '"]');
      if (!win) return;
      if (global.innerWidth <= 820) {
        for (var i = 0; i < windows.length; i++) {
          if (windows[i] !== win) windows[i].setAttribute('hidden', '');
        }
      }
      var wasHidden = win.hasAttribute('hidden');
      win.removeAttribute('hidden');
      if (wasHidden) {
        win.classList.remove('is-opening');
        void win.offsetWidth;
        win.classList.add('is-opening');
      }
      focusWindow(win);
      syncDockState();
      if (id === 'terminal') {
        var inp = document.getElementById('os-term-input');
        if (inp) global.setTimeout(function () { inp.focus(); }, 40);
      }
    }

    function closeWindow(win) {
      if (!win) return;
      win.classList.remove('is-maximized', 'is-focused', 'is-opening');
      win.setAttribute('hidden', '');
      syncDockState();
    }

    function toggleMaximize(win) {
      if (!win || global.innerWidth <= 820) return;
      focusWindow(win);
      var isMax = win.classList.toggle('is-maximized');
      var maxBtn = win.querySelector('[data-win-max]');
      if (maxBtn) maxBtn.setAttribute('aria-pressed', isMax ? 'true' : 'false');
    }

    function resetLayout() {
      var isMobile = global.innerWidth <= 820;
      for (var i = 0; i < windows.length; i++) {
        var w = windows[i];
        w.style.left = '';
        w.style.top = '';
        w.style.right = '';
        w.style.bottom = '';
        w.style.width = '';
        w.style.height = '';
        w.style.transform = '';
        w.classList.remove('is-maximized', 'is-opening');
        var id = w.getAttribute('data-win');
        if (isMobile) {
          if (id === 'about') w.removeAttribute('hidden');
          else w.setAttribute('hidden', '');
        } else {
          if (id === 'about' || id === 'projects' || id === 'terminal') w.removeAttribute('hidden');
          else w.setAttribute('hidden', '');
        }
      }
      focusWindow(desktop.querySelector('.os-win[data-win="projects"]'));
      syncDockState();
    }

    windows.forEach(function (win) {
      win.addEventListener('pointerdown', function () {
        focusWindow(win);
      });

      var closeBtn = win.querySelector('[data-win-close]');
      if (closeBtn) {
        closeBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          closeWindow(win);
        });
      }

      var minBtn = win.querySelector('[data-win-min]');
      if (minBtn) {
        minBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          closeWindow(win);
        });
      }

      var maxBtn = win.querySelector('[data-win-max]');
      if (maxBtn) {
        maxBtn.addEventListener('click', function (e) {
          e.stopPropagation();
          toggleMaximize(win);
        });
      }

      // Title bar drag & double-click maximize
      var bar = win.querySelector('.os-win__bar');
      if (bar) {
        bar.addEventListener('dblclick', function (e) {
          if (e.target.closest('button')) return;
          toggleMaximize(win);
        });

        bar.addEventListener('pointerdown', function (e) {
          if (global.innerWidth <= 820 || win.classList.contains('is-maximized')) return;
          if (e.target.closest('button')) return;
          e.preventDefault();
          focusWindow(win);

          var rect = win.getBoundingClientRect();
          var parentRect = desktop.getBoundingClientRect();
          var offsetX = e.clientX - rect.left;
          var offsetY = e.clientY - rect.top;

          win.style.right = 'auto';
          win.style.bottom = 'auto';
          win.style.transform = 'none';
          win.style.left = Math.round(rect.left - parentRect.left) + 'px';
          win.style.top = Math.round(rect.top - parentRect.top) + 'px';

          win.classList.add('is-dragging');
          bar.setPointerCapture(e.pointerId);

          function onMove(ev) {
            var nextLeft = ev.clientX - parentRect.left - offsetX;
            var nextTop = ev.clientY - parentRect.top - offsetY;
            var maxLeft = Math.max(0, parentRect.width - rect.width);
            var maxTop = Math.max(0, parentRect.height - 44);
            nextLeft = Math.max(-rect.width * 0.35, Math.min(nextLeft, maxLeft + rect.width * 0.35));
            nextTop = Math.max(0, Math.min(nextTop, maxTop));
            win.style.left = Math.round(nextLeft) + 'px';
            win.style.top = Math.round(nextTop) + 'px';
          }

          function onUp(ev) {
            win.classList.remove('is-dragging');
            try { bar.releasePointerCapture(ev.pointerId); } catch (err) {}
            bar.removeEventListener('pointermove', onMove);
            bar.removeEventListener('pointerup', onUp);
            bar.removeEventListener('pointercancel', onUp);
          }

          bar.addEventListener('pointermove', onMove);
          bar.addEventListener('pointerup', onUp);
          bar.addEventListener('pointercancel', onUp);
        });
      }

      // Corner resize handle
      var grip = win.querySelector('.os-win__resize');
      if (grip) {
        grip.addEventListener('pointerdown', function (e) {
          if (global.innerWidth <= 820 || win.classList.contains('is-maximized')) return;
          e.preventDefault();
          e.stopPropagation();
          focusWindow(win);

          var rect = win.getBoundingClientRect();
          var parentRect = desktop.getBoundingClientRect();
          var startX = e.clientX;
          var startY = e.clientY;
          var startW = rect.width;
          var startH = rect.height;

          win.style.right = 'auto';
          win.style.bottom = 'auto';
          win.style.transform = 'none';
          win.style.left = Math.round(rect.left - parentRect.left) + 'px';
          win.style.top = Math.round(rect.top - parentRect.top) + 'px';
          win.classList.add('is-dragging');
          grip.setPointerCapture(e.pointerId);

          function onResizeMove(ev) {
            var maxW = parentRect.width - (rect.left - parentRect.left) - 12;
            var maxH = parentRect.height - (rect.top - parentRect.top) - 12;
            var nextW = Math.max(320, Math.min(startW + (ev.clientX - startX), maxW));
            var nextH = Math.max(200, Math.min(startH + (ev.clientY - startY), maxH));
            win.style.width = Math.round(nextW) + 'px';
            win.style.height = Math.round(nextH) + 'px';
          }

          function onResizeUp(ev) {
            win.classList.remove('is-dragging');
            try { grip.releasePointerCapture(ev.pointerId); } catch (err) {}
            grip.removeEventListener('pointermove', onResizeMove);
            grip.removeEventListener('pointerup', onResizeUp);
            grip.removeEventListener('pointercancel', onResizeUp);
          }

          grip.addEventListener('pointermove', onResizeMove);
          grip.addEventListener('pointerup', onResizeUp);
          grip.addEventListener('pointercancel', onResizeUp);
        });
      }
    });

    var dockBtns = document.querySelectorAll('[data-os-open]');
    for (var i = 0; i < dockBtns.length; i++) {
      dockBtns[i].addEventListener('click', function () {
        openWindow(this.getAttribute('data-os-open'));
      });
    }

    var resetBtn = document.querySelector('[data-os-reset]');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        resetLayout();
        triggerFluidBurst();
      });
    }

    resetLayout();

    return {
      openWindow: openWindow,
      closeWindow: closeWindow,
      getFocusedWindow: getFocusedWindow,
      resetLayout: resetLayout
    };
  }

  /* --------------------------------------------------------------------------
     Projects File Explorer
     -------------------------------------------------------------------------- */
  function initProjectsExplorer() {
    var items = document.querySelectorAll('[data-os-proj]');
    var titleEl = document.querySelector('[data-os-proj-title]');
    var langEl = document.querySelector('[data-os-proj-lang]');
    var descEl = document.querySelector('[data-os-proj-desc]');
    var filesEl = document.querySelector('[data-os-proj-files]');
    var runBtn = document.querySelector('[data-os-proj-run]');
    var ghLink = document.querySelector('[data-os-proj-gh]');
    if (!items.length || !titleEl) return;

    function selectProject(key) {
      var p = PROJECTS[key] || PROJECTS.cvegrid;
      for (var i = 0; i < items.length; i++) {
        items[i].classList.toggle('is-selected', items[i].getAttribute('data-os-proj') === p.name);
      }
      titleEl.textContent = p.path;
      if (langEl) langEl.textContent = p.lang;
      if (descEl) descEl.textContent = p.summary;
      if (ghLink) ghLink.setAttribute('href', p.repo);
      if (runBtn) runBtn.setAttribute('data-demo-open', p.name);
      if (filesEl) {
        filesEl.innerHTML = '';
        for (var j = 0; j < p.files.length; j++) {
          var li = document.createElement('li');
          li.textContent = p.files[j];
          filesEl.appendChild(li);
        }
      }
    }

    for (var i = 0; i < items.length; i++) {
      items[i].addEventListener('click', function () {
        selectProject(this.getAttribute('data-os-proj'));
      });
    }

    selectProject('cvegrid');
  }

  /* --------------------------------------------------------------------------
     Embedded zsh Terminal Window (History + Tab Autocomplete)
     -------------------------------------------------------------------------- */
  function initOsTerminal() {
    var body = document.querySelector('.os-term');
    var out = document.getElementById('os-term-out');
    var form = document.getElementById('os-term-form');
    var input = document.getElementById('os-term-input');
    if (!out || !form || !input) return;

    var history = [];
    var histIdx = -1;
    var BASE_CMDS = ['help', 'neofetch', 'ls', 'ls projects', 'cat about.txt', 'open ', 'fluid', 'studio', 'clear'];
    var PROJ_NAMES = Object.keys(PROJECTS);

    if (body) {
      body.addEventListener('click', function (e) {
        if (!e.target.closest('a, button')) input.focus();
      });
    }

    function writeLine(text, cls) {
      var div = document.createElement('div');
      div.className = 'os-term__line' + (cls ? ' ' + cls : '');
      div.textContent = text;
      out.appendChild(div);
      out.scrollTop = out.scrollHeight;
    }

    var CMDS = {
      help: function () {
        return [
          'commands: neofetch, ls, cat about.txt, open <proj>, fluid, studio, clear',
          'tips: Tab autocompletes commands & projects · ↑/↓ cycles history · Ctrl+K opens launcher'
        ];
      },
      neofetch: function () {
        return [
          'hasan@nodeveil',
          '--------------',
          'Role   : Systems & Backend Engineer',
          'OS     : Linux / FreeBSD (Nodeveil Edge)',
          'Langs  : Go, Rust, C, SQL, Bash',
          'Focus  : Distributed backends, eBPF, TLSv1.3, WAL',
          'Contact: hello@hasancicek.dev'
        ];
      },
      ls: function () {
        return ['about.txt   contact.vcf   projects/'];
      },
      'ls projects': function () {
        return ['cvegrid/   packetveil/   ringlimit/   walkv/   tlsvault/'];
      },
      'cat about.txt': function () {
        return [
          'Hasan Çiçek — Systems & Backend Engineer.',
          'I build the quiet parts of software: deterministic backends,',
          'zero-trust networking, and self-hosted infrastructure.'
        ];
      },
      fluid: function () {
        triggerFluidBurst();
        return ['impulse -> webgl-fluid wallpaper'];
      },
      studio: function () {
        applyView('studio', { userAction: true });
        return ['switching to Studio view...'];
      }
    };

    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (histIdx > 0) {
          histIdx--;
          input.value = history[histIdx] || '';
        }
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (histIdx < history.length - 1) {
          histIdx++;
          input.value = history[histIdx] || '';
        } else {
          histIdx = history.length;
          input.value = '';
        }
      } else if (e.key === 'Tab') {
        e.preventDefault();
        var val = input.value;
        var lower = val.toLowerCase();
        if (lower.indexOf('open ') === 0) {
          var prefix = lower.slice(5);
          var matchProj = PROJ_NAMES.find(function (p) { return p.indexOf(prefix) === 0; });
          if (matchProj) input.value = 'open ' + matchProj;
        } else if (lower.length > 0) {
          var matchCmd = BASE_CMDS.find(function (c) { return c.indexOf(lower) === 0; });
          if (matchCmd) input.value = matchCmd;
        }
      }
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var raw = (input.value || '').trim();
      input.value = '';
      if (!raw) return;

      history.push(raw);
      histIdx = history.length;
      writeLine('hasan@nodeveil ~ % ' + raw, 'is-cmd');
      var lower = raw.toLowerCase();

      if (lower === 'clear') {
        out.innerHTML = '';
        return;
      }

      if (lower.indexOf('open ') === 0) {
        var target = lower.slice(5).trim();
        if (PROJECTS[target]) {
          var trigger = document.querySelector('[data-demo-open="' + target + '"]');
          if (trigger) {
            writeLine('opening ' + target + ' session...');
            trigger.click();
            return;
          }
        }
        writeLine('zsh: no such project: ' + target, 'is-err');
        return;
      }

      if (CMDS[lower]) {
        var lines = CMDS[lower]();
        for (var i = 0; i < lines.length; i++) writeLine(lines[i]);
        return;
      }

      writeLine('zsh: command not found: ' + raw + ' (try "help" or "neofetch")', 'is-err');
    });
  }

  /* --------------------------------------------------------------------------
     Command Palette (Ctrl+K / Cmd+K)
     -------------------------------------------------------------------------- */
  function initCommandPalette(wm) {
    var modal = document.getElementById('os-palette');
    var input = document.getElementById('os-palette-input');
    var list = document.getElementById('os-palette-list');
    if (!modal || !input || !list || !wm) return null;

    function clickTheme(theme) {
      var b = document.querySelector('[data-theme-btn="' + theme + '"]');
      if (b) b.click();
    }

    function openDemo(proj) {
      var trigger = document.querySelector('[data-demo-open="' + proj + '"]');
      if (trigger) trigger.click();
    }

    var ACTIONS = [
      { label: 'Open ~/about.txt',         group: 'Window',  run: function () { wm.openWindow('about'); } },
      { label: 'Open ~/projects',          group: 'Window',  run: function () { wm.openWindow('projects'); } },
      { label: 'Open zsh terminal',        group: 'Window',  run: function () { wm.openWindow('terminal'); } },
      { label: 'Open ~/contact.vcf',       group: 'Window',  run: function () { wm.openWindow('contact'); } },
      { label: 'Run cvegrid CLI',          group: 'Project', run: function () { openDemo('cvegrid'); } },
      { label: 'Run packetveil CLI',       group: 'Project', run: function () { openDemo('packetveil'); } },
      { label: 'Run ringlimit CLI',        group: 'Project', run: function () { openDemo('ringlimit'); } },
      { label: 'Run walkv CLI',            group: 'Project', run: function () { openDemo('walkv'); } },
      { label: 'Run tlsvault CLI',         group: 'Project', run: function () { openDemo('tlsvault'); } },
      { label: 'Trigger WebGL Fluid Burst',group: 'Desktop', run: function () { triggerFluidBurst(); } },
      { label: 'Reset Window Layout',      group: 'Desktop', run: function () { wm.resetLayout(); triggerFluidBurst(); } },
      { label: 'Switch to Studio View',    group: 'View',    run: function () { applyView('studio', { userAction: true }); } },
      { label: 'Theme: Titanium Platinum', group: 'Theme',   run: function () { clickTheme('titanium'); } },
      { label: 'Theme: Royal Sapphire',    group: 'Theme',   run: function () { clickTheme('sapphire'); } },
      { label: 'Theme: Crimson & Copper',  group: 'Theme',   run: function () { clickTheme('crimson'); } },
      { label: 'Theme: Amethyst',          group: 'Theme',   run: function () { clickTheme('amethyst'); } }
    ];

    var filtered = ACTIONS.slice();
    var selectedIdx = 0;

    function render() {
      list.innerHTML = '';
      if (!filtered.length) {
        var empty = document.createElement('li');
        empty.className = 'os-palette__empty';
        empty.textContent = 'No matching commands';
        list.appendChild(empty);
        return;
      }
      for (var i = 0; i < filtered.length; i++) {
        (function (idx) {
          var item = filtered[idx];
          var li = document.createElement('li');
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'os-palette__item' + (idx === selectedIdx ? ' is-active' : '');
          btn.innerHTML = '<span>' + item.label + '</span><span class="os-palette__grp">' + item.group + '</span>';
          btn.addEventListener('click', function () {
            close();
            item.run();
          });
          btn.addEventListener('mouseenter', function () {
            selectedIdx = idx;
            updateHighlight();
          });
          li.appendChild(btn);
          list.appendChild(li);
        })(i);
      }
    }

    function updateHighlight() {
      var btns = list.querySelectorAll('.os-palette__item');
      for (var i = 0; i < btns.length; i++) {
        btns[i].classList.toggle('is-active', i === selectedIdx);
      }
    }

    function open() {
      if (root.getAttribute('data-view') !== 'os') {
        applyView('os', { userAction: true });
      }
      modal.removeAttribute('hidden');
      input.value = '';
      filtered = ACTIONS.slice();
      selectedIdx = 0;
      render();
      global.setTimeout(function () { input.focus(); }, 20);
    }

    function close() {
      modal.setAttribute('hidden', '');
    }

    function isOpen() {
      return !modal.hasAttribute('hidden');
    }

    input.addEventListener('input', function () {
      var q = input.value.trim().toLowerCase();
      filtered = ACTIONS.filter(function (a) {
        return a.label.toLowerCase().indexOf(q) !== -1 || a.group.toLowerCase().indexOf(q) !== -1;
      });
      selectedIdx = 0;
      render();
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filtered.length) {
          selectedIdx = (selectedIdx + 1) % filtered.length;
          updateHighlight();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filtered.length) {
          selectedIdx = (selectedIdx - 1 + filtered.length) % filtered.length;
          updateHighlight();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filtered[selectedIdx]) {
          var fn = filtered[selectedIdx].run;
          close();
          fn();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });

    modal.addEventListener('click', function (e) {
      if (e.target === modal) close();
    });

    var paletteBtn = document.querySelector('[data-os-palette]');
    if (paletteBtn) paletteBtn.addEventListener('click', open);

    return { open: open, close: close, isOpen: isOpen };
  }

  /* --------------------------------------------------------------------------
     Desktop Right-Click Context Menu
     -------------------------------------------------------------------------- */
  function initContextMenu(wm, palette) {
    var menu = document.getElementById('os-ctx');
    if (!menu || !wm) return null;

    function hide() {
      menu.setAttribute('hidden', '');
    }

    function show(x, y) {
      menu.removeAttribute('hidden');
      var rect = menu.getBoundingClientRect();
      var left = Math.min(x, global.innerWidth - rect.width - 12);
      var top = Math.min(y, global.innerHeight - rect.height - 12);
      menu.style.left = Math.max(12, left) + 'px';
      menu.style.top = Math.max(12, top) + 'px';
    }

    document.addEventListener('contextmenu', function (e) {
      if (root.getAttribute('data-view') !== 'os') return;
      if (e.target.closest('.os-win, .os-dock, .site-header, #sandbox-modal, #os-palette')) return;
      e.preventDefault();
      show(e.clientX, e.clientY);
    });

    document.addEventListener('pointerdown', function (e) {
      if (!menu.hasAttribute('hidden') && !e.target.closest('#os-ctx')) hide();
    });

    menu.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-ctx-action]');
      if (!btn) return;
      var act = btn.getAttribute('data-ctx-action');
      hide();
      if (act === 'terminal') wm.openWindow('terminal');
      else if (act === 'projects') wm.openWindow('projects');
      else if (act === 'palette' && palette) palette.open();
      else if (act === 'fluid') triggerFluidBurst();
      else if (act === 'reset') { wm.resetLayout(); triggerFluidBurst(); }
      else if (act === 'studio') applyView('studio', { userAction: true });
    });

    return { hide: hide };
  }

  /* --------------------------------------------------------------------------
     Bootstrap
     -------------------------------------------------------------------------- */
  function init() {
    var btns = document.querySelectorAll('[data-view-btn]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        applyView(this.getAttribute('data-view-btn'), { userAction: true });
      });
    }

    var copyBtn = document.querySelector('[data-os-copy]');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var orig = copyBtn.textContent;
        var done = function () {
          copyBtn.textContent = 'Copied';
          global.setTimeout(function () { copyBtn.textContent = orig; }, 1400);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText('hello@hasancicek.dev').then(done).catch(done);
        } else {
          done();
        }
      });
    }

    var urlView = null;
    try { urlView = new URLSearchParams(global.location.search).get('view'); } catch (e) {}
    var savedView = null;
    try { savedView = localStorage.getItem(STORAGE_KEY); } catch (e) {}

    applyView(urlView || savedView || 'studio', { userAction: false });
    syncThemePortrait();

    if (global.MutationObserver) {
      new MutationObserver(syncThemePortrait).observe(root, {
        attributes: true,
        attributeFilter: ['data-theme']
      });
    }

    var wm = initWindowManager();
    initProjectsExplorer();
    initOsTerminal();
    var palette = initCommandPalette(wm);
    var ctxMenu = initContextMenu(wm, palette);

    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (root.getAttribute('data-view') === 'os' && palette) {
          e.preventDefault();
          if (palette.isOpen()) palette.close();
          else palette.open();
        }
        return;
      }

      if (e.key === 'Escape' && root.getAttribute('data-view') === 'os') {
        if (ctxMenu) ctxMenu.hide();
        if (palette && palette.isOpen()) {
          palette.close();
          return;
        }
        var sandbox = document.getElementById('sandbox-modal');
        if (sandbox && sandbox.classList.contains('is-open')) return;
        if (wm) {
          var focused = wm.getFocusedWindow();
          if (focused) wm.closeWindow(focused);
        }
      }
    });
  }

  global.ViewMode = {
    set: function (mode) { applyView(mode, { userAction: true }); },
    get: function () { return root.getAttribute('data-view') || 'studio'; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window);
