/**
 * SVVV_Notes - Core Frontend Script
 * Modern Theme Switcher, Mobile Optimizations & Fluid Micro-Interactions
 */

// ── 1. Theme Management (Light / Dark Mode with Persistence & Meta Color Sync) ──
(function initThemeEngine() {
  const THEME_STORAGE_KEY = 'svvv_theme';
  const root = document.documentElement;
  const metaThemeColor = document.getElementById('metaThemeColor');
  const toggles = document.querySelectorAll('[data-theme-toggle]');
  const systemTheme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');

  function applyTheme(theme) {
    const dark = theme === 'dark';
    if (root.dataset.theme !== theme) root.dataset.theme = theme;
    const browserColor = dark ? '#02060D' : '#F6F9FE';
    if (metaThemeColor && metaThemeColor.content !== browserColor) {
      metaThemeColor.content = browserColor;
    }
    const label = dark ? 'Switch to light theme' : 'Switch to dark theme';
    toggles.forEach((button) => {
      button.setAttribute('aria-label', label);
      button.title = label;
    });
  }

  function followSystemTheme(event) {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'dark' || saved === 'light') return;
    } catch (err) {
      // The OS theme remains available when storage is restricted.
    }
    applyTheme(event.matches ? 'dark' : 'light');
  }

  applyTheme(root.dataset.theme || (systemTheme && systemTheme.matches ? 'dark' : 'light'));
  toggles.forEach((button) => {
    button.addEventListener('click', () => {
      const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
      applyTheme(nextTheme);
      try {
        localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      } catch (err) {
        // Theme changes still apply to the current page.
      }
    });
  });

  if (systemTheme && typeof systemTheme.addEventListener === 'function') {
    systemTheme.addEventListener('change', followSystemTheme);
  } else if (systemTheme && typeof systemTheme.addListener === 'function') {
    systemTheme.addListener(followSystemTheme);
  }
})();

// ── 2. Mobile Bottom Navigation Active Route Highlighting ──
(function highlightMobileNavigation() {
  const currentPath = window.location.pathname;
  const mobileNavItems = document.querySelectorAll('.mobile-bottom-nav .mobile-nav-item');

  let matched = false;
  mobileNavItems.forEach((item) => {
    const routeRegexStr = item.getAttribute('data-route');
    if (routeRegexStr) {
      try {
        const regex = new RegExp(routeRegexStr);
        if (regex.test(currentPath)) {
          item.classList.add('active');
          matched = true;
        } else {
          item.classList.remove('active');
        }
      } catch (err) {
        // Fallback exact match
        if (item.getAttribute('href') === currentPath) {
          item.classList.add('active');
          matched = true;
        }
      }
    }
  });

  // Default to home if nothing matched on root
  if (!matched && currentPath === '/') {
    const homeItem = document.querySelector('.mobile-bottom-nav .mobile-nav-item[data-route="^/$"]');
    if (homeItem) homeItem.classList.add('active');
  }
})();

// ── 3. Electric Interface Motion, Navigation & Pointer Lighting ──
(function initElectricInterface() {
  const root = document.documentElement;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(pointer: fine)');
  const currentPath = window.location.pathname.replace(/\/$/, '') || '/';

  // Keep desktop navigation in sync with the current route.
  document.querySelectorAll('#mainNavbar .nav-link[href]').forEach((link) => {
    const href = (link.getAttribute('href') || '').replace(/\/$/, '') || '/';
    const isActive = href === '/' ? currentPath === '/' : currentPath === href || currentPath.startsWith(`${href}/`);
    link.classList.toggle('active', isActive);
    if (isActive) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  // Thin luminous progress line makes long library/admin pages easier to scan.
  const progress = document.querySelector('.site-scroll-progress span');
  let progressFrame = 0;
  function updateProgress() {
    progressFrame = 0;
    if (!progress) return;
    const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    const ratio = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
    progress.style.transform = `scaleX(${ratio})`;
  }
  function requestProgressUpdate() {
    if (!progressFrame) progressFrame = window.requestAnimationFrame(updateProgress);
  }
  window.addEventListener('scroll', requestProgressUpdate, { passive: true });
  window.addEventListener('resize', requestProgressUpdate, { passive: true });
  updateProgress();

  const revealTargets = document.querySelectorAll([
    '.section-heading',
    '.partner-card',
    '.feature-card',
    '.step-card',
    '.note-card',
    '.faq-card',
    '.about-card',
    '.contact-card',
    '.upload-card',
    '.auth-form',
    '.detail-card',
    '.profile-panel',
    '.admin-card',
    '.empty-state',
    '.empty-home',
  ].join(','));

  revealTargets.forEach((element, index) => {
    element.dataset.reveal = '';
    element.style.setProperty('--reveal-delay', `${(index % 6) * 65}ms`);
  });

  if (!reducedMotion.matches && 'IntersectionObserver' in window) {
    root.classList.add('motion-ready');
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -5% 0px' });
    revealTargets.forEach((element) => revealObserver.observe(element));
  } else {
    revealTargets.forEach((element) => element.classList.add('is-visible'));
  }

  const surfaces = document.querySelectorAll([
    '.feature-card',
    '.note-card',
    '.step-card',
    '.faq-card',
    '.partner-card',
    '.about-card',
    '.contact-card',
    '.upload-card',
    '.auth-form',
    '.detail-card',
    '.profile-panel',
    '.admin-card',
  ].join(','));

  if (finePointer.matches && !reducedMotion.matches) {
    surfaces.forEach((surface) => {
      surface.addEventListener('pointermove', (event) => {
        const bounds = surface.getBoundingClientRect();
        surface.style.setProperty('--spot-x', `${event.clientX - bounds.left}px`);
        surface.style.setProperty('--spot-y', `${event.clientY - bounds.top}px`);
        surface.style.setProperty('--spot-opacity', '1');
      }, { passive: true });
      surface.addEventListener('pointerleave', () => {
        surface.style.setProperty('--spot-opacity', '0');
      }, { passive: true });
    });

    const cursorGlow = document.querySelector('.site-cursor-glow');
    let cursorX = 0;
    let cursorY = 0;
    let cursorFrame = 0;
    function paintCursorGlow() {
      cursorFrame = 0;
      if (!cursorGlow) return;
      cursorGlow.style.transform = `translate3d(${cursorX - 224}px, ${cursorY - 224}px, 0)`;
    }
    document.addEventListener('pointermove', (event) => {
      if (!cursorGlow) return;
      cursorX = event.clientX;
      cursorY = event.clientY;
      cursorGlow.classList.add('is-active');
      if (!cursorFrame) cursorFrame = window.requestAnimationFrame(paintCursorGlow);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => {
      cursorGlow?.classList.remove('is-active');
    });
  }
})();

// ── 4. Form Validation & Double-Submit Protection ──
document.querySelectorAll('.needs-validation').forEach((form) =>
  form.addEventListener('submit', (event) => {
    if (!form.checkValidity()) {
      event.preventDefault();
      event.stopPropagation();
    } else {
      const submitButtons = form.querySelectorAll('button[type="submit"], input[type="submit"]');
      submitButtons.forEach((btn) => {
        setTimeout(() => {
          btn.disabled = true;
          const btnText = btn.textContent ? btn.textContent.trim() : '';
          if (btnText === 'Create Account') {
            btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Creating Account...`;
          } else if (btnText === 'Sign In') {
            btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Signing In...`;
          } else if (btnText.includes('Upload') || btnText.includes('Publish') || btnText.includes('Save')) {
            btn.innerHTML = `<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Uploading...`;
          }
        }, 10);
      });
    }
    form.classList.add('was-validated');
  })
);

// ── 5. Client-Side File Validation (Size & Extension) ──
document.querySelectorAll('input[type="file"][name="pdf"]').forEach((input) => {
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    const maxSizeBytes = 10 * 1024 * 1024; // 10 MB
    const allowedExts = ['.pdf', '.png', '.jpg', '.jpeg'];

    if (file) {
      const fileName = file.name.toLowerCase();
      const isValidExt = allowedExts.some((ext) => fileName.endsWith(ext));

      if (!isValidExt) {
        alert('Invalid file format. Please choose a PDF or image (.pdf, .png, .jpg, .jpeg).');
        input.value = '';
        return;
      }

      if (file.size > maxSizeBytes) {
        const sizeInMb = (file.size / (1024 * 1024)).toFixed(1);
        alert(`File is too large (${sizeInMb} MB). Maximum allowed size is 10 MB.`);
        input.value = '';
        return;
      }
    }
  });
});

// ── 6. Explicit Delete Confirmation ──
document.querySelectorAll('form[data-confirm]').forEach((form) =>
  form.addEventListener('submit', (event) => {
    if (!confirm(form.dataset.confirm)) event.preventDefault();
  })
);

// ── 7. Flash Toast Auto-Dismiss ──
const flashAlerts = document.querySelectorAll('.toast-stack .alert');
if (flashAlerts.length) {
  setTimeout(() => {
    if (window.bootstrap && window.bootstrap.Alert) {
      flashAlerts.forEach((alert) => {
        if (alert.isConnected) window.bootstrap.Alert.getOrCreateInstance(alert).close();
      });
    }
  }, 5000);
}

(function initHeroWave() {
  const canvas = document.querySelector('[data-hero-warp]');
  const toggle = document.querySelector('[data-wave-toggle]');
  const hero = (canvas || toggle)?.closest('.home-hero');
  if (!hero || !canvas) return;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let inView = !('IntersectionObserver' in window);
  let paused = false;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let rafId = 0;
  let lastTime = 0;
  let elapsed = 0;
  let lanes = [];

  // Deterministic pseudo-random helper for consistent, balanced ray & streak distribution
  function seeded(seed) {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  // Build symmetric perspective lanes fanning from center horizon toward bottom & lower sides
  function buildLanes() {
    lanes = [];
    const vx = width * 0.5;
    const vy = height * 0.4;
    const reach = Math.hypot(width, height) * 0.94;
    const innerR = Math.min(width, height) * 0.045;
    const halfCount = 11;

    for (let side = -1; side <= 1; side += 2) {
      for (let i = 0; i < halfCount; i++) {
        const frac = i / (halfCount - 1);
        // Concentrate luminous rays along dramatic diagonal flanks while keeping center light
        const angled = Math.pow(frac, 0.88);
        const offsetFromCenter = 0.045 * Math.PI + angled * 0.39 * Math.PI;
        const theta = Math.PI * 0.5 + side * offsetFromCenter + (seeded(i * 7 + side) - 0.5) * 0.018;
        const dirX = Math.cos(theta);
        const dirY = Math.sin(theta);

        const sx = vx + dirX * innerR;
        const sy = vy + dirY * innerR;
        const ex = vx + dirX * reach;
        const ey = vy + dirY * reach;
        const cx = vx + dirX * reach * 0.44 + dirX * Math.abs(dirX) * reach * 0.075;
        const cy = vy + dirY * reach * 0.33;

        const isPrimary = i % 2 === 1;
        lanes.push({
          sx, sy, cx, cy, ex, ey,
          baseWidth: isPrimary ? 1.55 : 0.95,
          laneAlpha: isPrimary ? 0.24 : 0.13,
          pulsePhase: seeded(i * 19 + side * 3) * Math.PI * 2,
        });
      }
    }
  }

  function pointOnLane(lane, t) {
    const mt = 1 - t;
    return {
      x: mt * mt * lane.sx + 2 * mt * t * lane.cx + t * t * lane.ex,
      y: mt * mt * lane.sy + 2 * mt * t * lane.cy + t * t * lane.ey,
    };
  }

  const streaks = Array.from({ length: 44 }, (_, idx) => ({
    laneIdx: idx % 22,
    progress: (idx / 44) * 1.25,
    speed: 0.42 + seeded(idx + 11) * 0.56,
    length: 0.15 + seeded(idx + 37) * 0.19,
    width: 1.45 + seeded(idx + 53) * 1.95,
    brightness: 0.65 + seeded(idx + 71) * 0.35,
  }));

  function resize() {
    const rect = hero.getBoundingClientRect();
    width = Math.max(1, Math.round(rect.width));
    height = Math.max(1, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    buildLanes();
  }

  function drawFrame(timeSec) {
    ctx.clearRect(0, 0, width, height);

    const light = document.documentElement.dataset.theme === 'light';
    const vx = width * 0.5;
    const vy = height * 0.4;

    // 1. Atmospheric horizon glow
    ctx.globalCompositeOperation = 'source-over';
    const glowRadius = Math.max(width, height) * 0.6;
    const horizonGlow = ctx.createRadialGradient(vx, vy + height * 0.05, 0, vx, vy + height * 0.05, glowRadius);
    if (light) {
      horizonGlow.addColorStop(0, 'rgba(37, 145, 255, 0.16)');
      horizonGlow.addColorStop(0.32, 'rgba(14, 165, 233, 0.07)');
      horizonGlow.addColorStop(0.68, 'rgba(29, 111, 232, 0.02)');
      horizonGlow.addColorStop(1, 'rgba(246, 249, 254, 0)');
    } else {
      horizonGlow.addColorStop(0, 'rgba(36, 162, 255, 0.24)');
      horizonGlow.addColorStop(0.28, 'rgba(20, 118, 232, 0.11)');
      horizonGlow.addColorStop(0.64, 'rgba(6, 40, 96, 0.035)');
      horizonGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = horizonGlow;
    ctx.fillRect(0, 0, width, height);

    // 2. Persistent glowing perspective lanes
    ctx.globalCompositeOperation = light ? 'source-over' : 'lighter';
    ctx.lineCap = 'round';
    for (const lane of lanes) {
      const shimmer = 0.84 + 0.16 * Math.sin(timeSec * 1.6 + lane.pulsePhase);
      const grad = ctx.createLinearGradient(lane.sx, lane.sy, lane.ex, lane.ey);
      if (light) {
        grad.addColorStop(0, 'rgba(29, 111, 232, 0)');
        grad.addColorStop(0.18, `rgba(29, 111, 232, ${(lane.laneAlpha * 0.45 * shimmer).toFixed(3)})`);
        grad.addColorStop(0.7, `rgba(14, 145, 235, ${(lane.laneAlpha * 0.78 * shimmer).toFixed(3)})`);
        grad.addColorStop(1, `rgba(29, 111, 232, ${(lane.laneAlpha * 0.36 * shimmer).toFixed(3)})`);
      } else {
        grad.addColorStop(0, 'rgba(30, 148, 255, 0)');
        grad.addColorStop(0.18, `rgba(38, 164, 255, ${(lane.laneAlpha * 0.65 * shimmer).toFixed(3)})`);
        grad.addColorStop(0.7, `rgba(74, 198, 255, ${(lane.laneAlpha * 1.15 * shimmer).toFixed(3)})`);
        grad.addColorStop(1, `rgba(34, 152, 255, ${(lane.laneAlpha * 0.55 * shimmer).toFixed(3)})`);
      }

      ctx.strokeStyle = grad;
      ctx.lineWidth = lane.baseWidth * 3.4;
      ctx.beginPath();
      ctx.moveTo(lane.sx, lane.sy);
      ctx.quadraticCurveTo(lane.cx, lane.cy, lane.ex, lane.ey);
      ctx.stroke();

      ctx.lineWidth = lane.baseWidth * 0.9;
      ctx.stroke();
    }

    // 3. High-speed perspective energy streaks
    for (const s of streaks) {
      const lane = lanes[s.laneIdx % lanes.length];
      if (!lane) continue;

      const uHead = Math.pow(Math.max(0, s.progress), 1.85);
      if (uHead <= 0.02 || uHead >= 1.32) continue;

      const dynamicLen = s.length * (0.28 + 0.95 * Math.min(uHead, 1));
      const uTail = Math.max(0.01, uHead - dynamicLen);
      const fadeIn = Math.min(1, uHead / 0.22);
      const fadeOut = uHead > 1.04 ? Math.max(0, 1 - (uHead - 1.04) / 0.26) : 1;
      const intensity = fadeIn * fadeOut * s.brightness;
      if (intensity <= 0.02) continue;

      const pTail = pointOnLane(lane, Math.min(uTail, 1.15));
      const pHead = pointOnLane(lane, Math.min(uHead, 1.15));

      const segGrad = ctx.createLinearGradient(pTail.x, pTail.y, pHead.x, pHead.y);
      if (light) {
        segGrad.addColorStop(0, 'rgba(29, 111, 232, 0)');
        segGrad.addColorStop(0.45, `rgba(29, 111, 232, ${(0.42 * intensity).toFixed(3)})`);
        segGrad.addColorStop(0.85, `rgba(14, 165, 233, ${(0.76 * intensity).toFixed(3)})`);
        segGrad.addColorStop(1, `rgba(56, 189, 248, ${(0.88 * intensity).toFixed(3)})`);
      } else {
        segGrad.addColorStop(0, 'rgba(24, 138, 255, 0)');
        segGrad.addColorStop(0.45, `rgba(48, 178, 255, ${(0.58 * intensity).toFixed(3)})`);
        segGrad.addColorStop(0.85, `rgba(104, 214, 255, ${(0.88 * intensity).toFixed(3)})`);
        segGrad.addColorStop(1, `rgba(196, 240, 255, ${(0.86 * intensity).toFixed(3)})`);
      }

      const steps = 6;
      ctx.beginPath();
      ctx.moveTo(pTail.x, pTail.y);
      for (let k = 1; k <= steps; k++) {
        const pt = pointOnLane(lane, Math.min(uTail + (uHead - uTail) * (k / steps), 1.15));
        ctx.lineTo(pt.x, pt.y);
      }

      // Soft neon bloom around streak
      ctx.strokeStyle = segGrad;
      ctx.lineWidth = s.width * (4.2 + uHead * 2.2);
      ctx.globalAlpha = light ? 0.16 : 0.26;
      ctx.stroke();

      // Bright laser core
      ctx.lineWidth = s.width * (0.9 + uHead * 0.55);
      ctx.globalAlpha = light ? 0.78 : 0.86;
      ctx.stroke();

      // Hot leading tip
      const uTipStart = uTail + (uHead - uTail) * 0.68;
      const pTipStart = pointOnLane(lane, Math.min(uTipStart, 1.15));
      ctx.beginPath();
      ctx.moveTo(pTipStart.x, pTipStart.y);
      for (let k = 1; k <= 3; k++) {
        const pt = pointOnLane(lane, Math.min(uTipStart + (uHead - uTipStart) * (k / 3), 1.15));
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.strokeStyle = light
        ? `rgba(14, 165, 233, ${(0.72 * intensity).toFixed(3)})`
        : `rgba(216, 244, 255, ${(0.76 * intensity).toFixed(3)})`;
      ctx.lineWidth = s.width * 0.45;
      ctx.globalAlpha = 1;
      ctx.stroke();
    }

    // 4. Soft center-text readability vignette + bottom edge blend
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    const centerMask = ctx.createRadialGradient(vx, vy * 0.92, 0, vx, vy * 0.92, Math.min(width, height) * 0.44);
    if (light) {
      centerMask.addColorStop(0, 'rgba(246, 249, 254, 0.72)');
      centerMask.addColorStop(0.6, 'rgba(246, 249, 254, 0.28)');
      centerMask.addColorStop(1, 'rgba(246, 249, 254, 0)');
    } else {
      centerMask.addColorStop(0, 'rgba(0, 0, 0, 0.48)');
      centerMask.addColorStop(0.6, 'rgba(0, 0, 0, 0.18)');
      centerMask.addColorStop(1, 'rgba(0, 0, 0, 0)');
    }
    ctx.fillStyle = centerMask;
    ctx.fillRect(0, 0, width, height);
  }

  function tick(now) {
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
    lastTime = now;
    elapsed += dt;

    for (let i = 0; i < streaks.length; i++) {
      const s = streaks[i];
      s.progress += s.speed * dt;
      if (s.progress > 1.3) {
        s.progress = -0.04 - seeded(elapsed * 13 + i) * 0.14;
        s.laneIdx = (s.laneIdx + 3) % lanes.length;
      }
    }

    drawFrame(elapsed);
    rafId = requestAnimationFrame(tick);
  }

  function syncMotion() {
    const running = inView && !document.hidden && !paused && !motion.matches;
    hero.toggleAttribute('data-wave-running', running);

    if (toggle) {
      toggle.hidden = motion.matches;
      toggle.setAttribute('aria-label', paused ? 'Play background animation' : 'Pause background animation');
      toggle.firstElementChild.classList.toggle('bi-play-fill', paused);
      toggle.firstElementChild.classList.toggle('bi-pause-fill', !paused);
    }

    cancelAnimationFrame(rafId);
    rafId = 0;
    lastTime = 0;

    if (running) {
      rafId = requestAnimationFrame(tick);
    } else {
      drawFrame(elapsed);
    }
  }

  if (toggle) {
    toggle.addEventListener('click', () => {
      paused = !paused;
      syncMotion();
    });
  }

  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      resize();
      if (!rafId) drawFrame(elapsed);
    }).observe(hero);
  } else {
    window.addEventListener('resize', () => {
      resize();
      if (!rafId) drawFrame(elapsed);
    }, { passive: true });
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncMotion();
    }).observe(hero);
  }

  motion.addEventListener('change', syncMotion);
  document.addEventListener('visibilitychange', syncMotion);
  new MutationObserver(() => {
    if (!rafId) drawFrame(elapsed);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  resize();
  syncMotion();
})();

(function initSubjectOrbit() {
  const orbit = document.querySelector('[data-subject-orbit]');
  if (!orbit) return;

  const scene = orbit.querySelector('[data-orbit-scene]');
  const toggle = orbit.querySelector('[data-orbit-toggle]');
  const hub = scene.querySelector('.subject-orbit-hub');
  const beamLines = scene.querySelectorAll('.subject-orbit-beam line');
  const wideViewport = window.matchMedia('(min-width: 640px)');
  const supportsOrbit = CSS.supports('left', 'calc(1px * cos(0deg))');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let inView = !('IntersectionObserver' in window);
  let paused = false;
  let connected;
  let beamFrame = 0;
  let navigationTimer = 0;

  function drawBeam() {
    if (!connected) return;
    const origin = scene.getBoundingClientRect();
    const logo = hub.getBoundingClientRect();
    const target = connected.getBoundingClientRect();
    for (const line of beamLines) {
      line.setAttribute('x1', logo.left + logo.width / 2 - origin.left);
      line.setAttribute('y1', logo.top + logo.height / 2 - origin.top);
      line.setAttribute('x2', target.left + target.width / 2 - origin.left);
      line.setAttribute('y2', target.top + target.height / 2 - origin.top);
    }
    if (orbit.hasAttribute('data-orbit-running')) beamFrame = requestAnimationFrame(drawBeam);
  }

  function connect(link) {
    cancelAnimationFrame(beamFrame);
    connected?.classList.remove('is-connected');
    connected = link;
    scene.toggleAttribute('data-beam-active', Boolean(link));
    if (link) {
      link.classList.add('is-connected');
      drawBeam();
    }
  }

  for (const link of scene.querySelectorAll('.subject-orbit-link')) {
    link.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse' && !navigationTimer) connect(link);
    });
    link.addEventListener('pointerleave', () => {
      if (connected === link && !navigationTimer && !link.matches(':focus-visible')) connect(null);
    });
    link.addEventListener('focus', () => {
      if (!navigationTimer && link.matches(':focus-visible')) connect(link);
    });
    link.addEventListener('blur', () => {
      if (connected === link && !navigationTimer && !link.matches(':hover')) connect(null);
    });
    link.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey ||
          event.metaKey || event.shiftKey || motion.matches) return;
      event.preventDefault();
      window.clearTimeout(navigationTimer);
      connect(link);
      navigationTimer = window.setTimeout(() => {
        navigationTimer = 0;
        connect(null);
        window.location.assign(link.href);
      }, 360);
    });
  }
  window.addEventListener('pagehide', () => {
    window.clearTimeout(navigationTimer);
    navigationTimer = 0;
    connect(null);
  });

  function syncMotion() {
    const canMove = supportsOrbit && wideViewport.matches && !motion.matches;
    orbit.toggleAttribute('data-orbit-running', canMove && inView && !document.hidden && !paused);
    toggle.hidden = !canMove;
    toggle.textContent = paused ? 'Resume orbit' : 'Pause orbit';
    if (connected) {
      cancelAnimationFrame(beamFrame);
      drawBeam();
    }
  }

  toggle.addEventListener('click', () => {
    paused = !paused;
    syncMotion();
  });

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncMotion();
    });
    observer.observe(scene);
  }

  for (const preference of [wideViewport, motion]) {
    if (preference.addEventListener) preference.addEventListener('change', syncMotion);
    else preference.addListener(syncMotion);
  }
  document.addEventListener('visibilitychange', syncMotion);
  window.addEventListener('resize', syncMotion, { passive: true });
  syncMotion();
})();

(function initAmbientVideo() {
  const video = document.querySelector('[data-ambient-video]');
  const toggle = document.querySelector('[data-ambient-video-toggle]');
  if (!video || !toggle) return;
  if (navigator.connection?.saveData) return;

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const icon = toggle.querySelector('i');
  let inView = !('IntersectionObserver' in window);
  let userPaused = false;

  function updateToggle() {
    toggle.setAttribute('aria-label', video.paused ? 'Play background video' : 'Pause background video');
    icon.classList.toggle('bi-play-fill', video.paused);
    icon.classList.toggle('bi-pause-fill', !video.paused);
  }

  function syncPlayback() {
    const source = root.dataset.theme === 'dark' ? video.dataset.darkSrc : video.dataset.lightSrc;
    const sourceChanged = video.getAttribute('src') !== source;
    if (sourceChanged) video.classList.remove('is-ready');

    if (!inView || document.hidden || motion.matches || userPaused) {
      video.pause();
      return;
    }

    if (sourceChanged) {
      video.src = source;
      toggle.hidden = false;
    }
    if (video.paused) video.play().catch(updateToggle);
  }

  video.addEventListener('playing', () => video.classList.add('is-ready'));
  video.addEventListener('play', updateToggle);
  video.addEventListener('pause', updateToggle);
  video.addEventListener('error', () => { toggle.hidden = true; });
  toggle.addEventListener('click', () => {
    userPaused = !video.paused;
    syncPlayback();
  });

  window.addEventListener('load', () => {
    video.muted = true;
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        syncPlayback();
      });
      observer.observe(video.parentElement);
    }
    new MutationObserver(syncPlayback).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', syncPlayback);
    if (typeof motion.addEventListener === 'function') motion.addEventListener('change', syncPlayback);
    else if (typeof motion.addListener === 'function') motion.addListener(syncPlayback);
    syncPlayback();
  }, { once: true });
})();

// Keep analytics downloads and execution outside the initial render.
window.addEventListener('load', () => {
  const measurementId = 'G-EX7P2TY5SK';
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', measurementId);

  window.clarity = window.clarity || function clarity() {
    (window.clarity.q = window.clarity.q || []).push(arguments);
  };
  for (const src of [
    `https://www.googletagmanager.com/gtag/js?id=${measurementId}`,
    'https://www.clarity.ms/tag/ya9nqtqg4b',
  ]) {
    const script = document.createElement('script');
    script.async = true;
    script.src = src;
    document.head.append(script);
  }
}, { once: true });
