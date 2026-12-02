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
    const browserColor = dark ? '#02060D' : '#07111F';
    if (metaThemeColor && metaThemeColor.content !== browserColor) {
      metaThemeColor.content = browserColor;
    }
    const label = dark ? 'Switch to brighter contrast' : 'Switch to deep black theme';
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
  const toggle = document.querySelector('[data-wave-toggle]');
  if (!toggle) return;
  const hero = toggle.closest('.home-hero');
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let inView = !('IntersectionObserver' in window);
  let paused = false;

  function syncMotion() {
    hero.toggleAttribute('data-wave-running', inView && !document.hidden && !paused && !motion.matches);
    toggle.hidden = motion.matches;
    toggle.setAttribute('aria-label', paused ? 'Play background animation' : 'Pause background animation');
    toggle.firstElementChild.classList.toggle('bi-play-fill', paused);
    toggle.firstElementChild.classList.toggle('bi-pause-fill', !paused);
  }

  toggle.addEventListener('click', () => {
    paused = !paused;
    syncMotion();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncMotion();
    }).observe(hero);
  }
  motion.addEventListener('change', syncMotion);
  document.addEventListener('visibilitychange', syncMotion);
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
