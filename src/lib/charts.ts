/** Every chart is drawn to SVG at build time. Colours are CSS variables, so one SVG serves both themes. */
import * as Plot from '@observablehq/plot';
import { JSDOM } from 'jsdom';
import type { Coverage, Fund, Month, Payout } from './types';
import { day, int, money, month, payout, pct, signedPct, toDate } from './format';

const { document } = new JSDOM('').window;
export interface Size { w: number; h: number }
export const NARROW = 326, WIDE = 900;

function draw(opts: Plot.PlotOptions, { w, h }: Size): string {
  const el = Plot.plot({
    document, width: w, height: h, marginLeft: 44, marginRight: 8, marginTop: 22, marginBottom: 28,
    style: { fontFamily: 'inherit', fontSize: '12px', background: 'none', color: 'var(--muted)' } as any, ...opts,
  } as Plot.PlotOptions) as unknown as Element;
  el.querySelectorAll('style').forEach((s) => s.remove());
  // Plot writes hover text as <title>; we show it in our own tooltip, which also works on touch.
  el.querySelectorAll('title').forEach((t) => {
    t.parentElement!.setAttribute('data-tip', t.textContent ?? '');
    t.remove();
  });
  el.setAttribute('aria-hidden', 'true');
  return el.outerHTML;
}

const grid = (ticks: number[]) => Plot.ruleY(ticks, { stroke: 'var(--grid)' });
const zero = Plot.ruleY([0], { stroke: 'var(--axis)' });
const next = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
const span = (iso: string) => ({ x1: toDate(iso.slice(0, 7)), x2: next(toDate(iso.slice(0, 7))) });

function niceTicks(lo: number, hi: number, n = 4): number[] {
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw)!;
  const out = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}
const axisY = (ticks: number[], fmt: (n: number) => string) =>
  Plot.axisY(ticks, { tickFormat: (d: number) => fmt(d), tickSize: 0, label: null, fill: 'var(--muted)' });
const years = (first: string, last: string) => {
  const out = [];
  for (let y = +first.slice(0, 4) + (first.slice(5, 7) === '01' ? 0 : 1); y <= +last.slice(0, 4); y++) out.push(toDate(`${y}-01`));
  return out;
};
const yearAxis = (first: string, last: string) =>
  Plot.axisX(years(first, last), { tickFormat: (d: Date) => `${d.getUTCFullYear()}`, tickSize: 0, label: null, fill: 'var(--muted)', textAnchor: 'start', dx: -2 });

export function payoutBars(rows: Payout[], s: Size): string {
  const d = rows.filter((r) => r.amount !== null).map((r) => ({ ...r, ...span(r.ex), amount: r.amount! }));
  const last = d.at(-1)!, max = Math.max(...d.map((r) => r.amount)), ticks = niceTicks(0, max, 3);
  return draw({
    x: { type: 'utc' }, y: { domain: [0, max * 1.2] },
    marks: [
      grid(ticks.slice(1)), axisY(ticks, (n) => `$${n.toFixed(2)}`), yearAxis(d[0].ex, last.ex),
      Plot.rectY(d, { x1: 'x1', x2: 'x2', y: 'amount', inset: 0, insetLeft: 0.75, insetRight: 0.75, ry2: 2, fill: 'var(--jade)', fillOpacity: (r: any) => (r === last ? 1 : 0.55) } as any),
      Plot.text([last], { x: 'x2', y: max, text: (r: any) => `Latest ${payout(r.amount)}`, dy: -11, textAnchor: 'end', fill: 'var(--ink)', fontWeight: 600 }),
      zero,
      Plot.rectY(d, { x1: 'x1', x2: 'x2', y1: 0, y2: max * 1.2, fill: 'transparent', title: (r: any) => `${month(r.ex)}\n${payout(r.amount)} per share` }),
    ],
  }, s);
}

export function spark(values: number[], w = 220, h = 56): string {
  const lo = Math.min(...values), hi = Math.max(...values), pad = (hi - lo) * 0.25 || 1;
  const x = (i: number) => 4 + (i * (w - 10)) / Math.max(values.length - 1, 1);
  const y = (v: number) => h - 5 - ((v - lo + pad) / (hi - lo + 2 * pad)) * (h - 10);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  return `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="var(--jade)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(values.length - 1)}" cy="${y(values.at(-1)!)}" r="4" fill="var(--jade)" stroke="var(--card)" stroke-width="2"/></svg>`;
}

const mTick = (n: number) => (n === 0 ? '0' : money(n));

export function pnlBars(all: Month[], s: Size): string {
  const d = all.slice(-24).map((m) => ({ ...m, ...span(m.month) }));
  const hi = Math.max(...d.map((m) => Math.max(m.options, 0) + Math.max(m.other, 0))) * 1.04;
  const lo = Math.min(...d.map((m) => Math.min(m.options, 0) + Math.min(m.other, 0))) * 1.08;
  const ticks = niceTicks(lo, hi, 4), bar = { x1: 'x1', x2: 'x2', insetLeft: 1, insetRight: 1 };
  const base = (m: any, k: 'options' | 'other') => (k === 'other' || m.options * m.other < 0 ? 0 : m.other);
  const tip = (m: any) => `${month(m.month)}\nOptions ${money(m.options)}\nEverything else ${money(m.other)}\nFund return ${signedPct(m.ret)}`;
  return draw({
    x: { type: 'utc' }, y: { domain: [lo, hi] }, marginLeft: 50,
    marks: [
      grid(ticks.filter(Boolean)), axisY(ticks, mTick), yearAxis(d[0].month, d.at(-1)!.month),
      Plot.rectY(d, { ...bar, y1: 0, y2: 'other', fill: 'var(--other)', ry2: 2 } as any),
      Plot.rectY(d, { ...bar, y1: (m: any) => base(m, 'options'), y2: (m: any) => base(m, 'options') + m.options, fill: 'var(--jade)', ry2: 2, stroke: 'var(--card)', strokeWidth: 0.75 } as any),
      zero, Plot.rectY(d, { x1: 'x1', x2: 'x2', y1: lo, y2: hi, fill: 'transparent', title: tip }),
    ],
  }, s);
}

/** Total return sits in its own strip under the bars: two scales on one plot invite false comparisons. */
export function returnStrip(all: Month[], s: Size): string {
  const d = all.slice(-24).map((m) => ({ ...m, ...span(m.month) }));
  const ex = Math.max(...d.map((m) => Math.abs(m.ret))) * 1.1, t = Math.floor(ex / 5) * 5 || Math.floor(ex);
  return draw({
    x: { type: 'utc', axis: null }, y: { domain: [-ex, ex] }, marginLeft: 50, marginTop: 6, marginBottom: 6,
    marks: [
      axisY([-t, 0, t], (n) => (n ? signedPct(n, 0) : '0')),
      Plot.rectY(d, { x1: 'x1', x2: 'x2', y1: 0, y2: 'ret', insetLeft: 1, insetRight: 1, ry2: 2, fill: (m: any) => (m.ret < 0 ? 'var(--loss)' : 'var(--muted)') } as any),
      zero, Plot.rectY(d, { x1: 'x1', x2: 'x2', y1: -ex, y2: ex, fill: 'transparent', title: (m: any) => `${month(m.month)}\nFund return ${signedPct(m.ret)}` }),
    ],
  }, s);
}

export function pnlCumulative(all: Month[], s: Size): string {
  let o = 0, e = 0;
  const d = all.map((m) => ({ month: m.month, date: next(toDate(m.month)), ...span(m.month), o: (o += m.options), e: (e += m.other) }));
  const last = d.at(-1)!, vals = d.flatMap((m) => [m.o, m.e, 0]);
  const lo = Math.min(...vals) - (Math.max(...vals) - Math.min(...vals)) * 0.1, hi = Math.max(...vals) * 1.12, ticks = niceTicks(lo, hi, 4);
  const line = (k: 'o' | 'e', c: string, name: string, dy: number) => [
    Plot.lineY(d, { x: 'date', y: k, stroke: c, strokeWidth: 2 }),
    Plot.dot([last], { x: 'date', y: k, fill: c, r: 4, stroke: 'var(--card)', strokeWidth: 2 }),
    Plot.text([last], { x: 'date', y: k, text: (m: any) => `${name} ${money(m[k])}`, textAnchor: 'end', dy, fill: 'var(--ink)', fontWeight: 600, stroke: 'var(--card)', strokeWidth: 4 }),
  ];
  return draw({
    x: { type: 'utc' }, y: { domain: [lo, hi] }, marginLeft: 50, marginRight: 12,
    marks: [
      grid(ticks.filter(Boolean)), axisY(ticks, mTick), yearAxis(d[0].month, last.month), zero,
      ...line('e', 'var(--other)', 'Everything else', -14), ...line('o', 'var(--jade)', 'Options', 20),
      Plot.rectY(d, { x1: 'x1', x2: 'x2', y1: lo, y2: hi, fill: 'transparent', title: (m: any) => `To ${month(m.month)}\nOptions ${money(m.o)}\nEverything else ${money(m.e)}` }),
    ],
  }, s);
}

export function coverageLine(rows: Coverage[], s: Size): string {
  const d = rows.map((r) => ({ ...r, d: toDate(r.date) }));
  return draw({
    x: { type: 'utc', inset: 24 }, y: { domain: [0, 100] },
    marks: [
      grid([50, 100]), axisY([0, 50, 100], (n) => `${n}%`),
      Plot.axisX(d.map((r) => r.d), { tickFormat: (v: Date) => day(v.toISOString().slice(0, 10), false).replace(/(\d+ \w{3})\w*/, '$1'), tickSize: 0, label: null, fill: 'var(--muted)' }),
      Plot.areaY(d, { x: 'd', y: 'short_calls', fill: 'var(--jade)', fillOpacity: 0.12 }),
      Plot.lineY(d, { x: 'd', y: 'short_calls', stroke: 'var(--jade)', strokeWidth: 2 }),
      Plot.dot(d, { x: 'd', y: 'short_calls', r: 4, fill: 'var(--jade)', stroke: 'var(--card)', strokeWidth: 2 }),
      Plot.text(d, { x: 'd', y: 'short_calls', text: (r: any) => pct(r.short_calls, 0), dy: -14, fill: 'var(--ink)', fontWeight: 600 }),
      zero,
      Plot.dot(d, { x: 'd', y: 'short_calls', r: 20, fill: 'transparent', title: (r: any) => `${day(r.date)}\nCalls cover ${pct(r.short_calls)} of the fund` }),
    ],
  }, s);
}

/** Upside kept in each price zone if the calls were settled there, from each strike's own coverage. */
export function zones(f: Fund) {
  const u = f.legs[0].underlying, level = f.levels[u]!.level;
  const calls = f.legs.filter((l) => l.type === 'Call' && l.side === 'Written').sort((a, b) => a.strike - b.strike);
  let kept = 100;
  return { level, calls: calls.map((c) => ({ ...c, kept: (kept -= (c.contracts * 100 * level) / f.net_assets * 100) })) };
}

export function ladder(f: Fund, w = 326): string {
  const { level, calls } = zones(f), top = calls.at(-1)!.strike;
  const H = 330, yTop = 96, yLevel = H - 62, x = 68;
  const y = (p: number) => yLevel - ((p - level) / (top - level)) * (yLevel - yTop);
  const t = (yy: number, txt: string, cls = '', xx = x + 22) => `<text x="${xx}" y="${yy}" class="${cls}">${txt}</text>`;
  const left = (yy: number, txt: string, cls = '') => `<text x="${x - 16}" y="${yy}" text-anchor="end" class="${cls}">${txt}</text>`;
  // Keep labels at least 46px apart when strikes sit close together.
  const ys = calls.map((c) => y(c.strike));
  for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.max(ys[i], ys[i + 1] + 46);
  const bar = (a: number, b: number, o: number) => `<rect x="${x - 5}" y="${b}" width="10" height="${a - b}" fill="var(--jade)" opacity="${o}"/>`;
  let out = bar(H - 8, ys[0], 1);
  ys.forEach((yy, i) => { out += bar(yy, ys[i + 1] ?? 14, Math.max(calls[i].kept / 100, 0.08) * 0.75); });
  const zone = (a: number, b: number, big: string) => t((a + b) / 2 + 4, big, 'z');
  out += zone(yLevel - 14, ys[0] + 6, 'Keeps all of the gains');
  calls.forEach((c, i) => {
    const hi = ys[i + 1] ?? 14;
    out += `<line x1="${x - 10}" x2="${x + 14}" y1="${ys[i]}" y2="${ys[i]}" stroke="var(--ink)" stroke-width="2"/>`;
    out += left(ys[i] + 5, int(c.strike), 'n');
    out += t(ys[i] + 4, `Call sold, ${signedPct(c.distance!)} away`, 'm');
    out += zone(ys[i] - 8, hi + (ys[i + 1] ? 8 : 0), `Keeps about ${Math.round(c.kept)}% of further gains`);
  });
  out += `<circle cx="${x}" cy="${yLevel}" r="8" fill="var(--card)" stroke="var(--ink)" stroke-width="3"/>`;
  out += left(yLevel + 5, int(level), 'n') + t(yLevel + 5, 'S&amp;P 500 at the last close', 'b');
  return `<svg viewBox="0 0 ${w} ${H}" class="ladder" aria-hidden="true">${out}</svg>`;
}
