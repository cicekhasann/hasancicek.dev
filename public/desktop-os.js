/* ============================================================================
   hasancicek.dev — Nodeveil OS (Full Interactive Unix Desktop Environment)
   ----------------------------------------------------------------------------
   - Draggable, resizable, maximizable, edge-snappable (left/right half) windows
   - Clickable project files -> live `nvim` code viewer window
   - Live `htop` system monitor window (real FPS + CPU/MEM bars + process list)
   - Ctrl/Cmd+K Command Palette, right-click context menu, Esc to close
   - Header OS status readout (active window + live clock + optional Web Audio SFX)
   - Theme-synced portrait & zsh shell with history + Tab autocomplete
   ========================================================================== */
(function (global) {
  'use strict';

  var root = document.documentElement;
  var STORAGE_KEY = 'hc-view';
  var SFX_KEY = 'hc-sfx';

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
      files: ['main.go', 'internal/index/fts.go', 'internal/sync/nvd.go', 'README.md'],
      snippets: {
        'main.go': [
          'package main',
          '',
          '// cvegrid — zero-allocation terminal CVE dossier explorer',
          'func main() {',
          '    store, err := index.OpenWAL("~/.cvegrid/nvd.db")',
          '    if err != nil { log.Fatal(err) }',
          '    defer store.Close()',
          '',
          '    ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt)',
          '    defer cancel()',
          '    go sync.StartWorkers(ctx, store, 8)',
          '',
          '    p := tea.NewProgram(ui.NewGrid(store), tea.WithAltScreen())',
          '    if _, err := p.Run(); err != nil { os.Exit(1) }',
          '}'
        ].join('\n'),
        'internal/index/fts.go': [
          'package index',
          '',
          '// QueryFTS executes a prefix-indexed SQLite FTS5 lookup (<2ms p99)',
          'func (s *Store) QueryFTS(term string, limit int) ([]Record, error) {',
          '    rows, err := s.db.Query(`',
          '        SELECT id, cvss, vector, subsystem FROM cve_fts',
          '        WHERE cve_fts MATCH ? ORDER BY cvss DESC LIMIT ?`, term+"*", limit)',
          '    if err != nil { return nil, err }',
          '    defer rows.Close()',
          '    return scanRecords(rows)',
          '}'
        ].join('\n'),
        'internal/sync/nvd.go': [
          'package sync',
          '',
          '// StartWorkers pulls incremental NVD 2.0 feeds with bounded backoff',
          'func StartWorkers(ctx context.Context, st *index.Store, n int) {',
          '    jobs := make(chan FeedChunk, n*2)',
          '    for i := 0; i < n; i++ {',
          '        go worker(ctx, st, jobs)',
          '    }',
          '    streamIncremental(ctx, jobs)',
          '}'
        ].join('\n'),
        'README.md': [
          '# cvegrid',
          '',
          'High-density TUI for triaging 242,000+ NVD vulnerabilities offline.',
          '',
          '- Zero-alloc FTS5 search (<2ms p99)',
          '- Multi-worker incremental sync with WAL journaling',
          '- Vim-native navigation (j/k, /, Enter, Esc)'
        ].join('\n')
      }
    },
    packetveil: {
      name: 'packetveil',
      path: '~/projects/packetveil',
      lang: 'C · eBPF · XDP',
      summary: 'Low-overhead L3/L4 packet inspection, passive flow fingerprinting, and real-time anomaly telemetry running directly at the kernel edge.',
      repo: 'https://github.com/cicekhasann/packetveil',
      files: ['bpf/xdp_inspect.c', 'src/ringbuf.c', 'Makefile', 'README.md'],
      snippets: {
        'bpf/xdp_inspect.c': [
          '#include <linux/bpf.h>',
          '#include <linux/if_ether.h>',
          '#include <linux/ip.h>',
          '#include <bpf/bpf_helpers.h>',
          '',
          '// XDP fast-path flow sampler — zero copy into ring buffer',
          'SEC("xdp")',
          'int packetveil_xdp(struct xdp_md *ctx) {',
          '    void *data = (void *)(long)ctx->data;',
          '    void *end  = (void *)(long)ctx->data_end;',
          '    struct ethhdr *eth = data;',
          '    if ((void *)(eth + 1) > end) return XDP_PASS;',
          '    if (eth->h_proto != __constant_htons(ETH_P_IP)) return XDP_PASS;',
          '    emit_flow_sample(data + sizeof(*eth), end);',
          '    return XDP_PASS;',
          '}'
        ].join('\n'),
        'src/ringbuf.c': [
          '// Userspace epoll consumer for kernel eBPF ringbuf',
          'int poll_telemetry(struct ring_buffer *rb, volatile sig_atomic_t *stop) {',
          '    while (!*stop) {',
          '        int n = ring_buffer__poll(rb, 100);',
          '        if (n < 0 && errno != EINTR) return -1;',
          '    }',
          '    return 0;',
          '}'
        ].join('\n'),
        'Makefile': [
          'CLANG ?= clang',
          'CFLAGS := -O2 -g -target bpf -D__TARGET_ARCH_x86',
          '',
          'all: build/xdp_inspect.o build/packetveil',
          'build/xdp_inspect.o: bpf/xdp_inspect.c',
          '\t$(CLANG) $(CFLAGS) -c $< -o $@'
        ].join('\n'),
        'README.md': [
          '# packetveil',
          '',
          'Kernel-edge L3/L4 packet telemetry & passive flow fingerprinting via XDP/eBPF.',
          '- Sub-1% CPU overhead at 10Gbps line rate',
          '- Lockless BPF ring buffer export to userspace'
        ].join('\n')
      }
    },
    ringlimit: {
      name: 'ringlimit',
      path: '~/projects/ringlimit',
      lang: 'Go · Lock-Free Atomics',
      summary: 'Sub-microsecond ring-buffer rate limiter built for high-throughput edge gateways without mutex contention or heap churn.',
      repo: 'https://github.com/cicekhasann/ringlimit',
      files: ['ring.go', 'bench_test.go', 'README.md'],
      snippets: {
        'ring.go': [
          'package ringlimit',
          '',
          'import "sync/atomic"',
          '',
          '// Allow checks & advances a lock-free sliding window slot',
          'func (r *Ring) Allow(now int64) bool {',
          '    for {',
          '        head := r.head.Load()',
          '        slot := &r.slots[head&r.mask]',
          '        prev := slot.Load()',
          '        if now-prev < r.window { return false }',
          '        if r.head.CompareAndSwap(head, head+1) {',
          '            slot.Store(now)',
          '            return true',
          '        }',
          '    }',
          '}'
        ].join('\n'),
        'bench_test.go': [
          'package ringlimit',
          '',
          '// BenchmarkAllowParallel: ~42 ns/op, 0 allocs/op on 16 cores',
          'func BenchmarkAllowParallel(b *testing.B) {',
          '    lim := New(1024, time.Second)',
          '    b.RunParallel(func(pb *testing.PB) {',
          '        for pb.Next() { lim.Allow(time.Now().UnixNano()) }',
          '    })',
          '}'
        ].join('\n'),
        'README.md': [
          '# ringlimit',
          '',
          'Lock-free sliding-window ring-buffer rate limiter in pure Go.',
          '- 0 B/op, 0 allocs/op under parallel contention',
          '- Power-of-two bitmask indexing'
        ].join('\n')
      }
    },
    walkv: {
      name: 'walkv',
      path: '~/projects/walkv',
      lang: 'Rust · Storage Engine',
      summary: 'Crash-safe write-ahead log key-value engine featuring CRC32C frame verification, log compaction, and deterministic recovery.',
      repo: 'https://github.com/cicekhasann/walkv',
      files: ['src/wal.rs', 'src/compaction.rs', 'README.md'],
      snippets: {
        'src/wal.rs': [
          'use crc32c::crc32c;',
          '',
          '// Append a checksummed length-prefixed frame to the WAL segment',
          'pub fn append_frame(&mut self, key: &[u8], val: &[u8]) -> io::Result<u64> {',
          '    let offset = self.cursor;',
          '    let checksum = crc32c(&[key, val].concat());',
          '    self.writer.write_all(&checksum.to_le_bytes())?;',
          '    self.writer.write_all(&(key.len() as u32).to_le_bytes())?;',
          '    self.writer.write_all(&(val.len() as u32).to_le_bytes())?;',
          '    self.writer.write_all(key)?;',
          '    self.writer.write_all(val)?;',
          '    self.writer.flush()?;',
          '    Ok(offset)',
          '}'
        ].join('\n'),
        'src/compaction.rs': [
          '// Merge live index entries into a fresh compacted segment atomically',
          'pub fn compact(index: &HashMap<Vec<u8>, Entry>, dst: &Path) -> io::Result<()> {',
          '    let tmp = dst.with_extension("compact.tmp");',
          '    write_live_entries(index, &tmp)?;',
          '    fs::rename(tmp, dst)',
          '}'
        ].join('\n'),
        'README.md': [
          '# walkv',
          '',
          'Crash-safe append-only WAL key-value store written in Rust.',
          '- Hardware-accelerated CRC32C frame integrity',
          '- Deterministic replay & atomic segment compaction'
        ].join('\n')
      }
    },
    tlsvault: {
      name: 'tlsvault',
      path: '~/projects/tlsvault',
      lang: 'Go · mTLS · ACME',
      summary: 'Automated short-lived mTLS and ACME certificate rotation daemon designed for zero-trust self-hosted service fleets.',
      repo: 'https://github.com/cicekhasann/tlsvault',
      files: ['cmd/tlsvault/main.go', 'pkg/pki/issuer.go', 'README.md'],
      snippets: {
        'cmd/tlsvault/main.go': [
          'package main',
          '',
          '// tlsvault — short-lived mTLS rotation daemon (24h leaf TTL)',
          'func main() {',
          '    cfg := config.MustLoad("/etc/tlsvault/fleet.toml")',
          '    issuer := pki.NewEd25519Issuer(cfg.RootKeyPath)',
          '    daemon := rotater.New(issuer, 24*time.Hour)',
          '    log.Println("tlsvault: watching", len(cfg.Services), "fleet nodes")',
          '    log.Fatal(daemon.Serve(cfg.ListenAddr))',
          '}'
        ].join('\n'),
        'pkg/pki/issuer.go': [
          'package pki',
          '',
          '// IssueLeaf mints a short-lived Ed25519 mTLS leaf certificate',
          'func (i *Issuer) IssueLeaf(spiffeID string, ttl time.Duration) ([]byte, error) {',
          '    tmpl := buildLeafTemplate(spiffeID, ttl)',
          '    return x509.CreateCertificate(rand.Reader, tmpl, i.ca, pub, i.priv)',
          '}'
        ].join('\n'),
        'README.md': [
          '# tlsvault',
          '',
          'Zero-downtime mTLS & ACME certificate rotation daemon for self-hosted fleets.',
          '- Ed25519 leaf certs with 24h TTL & atomic reload hooks'
        ].join('\n')
      }
    }
  };

  /* --------------------------------------------------------------------------
     Optional Subtle Mechanical SFX (Web Audio API, Zero Files, Default OFF)
     -------------------------------------------------------------------------- */
  var sfxEnabled = false;
  var audioCtx = null;

  try {
    sfxEnabled = localStorage.getItem(SFX_KEY) === 'on';
  } catch (e) {}

  function playSfx(kind) {
    if (!sfxEnabled) return;
    try {
      if (!audioCtx) {
        var Ctx = global.AudioContext || global.webkitAudioContext;
        if (!Ctx) return;
        audioCtx = new Ctx();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();

      var now = audioCtx.currentTime;
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();

      var freq = 520;
      var dur = 0.024;
      var vol = 0.032;

      if (kind === 'open')       { freq = 660; dur = 0.034; vol = 0.035; }
      else if (kind === 'close') { freq = 340; dur = 0.028; vol = 0.03; }
      else if (kind === 'snap')  { freq = 780; dur = 0.022; vol = 0.036; }
      else if (kind === 'key')   { freq = 440; dur = 0.015; vol = 0.02; }

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.65, now + dur);

      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.005);
    } catch (e) {}
  }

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
     Header OS Status Bar (Active Window + Live Clock + SFX Toggle)
     -------------------------------------------------------------------------- */
  function setActiveWindowLabel(label) {
    var el = document.querySelector('[data-os-active-win]');
    if (el) el.textContent = label || 'desktop';
  }

  function initHeaderStatus() {
    var clockEl = document.querySelector('[data-os-clock]');
    if (clockEl) {
      var updateClock = function () {
        try {
          clockEl.textContent = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Istanbul',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
          }).format(new Date());
        } catch (e) {
          clockEl.textContent = 'UTC+3';
        }
      };
      updateClock();
      global.setInterval(updateClock, 1000);
    }

    var sfxBtn = document.querySelector('[data-os-sfx]');
    if (sfxBtn) {
      var syncSfxLabel = function () {
        sfxBtn.textContent = sfxEnabled ? 'SFX:ON' : 'SFX:OFF';
        sfxBtn.classList.toggle('is-on', sfxEnabled);
        sfxBtn.setAttribute('aria-pressed', sfxEnabled ? 'true' : 'false');
      };
      syncSfxLabel();
      sfxBtn.addEventListener('click', function () {
        sfxEnabled = !sfxEnabled;
        try { localStorage.setItem(SFX_KEY, sfxEnabled ? 'on' : 'off'); } catch (e) {}
        syncSfxLabel();
        if (sfxEnabled) playSfx('open');
      });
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
      playSfx('open');
    }
  }

  /* --------------------------------------------------------------------------
     Window Manager (Drag, Edge Snap, Resize, Maximize, Minimize, Close, Focus)
     -------------------------------------------------------------------------- */
  function initWindowManager() {
    var desktop = document.getElementById('os-desktop');
    var snapPreview = document.getElementById('os-snap-preview');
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
      if (!win) {
        setActiveWindowLabel('desktop');
        return;
      }
      zTop += 1;
      win.style.zIndex = String(zTop);
      for (var i = 0; i < windows.length; i++) {
        windows[i].classList.toggle('is-focused', windows[i] === win);
      }
      var ttl = win.querySelector('.os-win__title');
      setActiveWindowLabel(ttl ? ttl.textContent : win.getAttribute('data-win'));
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
        playSfx('open');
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
      win.classList.remove('is-maximized', 'is-focused', 'is-opening', 'is-snapped');
      win.setAttribute('hidden', '');
      playSfx('close');
      syncDockState();
      // Focus next highest visible window
      var next = null;
      var bestZ = -1;
      for (var i = 0; i < windows.length; i++) {
        if (!windows[i].hasAttribute('hidden')) {
          var z = parseInt(windows[i].style.zIndex || '0', 10);
          if (z >= bestZ) { bestZ = z; next = windows[i]; }
        }
      }
      focusWindow(next);
    }

    function toggleMaximize(win) {
      if (!win || global.innerWidth <= 820) return;
      focusWindow(win);
      win.classList.remove('is-snapped');
      var isMax = win.classList.toggle('is-maximized');
      var maxBtn = win.querySelector('[data-win-max]');
      if (maxBtn) maxBtn.setAttribute('aria-pressed', isMax ? 'true' : 'false');
      playSfx('snap');
    }

    function applySnap(win, side) {
      if (!win || !side) return;
      var pr = desktop.getBoundingClientRect();
      var halfW = Math.floor((pr.width - 36) / 2);
      var fullH = Math.floor(pr.height - 24);
      win.classList.remove('is-maximized');
      win.classList.add('is-snapped');
      win.style.right = 'auto';
      win.style.bottom = 'auto';
      win.style.transform = 'none';
      win.style.top = '12px';
      win.style.width = halfW + 'px';
      win.style.height = fullH + 'px';
      win.style.left = (side === 'left' ? 12 : halfW + 24) + 'px';
      playSfx('snap');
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
        w.classList.remove('is-maximized', 'is-opening', 'is-snapped');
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
          var pendingSnap = null;

          if (win.classList.contains('is-snapped')) {
            win.classList.remove('is-snapped');
            win.style.height = '';
          }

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

            // Edge snap zone detection (28px from left or right edge)
            var edge = 28;
            if (ev.clientX <= parentRect.left + edge) pendingSnap = 'left';
            else if (ev.clientX >= parentRect.right - edge) pendingSnap = 'right';
            else pendingSnap = null;

            if (snapPreview) {
              if (pendingSnap) {
                snapPreview.setAttribute('data-side', pendingSnap);
                snapPreview.removeAttribute('hidden');
              } else {
                snapPreview.setAttribute('hidden', '');
              }
            }
          }

          function onUp(ev) {
            win.classList.remove('is-dragging');
            try { bar.releasePointerCapture(ev.pointerId); } catch (err) {}
            bar.removeEventListener('pointermove', onMove);
            bar.removeEventListener('pointerup', onUp);
            bar.removeEventListener('pointercancel', onUp);
            if (snapPreview) snapPreview.setAttribute('hidden', '');
            if (pendingSnap) applySnap(win, pendingSnap);
          }

          bar.addEventListener('pointermove', onMove);
          bar.addEventListener('pointerup', onUp);
          bar.addEventListener('pointercancel', onUp);
        });
      }

      var grip = win.querySelector('.os-win__resize');
      if (grip) {
        grip.addEventListener('pointerdown', function (e) {
          if (global.innerWidth <= 820 || win.classList.contains('is-maximized')) return;
          e.preventDefault();
          e.stopPropagation();
          focusWindow(win);
          win.classList.remove('is-snapped');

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
        playSfx('snap');
      });
    }

    resetLayout();

    return {
      openWindow: openWindow,
      closeWindow: closeWindow,
      getFocusedWindow: getFocusedWindow,
      resetLayout: resetLayout,
      applySnap: applySnap
    };
  }

  /* --------------------------------------------------------------------------
     nvim Code Viewer Window
     -------------------------------------------------------------------------- */
  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function highlightLine(raw) {
    var escaped = escapeHtml(raw);
    if (/^\s*(\/\/|#\s)/.test(raw)) {
      return '<span class="tok-cmt">' + escaped + '</span>';
    }
    return escaped
      .replace(/(".*?"|`.*?`)/g, '<span class="tok-str">$1</span>')
      .replace(/\b(package|func|return|defer|go|if|else|for|struct|import|pub|fn|let|mut|use|int|void|while|include|SELECT|FROM|WHERE|ORDER|BY|DESC|LIMIT)\b/g, '<span class="tok-kw">$1</span>');
  }

  function initCodeViewer(wm) {
    var titleEl = document.querySelector('[data-viewer-title]');
    var langEl = document.querySelector('[data-viewer-meta]');
    var codeEl = document.getElementById('os-viewer-code');
    var ghBtn = document.querySelector('[data-viewer-gh]');
    if (!titleEl || !codeEl || !wm) return null;

    function openFile(projKey, fileName) {
      var proj = PROJECTS[projKey] || PROJECTS.cvegrid;
      var fname = fileName || proj.files[0];
      var source = (proj.snippets && proj.snippets[fname]) || '// Source preview unavailable';

      titleEl.textContent = 'nvim — ' + proj.name + '/' + fname;
      if (langEl) langEl.textContent = 'RO · ' + source.split('\n').length + 'L';
      if (ghBtn) ghBtn.setAttribute('href', proj.repo);

      var lines = source.split('\n');
      var html = '';
      for (var i = 0; i < lines.length; i++) {
        html += '<div class="os-code__row"><span class="os-code__ln">' + (i + 1) + '</span><span class="os-code__txt">' + highlightLine(lines[i]) + '</span></div>';
      }
      codeEl.innerHTML = html;
      wm.openWindow('viewer');
    }

    return { openFile: openFile };
  }

  /* --------------------------------------------------------------------------
     Projects File Explorer (with Clickable Files -> nvim Code Viewer)
     -------------------------------------------------------------------------- */
  function initProjectsExplorer(viewer) {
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
          (function (fname) {
            var li = document.createElement('li');
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'os-proj__file-btn mono';
            btn.textContent = fname;
            btn.title = 'Open ' + fname + ' in nvim viewer';
            btn.addEventListener('click', function () {
              if (viewer) viewer.openFile(p.name, fname);
            });
            li.appendChild(btn);
            filesEl.appendChild(li);
          })(p.files[j]);
        }
      }
    }

    for (var i = 0; i < items.length; i++) {
      items[i].addEventListener('click', function () {
        playSfx('key');
        selectProject(this.getAttribute('data-os-proj'));
      });
    }

    selectProject('cvegrid');
  }

  /* --------------------------------------------------------------------------
     Live htop System Monitor Window
     -------------------------------------------------------------------------- */
  function initHtop(wm, viewer) {
    var win = document.querySelector('.os-win[data-win="htop"]');
    var barsEl = document.getElementById('os-htop-bars');
    var procsEl = document.getElementById('os-htop-procs');
    var fpsEl = document.querySelector('[data-htop-fps]');
    if (!win || !barsEl || !procsEl) return;

    var PROCS = [
      { pid: 102, user: 'hasan', baseCpu: 14.2, mem: 3.8, cmd: 'webgl-fluid --sim 256 --dye 1024', proj: null },
      { pid: 214, user: 'hasan', baseCpu: 4.6,  mem: 2.1, cmd: 'cvegrid --wal-sync --workers 8',  proj: 'cvegrid' },
      { pid: 309, user: 'root',  baseCpu: 2.9,  mem: 1.4, cmd: 'packetveil --xdp eth0',           proj: 'packetveil' },
      { pid: 418, user: 'hasan', baseCpu: 1.8,  mem: 0.6, cmd: 'ringlimitd --lockfree',           proj: 'ringlimit' },
      { pid: 527, user: 'hasan', baseCpu: 2.1,  mem: 1.9, cmd: 'walkv --crc32c --compact',        proj: 'walkv' },
      { pid: 640, user: 'root',  baseCpu: 0.7,  mem: 0.9, cmd: 'tlsvault --mtls --ttl 24h',       proj: 'tlsvault' },
      { pid: 701, user: 'edge',  baseCpu: 1.1,  mem: 1.2, cmd: 'nodeveil-edge --tls1.3',          proj: null }
    ];

    var fpsFrames = 0;
    var fpsStart = performance.now();
    var currentFps = 60;

    function measureFps(now) {
      if (root.getAttribute('data-view') === 'os' && !win.hasAttribute('hidden') && document.visibilityState === 'visible') {
        fpsFrames++;
        if (now - fpsStart >= 1000) {
          currentFps = Math.round((fpsFrames * 1000) / (now - fpsStart));
          if (fpsEl) fpsEl.textContent = currentFps + ' FPS';
          fpsFrames = 0;
          fpsStart = now;
        }
        global.requestAnimationFrame(measureFps);
      } else {
        fpsFrames = 0;
        fpsStart = now;
      }
    }

    function renderStats() {
      if (root.getAttribute('data-view') !== 'os' || win.hasAttribute('hidden')) return;

      var cores = [0, 1, 2, 3].map(function (i) {
        return Math.round(14 + Math.random() * 28 + (i === 0 ? 12 : 0));
      });
      var memPct = 36 + Math.round(Math.random() * 5);

      var barHtml = '';
      for (var i = 0; i < cores.length; i++) {
        barHtml += '<div class="os-htop__meter"><span>CPU' + i + '</span><div class="os-htop__track"><i style="width:' + cores[i] + '%"></i></div><em>' + cores[i] + '%</em></div>';
      }
      barHtml += '<div class="os-htop__meter"><span>MEM</span><div class="os-htop__track os-htop__track--mem"><i style="width:' + memPct + '%"></i></div><em>' + memPct + '%</em></div>';
      barsEl.innerHTML = barHtml;

      var rows = '';
      for (var p = 0; p < PROCS.length; p++) {
        var pr = PROCS[p];
        var cpu = Math.max(0.2, pr.baseCpu + (Math.random() - 0.5) * 2.2).toFixed(1);
        rows += '<button type="button" class="os-htop__row" data-htop-proj="' + (pr.proj || '') + '">' +
          '<span>' + pr.pid + '</span><span>' + pr.user + '</span><span>' + cpu + '%</span><span>' + pr.mem.toFixed(1) + '%</span><span class="os-htop__cmd">' + pr.cmd + '</span></button>';
      }
      procsEl.innerHTML = rows;
    }

    procsEl.addEventListener('click', function (e) {
      var row = e.target.closest('[data-htop-proj]');
      if (!row) return;
      var proj = row.getAttribute('data-htop-proj');
      if (proj && viewer) {
        viewer.openFile(proj);
      } else if (!proj) {
        triggerFluidBurst();
      }
    });

    // Observe htop visibility so FPS loop runs only when visible
    if (global.MutationObserver) {
      new MutationObserver(function () {
        if (!win.hasAttribute('hidden')) {
          renderStats();
          fpsStart = performance.now();
          fpsFrames = 0;
          global.requestAnimationFrame(measureFps);
        }
      }).observe(win, { attributes: true, attributeFilter: ['hidden'] });
    }

    global.setInterval(renderStats, 1400);
  }

  /* --------------------------------------------------------------------------
     Embedded zsh Terminal Window (History + Tab Autocomplete)
     -------------------------------------------------------------------------- */
  function initOsTerminal(wm, viewer) {
    var body = document.querySelector('.os-term');
    var out = document.getElementById('os-term-out');
    var form = document.getElementById('os-term-form');
    var input = document.getElementById('os-term-input');
    if (!out || !form || !input) return;

    var history = [];
    var histIdx = -1;
    var BASE_CMDS = ['help', 'neofetch', 'htop', 'nvim ', 'ls', 'ls projects', 'cat about.txt', 'open ', 'fluid', 'studio', 'clear'];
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
          'commands: neofetch, htop, nvim <proj>, ls, cat about.txt, open <proj>, fluid, studio, clear',
          'tips: Tab autocompletes · ↑/↓ history · Ctrl+K launcher · drag window to edge to snap'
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
      htop: function () {
        if (wm) wm.openWindow('htop');
        return ['launched htop process monitor.'];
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
        var lower = input.value.toLowerCase();
        if (lower.indexOf('open ') === 0 || lower.indexOf('nvim ') === 0) {
          var verb = lower.slice(0, 5);
          var prefix = lower.slice(5);
          var matchProj = PROJ_NAMES.find(function (p) { return p.indexOf(prefix) === 0; });
          if (matchProj) input.value = verb + matchProj;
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

      playSfx('key');
      history.push(raw);
      histIdx = history.length;
      writeLine('hasan@nodeveil ~ % ' + raw, 'is-cmd');
      var lower = raw.toLowerCase();

      if (lower === 'clear') {
        out.innerHTML = '';
        return;
      }

      if (lower.indexOf('nvim ') === 0) {
        var projKey = lower.slice(5).trim();
        if (PROJECTS[projKey] && viewer) {
          viewer.openFile(projKey);
          writeLine('opened ' + projKey + ' in nvim viewer.');
          return;
        }
        writeLine('nvim: unknown project "' + projKey + '"', 'is-err');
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

      writeLine('zsh: command not found: ' + raw + ' (try "help", "neofetch", or "htop")', 'is-err');
    });
  }

  /* --------------------------------------------------------------------------
     Command Palette (Ctrl+K / Cmd+K)
     -------------------------------------------------------------------------- */
  function initCommandPalette(wm, viewer) {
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
      { label: 'Open htop monitor',        group: 'Window',  run: function () { wm.openWindow('htop'); } },
      { label: 'Open ~/contact.vcf',       group: 'Window',  run: function () { wm.openWindow('contact'); } },
      { label: 'View cvegrid/main.go',     group: 'Code',    run: function () { if (viewer) viewer.openFile('cvegrid', 'main.go'); } },
      { label: 'View packetveil/xdp.c',    group: 'Code',    run: function () { if (viewer) viewer.openFile('packetveil', 'bpf/xdp_inspect.c'); } },
      { label: 'View walkv/wal.rs',        group: 'Code',    run: function () { if (viewer) viewer.openFile('walkv', 'src/wal.rs'); } },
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
      playSfx('open');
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
      playSfx('key');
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
      else if (act === 'htop') wm.openWindow('htop');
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
        playSfx('key');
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
    initHeaderStatus();

    if (global.MutationObserver) {
      new MutationObserver(syncThemePortrait).observe(root, {
        attributes: true,
        attributeFilter: ['data-theme']
      });
    }

    var wm = initWindowManager();
    var viewer = initCodeViewer(wm);
    initProjectsExplorer(viewer);
    initHtop(wm, viewer);
    initOsTerminal(wm, viewer);
    var palette = initCommandPalette(wm, viewer);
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
