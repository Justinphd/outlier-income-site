// "Does it matter when you start?" Runs the same buy-and-spend test
// from every possible starting month and shows the spread of outcomes.
(function () {
  const D = window.FUND_DATA, N = D.months.length;
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const usd = n => '$' + Math.round(n).toLocaleString('en-US');
  const my = i => MN[+D.months[i].slice(5) - 1] + ' ' + D.months[i].slice(0, 4);
  const $ = id => document.getElementById(id);
  let years = 10, amt = 100000, cur = [];
  function showRead(j) {
    const plot = $('rng-plot');
    plot.querySelectorAll('rect.on').forEach(r => r.classList.remove('on'));
    if (j === null) { $('rng-readout').innerHTML = '<span class="muted">Point at a bar to see that start.</span>'; return; }
    const r = cur[j]; plot.querySelectorAll('rect')[j].classList.add('on');
    $('rng-readout').innerHTML = `Bought <b>${my(r.f)}</b>: paid <b>${usd(r.pay * amt)}</b> a month, <b class="${r.left >= 1 ? 'good' : 'bad'}">${usd(r.left * amt)}</b> left after ${years} years`;
  }

  // Buy at the end of month f, collect W months of pay, see what's left.
  function runs(W) {
    const out = [];
    for (let f = 0; f + W < N; f++) {
      let p = 0;
      for (let k = f + 1; k <= f + W; k++) p += D.pay[k];
      out.push({ f, pay: p / W / D.cap[f], left: D.cap[f + W] / D.cap[f] });
    }
    return out;
  }

  $('rng-years').addEventListener('click', e => {
    const b = e.target.closest('button'); if (b) { years = +b.dataset.y; render(); }
  });
  const pick = e => {
    const b = $('rng-plot').getBoundingClientRect();
    if (!cur.length) return;
    showRead(Math.max(0, Math.min(cur.length - 1, Math.floor((e.clientX - b.left) / b.width * cur.length))));
  };
  $('rng-plot').addEventListener('pointermove', pick);
  $('rng-plot').addEventListener('pointerdown', pick);
  $('rng-plot').addEventListener('pointerleave', () => showRead(null));
  document.addEventListener('fund:render', e => { amt = e.detail.amt; render(); });

  function card(label, r, cls) {
    const ch = r.left - 1;
    return `<div class="rng-card ${cls}">
      <div class="rng-label">${label}</div>
      <div class="rng-when">Bought ${my(r.f)}</div>
      <div class="rng-row"><span>Paid a month</span><b>${usd(r.pay * amt)}</b></div>
      <div class="rng-row"><span>Left after ${years} years</span><b class="${ch < -0.005 ? 'bad' : 'good'}">${usd(r.left * amt)}</b></div>
    </div>`;
  }

  function render() {
    const W = years * 12, R = runs(W);
    $('rng-years').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.y === years)));
    $('rng-span').textContent = years;
    document.querySelectorAll('.rng-yrs').forEach(el => { el.textContent = years; });
    cur = R; showRead(null);
    const byLeft = R.slice().sort((a, b) => a.left - b.left);
    const worst = byLeft[0], best = byLeft[byLeft.length - 1], mid = byLeft[Math.floor(byLeft.length / 2)];
    const up = R.filter(r => r.left >= 1).length;
    $('rng-cards').innerHTML = card('Unluckiest start', worst, 'lo') + card('Typical start', mid, 'mid') + card('Luckiest start', best, 'hi');
    $('rng-summary').innerHTML = `Out of <b>${R.length}</b> possible starting months, you ended up with more than you put in <b>${up}</b> times (${Math.round(up / R.length * 100)}%).`;

    // One bar per starting month: money left after the window, against what you put in.
    const lo = Math.min(0.85, ...R.map(r => r.left)) * 0.95, hi = Math.max(1.15, ...R.map(r => r.left)) * 1.02;
    const Y = v => 220 - (v - lo) / (hi - lo) * 220, w = 1000 / R.length;
    const bars = R.map((r, j) => {
      const y0 = Y(1), y1 = Y(r.left);
      return `<rect x="${(j * w).toFixed(2)}" width="${Math.max(w - 0.6, 0.6).toFixed(2)}" y="${Math.min(y0, y1).toFixed(1)}" height="${Math.max(Math.abs(y1 - y0), 0.8).toFixed(1)}" fill="${r.left >= 1 ? '#0F9C78' : '#C9252C'}"></rect>`;
    }).join('');
    $('rng-plot').innerHTML = `<svg viewBox="0 0 1000 220" preserveAspectRatio="none" role="img" aria-label="Money left after ${years} years for each starting month">
      ${bars}<line x1="0" x2="1000" y1="${Y(1)}" y2="${Y(1)}" stroke="#11264A" stroke-width="1.5" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/></svg>`;
    const ticks = [];
    R.forEach((r, j) => { const m = D.months[r.f]; if (m.slice(5) === '01' && (+m.slice(0, 4) - 2008) % (innerWidth < 640 ? 4 : 2) === 0) ticks.push(`<div style="left:${j * w / 10}%">${m.slice(0, 4)}</div>`); });
    $('rng-x').innerHTML = ticks.join('');
    $('rng-top').textContent = usd(hi * amt);
    $('rng-mid').textContent = usd(amt);
    $('rng-mid').style.top = (Y(1) / 220 * 100) + '%';
    $('rng-bot').textContent = usd(lo * amt);
  }
})();
