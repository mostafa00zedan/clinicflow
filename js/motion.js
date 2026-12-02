/*
 * Motion helpers. Every effect is decorative: content is fully usable without it,
 * and all of it is skipped when the visitor prefers reduced motion.
 */
(function () {
  const { h } = CF.ui;
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Animated check mark (drawn stroke) for the confirmation seal
  function checkSvg() {
    return '<svg class="seal-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path class="seal-check" pathLength="1" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  }

  // Clock with a hand that sweeps once, for "pending approval"
  function clockSvg() {
    return '<svg class="seal-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M12 12V7.5"/><path class="seal-hand" d="M12 12l3.2 2"/></svg>';
  }

  // Split-flap style reveal: one span per character (screen readers get the aria-label on the parent)
  function flap(text) {
    return String(text).split('').map((c, i) => `<span class="flap" style="--i:${i}" aria-hidden="true">${h(c)}</span>`).join('');
  }

  // A short, light burst of paper confetti in the clinic palette
  function celebrate(host) {
    if (!host || reduced()) return;
    const colors = ['#6b2a8e', '#c4177e', '#b48ac9', '#f4d48a', '#ff9ec7'];
    const layer = document.createElement('div');
    layer.className = 'confetti';
    layer.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 34; i++) {
      const p = document.createElement('i');
      const dx = Math.round((Math.random() - 0.5) * 340);
      p.style.cssText = [
        `--dx:${dx}px`,
        `--up:${-60 - Math.round(Math.random() * 90)}px`,
        `--fall:${160 + Math.round(Math.random() * 160)}px`,
        `--rot:${Math.round((Math.random() - 0.5) * 720)}deg`,
        `--d:${(0.9 + Math.random() * 0.7).toFixed(2)}s`,
        `--delay:${(Math.random() * 0.15).toFixed(2)}s`,
        `background:${colors[i % colors.length]}`,
        `width:${6 + Math.round(Math.random() * 5)}px`,
        `height:${4 + Math.round(Math.random() * 6)}px`
      ].join(';');
      layer.appendChild(p);
    }
    host.appendChild(layer);
    setTimeout(() => layer.remove(), 2000);
  }

  // Count a number up from 0. The final value is already in the DOM, so nothing breaks if frames never run.
  function countUp(el, duration) {
    if (reduced()) return;
    const target = Number(el.textContent);
    if (!target) return;
    const ms = duration || 700;
    let start = null;
    const step = (ts) => {
      if (start === null) start = ts;
      const t = Math.min(1, (ts - start) / ms);
      el.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // Fade elements in as they scroll into view
  function reveal(els) {
    if (reduced() || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('is-visible');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -40px 0px' });
    els.forEach((el, i) => {
      el.classList.add('reveal');
      el.style.setProperty('--i', i);
      io.observe(el);
    });
  }

  // Pause looping animations inside `el` while it is off-screen
  function pauseOffscreen(el) {
    if (!el || !('IntersectionObserver' in window)) return;
    new IntersectionObserver(([e]) => el.classList.toggle('is-paused', !e.isIntersecting)).observe(el);
  }

  // Briefly highlight an element that just changed
  function flash(el) {
    if (!el || reduced()) return;
    el.classList.remove('flash');
    void el.offsetWidth; // restart the animation
    el.classList.add('flash');
  }

  CF.motion = { reduced, checkSvg, clockSvg, flap, celebrate, countUp, reveal, pauseOffscreen, flash };
})();
