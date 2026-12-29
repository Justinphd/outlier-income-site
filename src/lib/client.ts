// The only JavaScript on the site: theme, tooltips, view toggles, the calculator and one count-up.
const $$ = <T extends Element>(s: string) => document.querySelectorAll<T>(s);
const root = document.documentElement;

document.getElementById('theme')!.addEventListener('click', () => {
  const t = root.dataset.theme === 'light' ? 'dark' : 'light';
  root.dataset.theme = t;
  try { localStorage.setItem('theme', t); } catch {}
});

const tip = document.getElementById('tip')!;
let pinned: Element | null = null;
function show(text: string, r: { left: number; top: number; width: number; bottom: number }) {
  tip.textContent = text;
  tip.hidden = false;
  const b = tip.getBoundingClientRect(), vw = root.clientWidth;
  const x = Math.min(Math.max(r.left + r.width / 2 - b.width / 2, 12), vw - b.width - 12);
  const above = r.top - b.height - 10;
  tip.style.left = `${x + scrollX}px`;
  tip.style.top = `${(above > 8 ? above : r.bottom + 10) + scrollY}px`;
}
const hide = () => { tip.hidden = true; pinned = null; };

$$<HTMLButtonElement>('.term').forEach((el) => {
  const open = () => show(el.dataset.def!, el.getBoundingClientRect());
  el.addEventListener('mouseenter', open);
  el.addEventListener('mouseleave', () => { if (pinned !== el) hide(); });
  el.addEventListener('focus', open);
  el.addEventListener('blur', hide);
  el.addEventListener('click', (e) => { e.stopPropagation(); open(); pinned = el; });
});
$$<SVGElement>('[data-tip]').forEach((el) => {
  const open = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    show(el.dataset.tip!, { left: r.left, width: r.width, top: e.clientY - 12, bottom: e.clientY + 12 });
  };
  el.addEventListener('pointermove', open);
  el.addEventListener('pointerdown', open);
  el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
});
document.addEventListener('click', (e) => { if (!(e.target as Element).closest('[data-tip], .term')) hide(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });

$$<HTMLElement>('[data-views]').forEach((box) => {
  const buttons = box.querySelectorAll<HTMLButtonElement>('.seg button');
  buttons.forEach((b) => b.addEventListener('click', () => {
    buttons.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
    box.querySelectorAll<HTMLElement>('[data-view]').forEach((v) => { v.hidden = v.dataset.view !== b.value; });
  }));
});

$$<HTMLElement>('[data-calc]').forEach((box) => {
  const input = box.querySelector('input')!, out = box.querySelector('output')!, per = Number(box.dataset.calc);
  const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  input.addEventListener('input', () => { out.textContent = money(Math.max(0, Number(input.value) || 0) * per); });
});

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  $$<HTMLElement>('[data-count]').forEach((el) => {
    const end = Number(el.dataset.count), t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min((t - t0) / 700, 1);
      el.textContent = `$${(end * (1 - (1 - k) ** 3)).toFixed(4)}`;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}
