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
    const browserColor = dark ? '#0B0F19' : '#2F80ED';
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

// ── 3. Form Validation & Double-Submit Protection ──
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

// ── 4. Client-Side File Validation (Size & Extension) ──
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

// ── 5. Explicit Delete Confirmation ──
document.querySelectorAll('form[data-confirm]').forEach((form) =>
  form.addEventListener('submit', (event) => {
    if (!confirm(form.dataset.confirm)) event.preventDefault();
  })
);

// ── 6. Flash Toast Auto-Dismiss ──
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
