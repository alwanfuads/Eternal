// depth: layers of the first picture follow the scroll and, a little, the pointer; figures and words drift at their own speed
const calm = matchMedia('(prefers-reduced-motion: reduce)'), hero = document.querySelector('.hero'), layers = [...document.querySelectorAll('.hero [data-d]')].map((el) => ({ el, d: +el.dataset.d })), drift = [...document.querySelectorAll('[data-drift]')];
let px = 0, py = 0, x = 0, y = 0, run = 0, top = -1;
function frame() {
  run = 0; if (calm.matches) return; x += (px - x) * 0.07; y += (py - y) * 0.07; const s = scrollY, h = innerHeight;
  if (s < hero.offsetHeight) for (const { el, d } of layers) el.style.transform = `translate3d(${(-x * d * 34).toFixed(2)}px,${(s * (1 - d) * 0.62 - y * d * 16).toFixed(2)}px,0)`;
  if (s !== top) { top = s; for (const el of drift) { const r = el.parentElement.getBoundingClientRect(); if (r.bottom > -200 && r.top < h + 200) el.style.transform = `translate3d(0,${((r.top + r.height / 2 - h / 2) * +el.dataset.drift).toFixed(1)}px,0)`; } }
  if (Math.abs(px - x) + Math.abs(py - y) > 0.002) ask();
}
function ask() { run ||= requestAnimationFrame(frame); }
addEventListener('scroll', ask, { passive: true }); addEventListener('resize', () => { top = -1; ask(); });
if (matchMedia('(hover: hover)').matches) hero.addEventListener('pointermove', (e) => { px = e.clientX / innerWidth - 0.5; py = e.clientY / innerHeight - 0.5; ask(); });
ask();

// films play only while they are on screen, and not at all for people who asked for less motion
const see = new IntersectionObserver((all) => { for (const { target: v, isIntersecting: on } of all) if (on && !calm.matches && !v.dataset.held) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.25 });
for (const v of document.querySelectorAll('video')) {
  see.observe(v); const b = v.parentElement.querySelector('.hold'); if (!b) continue;
  const show = () => { b.textContent = v.paused ? 'Play' : 'Pause'; b.setAttribute('aria-label', v.paused ? 'Play the film' : 'Pause the film'); }; v.addEventListener('play', show); v.addEventListener('pause', show); show();
  b.onclick = () => { if (v.paused) { delete v.dataset.held; void v.play(); } else { v.dataset.held = '1'; v.pause(); } };
}
