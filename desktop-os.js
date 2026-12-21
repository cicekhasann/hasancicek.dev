/* ============================================================================
   hasancicek.dev — Nodeveil OS (Interactive Floating Window Manager)
   ----------------------------------------------------------------------------
   Alternate desktop-OS view mode ("os") alongside "studio":
   - Draggable, focusable, closable Unix-style floating windows
   - Bottom Dock to open/focus/reset windows
   - File-explorer Projects window linked to real interactive CLI demos
   - Embedded zsh window with `neofetch`, `ls`, `cat`, `open`, `fluid`
   - Live WebGL fluid background acts as the interactive desktop wallpaper
   ========================================================================== */
(function (global) {
  'use strict';

  var root = document.documentElement;
  var STORAGE_KEY = 'hc-view';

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
    for (var i = 0; i < 2; i++) {
      var a = Math.random() * Math.PI * 2;
      inst.splat(
        0.25 + Math.random() * 0.5,
        0.25 + Math.random() * 0.5,
        Math.cos(a) * 560,
        Math.sin(a) * 560,
        { r: 0.45 + Math.random() * 0.45, g: 0.35 + Math.random() * 0.45, b: 0.55 + Math.random() * 0.4 }
      );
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
     Window Manager (Drag, Focus, Open/Close, Reset Layout)
     -------------------------------------------------------------------------- */
  function initWindowManager() {
    var desktop = document.getElementById('os-desktop');
    if (!desktop) return;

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

    function openWindow(id) {
      var win = desktop.querySelector('.os-win[data-win="' + id + '"]');
      if (!win) return;
      // On mobile (<= 820px), show one window at a time like a clean mobile WM
      if (global.innerWidth <= 820) {
        for (var i = 0; i < windows.length; i++) {
          if (windows[i] !== win) windows[i].setAttribute('hidden', '');
        }
      }
      win.removeAttribute('hidden');
      focusWindow(win);
      syncDockState();
    }

    function closeWindow(win) {
      if (!win) return;
      win.setAttribute('hidden', '');
      win.classList.remove('is-focused');
      syncDockState();
    }

    function resetLayout() {
      var isMobile = global.innerWidth <= 820;
      for (var i = 0; i < windows.length; i++) {
        var w = windows[i];
        w.style.left = '';
        w.style.top = '';
        w.style.transform = '';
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

    // Bind dragging & focus on every window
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

      var bar = win.querySelector('.os-win__bar');
      if (!bar) return;

      bar.addEventListener('pointerdown', function (e) {
        if (global.innerWidth <= 820) return;
        if (e.target.closest('button')) return;
        e.preventDefault();
        focusWindow(win);

        var rect = win.getBoundingClientRect();
        var parentRect = desktop.getBoundingClientRect();
        var offsetX = e.clientX - rect.left;
        var offsetY = e.clientY - rect.top;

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
    });

    // Dock bindings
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
  }

  /* --------------------------------------------------------------------------
     Projects File Explorer inside ~/projects Window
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
     Embedded zsh Terminal Window
     -------------------------------------------------------------------------- */
  function initOsTerminal() {
    var out = document.getElementById('os-term-out');
    var form = document.getElementById('os-term-form');
    var input = document.getElementById('os-term-input');
    if (!out || !form || !input) return;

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
          'commands: neofetch, ls, cat about.txt, open <proj>, fluid, studio, clear'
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

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var raw = (input.value || '').trim();
      input.value = '';
      if (!raw) return;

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
    initWindowManager();
    initProjectsExplorer();
    initOsTerminal();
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
